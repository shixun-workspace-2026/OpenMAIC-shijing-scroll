import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  WEI_PERIODS,
  WEI_YINGWU_ID,
  WEI_YINGWU_NAME,
  type PeriodWork,
} from '@/lib/poetry/poet-chronology';
import { readStoredPoetItinerary } from './poetry-itinerary-cache';
import { compositions } from './poetry-chronology-data';

const readiness = new WeakMap<object, Promise<void>>();
type Pool = Awaited<ReturnType<typeof getServerPersistenceProvider>>['pool'];

async function ensureChronology(pool: Pool) {
  // Keep editorial records independent of library reimports. An edition missing
  // from a local installation is excluded by the exact join below.
  await pool.query(`CREATE TABLE IF NOT EXISTS poetry_chronology (
    poet_id text NOT NULL, stop_id text NOT NULL, poem_id text NOT NULL,
    title text NOT NULL, start_year integer NOT NULL, end_year integer NOT NULL,
    place text NOT NULL, background text NOT NULL, source text NOT NULL,
    confidence text NOT NULL CHECK (confidence IN ('estimated','documented')),
    PRIMARY KEY (poet_id, poem_id), CHECK (start_year <= end_year)
  )`);
  await pool.query(
    `INSERT INTO poetry_chronology AS c
    (poet_id, stop_id, poem_id, title, start_year, end_year, place, background, source, confidence)
    SELECT "poetId", "stopId", "poemId", title, "startYear", "endYear", place, background, source, confidence
    FROM jsonb_to_recordset($1::jsonb) AS r(
      "poetId" text, "stopId" text, "poemId" text, title text,
      "startYear" int, "endYear" int, place text, background text, source text, confidence text)
    ON CONFLICT (poet_id, poem_id) DO UPDATE SET
      stop_id=excluded.stop_id, title=excluded.title, start_year=excluded.start_year,
      end_year=excluded.end_year, place=excluded.place, background=excluded.background,
      source=excluded.source, confidence=excluded.confidence
    WHERE c IS DISTINCT FROM excluded`,
    [JSON.stringify(compositions)],
  );
}

export async function readPoetChronology(id: string): Promise<PeriodWork[]> {
  const poet =
    id === WEI_YINGWU_ID || id === WEI_YINGWU_NAME
      ? {
          id: WEI_YINGWU_ID,
          name: WEI_YINGWU_NAME,
          dynasty: '\u5510',
          stopIds: WEI_PERIODS.map((period) => period.key),
        }
      : await (async () => {
          const itinerary = await readStoredPoetItinerary(id);
          return itinerary && { ...itinerary, stopIds: itinerary.stops.map((stop) => stop.id) };
        })();
  if (!poet) return [];
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  let ready = readiness.get(pool);
  if (!ready) {
    ready = ensureChronology(pool).catch(error=>{readiness.delete(pool);throw error;});
    readiness.set(pool,ready);
  }
  await ready;
  const result = await pool.query<PeriodWork>(
    `
    SELECT c.poet_id AS "poetId", c.stop_id AS "stopId", c.poem_id AS "poemId",
      c.title, c.start_year AS "startYear", c.end_year AS "endYear",
      c.place, c.background, c.confidence, c.source, p.paragraphs
    FROM poetry_chronology c JOIN poetry_library p ON p.id=c.poem_id
    WHERE c.poet_id=$1 AND p.author=$2 AND c.stop_id=ANY($3::text[])
      AND (p.dynasty=$4 OR (p.dynasty='宋' AND $4 IN ('北宋','南宋'))
        OR (p.dynasty='' AND p.title LIKE '唐诗三百首 · %' AND $4='唐'))
      AND jsonb_array_length(p.paragraphs)>0
    ORDER BY c.start_year, c.end_year, CASE right(c.title,2) WHEN '其一' THEN 1 WHEN '其二' THEN 2 WHEN '其三' THEN 3 ELSE 0 END, c.title, c.poem_id`,
    [poet.id, poet.name, poet.stopIds, poet.dynasty],
  );
  return result.rows;
}
