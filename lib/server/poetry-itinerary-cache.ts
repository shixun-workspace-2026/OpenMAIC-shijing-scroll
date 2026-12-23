import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { createLogger } from '@/lib/logger';
import { findPoetItinerary, normalizeStoredItinerary, type PoetItinerary } from '@/lib/poetry/poet-itineraries';
import { sameBiographyDynasty } from '@/lib/poetry/biography-geography';
import { normalizePoetryQuery } from '@/lib/poetry/normalize-query';
import { readPoetryMapCache, writePoetryMapCache } from './poetry-map-cache';

const log = createLogger('PoetItineraryCache');
const matches = (value: PoetItinerary, name: string, dynasty: string) =>
  typeof value.name === 'string' && typeof value.dynasty === 'string' &&
  normalizePoetryQuery(value.name) === normalizePoetryQuery(name) &&
  (!dynasty || sameBiographyDynasty(value.dynasty, dynasty)) && Array.isArray(value.stops) && value.stops.length > 0;

export const poetItineraryCacheKey = (name: string, dynasty = '') =>
  `poet-itinerary:v2:${normalizePoetryQuery(name)}:${dynasty.trim()}`;

/** A shared, cache-only provider: biography reads never trigger model generation. */
export async function readStoredPoetItinerary(name: string, dynasty = ''): Promise<PoetItinerary | null> {
  name = name.startsWith('dyn-') ? name.slice(4) : name;
  const curated = findPoetItinerary(name);
  if (curated && (!dynasty || sameBiographyDynasty(curated.dynasty, dynasty))) return curated;
  if (!process.env.DATABASE_URL?.trim()) return null;
  try {
    const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL);
    const keys = [...new Set([
      poetItineraryCacheKey(name, dynasty), poetItineraryCacheKey(name),
      `poet-itinerary:v1:${normalizePoetryQuery(name)}`,
    ])];
    for (const key of keys) {
      const value = await readPoetryMapCache<PoetItinerary>(pool, key);
      if (value && matches(value, name, dynasty)) return normalizeStoredItinerary(value);
    }
  } catch (error) {
    log.warn('Failed to read itinerary cache:', error instanceof Error ? error.message : String(error));
  }
  return null;
}

export async function writeStoredPoetItinerary(value: PoetItinerary): Promise<void> {
  if (!process.env.DATABASE_URL?.trim()) return;
  try {
    const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL);
    // The name-only entry serves existing map links; dynasty-qualified reads still validate identity.
    await writePoetryMapCache(pool, poetItineraryCacheKey(value.name), value.name, value);
    if (value.dynasty) await writePoetryMapCache(pool, poetItineraryCacheKey(value.name, value.dynasty), value.name, value);
  } catch (error) {
    log.warn('Failed to write itinerary cache:', error instanceof Error ? error.message : String(error));
  }
}
