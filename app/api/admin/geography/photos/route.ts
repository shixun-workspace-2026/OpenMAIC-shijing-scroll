import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { resolvePhotoProfile } from '@/lib/poetry/geo-photo-policy';
import {
  curatedPhotos,
  ensureGallerySchema,
  galleryPhotos,
  readGalleryState,
  refreshPhotoCandidates,
  saveGallerySelection,
} from '@/lib/server/poetry-geo-photos';
import { createUploadedGeoPhoto, downloadGeoPhoto } from '@/lib/server/poetry-geo-photo-review';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { findCustomLandmarkByName } from '@/lib/server/custom-landmarks';

export const runtime = 'nodejs';
const placeSchema = z.object({
  place: z.string().trim().min(1).max(80),
  modernName: z.string().trim().max(160).default(''),
});
const writeSchema = placeSchema
  .extend({
    revision: z.number().int().min(0),
    mode: z.enum(['manual', 'automatic']),
    selectedIds: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(200),
    blockedIds: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(200),
  })
  .strict();
const uploadSchema = placeSchema.extend({
  revision: z.coerce.number().int().min(0),
});
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export async function GET(request: NextRequest) {
  return accountRoute(async () => {
    // Authenticate before looking up candidates or issuing a remote request.
    await accountTransaction(request, { admin: true }, async () => true);
    const parsed = placeSchema.safeParse({
      place: request.nextUrl.searchParams.get('place'),
      modernName: request.nextUrl.searchParams.get('modernName') ?? '',
    });
    if (!parsed.success) throw new AccountRequestError(400, '地点参数无效。');
    const baseProfile = resolvePhotoProfile(parsed.data.place, parsed.data.modernName);
    let customSubject = '';
    if (process.env.DATABASE_URL?.trim()) {
      try {
        const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL);
        const custom = await findCustomLandmarkByName(pool, parsed.data.place);
        if (custom?.photoSubject) customSubject = custom.photoSubject;
      } catch {
        // Optional lookup; fall back cleanly to default photo profile.
      }
    }
    const profile = customSubject ? { ...baseProfile, subject: customSubject } : baseProfile;
    await ensureGallerySchema();
    let state = await readGalleryState(profile);
    if (request.nextUrl.searchParams.get('search') === '1') {
      // The one-hour cache also prevents repeated administrator clicks burning quota.
      if (
        request.nextUrl.searchParams.get('force') === '1' ||
        state.candidatesAt <= Date.now() - 3_600_000
      )
        await refreshPhotoCandidates(profile);
      state = await readGalleryState(profile);
    }
    const catalog = curatedPhotos(profile);
    const candidates = [
      ...new Map(
        [...catalog, ...state.candidates, ...state.reviewed, ...(state.selected ?? [])].map((p) => [
          p.id,
          p,
        ]),
      ).values(),
    ];
    const raw = request.nextUrl.searchParams.get('photoId');
    if (raw) {
      const photo = candidates.find((p) => p.id === raw);
      if (!photo) throw new AccountRequestError(404, '图片不存在。');
      try {
        const { bytes, contentType } = await downloadGeoPhoto(photo);
        return new Response(new Uint8Array(bytes), {
          headers: {
            'content-type': contentType,
            'x-content-type-options': 'nosniff',
            'cache-control': 'private, max-age=3600',
          },
        });
      } catch {
        throw new AccountRequestError(502, '图片暂不可用。');
      }
    }
    return {
      profile,
      revision: state.revision,
      mode: state.selected === null ? 'automatic' : 'manual',
      blockedIds: state.blocked,
      selectedIds: galleryPhotos(state, catalog).map((p) => p.id),
      candidates: candidates.map((p) => ({
        id: p.id,
        caption: p.caption,
        source: p.source,
        pageUrl: p.pageUrl,
        url: `/api/admin/geography/photos?${new URLSearchParams({ ...parsed.data, photoId: p.id })}`,
      })),
    };
  });
}
export async function PUT(request: NextRequest) {
  return accountRoute(async () => {
    // Next's local server can normalize request.url to localhost even when the
    // browser used 127.0.0.1. The HTTP Host is the browser-visible authority;
    // match that authority, never trust forwarded-host supplied by the client.
    const url = new URL(request.url);
    const host = request.headers.get('host');
    if (host) {
      if (!/^[a-zA-Z0-9.\-:[\]]+$/.test(host)) throw new AccountRequestError(400, '请求地址无效。');
      url.host = host;
    }
    const canonicalRequest = new Request(url, request);
    return accountTransaction(canonicalRequest, { admin: true }, async (tx) => {
      let body: unknown;
      try {
        body = await canonicalRequest.json();
      } catch {
        throw new AccountRequestError(400, '提交格式无效。');
      }
      const parsed = writeSchema.safeParse(body);
      if (!parsed.success) throw new AccountRequestError(400, '图库参数无效，请重新加载。');
      const baseProfile = resolvePhotoProfile(parsed.data.place, parsed.data.modernName);
    let customSubject = '';
    if (process.env.DATABASE_URL?.trim()) {
      try {
        const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL);
        const custom = await findCustomLandmarkByName(pool, parsed.data.place);
        if (custom?.photoSubject) customSubject = custom.photoSubject;
      } catch {
        // Optional lookup; fall back cleanly to default photo profile.
      }
    }
    const profile = customSubject ? { ...baseProfile, subject: customSubject } : baseProfile;
      await ensureGallerySchema(tx);
      return saveGallerySelection(tx, profile, parsed.data);
    });
  });
}

export async function POST(request: NextRequest) {
  return accountRoute(async () => {
    const url = new URL(request.url);
    const host = request.headers.get('host');
    if (host) {
      if (!/^[a-zA-Z0-9.\-:[\]]+$/.test(host)) throw new AccountRequestError(400, '请求地址无效。');
      url.host = host;
    }
    const uploadRequest = new Request(url, request);
    const result = await accountTransaction(
      uploadRequest,
      { admin: true, multipart: true },
      async (tx) => {
        let form: FormData;
        try {
          form = await uploadRequest.formData();
        } catch {
          throw new AccountRequestError(400, '上传表单无法读取。');
        }
        const parsed = uploadSchema.safeParse({
          place: form.get('place'),
          modernName: form.get('modernName') ?? '',
          revision: form.get('revision'),
        });
        if (!parsed.success) throw new AccountRequestError(400, '地点或图库版本无效，请重新加载。');
        const file = form.get('file');
        if (!(file instanceof File)) throw new AccountRequestError(400, '请选择一张图片。');
        if (file.size === 0 || file.size > MAX_UPLOAD_BYTES)
          throw new AccountRequestError(413, '图片大小需在 1 字节到 8 MB 之间。');
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
          throw new AccountRequestError(415, '仅支持 JPG、PNG 或 WebP 图片。');

        let bytes: Buffer;
        try {
          const decoded = sharp(Buffer.from(await file.arrayBuffer()), {
            limitInputPixels: 40_000_000,
            animated: false,
          });
          const metadata = await decoded.metadata();
          if (!metadata.width || !metadata.height || metadata.width < 200 || metadata.height < 200)
            throw new Error('图片尺寸过小。');
          bytes = await decoded
            .rotate()
            .resize({ width: 1600, height: 1200, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 88 })
            .toBuffer();
        } catch (error) {
          if (error instanceof AccountRequestError) throw error;
          throw new AccountRequestError(400, '文件无法解码为有效图片。');
        }

        const baseProfile = resolvePhotoProfile(parsed.data.place, parsed.data.modernName);
    let customSubject = '';
    if (process.env.DATABASE_URL?.trim()) {
      try {
        const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL);
        const custom = await findCustomLandmarkByName(pool, parsed.data.place);
        if (custom?.photoSubject) customSubject = custom.photoSubject;
      } catch {
        // Optional lookup; fall back cleanly to default photo profile.
      }
    }
    const profile = customSubject ? { ...baseProfile, subject: customSubject } : baseProfile;
        await ensureGallerySchema(tx);
        await tx.query(
          'INSERT INTO poetry_geo_galleries (place_key) VALUES ($1) ON CONFLICT DO NOTHING',
          [profile.key],
        );
        await tx.query('SELECT place_key FROM poetry_geo_galleries WHERE place_key=$1 FOR UPDATE', [
          profile.key,
        ]);
        const state = await readGalleryState(profile, tx);
        if (state.revision !== parsed.data.revision)
          throw new AccountRequestError(409, '图库已更新，请重新加载后再上传。');

        const caption =
          file.name
            .replace(/[\\/\0-\x1f]/g, '')
            .trim()
            .slice(0, 120) || profile.name;
        const upload = createUploadedGeoPhoto({ bytes, caption });
        await tx.query(
          'INSERT INTO poetry_geo_photo_uploads (upload_id, bytes, mime_type) VALUES ($1, $2, $3)',
          [upload.uploadId, bytes, 'image/jpeg'],
        );
        const candidates = [
          ...new Map(
            [...state.candidates, upload.photo].map((photo) => [photo.id, photo]),
          ).values(),
        ];
        await tx.query(
          `UPDATE poetry_geo_galleries SET candidates_json=$2::jsonb, candidates_at=NOW(),
           revision=revision+1, updated_at=NOW() WHERE place_key=$1`,
          [profile.key, JSON.stringify(candidates)],
        );
        return {
          revision: state.revision + 1,
          uploadId: upload.uploadId,
          photo: {
            ...upload.photo,
            url: `/api/admin/geography/photos?${new URLSearchParams({
              place: parsed.data.place,
              modernName: parsed.data.modernName,
              photoId: upload.photo.id,
            })}`,
          },
        };
      },
    );
    return Response.json(result, { status: 201 });
  });
}
