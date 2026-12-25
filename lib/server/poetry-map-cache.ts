import type { getServerPersistenceProvider } from '@/lib/persistence/server-provider';

type Pool = Awaited<ReturnType<typeof getServerPersistenceProvider>>['pool'];
type Layout = { legacyKey: boolean; legacyPayload: boolean };
const schemas = new WeakMap<object, Promise<Layout>>();

/** Both geography services use this contract. Preserve either historical layout. */
export function ensurePoetryMapCache(pool: Pool): Promise<Layout> {
  const existing = schemas.get(pool);
  if (existing) return existing;
  const ready = (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS poetry_geography_cache (
      cache_key TEXT PRIMARY KEY, query_text TEXT NOT NULL, payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    const { rows } = await pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema=current_schema() AND table_name='poetry_geography_cache'`,
    );
    const columns = new Set(rows.map((row) => row.column_name));
    const layout = { legacyKey: columns.has('query_key'), legacyPayload: columns.has('result_json') };
    if (layout.legacyKey && !columns.has('cache_key')) {
      await pool.query('ALTER TABLE poetry_geography_cache ADD COLUMN IF NOT EXISTS cache_key TEXT');
    }
    if (layout.legacyPayload && !columns.has('payload')) {
      await pool.query('ALTER TABLE poetry_geography_cache ADD COLUMN IF NOT EXISTS payload JSONB');
    }
    if (layout.legacyKey) {
      await pool.query('UPDATE poetry_geography_cache SET cache_key=query_key WHERE cache_key IS NULL');
      await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS poetry_geography_cache_canonical_key ON poetry_geography_cache(cache_key)');
    }
    if (layout.legacyPayload) {
      await pool.query('UPDATE poetry_geography_cache SET payload=result_json WHERE payload IS NULL');
    }
    return layout;
  })().catch((error) => {
    schemas.delete(pool);
    throw error;
  });
  schemas.set(pool, ready);
  return ready;
}

export async function readPoetryMapCache<T>(pool: Pool, key: string): Promise<T | null> {
  await ensurePoetryMapCache(pool);
  const result = await pool.query<{ payload: T }>(
    'SELECT payload FROM poetry_geography_cache WHERE cache_key=$1', [key],
  );
  return result.rows[0]?.payload ?? null;
}

export async function writePoetryMapCache(pool: Pool, key: string, query: string, value: unknown) {
  const layout = await ensurePoetryMapCache(pool);
  // A legacy primary key / NOT NULL payload must also be supplied on new inserts.
  const columns = ['cache_key', 'query_text', 'payload'];
  const values = ['$1', '$2', '$3::jsonb'];
  const updates = ['query_text=EXCLUDED.query_text', 'payload=EXCLUDED.payload', 'updated_at=NOW()'];
  if (layout.legacyKey) { columns.push('query_key'); values.push('$1'); }
  if (layout.legacyPayload) {
    columns.push('result_json'); values.push('$3::jsonb');
    updates.push('result_json=EXCLUDED.result_json');
  }
  await pool.query(
    `INSERT INTO poetry_geography_cache (${columns.join(',')},updated_at)
     VALUES (${values.join(',')},NOW()) ON CONFLICT(cache_key) DO UPDATE SET ${updates.join(',')}`,
    [key, query, JSON.stringify(value)],
  );
}
