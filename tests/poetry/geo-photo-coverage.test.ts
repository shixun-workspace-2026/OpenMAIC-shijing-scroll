import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { POETRY_MOUNTAINS } from '@/components/poetry/china-scroll-map';
import { FEATURED_GEO_POEMS, POETRY_GEO_LANDMARKS } from '@/lib/poetry/geo-gazetteer';
import { lookupCuratedGeoPhotos } from '@/lib/poetry/geo-photo-catalog';
import { resolvePhotoProfile } from '@/lib/poetry/geo-photo-policy';

const places: Array<{ name: string; modernName: string; scenicQuery?: string }> = [
  ...POETRY_GEO_LANDMARKS.map((p) => ({ name: p.name, modernName: p.modernName })),
  ...POETRY_MOUNTAINS.map((p) => ({
    name: p.name,
    modernName: p.modernName,
    scenicQuery: p.scenicQuery,
  })),
  ...FEATURED_GEO_POEMS.flatMap((poem) =>
    poem.places.map((p) => ({
      name: p.ancientName,
      modernName: p.modernName,
      scenicQuery: p.scenicQuery,
    })),
  ),
];
describe('complete image coverage for every atlas entry', () => {
  it.each(places)('$name has an approved photograph bundled with the app', async (place) => {
    const profile = resolvePhotoProfile(
      place.name,
      place.modernName,
      place.scenicQuery ?? '',
    );
    const photos = lookupCuratedGeoPhotos(profile.key);
    expect(photos?.length ?? 0, `${place.name}: missing ${profile.key}`).toBeGreaterThan(0);
    for (const photo of photos) {
      expect(photo.review).toBe('human');
      expect(photo.caption.length).toBeGreaterThan(3);
      expect(photo.pageUrl).toMatch(/^https:\/\//);
      const id = createHash('sha256').update(photo.imageUrl).digest('hex');
      const file = join(process.cwd(), 'public/poetry/geography', `${id}.jpg`);
      expect(existsSync(file), `${place.name}: missing local photograph`).toBe(true);
      const metadata = await sharp(file).metadata();
      expect(metadata.format).toBe('jpeg');
      expect(metadata.width).toBeGreaterThanOrEqual(480);
      expect(metadata.height).toBeGreaterThanOrEqual(260);
    }
  });
});
