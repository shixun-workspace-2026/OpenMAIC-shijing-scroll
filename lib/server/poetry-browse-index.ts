import type { Pool } from 'pg';
import type { LibraryPoemSummary } from '@/lib/poetry/library-types';
import { CANONICAL_POEM_ORDER_SQL, RENOWNED_AUTHOR_ORDER_SQL } from './poetry-ranking';

/**
 * Compact pre-sorted browse index (`poetry_browse_order`) over the 800k+ `poetry_library`
 * table so browsing and paginating `/poems` (page 1, 4, 100, or filtered by collection,
 * dynasty, genre, or author) executes as an indexed 12-row PK lookup (~2–10 ms) instead
 * of a 1 GB full-table sequential scan + 806k sort (~13,000 ms per page).
 *
 * The browse order is 100% identical to the canonical masterpiece + renowned poet order
 * in `searchPoetryLibrary`.
 */

const BROWSE_COUNT_TTL_MS = 30 * 60_000;
const NEGATIVE_READY_TTL_MS = 5_000;

interface BrowseIndexGlobalState {
  countCache: Map<string, { expires: number; count: number }>;
  ready: boolean | null;
  negativeExpiresAt: number;
  buildInflight: Promise<boolean> | null;
}

const globalForBrowseIndex = globalThis as typeof globalThis & {
  __shijingPoetryBrowseIndexState?: BrowseIndexGlobalState;
};

function getState(): BrowseIndexGlobalState {
  if (!globalForBrowseIndex.__shijingPoetryBrowseIndexState) {
    globalForBrowseIndex.__shijingPoetryBrowseIndexState = {
      countCache: new Map(),
      ready: null,
      negativeExpiresAt: 0,
      buildInflight: null,
    };
  }
  return globalForBrowseIndex.__shijingPoetryBrowseIndexState;
}

export function invalidatePoetryBrowseCaches(): void {
  const s = getState();
  s.countCache.clear();
  s.ready = null;
  s.negativeExpiresAt = 0;
}

export const POETRY_BROWSE_ORDER_DDL = `
  CREATE TABLE IF NOT EXISTS poetry_browse_order (
    browse_pos INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    collection TEXT NOT NULL,
    dynasty TEXT NOT NULL,
    genre TEXT NOT NULL,
    normalized_author TEXT NOT NULL
  )
`;

export async function isPoetryBrowseOrderReady(pool: Pool): Promise<boolean> {
  const s = getState();
  if (s.ready === true) return true;
  if (s.ready === false && Date.now() < s.negativeExpiresAt) return false;
  try {
    const check = await pool.query<{ exists: boolean }>(
      "SELECT to_regclass('public.poetry_browse_order') IS NOT NULL AS exists",
    );
    if (!check.rows[0]?.exists) {
      s.ready = false;
      s.negativeExpiresAt = Date.now() + NEGATIVE_READY_TTL_MS;
      return false;
    }
    const sample = await pool.query<{ browse_pos: number }>(
      'SELECT browse_pos FROM poetry_browse_order LIMIT 1',
    );
    const hasRows = sample.rows.length > 0;
    s.ready = hasRows;
    s.negativeExpiresAt = hasRows ? 0 : Date.now() + NEGATIVE_READY_TTL_MS;
    return hasRows;
  } catch {
    s.ready = false;
    s.negativeExpiresAt = Date.now() + NEGATIVE_READY_TTL_MS;
    return false;
  }
}

/**
 * Build (or rebuild) `poetry_browse_order` atomically in PostgreSQL using the exact
 * canonical masterpiece + renowned poet ranking from `poetry-ranking.ts`.
 */
export async function rebuildPoetryBrowseOrder(pool: Pool): Promise<number> {
  const s = getState();
  if (s.buildInflight) {
    await s.buildInflight;
    const c = await pool.query<{ max_pos: number }>(
      'SELECT coalesce(max(browse_pos), 0)::integer AS max_pos FROM poetry_browse_order',
    );
    return c.rows[0]?.max_pos ?? 0;
  }

  let rowCount = 0;
  s.buildInflight = (async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DROP TABLE IF EXISTS poetry_browse_order_next');
      await client.query(`
        CREATE TABLE poetry_browse_order_next (
          browse_pos INTEGER PRIMARY KEY,
          id TEXT NOT NULL UNIQUE,
          collection TEXT NOT NULL,
          dynasty TEXT NOT NULL,
          genre TEXT NOT NULL,
          normalized_author TEXT NOT NULL
        )
      `);
      await client.query(`
        INSERT INTO poetry_browse_order_next (browse_pos, id, collection, dynasty, genre, normalized_author)
        SELECT
          row_number() OVER (
            ORDER BY
              ${CANONICAL_POEM_ORDER_SQL},
              CASE WHEN strpos(title, '□') > 0 OR strpos(author, '□') > 0 THEN 1 ELSE 0 END,
              ${RENOWNED_AUTHOR_ORDER_SQL},
              CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END,
              CASE WHEN char_length(normalized_title) >= 2 THEN 0 ELSE 1 END,
              length(title), title, author, id
          )::integer AS browse_pos,
          id,
          collection,
          dynasty,
          genre,
          normalized_author
        FROM poetry_library
        WHERE normalized_title <> ''
          AND char_length(coalesce(paragraphs->>0, '')) >= 4
      `);
      await client.query(
        'CREATE INDEX poetry_browse_order_next_col_pos_idx ON poetry_browse_order_next (collection, browse_pos)',
      );
      await client.query(
        'CREATE INDEX poetry_browse_order_next_dyn_pos_idx ON poetry_browse_order_next (dynasty, browse_pos)',
      );
      await client.query(
        'CREATE INDEX poetry_browse_order_next_gen_pos_idx ON poetry_browse_order_next (genre, browse_pos)',
      );
      await client.query(
        'CREATE INDEX poetry_browse_order_next_aut_pos_idx ON poetry_browse_order_next (normalized_author, browse_pos)',
      );
      await client.query('DROP TABLE IF EXISTS poetry_browse_order');
      await client.query('ALTER TABLE poetry_browse_order_next RENAME TO poetry_browse_order');
      await client.query('COMMIT');
      await client.query('ANALYZE poetry_browse_order');

      const countRes = await client.query<{ max_pos: number }>(
        'SELECT coalesce(max(browse_pos), 0)::integer AS max_pos FROM poetry_browse_order',
      );
      rowCount = countRes.rows[0]?.max_pos ?? 0;
      s.ready = rowCount > 0;
      s.negativeExpiresAt = 0;
      s.countCache.clear();
      return s.ready;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  })().finally(() => {
    s.buildInflight = null;
  });

  await s.buildInflight;
  return rowCount;
}

export interface BrowsePageParams {
  readonly collection: string;
  readonly dynasty: string;
  readonly genre: string;
  readonly normalizedAuthor: string;
  readonly page: number;
  readonly pageSize: number;
  readonly catalog: boolean;
}

/**
 * Execute an indexed browse query when there are no free-text search terms.
 * Returns `null` if `poetry_browse_order` has not been built yet so callers can
 * fall back cleanly to the original SQL (e.g. in mocked unit tests).
 */
export async function queryPoetryBrowsePage(
  pool: Pool,
  params: BrowsePageParams,
): Promise<{ poems: LibraryPoemSummary[]; total: number } | null> {
  const ready = await isPoetryBrowseOrderReady(pool);
  if (!ready) return null;

  const { collection, dynasty, genre, normalizedAuthor, page, pageSize, catalog } = params;
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [];
  const values: Array<string | number> = [];
  if (collection) {
    values.push(collection);
    conditions.push(`collection = $${values.length}`);
  }
  if (dynasty) {
    values.push(dynasty);
    conditions.push(`dynasty = $${values.length}`);
  }
  if (genre) {
    values.push(genre);
    conditions.push(`genre = $${values.length}`);
  }
  if (normalizedAuthor) {
    values.push(normalizedAuthor);
    conditions.push(`normalized_author = $${values.length}`);
  }

  const s = getState();
  const countKey = JSON.stringify([collection, dynasty, genre, normalizedAuthor]);
  const cachedCount = s.countCache.get(countKey);
  const hasFreshCount = cachedCount && cachedCount.expires > Date.now();

  let pageRows: Array<LibraryPoemSummary & { sourcePath?: string | null }>;
  let total: number;

  if (conditions.length === 0) {
    // Fastest possible path: pure PK integer range lookup (browse_pos > offset AND browse_pos <= offset + pageSize)
    const [rowsRes, totalRes] = await Promise.all([
      pool.query<LibraryPoemSummary & { sourcePath?: string | null }>(
        `SELECT p.id, p.title, p.author, p.dynasty, p.genre, p.collection,
                ${catalog ? 'p.source_path AS "sourcePath",' : ''}
                left(coalesce(p.paragraphs->>0,'') || coalesce(p.paragraphs->>1,''), 180) AS preview
         FROM poetry_browse_order b
         JOIN poetry_library p ON p.id = b.id
         WHERE b.browse_pos > $1 AND b.browse_pos <= $2
         ORDER BY b.browse_pos`,
        [offset, offset + pageSize],
      ),
      hasFreshCount
        ? Promise.resolve(null)
        : pool.query<{ total: number }>(
            'SELECT coalesce(max(browse_pos), 0)::integer AS total FROM poetry_browse_order',
          ),
    ]);
    pageRows = rowsRes.rows;
    total = hasFreshCount ? cachedCount.count : (totalRes?.rows[0]?.total ?? 0);
  } else {
    // Composite index-only scan on (collection|dynasty|genre|normalized_author, browse_pos)
    const whereSql = conditions.join(' AND ');
    const limitIdx = values.length + 1;
    const offsetIdx = values.length + 2;
    const [rowsRes, totalRes] = await Promise.all([
      pool.query<LibraryPoemSummary & { sourcePath?: string | null }>(
        `WITH page_ids AS (
           SELECT browse_pos, id
           FROM poetry_browse_order
           WHERE ${whereSql}
           ORDER BY browse_pos
           LIMIT $${limitIdx} OFFSET $${offsetIdx}
         )
         SELECT p.id, p.title, p.author, p.dynasty, p.genre, p.collection,
                ${catalog ? 'p.source_path AS "sourcePath",' : ''}
                left(coalesce(p.paragraphs->>0,'') || coalesce(p.paragraphs->>1,''), 180) AS preview
         FROM page_ids b
         JOIN poetry_library p ON p.id = b.id
         ORDER BY b.browse_pos`,
        [...values, pageSize, offset],
      ),
      hasFreshCount
        ? Promise.resolve(null)
        : pool.query<{ total: number }>(
            `SELECT count(*)::integer AS total FROM poetry_browse_order WHERE ${whereSql}`,
            values,
          ),
    ]);
    pageRows = rowsRes.rows;
    total = hasFreshCount ? cachedCount.count : (totalRes?.rows[0]?.total ?? 0);
  }

  if (!hasFreshCount) {
    s.countCache.set(countKey, { expires: Date.now() + BROWSE_COUNT_TTL_MS, count: total });
  }

  return {
    poems: pageRows.map(({ sourcePath, ...row }) => (catalog ? { ...row, sourcePath } : row)),
    total,
  };
}
