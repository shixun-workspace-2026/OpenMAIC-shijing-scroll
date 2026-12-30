export interface CoverThumbnailEntry {
  readonly bytes: Buffer;
  readonly contentType: string;
}

const COVER_MAX_WIDTH = 640;
const COVER_WEBP_QUALITY = 78;
const COVER_CACHE_MAX_ENTRIES = 256;

const coverCache = new Map<string, CoverThumbnailEntry>();

export function getCachedCoverThumbnail(cacheKey: string): CoverThumbnailEntry | null {
  const hit = coverCache.get(cacheKey);
  if (!hit) return null;
  // Refresh LRU recency.
  coverCache.delete(cacheKey);
  coverCache.set(cacheKey, hit);
  return hit;
}

export function putCachedCoverThumbnail(cacheKey: string, entry: CoverThumbnailEntry): void {
  if (coverCache.has(cacheKey)) {
    coverCache.delete(cacheKey);
  }
  coverCache.set(cacheKey, entry);
  while (coverCache.size > COVER_CACHE_MAX_ENTRIES) {
    const oldestKey = coverCache.keys().next().value;
    if (oldestKey === undefined) break;
    coverCache.delete(oldestKey);
  }
}

export function clearCoverThumbnailCache(): void {
  coverCache.clear();
}

/**
 * Downscale and re-encode a cover image to a compact WebP thumbnail suitable
 * for personal-study cards (~300px wide, 2x retina -> 640px). Falls back to
 * original bytes cleanly if `sharp` cannot decode the input.
 */
export async function buildCoverThumbnail(
  inputBytes: Uint8Array,
  originalMime: string,
): Promise<CoverThumbnailEntry> {
  const source = Buffer.isBuffer(inputBytes)
    ? inputBytes
    : Buffer.from(inputBytes.buffer, inputBytes.byteOffset, inputBytes.byteLength);

  if (source.byteLength === 0 || originalMime === 'image/svg+xml' || originalMime === 'image/gif') {
    return { bytes: source, contentType: originalMime };
  }

  try {
    const sharpMod = await import('sharp');
    const sharpFn = sharpMod.default;
    const output = await sharpFn(source, { failOn: 'none' })
      .rotate()
      .resize({ width: COVER_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: COVER_WEBP_QUALITY, effort: 4 })
      .toBuffer();

    if (output.byteLength > 0 && output.byteLength < source.byteLength) {
      return { bytes: output, contentType: 'image/webp' };
    }
  } catch {
    // Gracefully serve original image bytes if sharp is unavailable or fails.
  }

  return { bytes: source, contentType: originalMime };
}
