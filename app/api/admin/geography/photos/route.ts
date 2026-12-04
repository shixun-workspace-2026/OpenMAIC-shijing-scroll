import { NextRequest } from 'next/server';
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
import { downloadGeoPhoto } from '@/lib/server/poetry-geo-photo-review';

export const runtime = 'nodejs';
const placeSchema = z.object({
  place: z.string().trim().min(1).max(80),
  modernName: z.string().trim().max(160).default(''),
});
const writeSchema = placeSchema
  .extend({
    revision: z.number().int().min(0),
    mode: z.enum(['manual', 'automatic']),
    selectedIds: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(4),
    blockedIds: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(200),
  })
  .strict();

export async function GET(request: NextRequest) {
  return accountRoute(async () => {
    // Authenticate before looking up candidates or issuing a remote request.
    await accountTransaction(request, { admin: true }, async () => true);
    const parsed = placeSchema.safeParse({
      place: request.nextUrl.searchParams.get('place'),
      modernName: request.nextUrl.searchParams.get('modernName') ?? '',
    });
    if (!parsed.success) throw new AccountRequestError(400, '地点参数无效。');
    const profile = resolvePhotoProfile(parsed.data.place, parsed.data.modernName);
    await ensureGallerySchema();
    let state = await readGalleryState(profile);
    if (request.nextUrl.searchParams.get('search') === '1') {
      // The one-hour cache also prevents repeated administrator clicks burning quota.
      if (state.candidatesAt <= Date.now() - 3_600_000) await refreshPhotoCandidates(profile);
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
          headers: { 'content-type': contentType, 'x-content-type-options': 'nosniff' },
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
      const profile = resolvePhotoProfile(parsed.data.place, parsed.data.modernName);
      await ensureGallerySchema(tx);
      return saveGallerySelection(tx, profile, parsed.data);
    });
  });
}
