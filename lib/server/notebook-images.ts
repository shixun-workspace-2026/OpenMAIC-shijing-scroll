import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import { accountRoute, accountTransaction, AccountRequestError } from './shijing-account-route';
import { authDatabase, ownerIdForUser, type Queryable } from './shijing-auth';
import { ensureStudyNoteSchema } from '@/lib/persistence/study-notes';
import { consumeApiRateLimit, requireSameOriginWrite } from './api-rate-limit';
import { notebookImageIds } from '@/lib/poetry/notebook-document';
import type { NotebookDocument } from '@/lib/poetry/notebook-types';

export const MAX_NOTEBOOK_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_UPLOAD_BODY = MAX_NOTEBOOK_IMAGE_BYTES + 65536;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

async function boundedForm(request: Request): Promise<FormData> {
  if (Number(request.headers.get('content-length')) > MAX_UPLOAD_BODY)
    throw new AccountRequestError(413, '单张图片不能超过 5MB。');
  const reader = request.body?.getReader();
  if (!reader) throw new AccountRequestError(400, '未收到图片。');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > MAX_UPLOAD_BODY) throw new AccountRequestError(413, '单张图片不能超过 5MB。');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  try {
    return await new Response(new Uint8Array(Buffer.concat(chunks)), {
      headers: { 'content-type': request.headers.get('content-type') ?? '' },
    }).formData();
  } catch {
    throw new AccountRequestError(400, '图片上传表单无效。');
  }
}

export function uploadNotebookImage(request: Request) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return Promise.resolve(csrf);
  const limited = consumeApiRateLimit(request, {
    bucket: 'notebook-images',
    max: 30,
    windowMs: 60000,
  });
  if (limited) return Promise.resolve(limited);
  return accountRoute(async () => {
    // Check login before reading/decoding a potentially expensive image.
    await accountTransaction(request, { multipart: true }, async () => undefined);
    const form = await boundedForm(request);
    const notebookId = String(form.get('notebookId') ?? '');
    if (!z.string().uuid().safeParse(notebookId).success)
      throw new AccountRequestError(400, '札记编号无效。');
    const file = form.get('file');
    if (!(file instanceof File) || !file.size) throw new AccountRequestError(400, '请选择图片。');
    if (file.size > MAX_NOTEBOOK_IMAGE_BYTES)
      throw new AccountRequestError(413, '单张图片不能超过 5MB。');
    if (!ALLOWED_TYPES.has(file.type.toLowerCase()))
      throw new AccountRequestError(415, '仅支持 PNG、JPG、WebP 或 GIF 图片。');
    let image: { data: Buffer; info: { width: number; height: number } };
    try {
      const source = sharp(Buffer.from(await file.arrayBuffer()), {
        limitInputPixels: 36000000,
        failOn: 'error',
      });
      const metadata = await source.metadata();
      if (!['jpeg', 'png', 'webp', 'gif'].includes(metadata.format ?? ''))
        throw new Error('Not a raster image');
      image = await source
        .rotate()
        .resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer({ resolveWithObject: true });
    } catch {
      throw new AccountRequestError(400, '图片无法读取，请换一张图片。');
    }
    await ensureStudyNoteSchema(await authDatabase());
    return accountTransaction(request, { multipart: true }, async (tx, user) => {
      const owner = ownerIdForUser(user.id);
      const deleted = await tx.query(
        'SELECT id FROM poetry_notebooks WHERE owner_id=$1 AND id=$2 AND deleted_at IS NOT NULL',
        [owner, notebookId],
      );
      if (deleted.rows.length) throw new AccountRequestError(404, '这份札记已删除。');
      const quota = await tx.query<{ size: string }>(
        `SELECT coalesce(sum(octet_length(bytes)),0)::text size FROM poetry_notebook_images WHERE owner_id=$1`,
        [owner],
      );
      if (Number(quota.rows[0].size) + image.data.length > 100 * 1024 * 1024)
        throw new AccountRequestError(400, '札记图片空间已满（100MB）。');
      const id = randomUUID();
      await tx.query(
        'INSERT INTO poetry_notebook_images(owner_id,id,notebook_id,bytes,mime_type,width,height) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [owner, id, notebookId, image.data, 'image/webp', image.info.width, image.info.height],
      );
      return { image: { id, alt: '札记图片', width: image.info.width, height: image.info.height } };
    });
  });
}

export function readNotebookImage(request: Request, id: string) {
  return accountRoute(async () => {
    if (!z.string().uuid().safeParse(id).success)
      throw new AccountRequestError(404, '图片不存在。');
    await ensureStudyNoteSchema(await authDatabase());
    return accountTransaction(request, {}, async (tx, user) => {
      const result = await tx.query<{ bytes: Uint8Array; mime_type: string }>(
        `SELECT i.bytes,i.mime_type FROM poetry_notebook_images i
         LEFT JOIN poetry_notebooks n ON n.owner_id=i.owner_id AND n.id=i.notebook_id
         WHERE i.owner_id=$1 AND i.id=$2 AND n.deleted_at IS NULL`,
        [ownerIdForUser(user.id), id],
      );
      if (!result.rows[0]) throw new AccountRequestError(404, '图片不存在。');
      return new Response(new Uint8Array(result.rows[0].bytes), {
        headers: { 'content-type': result.rows[0].mime_type, 'x-content-type-options': 'nosniff' },
      });
    });
  });
}

export async function checkNotebookImages(
  tx: Queryable,
  owner: string,
  notebookId: string,
  doc: NotebookDocument,
) {
  const ids = notebookImageIds(doc);
  if (ids.length > 50) throw new AccountRequestError(400, '每份札记最多包含 50 张图片。');
  if (!ids.length) return;
  const result = await tx.query(
    'SELECT id FROM poetry_notebook_images WHERE owner_id=$1 AND notebook_id=$2 AND id=ANY($3::uuid[])',
    [owner, notebookId, ids],
  );
  if (result.rows.length !== ids.length)
    throw new AccountRequestError(400, '图片尚未上传成功或不属于当前札记，请重新插入。');
}
