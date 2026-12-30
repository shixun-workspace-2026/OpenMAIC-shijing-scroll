import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { assetPrincipalForOwner, createOwnerAssetStore } from '@/lib/persistence/owner-assets';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  buildCoverThumbnail,
  getCachedCoverThumbnail,
  putCachedCoverThumbnail,
} from '@/lib/server/cover-thumbnail';
import { withRequestOwner } from '@/lib/server/identity/with-owner';

export const runtime = 'nodejs';

const COVER_CACHE_CONTROL = 'private, max-age=604800, immutable';

function withOwnerHeaders(response: Response, headers: Headers): Response {
  for (const [name, value] of headers.entries()) response.headers.append(name, value);
  return response;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  const connectionString = process.env.DATABASE_URL;
  if (!isServerPersistenceConfigured() || !connectionString) {
    return new Response(null, { status: 404 });
  }

  const { assetId: rawAssetId } = await context.params;
  const assetId = rawAssetId?.trim();
  if (!assetId || assetId.length > 256) {
    return new Response(null, { status: 400 });
  }

  return withRequestOwner(request, async (principal, responseHeaders) => {
    try {
      const { pool, assetStore, withTransaction, assetStoreIn } =
        await getServerPersistenceProvider(connectionString);
      const ownerStore = createOwnerAssetStore(assetStore, {
        ownerId: principal.ownerId,
        queryable: pool,
        transactions: { withTransaction, storeIn: assetStoreIn },
      });
      const assetPrincipal = assetPrincipalForOwner(principal.ownerId);

      const identity = await ownerStore.identify(assetPrincipal, assetId);
      if (!identity) {
        return withOwnerHeaders(new Response(null, { status: 404 }), responseHeaders);
      }
      if (!identity.mime.startsWith('image/')) {
        return withOwnerHeaders(new Response(null, { status: 415 }), responseHeaders);
      }

      const etag = `"cover-v1-${assetId}-${identity.revision}"`;
      const baseHeaders: Record<string, string> = {
        etag,
        'cache-control': COVER_CACHE_CONTROL,
        vary: 'Cookie',
        'x-content-type-options': 'nosniff',
      };

      const ifNoneMatch = request.headers.get('if-none-match');
      if (ifNoneMatch && ifNoneMatch.includes(etag)) {
        return withOwnerHeaders(new Response(null, { status: 304, headers: baseHeaders }), responseHeaders);
      }

      const cacheKey = `${assetId}:${identity.revision}`;
      let thumbnail = getCachedCoverThumbnail(cacheKey);
      if (!thumbnail) {
        const resolved = await ownerStore.resolve(assetPrincipal, assetId);
        if (!resolved || !resolved.bytes?.byteLength) {
          return withOwnerHeaders(new Response(null, { status: 404 }), responseHeaders);
        }
        thumbnail = await buildCoverThumbnail(resolved.bytes, resolved.mime);
        putCachedCoverThumbnail(cacheKey, thumbnail);
      }

      return withOwnerHeaders(
        new Response(new Uint8Array(thumbnail.bytes), {
          status: 200,
          headers: {
            ...baseHeaders,
            'content-type': thumbnail.contentType,
            'content-length': String(thumbnail.bytes.byteLength),
          },
        }),
        responseHeaders,
      );
    } catch {
      return withOwnerHeaders(new Response(null, { status: 500 }), responseHeaders);
    }
  });
}
