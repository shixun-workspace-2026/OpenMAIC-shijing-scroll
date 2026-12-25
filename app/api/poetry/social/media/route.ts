import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { ensureSocialSchema, isChatId, saveSocialMedia } from '@/lib/server/poetry-social';

export const runtime = 'nodejs';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VOICE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_VOICE_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/aac',
]);

export async function POST(request: Request) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  const limited = consumeApiRateLimit(request, {
    bucket: 'social-media-upload',
    max: 30,
    windowMs: 60_000,
    message: '上传过于频繁，请稍后再试。',
  });
  if (limited) return limited;

  return accountRoute(async () => {
    await ensureSocialSchema();
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new AccountRequestError(400, '未收到有效的媒体上传表单。');
    }

    const kindRaw = String(formData.get('kind') ?? '').trim();
    if (kindRaw !== 'image' && kindRaw !== 'voice') {
      throw new AccountRequestError(400, '不支持的媒体类型。');
    }
    const targetRaw = String(formData.get('target') ?? '').trim();
    const targetId = targetRaw ? targetRaw : null;
    if (targetId && !isChatId(targetId)) {
      throw new AccountRequestError(400, '会话目标无效。');
    }

    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) {
      throw new AccountRequestError(400, '请选择要发送的文件。');
    }

    if (kindRaw === 'image') {
      if (file.size > MAX_IMAGE_BYTES) {
        throw new AccountRequestError(400, '单张图片不能超过 5MB。');
      }
      const baseMime = (file.type || '').split(';')[0]!.trim().toLowerCase();
      if (baseMime && !ALLOWED_IMAGE_MIMES.has(baseMime)) {
        throw new AccountRequestError(400, '仅支持 JPG、PNG、WebP 或 GIF 图片。');
      }
      let outBuffer: Buffer;
      let width = 0;
      let height = 0;
      try {
        const raw = Buffer.from(await file.arrayBuffer());
        const processed = sharp(raw, { failOn: 'error', limitInputPixels: 36_000_000 })
          .rotate()
          .resize(1440, 1440, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82 });
        const { data, info } = await processed.toBuffer({ resolveWithObject: true });
        outBuffer = data;
        width = info.width;
        height = info.height;
      } catch {
        throw new AccountRequestError(400, '图片解析失败，请换一张图片重试。');
      }

      const saved = await accountTransaction(
        request,
        { targetId: targetId ?? undefined, multipart: true },
        (tx, user) =>
          saveSocialMedia(tx, {
            senderId: user.id,
            targetId,
            kind: 'image',
            mimeType: 'image/webp',
            bytes: outBuffer,
            width,
            height,
          }),
      );
      return NextResponse.json(saved, { status: 201, headers: { 'cache-control': 'no-store' } });
    }

    // Voice note upload
    if (file.size > MAX_VOICE_BYTES) {
      throw new AccountRequestError(400, '语音条过大，请控制在 60 秒以内。');
    }
    const baseMime = (file.type || 'audio/webm').split(';')[0]!.trim().toLowerCase();
    if (!ALLOWED_VOICE_MIMES.has(baseMime)) {
      throw new AccountRequestError(400, '暂不支持该浏览器录制的语音格式。');
    }
    const durationMs = Math.min(
      60_000,
      Math.max(500, Math.round(Number(formData.get('durationMs') ?? 2000) || 2000)),
    );
    const bytes = Buffer.from(await file.arrayBuffer());
    const saved = await accountTransaction(
      request,
      { targetId: targetId ?? undefined, multipart: true },
      (tx, user) =>
        saveSocialMedia(tx, {
          senderId: user.id,
          targetId,
          kind: 'voice',
          mimeType: baseMime,
          bytes,
          durationMs,
        }),
    );
    return NextResponse.json(saved, { status: 201, headers: { 'cache-control': 'no-store' } });
  });
}
