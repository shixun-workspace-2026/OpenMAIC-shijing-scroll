import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { changeAssetRoots } from '@openmaic/storage/asset/pg';
import type { Queryable } from '@openmaic/storage/document/pg';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  cleanupDeletedPublicationsIn,
  ensurePublicationSchema,
  PUBLICATION_ROOT_KIND,
  publicationPrincipal,
  publicationRootId,
} from '@/lib/persistence/poetry-publications';
import type {
  OwnedPublication,
  PublicationPage,
  PublicationSummary,
  PublicPublication,
} from '@/lib/poetry/publication-types';
import { authDatabase, ensureAuthSchema, type ShijingUser } from './shijing-auth';
import { accountRoute, accountTransaction, AccountRequestError } from './shijing-account-route';
import {
  buildCoverThumbnail,
  getCachedCoverThumbnail,
  putCachedCoverThumbnail,
} from './cover-thumbnail';
import { copyPublicationAssets, projectPublicScenes } from './poetry-publication-snapshot';
import { publicationMediaResponse } from './publication-media';
import { publicationFilmSnapshot } from './poetry-publication-film';
import { extractCoverFromPublicPayload } from './stage-cover';
import { ensureStageFirstFrame } from './stage-first-frame';
import { extractVideoFirstFrame } from './video-first-frame';
import type { AppDocumentOutline } from '@/lib/document-store/persistence-types';

type Row = Record<string, unknown>;
const publishSchema = z
  .object({
    title: z.string().trim().min(1, '请输入作品标题').max(80, '标题最多 80 字'),
    description: z.string().trim().max(300, '简介最多 300 字').default(''),
    coverRef: z.string().max(2048).nullable().optional(),
  })
  .strict();
const pageSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(12),
  q: z.string().trim().max(100).default(''),
  author: z.string().trim().max(80).default(''),
});
const live = `p.status='published' AND u.status='active' AND m.deleted_at IS NULL AND m.owner_id=p.owner_id`;
const joins =
  "FROM shijing_publications p JOIN shijing_users u ON p.owner_id = 'user:' || u.id JOIN stage_meta m ON m.stage_id=p.stage_id JOIN document_stages s ON s.id=m.stage_id";
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw new AccountRequestError(400, parsed.error.issues[0]?.message ?? '输入无效。');
  return parsed.data;
}
const iso = (value: unknown) => new Date(value as string | Date).toISOString();
const payload = (row: Row) =>
  typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
function summary(row: Row): PublicationSummary {
  const explicitCover = row.cover_ref ? String(row.cover_ref) : null;
  const fallbackCover = explicitCover
    ? null
    : extractCoverFromPublicPayload(
        row.payload,
        Array.isArray(row.asset_ids) ? (row.asset_ids as string[]) : undefined,
      );
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description),
    authorName: String(row.author_name),
    coverRef: explicitCover ?? fallbackCover,
    revision: Number(row.revision),
    sceneCount: Number(row.scene_count),
    publishedAt: iso(row.published_at),
    updatedAt: iso(row.updated_at),
  };
}
function owned(row: Row): OwnedPublication {
  return {
    ...summary(row),
    stageId: String(row.stage_id),
    ownerId: String(row.owner_id),
    status: row.status as OwnedPublication['status'],
    coverSource: row.cover_source ? String(row.cover_source) : null,
  };
}
async function provider() {
  const db = await authDatabase();
  await ensureAuthSchema(db);
  const persistence = await getServerPersistenceProvider(process.env.DATABASE_URL!.trim());
  await ensurePublicationSchema(persistence);
  return persistence;
}
function segments(request: Request, prefix: string) {
  const path = new URL(request.url).pathname.slice(prefix.length).split('/').filter(Boolean);
  try {
    return path.map((segment) => {
      const value = decodeURIComponent(segment);
      if (value.length > 200 || value.includes('\0')) throw new Error();
      return value;
    });
  } catch {
    throw new AccountRequestError(400, '作品编号无效。');
  }
}
async function stage(tx: Queryable, id: string, ownerId?: string) {
  const result = await tx.query(
    `SELECT s.id,s.name,s.description,s.data,m.owner_id,m.generation_complete,m.deleted_at
    FROM stage_meta m JOIN document_stages s ON s.id=m.stage_id WHERE m.stage_id=$1 FOR UPDATE OF m`,
    [id],
  );
  const row = result.rows[0];
  if (!row || row.deleted_at !== null || (ownerId && row.owner_id !== ownerId))
    throw new AccountRequestError(404, '作品不存在。');
  return row;
}
async function currentPublication(tx: Queryable, stageId: string) {
  const rows = await tx.query('SELECT * FROM shijing_publications WHERE stage_id=$1 FOR UPDATE', [
    stageId,
  ]);
  return rows.rows[0];
}
async function sourceScenes(tx: Queryable, id: string) {
  await tx.query('SELECT id FROM document_stages WHERE id=$1 FOR SHARE', [id]);
  const scenes = await tx.query(
    'SELECT data FROM document_scenes WHERE stage_id=$1 ORDER BY scene_order,id FOR SHARE',
    [id],
  );
  return projectPublicScenes(
    scenes.rows.map((row) => (typeof row.data === 'string' ? JSON.parse(row.data) : row.data)),
  );
}
async function clearPublished(tx: Queryable, row: Row, status: 'withdrawn' | 'removed') {
  await changeAssetRoots(tx, {
    remove: [
      {
        rootKind: PUBLICATION_ROOT_KIND,
        rootId: publicationRootId(String(row.id), Number(row.revision)),
        assetIds: row.asset_ids as string[],
      },
    ],
    principals: [publicationPrincipal(String(row.id))],
  });
  await tx.query(
    "UPDATE shijing_publications SET status=$2,payload='{}',asset_ids='{}',cover_ref=NULL,updated_at=now() WHERE id=$1",
    [row.id, status],
  );
  await tx.query('UPDATE stage_meta SET is_public=false,published_at=NULL WHERE stage_id=$1', [
    row.stage_id,
  ]);
}
async function publish(tx: Queryable, stageId: string, user: ShijingUser, input: unknown) {
  const data = parse(publishSchema, input);
  const source = await stage(tx, stageId, `user:${user.id}`);
  if (source.generation_complete !== true)
    throw new AccountRequestError(409, '请等待作品生成完成后再发布。');
  const previous = await currentPublication(tx, stageId);
  if (previous?.status === 'removed')
    throw new AccountRequestError(409, '该作品已由管理员下架，请联系管理员。');
  const scenes = await sourceScenes(tx, stageId);
  if (!scenes.length) throw new AccountRequestError(409, '作品尚无课件，请完成创作后再发布。');
  const images = scenes.flatMap((scene) =>
    scene.media.filter((item) => item.kind === 'image').map((item) => item.ref),
  );
  if (data.coverRef && !images.includes(data.coverRef))
    throw new AccountRequestError(400, '请从当前作品的图片中选择封面。');
  const id = previous ? String(previous.id) : `pub_${randomBytes(12).toString('hex')}`;
  const revision = Number(previous?.revision ?? 0) + 1;
  const outlineRows = await tx.query<{ data: AppDocumentOutline | string }>(
    'SELECT data FROM document_outlines WHERE stage_id=$1 FOR SHARE',
    [stageId],
  );
  const rawOutline = outlineRows.rows[0]?.data;
  const outline =
    typeof rawOutline === 'string' ? (JSON.parse(rawOutline) as AppDocumentOutline) : rawOutline;
  const film = await publicationFilmSnapshot(
    tx,
    {
      id: stageId,
      name: String(source.name),
      description: String(source.description ?? ''),
    },
    scenes,
    outline,
  );
  const copied = await copyPublicationAssets(tx, id, `user:${user.id}`, scenes);
  const filmManifest = film
    ? {
        ...film,
        stageId: id,
        shots: film.shots.map((shot, index) => ({
          ...shot,
          id: `pub:${id}:${index}`,
          videoRef: copied.replacements.get(shot.videoRef) ?? shot.videoRef,
          ...(shot.posterRef
            ? { posterRef: copied.replacements.get(shot.posterRef) ?? shot.posterRef }
            : {}),
        })),
      }
    : null;
  const defaultCoverSource =
    film?.shots.find((shot) => shot.posterRef && images.includes(shot.posterRef))?.posterRef ??
    images[0] ??
    null;
  const coverSource = data.coverRef ?? defaultCoverSource;
  const coverRef = coverSource ? (copied.replacements.get(coverSource) ?? coverSource) : null;
  await changeAssetRoots(tx, {
    add: [
      {
        rootKind: PUBLICATION_ROOT_KIND,
        rootId: publicationRootId(id, revision),
        assetIds: copied.assetIds,
      },
    ],
    remove: previous
      ? [
          {
            rootKind: PUBLICATION_ROOT_KIND,
            rootId: publicationRootId(id, Number(previous.revision)),
            assetIds: previous.asset_ids as string[],
          },
        ]
      : [],
    principals: [publicationPrincipal(id)],
  });
  const result = await tx.query(
    `INSERT INTO shijing_publications(id,stage_id,owner_id,status,title,description,author_name,cover_ref,cover_source,revision,scene_count,payload,asset_ids)
    VALUES($1,$2,$3,'published',$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT(stage_id) DO UPDATE SET status='published',title=EXCLUDED.title,description=EXCLUDED.description,
      author_name=EXCLUDED.author_name,cover_ref=EXCLUDED.cover_ref,cover_source=EXCLUDED.cover_source,revision=EXCLUDED.revision,
      scene_count=EXCLUDED.scene_count,payload=EXCLUDED.payload,asset_ids=EXCLUDED.asset_ids,published_at=now(),updated_at=now()
    RETURNING *`,
    [
      id,
      stageId,
      `user:${user.id}`,
      data.title,
      data.description,
      user.displayName,
      coverRef,
      coverSource,
      revision,
      copied.scenes.length,
      JSON.stringify({ scenes: copied.scenes, filmManifest }),
      copied.assetIds,
    ],
  );
  await tx.query('UPDATE stage_meta SET is_public=true,published_at=$2 WHERE stage_id=$1', [
    stageId,
    Date.now(),
  ]);
  return { publication: owned(result.rows[0]!) };
}

const pendingPublicationCovers = new Map<string, Promise<string | null>>();

function firstVideoRefInPayload(rawPayload: unknown): string | null {
  const saved = (
    typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload
  ) as { scenes?: Array<{ media?: Array<{ kind?: string; ref?: string }> }> } | null;
  for (const scene of saved?.scenes ?? []) {
    for (const item of scene.media ?? []) {
      if (item.kind === 'video' && typeof item.ref === 'string' && item.ref.startsWith('ast_')) {
        return item.ref;
      }
    }
  }
  return null;
}

/**
 * Self-heal already-published video works whose snapshot predates first-frame cover
 * extraction (e.g. cover_ref IS NULL and scenes only contain video/audio).
 * Prefers reusing an already-extracted first-frame JPEG blob matching the video's
 * content_hash so even servers without FFmpeg get the exact same cover as /mine.
 */
async function ensurePublicationFirstFrameCover(
  persistence: Awaited<ReturnType<typeof getServerPersistenceProvider>>,
  row: Row,
): Promise<string | null> {
  const pubId = String(row.id);
  const revision = Number(row.revision);
  const dedupeKey = `${pubId}:${revision}`;
  const inflight = pendingPublicationCovers.get(dedupeKey);
  if (inflight) return inflight;

  const task = (async (): Promise<string | null> => {
    try {
      const videoRef = firstVideoRefInPayload(row.payload);
      if (!videoRef) return null;
      const principal = publicationPrincipal(pubId);
      const videoEntry = await persistence.pool.query<{ id: string; content_hash: string }>(
        "SELECT id, content_hash FROM asset_entries WHERE id=$1 AND principal=$2 AND mime LIKE 'video/%'",
        [videoRef, principal],
      );
      const video = videoEntry.rows[0];
      if (!video) return null;

      // 1. Reuse an already-extracted first-frame JPEG blob for this exact video hash if available
      let coverHash: string | null = null;
      let coverBytes: Uint8Array | null = null;
      const existingPoster = await persistence.pool.query<{ content_hash: string }>(
        `SELECT e.content_hash
         FROM asset_entries e
         JOIN asset_blobs b ON b.content_hash = e.content_hash
         WHERE e.mime = 'image/jpeg' AND e.meta->>'firstFrameOf' = $1
         LIMIT 1`,
        [video.content_hash],
      );
      if (existingPoster.rows[0]?.content_hash) {
        coverHash = existingPoster.rows[0].content_hash;
      } else {
        // 2. Fallback: extract first frame directly from the publication's video bytes
        const resolved = await persistence.assetStore.resolve({ key: principal }, video.id);
        if (!resolved?.bytes?.byteLength) return null;
        coverBytes = await extractVideoFirstFrame(resolved.bytes);
        coverHash = `sha256-${createHash('sha256').update(coverBytes).digest('hex')}`;
      }
      if (!coverHash) return null;

      return await persistence.withTransaction(async (tx) => {
        const current = await tx.query<{
          cover_ref: string | null;
          revision: number;
          asset_ids: string[];
        }>('SELECT cover_ref, revision, asset_ids FROM shijing_publications WHERE id=$1 FOR UPDATE', [
          pubId,
        ]);
        const cur = current.rows[0];
        if (!cur || Number(cur.revision) !== revision) return cur?.cover_ref ?? null;
        if (cur.cover_ref) return cur.cover_ref;

        if (coverBytes) {
          await tx.query(
            `INSERT INTO asset_blobs (content_hash, byte_size, bytes, unreferenced_at)
             VALUES ($1, $2, $3, NULL)
             ON CONFLICT (content_hash) DO UPDATE SET unreferenced_at = NULL`,
            [coverHash, coverBytes.byteLength, Buffer.from(coverBytes)],
          );
        } else {
          await tx.query(
            'UPDATE asset_blobs SET unreferenced_at = NULL WHERE content_hash = $1',
            [coverHash],
          );
        }

        const newCoverId = `ast_${randomBytes(16).toString('hex')}`;
        await tx.query(
          `INSERT INTO asset_entries(id, principal, content_hash, mime, meta, revision, created_at, expires_at)
           VALUES($1, $2, $3, 'image/jpeg', $4::jsonb, 1, $5, now() + interval '1 day')`,
          [
            newCoverId,
            principal,
            coverHash,
            JSON.stringify({ kind: 'poster', firstFrameOf: video.content_hash }),
            Date.now(),
          ],
        );

        const nextAssetIds = Array.from(new Set([...(cur.asset_ids ?? []), newCoverId]));
        await changeAssetRoots(tx, {
          add: [
            {
              rootKind: PUBLICATION_ROOT_KIND,
              rootId: publicationRootId(pubId, revision),
              assetIds: nextAssetIds,
            },
          ],
          principals: [principal],
        });

        await tx.query(
          'UPDATE shijing_publications SET cover_ref = $2, asset_ids = $3 WHERE id = $1',
          [pubId, newCoverId, nextAssetIds],
        );
        return newCoverId;
      });
    } catch {
      return null;
    }
  })().finally(() => {
    pendingPublicationCovers.delete(dedupeKey);
  });

  pendingPublicationCovers.set(dedupeKey, task);
  return task;
}

export async function handlePublicationRequest(request: Request) {
  return accountRoute(async () => {
    await provider();
    const [stageId, ...extra] = segments(request, '/api/poetry/publications');
    if (extra.length) throw new AccountRequestError(404, '接口不存在。');
    // Ensure video first-frame poster is materialized before listing cover candidates or publishing.
    if (stageId && (request.method === 'GET' || request.method === 'POST')) {
      await ensureStageFirstFrame(stageId).catch(() => null);
    }
    return accountTransaction(request, {}, async (tx, user) => {
      if (!stageId && request.method === 'GET') {
        const result = await tx.query(
          `SELECT p.* FROM shijing_publications p JOIN stage_meta m ON m.stage_id=p.stage_id
        WHERE p.owner_id=$1 AND m.owner_id=p.owner_id AND m.deleted_at IS NULL ORDER BY p.updated_at DESC`,
          [`user:${user.id}`],
        );
        return { items: result.rows.map(owned) };
      }
      if (!stageId) throw new AccountRequestError(404, '接口不存在。');
      if (request.method === 'POST')
        return publish(tx, stageId, user, await request.json().catch(() => null));
      const source = await stage(tx, stageId, `user:${user.id}`);
      const previous = await currentPublication(tx, stageId);
      if (request.method === 'GET') {
        const scenes = await sourceScenes(tx, stageId);
        const images = [
          ...new Set(
            scenes.flatMap((scene) =>
              scene.media.filter((item) => item.kind === 'image').map((item) => item.ref),
            ),
          ),
        ];
        return {
          publication: previous ? owned(previous) : null,
          name: String(source.name),
          description: String(source.description ?? ''),
          generationComplete: source.generation_complete === true,
          images: images.map((ref, index) => ({ ref, label: `作品画面 ${index + 1}` })),
        };
      }
      if (request.method === 'DELETE') {
        if (previous?.status === 'removed')
          throw new AccountRequestError(409, '该作品已由管理员下架。');
        if (previous) await clearPublished(tx, previous, 'withdrawn');
        return { ok: true };
      }
      throw new AccountRequestError(405, '不支持此操作。');
    });
  });
}

function page(request: Request) {
  const params = new URL(request.url).searchParams;
  return parse(pageSchema, {
    page: params.get('page') ?? undefined,
    pageSize: params.get('pageSize') ?? undefined,
    q: params.get('q') ?? '',
    author: params.get('author') ?? '',
  });
}
async function queryPlazaPage(
  persistence: Awaited<ReturnType<typeof provider>>,
  input: { readonly q: string; readonly author: string; readonly page: number; readonly pageSize: number },
): Promise<PublicationPage<PublicationSummary>> {
  const { q, author, page: current, pageSize } = input;
  const listData = await persistence.withTransaction(async (tx) => {
    const where = `${live} AND ($1='' OR strpos(lower(p.title),lower($1))>0 OR strpos(lower(p.description),lower($1))>0 OR strpos(lower(p.author_name),lower($1))>0) AND ($2='' OR p.author_name=$2)`;
    const [total, result, authorRows] = await Promise.all([
      tx.query(`SELECT count(*)::int AS count ${joins} WHERE ${where}`, [q, author]),
      tx.query(
        `SELECT p.* ${joins} WHERE ${where} ORDER BY p.published_at DESC,p.id LIMIT $3 OFFSET $4`,
        [q, author, pageSize, (current - 1) * pageSize],
      ),
      tx.query(
        `SELECT p.author_name AS name, count(*)::int AS count, max(p.published_at) AS latest ${joins} WHERE ${live} GROUP BY p.author_name ORDER BY count DESC, latest DESC, p.author_name ASC LIMIT 30`,
      ),
    ]);
    return {
      rows: result.rows,
      total: Number(total.rows[0]?.count ?? 0),
      page: current,
      pageSize,
      authors: authorRows.rows.map((row) => ({
        name: String(row.name),
        count: Number(row.count),
      })),
    };
  });
  const items = listData.rows.map((row) => {
    const base = summary(row);
    if (!base.coverRef) {
      // Repair missing legacy publication covers in the background so the plaza list never blocks on FFmpeg.
      void ensurePublicationFirstFrameCover(persistence, row);
    }
    return base;
  });
  return {
    items,
    total: listData.total,
    page: listData.page,
    pageSize: listData.pageSize,
    authors: listData.authors,
  };
}

/**
 * Server-side loader for `/plaza` SSR first paint. Returns `null` cleanly when
 * the database is not configured or temporarily unavailable so the client can
 * fall back without crashing SSR.
 */
export async function loadInitialPlazaPage(input?: {
  readonly q?: string;
  readonly author?: string;
  readonly page?: number;
  readonly pageSize?: number;
}): Promise<PublicationPage<PublicationSummary> | null> {
  if (!process.env.DATABASE_URL?.trim()) return null;
  try {
    const persistence = await provider();
    const parsed = pageSchema.parse({
      q: input?.q ?? '',
      author: input?.author ?? '',
      page: input?.page ?? 1,
      pageSize: input?.pageSize ?? 12,
    });
    return await queryPlazaPage(persistence, parsed);
  } catch {
    return null;
  }
}

export async function handlePlazaRequest(request: Request) {
  return accountRoute(async () => {
    const persistence = await provider();
    const [id, action, ...extra] = segments(request, '/api/poetry/plaza');
    if (request.method !== 'GET' || extra.length)
      throw new AccountRequestError(404, '作品不存在。');
    // Retryable post-delete cleanup also covers out-of-band deletion and folder removal.
    await persistence.withTransaction((tx) => cleanupDeletedPublicationsIn(tx));
    if (!id) {
      return queryPlazaPage(persistence, page(request));
    }
    return persistence.withTransaction(async (tx) => {
      const result = await tx.query(
        `SELECT p.* ${joins} WHERE p.id=$1 AND ${live} FOR SHARE OF p`,
        [id],
      );
      const row = result.rows[0];
      if (!row) throw new AccountRequestError(404, '作品已撤回、下架或暂不可用。');
      if (!action) {
        const saved = payload(row) as Pick<PublicPublication, 'scenes' | 'filmManifest'>;
        const filmManifest =
          saved.filmManifest === undefined
            ? await publicationFilmSnapshot(
                tx,
                { id: String(row.id), name: String(row.title) },
                saved.scenes,
              )
            : saved.filmManifest;
        return { ...summary(row), scenes: saved.scenes, filmManifest } as PublicPublication;
      }
      if (action !== 'media') throw new AccountRequestError(404, '媒体不存在。');
      const url = new URL(request.url);
      const ref = parse(z.string().min(1).max(2048), url.searchParams.get('ref'));
      if (!(row.asset_ids as string[]).includes(ref))
        throw new AccountRequestError(404, '媒体不存在。');
      const revisionTag = url.searchParams.get('v')?.trim();
      const cacheable = Boolean(revisionTag && revisionTag === String(row.revision));
      const wantThumb = url.searchParams.get('thumb') === '1';

      if (wantThumb) {
        const cacheKey = `plaza:${id}:${ref}:v${String(row.revision)}`;
        const cached = getCachedCoverThumbnail(cacheKey);
        if (cached) {
          return publicationMediaResponse(
            { mime: cached.contentType, bytes: cached.bytes, revision: Number(row.revision) || 1 },
            request,
            { cacheable },
          );
        }
        const resolved = await persistence
          .assetStoreIn(tx)
          .resolve({ key: publicationPrincipal(id) }, ref);
        if (!resolved) throw new AccountRequestError(404, '媒体暂不可用。');
        if (resolved.mime.startsWith('image/')) {
          const thumb = await buildCoverThumbnail(resolved.bytes, resolved.mime);
          putCachedCoverThumbnail(cacheKey, thumb);
          return publicationMediaResponse(
            { mime: thumb.contentType, bytes: thumb.bytes, revision: resolved.revision },
            request,
            { cacheable },
          );
        }
        return publicationMediaResponse(resolved, request, { cacheable });
      }

      const bytes = await persistence
        .assetStoreIn(tx)
        .resolve({ key: publicationPrincipal(id) }, ref);
      if (!bytes) throw new AccountRequestError(404, '媒体暂不可用。');
      return publicationMediaResponse(bytes, request, { cacheable });
    });
  });
}

export async function handleAdminPublicationRequest(request: Request) {
  return accountRoute(async () => {
    await provider();
    const [id, ...extra] = segments(request, '/api/admin/publications');
    if (extra.length) throw new AccountRequestError(404, '作品不存在。');
    return accountTransaction(request, { admin: true }, async (tx) => {
      if (!id && request.method === 'GET') {
        const { page: current, pageSize, q } = page(request),
          params = new URL(request.url).searchParams;
        const ownerId = parse(z.string().max(200), params.get('ownerId') ?? '');
        const status = parse(
          z.enum(['', 'published', 'withdrawn', 'removed']),
          params.get('status') ?? '',
        );
        const where = `($1='' OR p.owner_id=$1) AND ($2='' OR p.status=$2)
        AND ($3='' OR strpos(lower(p.title),lower($3))>0 OR strpos(lower(p.author_name),lower($3))>0)`;
        const total = await tx.query(
          `SELECT count(*)::int AS count FROM shijing_publications p WHERE ${where}`,
          [ownerId, status, q],
        );
        const result = await tx.query(
          `SELECT p.* FROM shijing_publications p WHERE ${where} ORDER BY p.updated_at DESC,p.id LIMIT $4 OFFSET $5`,
          [ownerId, status, q, pageSize, (current - 1) * pageSize],
        );
        return {
          items: result.rows.map(owned),
          total: Number(total.rows[0]?.count ?? 0),
          page: current,
          pageSize,
        };
      }
      if (id && request.method === 'POST') {
        const { action } = parse(
          z.object({ action: z.enum(['remove', 'restore']) }).strict(),
          await request.json().catch(() => null),
        );
        const probe = await tx.query('SELECT stage_id FROM shijing_publications WHERE id=$1', [id]);
        if (!probe.rows[0]) throw new AccountRequestError(404, '作品不存在。');
        // Same stage -> publication order as author publication and deletion paths.
        await tx.query('SELECT stage_id FROM stage_meta WHERE stage_id=$1 FOR UPDATE', [
          probe.rows[0].stage_id,
        ]);
        const locked = await tx.query('SELECT * FROM shijing_publications WHERE id=$1 FOR UPDATE', [
          id,
        ]);
        const row = locked.rows[0];
        if (!row) throw new AccountRequestError(404, '作品不存在。');
        if (action === 'remove') await clearPublished(tx, row, 'removed');
        else if (row.status === 'removed') await clearPublished(tx, row, 'withdrawn');
        return { ok: true };
      }
      throw new AccountRequestError(404, '接口不存在。');
    });
  });
}
