import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { readPoetryMapCache, writePoetryMapCache } from '@/lib/server/poetry-map-cache';

describe('shared poetry geography cache compatibility', () => {
  it.each(['canonical', 'legacy'] as const)('preserves %s rows and supports both services', async layout => {
    const db = new PGlite();
    const pool = db as unknown as Parameters<typeof readPoetryMapCache>[0];
    try {
      if (layout === 'legacy') {
        await db.exec(`CREATE TABLE poetry_geography_cache (
          query_key TEXT PRIMARY KEY, query_text TEXT NOT NULL, result_json JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
        await db.query('INSERT INTO poetry_geography_cache(query_key,query_text,result_json) VALUES ($1,$2,$3::jsonb)',
          ['old-itinerary', '旧行迹', JSON.stringify({ stops: ['old'] })]);
      } else {
        await writePoetryMapCache(pool, 'old-itinerary', '旧行迹', { stops: ['old'] });
      }
      expect(await readPoetryMapCache(pool, 'old-itinerary')).toEqual({ stops: ['old'] });
      await Promise.all([
        writePoetryMapCache(pool, 'poem', '诗歌', { places: ['city'] }),
        writePoetryMapCache(pool, 'itinerary', '诗人', { stops: ['city'] }),
      ]);
      await writePoetryMapCache(pool, 'itinerary', '诗人', { stops: ['updated'] });
      expect(await readPoetryMapCache(pool, 'poem')).toEqual({ places: ['city'] });
      expect(await readPoetryMapCache(pool, 'itinerary')).toEqual({ stops: ['updated'] });
      expect(await readPoetryMapCache(pool, 'old-itinerary')).toEqual({ stops: ['old'] });
      if (layout === 'legacy') {
        const { rows } = await db.query<{ result_json: unknown }>(
          "SELECT result_json FROM poetry_geography_cache WHERE query_key='itinerary'");
        expect(rows[0].result_json).toEqual({ stops: ['updated'] });
      }
    } finally { await db.close(); }
  });
});
