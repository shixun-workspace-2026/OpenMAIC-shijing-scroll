import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { getSessionUserFromHeaders } from '@/lib/server/shijing-auth';
import { PHOTO_POLICY_VERSION, resolvePhotoProfile } from '@/lib/poetry/geo-photo-policy';
import { resolveGallery } from '@/lib/server/poetry-geo-photos';
import { downloadGeoPhoto } from '@/lib/server/poetry-geo-photo-review';

export const runtime = 'nodejs';
const querySchema = z.object({
  place: z.string().trim().min(1).max(80),
  modernName: z.string().trim().max(160).default(''),
  scenicQuery: z.string().trim().max(80).default(''),
});
export async function GET(request: NextRequest) {
  return withRequestOwner(request, async (_principal, headers) => {
    headers.set('cache-control', 'no-store');
    const params = request.nextUrl.searchParams;
    const parsed = querySchema.safeParse({
      place: params.get('place'),
      modernName: params.get('modernName') ?? '',
      scenicQuery: params.get('scenicQuery') ?? '',
    });
    if (!parsed.success)
      return NextResponse.json(
        { error: '地点参数无效。', photo: null, photos: [] },
        { status: 400, headers },
      );
    const profile = resolvePhotoProfile(
      parsed.data.place,
      parsed.data.modernName,
      parsed.data.scenicQuery,
    );
    const raw = params.get('raw') === '1';
    // Public GET requests only read curated/cached galleries; only signed-in admins trigger auto-review writes.
    const sessionUser = raw ? null : await getSessionUserFromHeaders(request.headers);
    const gallery = await resolveGallery(profile, {
      review: !raw && sessionUser?.role === 'admin',
    });
    if (raw) {
      const id = params.get('photoId');
      const chosen = id && gallery.photos.find((p) => p.id === id);
      if (!chosen) return new NextResponse(null, { status: 404, headers });
      try {
        const { bytes, contentType } = await downloadGeoPhoto(chosen);
        const hasVersion = Boolean(params.get('v')?.trim() && params.get('r')?.trim());
        headers.set(
          'cache-control',
          hasVersion
            ? 'public, max-age=604800, immutable'
            : 'public, max-age=86400, stale-while-revalidate=604800',
        );
        headers.set('content-type', contentType);
        headers.set('x-content-type-options', 'nosniff');
        return new NextResponse(new Uint8Array(bytes), { headers });
      } catch {
        return new NextResponse(null, { status: 502, headers });
      }
    }
    const photos = gallery.photos.map((p) => {
      const query = new URLSearchParams({
        ...parsed.data,
        raw: '1',
        photoId: p.id,
        v: PHOTO_POLICY_VERSION,
        r: String(gallery.revision),
      });
      return {
        id: p.id,
        url: `/api/poetry/geography/photo?${query}`,
        caption: p.caption,
        source: p.source,
        sourceLabel: `${p.review === 'human' ? '精选实景' : '实景摄影'} · ${p.source === 'upload' ? '管理员上传' : p.source === 'amap' ? '高德地图' : p.source === 'wikipedia' ? '维基百科' : p.source === 'news' ? '媒体摄影' : '百度百科'}`,
        pageUrl: p.pageUrl,
      };
    });
    return NextResponse.json(
      {
        photo: photos[0] ?? null,
        photos,
        status: photos.length ? 'ready' : 'pending',
        subject: profile.subject,
      },
      { headers },
    );
  });
}
