import { z } from 'zod';
import { DEFAULT_RENDERABLE_TYPES } from '@openmaic/storage';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  assetPrincipalForOwner,
  LEGACY_SHARED_ASSET_PRINCIPAL,
} from '@/lib/persistence/owner-assets';
import type {
  AdminRun,
  AdminUserDetail,
  AdminUserList,
  AdminWork,
  AdminWorkPreview,
  PageResult,
} from '@/lib/shijing-account-types';
import { accountRoute, accountTransaction, AccountRequestError } from './shijing-account-route';
import {
  hashPassword,
  ownerIdForUser,
  toShijingUser,
  type Queryable,
  type UserRow,
} from './shijing-auth';

const pagingSchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const updateSchema = z
  .object({
    displayName: z.string().trim().min(1, '请输入昵称').max(32, '昵称最多 32 个字符').optional(),
    status: z.enum(['active', 'disabled']).optional(),
  })
  .strict()
  .refine(
    (value) => value.displayName !== undefined || value.status !== undefined,
    '请选择要修改的内容',
  );
const passwordSchema = z
  .object({ password: z.string().min(6, '密码至少需要 6 位').max(72, '密码最多 72 位') })
  .strict();
type Row = Record<string, unknown>;
const count = (rows: Row[]) => Number(rows[0]?.count ?? 0);
const iso = (value: unknown) => new Date(value as string | number | Date).toISOString();

function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new AccountRequestError(400, result.error.issues[0]?.message ?? '输入格式无效。');
  return result.data;
}
function paging(params: URLSearchParams, pageKey = 'page') {
  const value = parsed(pagingSchema, {
    page: params.get(pageKey) ?? undefined,
    pageSize: params.get('pageSize') ?? undefined,
  });
  return { ...value, offset: (value.page - 1) * value.pageSize };
}
async function targetUser(tx: Queryable, id: string) {
  const result = await tx.query<UserRow>('SELECT * FROM shijing_users WHERE id = $1', [id]);
  if (!result.rows[0]) throw new AccountRequestError(404, '用户不存在。');
  return toShijingUser(result.rows[0]);
}

async function listUsers(tx: Queryable, params: URLSearchParams): Promise<AdminUserList> {
  const { page, pageSize, offset } = paging(params);
  const query = parsed(z.string().trim().max(100), params.get('q') ?? '');
  const status = parsed(z.enum(['', 'active', 'disabled']), params.get('status') ?? '');
  // strpos implements literal substring search: % and _ are ordinary characters.
  const where = `($1 = '' OR strpos(lower(u.username), lower($1)) > 0 OR strpos(lower(u.display_name), lower($1)) > 0)
    AND ($2 = '' OR u.status = $2)`;
  const totals = await tx.query(
    `SELECT count(*)::int AS count FROM shijing_users u WHERE ${where}`,
    [query, status],
  );
  const stats = await tx.query(`SELECT count(*)::int AS total,
    count(*) FILTER (WHERE status = 'active')::int AS active,
    count(*) FILTER (WHERE status = 'disabled')::int AS disabled FROM shijing_users`);
  const users = await tx.query<UserRow>(
    `SELECT u.*,
    (SELECT count(*)::int FROM stage_meta m WHERE m.owner_id = 'user:' || u.id AND m.deleted_at IS NULL) AS course_count
    FROM shijing_users u WHERE ${where} ORDER BY u.created_at DESC, u.id LIMIT $3 OFFSET $4`,
    [query, status, pageSize, offset],
  );
  return {
    users: users.rows.map((row) => ({
      ...toShijingUser(row),
      courseCount: Number(row.course_count),
    })),
    total: count(totals.rows),
    page,
    pageSize,
    stats: {
      total: Number(stats.rows[0]?.total ?? 0),
      active: Number(stats.rows[0]?.active ?? 0),
      disabled: Number(stats.rows[0]?.disabled ?? 0),
    },
  };
}

const workSelect = `SELECT s.id, s.name, s.description, s.created_at, s.updated_at,
  m.is_public, m.generation_complete,
  (SELECT count(*)::int FROM document_scenes c WHERE c.stage_id = s.id) AS scene_count
  FROM document_stages s JOIN stage_meta m ON m.stage_id = s.id`;
function toWork(row: Row): AdminWork {
  return {
    id: String(row.id),
    name: String(row.name),
    description: row.description == null ? null : String(row.description),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    sceneCount: Number(row.scene_count),
    isPublic: row.is_public === true,
    generationComplete: row.generation_complete === true,
  };
}

async function userDetail(
  tx: Queryable,
  id: string,
  params: URLSearchParams,
): Promise<AdminUserDetail> {
  const user = await targetUser(tx, id);
  const worksPage = paging(params, 'worksPage');
  const runsPage = paging(params, 'runsPage');
  const owner = ownerIdForUser(id);
  const worksCount = await tx.query(
    'SELECT count(*)::int AS count FROM stage_meta WHERE owner_id = $1 AND deleted_at IS NULL',
    [owner],
  );
  const works = await tx.query(
    `${workSelect} WHERE m.owner_id = $1 AND m.deleted_at IS NULL
    ORDER BY s.updated_at DESC, s.id LIMIT $2 OFFSET $3`,
    [owner, worksPage.pageSize, worksPage.offset],
  );
  const runs: PageResult<AdminRun> = {
    items: [],
    total: 0,
    page: runsPage.page,
    pageSize: runsPage.pageSize,
  };
  // Runs are provisioned lazily by the generation engine, not by account creation.
  const available = await tx.query("SELECT to_regclass('generation_runs') AS relation");
  if (available.rows[0]?.relation) {
    const owners = `WITH RECURSIVE owners(id) AS (
      SELECT $1::text UNION SELECT m.from_owner_id FROM owner_merges m JOIN owners o ON m.to_owner_id = o.id
    )`;
    const runCount = await tx.query(
      `${owners} SELECT count(*)::int AS count FROM generation_runs WHERE owner_id IN (SELECT id FROM owners)`,
      [owner],
    );
    const records = await tx.query(
      `${owners} SELECT id, input, state, stage_id, scenes_total, scenes_completed, created_at, updated_at
      FROM generation_runs WHERE owner_id IN (SELECT id FROM owners)
      ORDER BY created_at DESC, id LIMIT $2 OFFSET $3`,
      [owner, runsPage.pageSize, runsPage.offset],
    );
    runs.total = count(runCount.rows);
    runs.items = records.rows.map((row) => {
      const input = object(row.input);
      const poetry = object(input.poetry);
      return {
        id: String(row.id),
        title: String(poetry.title || input.requirement || '诗境课堂').slice(0, 160),
        state: String(row.state),
        stageId: row.stage_id == null ? null : String(row.stage_id),
        scenesTotal: Number(row.scenes_total),
        scenesCompleted: Number(row.scenes_completed),
        createdAt: iso(row.created_at),
        updatedAt: iso(row.updated_at),
      };
    });
  }
  return {
    user,
    works: {
      items: works.rows.map(toWork),
      total: count(worksCount.rows),
      page: worksPage.page,
      pageSize: worksPage.pageSize,
    },
    runs,
  };
}

function object(value: unknown): Row {
  if (typeof value === 'string') {
    try {
      return object(JSON.parse(value));
    } catch {
      return {};
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {};
}
function text(value: unknown): string {
  return typeof value === 'string'
    ? value
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .trim()
    : '';
}
function previewScene(value: unknown): AdminWorkPreview['scenes'][number] {
  const scene = object(value);
  const content = object(scene.content);
  const canvas = object(content.canvas);
  const title = text(scene.title) || '未命名课件';
  const texts: string[] = [];
  const slideTexts: string[] = [];
  const speeches: NonNullable<AdminWorkPreview['scenes'][number]['speeches']> = [];
  const media: AdminWorkPreview['scenes'][number]['media'] = [];
  const addText = (value: unknown, isSlideText = false) => {
    const clean = text(value);
    if (!clean) return;
    if (!texts.includes(clean)) texts.push(clean);
    if (isSlideText && clean !== title && !slideTexts.includes(clean)) {
      slideTexts.push(clean);
    }
  };
  for (const raw of Array.isArray(canvas.elements) ? canvas.elements : []) {
    const element = object(raw);
    if (element.type === 'text') addText(element.content, true);
    if (element.type === 'image' || element.type === 'video' || element.type === 'audio') {
      const ref = element.src || element.mediaRef;
      if (typeof ref === 'string' && ref) media.push({ kind: element.type, ref });
    }
  }
  for (const raw of Array.isArray(scene.actions) ? scene.actions : []) {
    const action = object(raw);
    if (action.type === 'speech') {
      const clean = text(action.text);
      addText(clean, false);
      const audioRef =
        typeof action.audioId === 'string' && action.audioId.trim() ? action.audioId : undefined;
      if (audioRef) media.push({ kind: 'audio', ref: audioRef });
      if (clean || audioRef) {
        speeches.push({ text: clean, ...(audioRef ? { audioRef } : {}) });
      }
    }
  }
  for (const raw of Array.isArray(content.questions) ? content.questions : [])
    addText(object(raw).question, true);
  return {
    id: String(scene.id ?? ''),
    title,
    type: String(scene.type ?? ''),
    texts,
    slideTexts,
    speeches,
    media,
  };
}
async function workPreview(
  tx: Queryable,
  userId: string,
  stageId: string,
): Promise<AdminWorkPreview> {
  await targetUser(tx, userId);
  const result = await tx.query(
    `${workSelect} WHERE m.owner_id = $1 AND s.id = $2 AND m.deleted_at IS NULL`,
    [ownerIdForUser(userId), stageId],
  );
  if (!result.rows[0]) throw new AccountRequestError(404, '作品不存在或不属于该用户。');
  const scenes = await tx.query(
    'SELECT data FROM document_scenes WHERE stage_id = $1 ORDER BY scene_order, id',
    [stageId],
  );
  return { work: toWork(result.rows[0]), scenes: scenes.rows.map((row) => previewScene(row.data)) };
}

async function previewMedia(tx: Queryable, request: Request, userId: string, stageId: string) {
  const reference = parsed(
    z.string().min(1).max(2048),
    new URL(request.url).searchParams.get('ref'),
  );
  const preview = await workPreview(tx, userId, stageId);
  if (!preview.scenes.some((scene) => scene.media.some((media) => media.ref === reference))) {
    throw new AccountRequestError(404, '媒体未被该作品引用。');
  }
  const provider = await getServerPersistenceProvider(process.env.DATABASE_URL!.trim());
  const store = provider.assetStoreIn(tx);
  const asset =
    (await store.resolve(assetPrincipalForOwner(ownerIdForUser(userId)), reference)) ??
    (await store.resolve({ key: LEGACY_SHARED_ASSET_PRINCIPAL }, reference));
  if (!asset) throw new AccountRequestError(404, '媒体尚未生成或已不可用。');
  if (!DEFAULT_RENDERABLE_TYPES.includes(asset.mime))
    throw new AccountRequestError(415, '此媒体格式暂不支持预览。');
  const length = asset.bytes.byteLength;
  const headers = new Headers({
    'content-type': asset.mime,
    'accept-ranges': 'bytes',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
  });
  let start = 0;
  let end = length - 1;
  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) {
      headers.set('content-range', `bytes */${length}`);
      return new Response(null, { status: 416, headers });
    }
    if (!match[1]) start = Math.max(0, length - Number(match[2]));
    else {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    }
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start > end ||
      start < 0 ||
      start >= length
    ) {
      headers.set('content-range', `bytes */${length}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set('content-range', `bytes ${start}-${end}/${length}`);
  }
  const bytes = Uint8Array.from(asset.bytes.subarray(start, end + 1));
  headers.set('content-length', String(bytes.byteLength));
  return new Response(bytes.buffer, { status: range ? 206 : 200, headers });
}

export async function manageShijingUsers(request: Request): Promise<Response> {
  return accountRoute(async () => {
    const url = new URL(request.url);
    const parts = url.pathname
      .replace(/^\/api\/admin\/users\/?/, '')
      .split('/')
      .filter(Boolean)
      .map(decodeURIComponent);
    if (parts.some((part) => part.length > 200 || part.includes('\0')))
      throw new AccountRequestError(400, '用户或作品编号无效。');
    const [id, action, stageId] = parts;
    return accountTransaction(request, { admin: true, targetId: id }, async (tx) => {
      if (request.method === 'GET') {
        if (!id) return listUsers(tx, url.searchParams);
        if (parts.length === 1) return userDetail(tx, id, url.searchParams);
        if (parts.length === 3 && action === 'works') return workPreview(tx, id, stageId!);
        if (parts.length === 4 && action === 'works' && parts[3] === 'media')
          return previewMedia(tx, request, id, stageId!);
      } else if (id) {
        const target = await targetUser(tx, id);
        const body: unknown = await request.json().catch(() => null);
        if (request.method === 'PATCH' && parts.length === 1) {
          const change = parsed(updateSchema, body);
          if (target.role === 'admin' && change.status !== undefined)
            throw new AccountRequestError(409, '管理员账号状态受保护。');
          try {
            await tx.query(
              `UPDATE shijing_users SET display_name = COALESCE($2, display_name), status = COALESCE($3, status) WHERE id = $1`,
              [id, change.displayName ?? null, change.status ?? null],
            );
          } catch (err) {
            if ((err as { code?: string })?.code === '23505') {
              throw new AccountRequestError(409, '该昵称已被其他诗友使用。');
            }
            throw err;
          }
          if (change.status === 'disabled')
            await tx.query('DELETE FROM shijing_sessions WHERE user_id = $1', [id]);
          return { user: await targetUser(tx, id) };
        }
        if (
          request.method === 'POST' &&
          parts.length === 2 &&
          (action === 'reset-password' || action === 'revoke-sessions')
        ) {
          if (target.role === 'admin')
            throw new AccountRequestError(409, '管理员请通过个人修改密码入口维护账号。');
          if (action === 'reset-password') {
            const change = parsed(passwordSchema, body);
            await tx.query('UPDATE shijing_users SET password_hash = $2 WHERE id = $1', [
              id,
              hashPassword(change.password),
            ]);
          } else parsed(z.object({}).strict(), body);
          await tx.query('DELETE FROM shijing_sessions WHERE user_id = $1', [id]);
          return { ok: true };
        }
      }
      throw new AccountRequestError(404, '接口不存在。');
    });
  });
}
