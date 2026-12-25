import { describe, expect, it, vi } from 'vitest';
import { ensureAuthSchema, type Queryable } from '@/lib/server/shijing-auth';

describe('account schema bootstrap', () => {
  it('shares bootstrap across concurrent requests and keeps DDL on the locked connection', async () => {
    const query = vi.fn(async (sql: string) => ({
      rows: sql.includes('pg_try_advisory_lock') ? [{ locked: true }] : [],
    }));
    const release = vi.fn();
    const pool = {
      query: vi.fn(async () => { throw new Error('DDL escaped the locked connection'); }),
      connect: vi.fn(async () => ({ query, release })),
    };
    await Promise.all(Array.from({ length: 8 }, () => ensureAuthSchema(pool as Queryable)));
    await ensureAuthSchema(pool as Queryable);
    expect(pool.connect).toHaveBeenCalledTimes(1);
    expect(pool.query).not.toHaveBeenCalled();
    expect(query.mock.calls.filter(([sql]) => sql.includes('CREATE TABLE IF NOT EXISTS shijing_users'))).toHaveLength(1);
    expect(query.mock.calls[0][0]).toContain('pg_try_advisory_lock');
    expect(query.mock.calls.at(-1)?.[0]).toContain('pg_advisory_unlock');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases the connection and retries a failed bootstrap', async () => {
    let fail = true;
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('CREATE TABLE IF NOT EXISTS shijing_users') && fail) {
        fail = false;
        throw new Error('temporary migration failure');
      }
      return { rows: sql.includes('pg_try_advisory_lock') ? [{ locked: true }] : [] };
    });
    const release = vi.fn();
    const pool = { query, connect: vi.fn(async () => ({ query, release })) };
    await expect(ensureAuthSchema(pool as Queryable)).rejects.toThrow('temporary migration failure');
    await ensureAuthSchema(pool as Queryable);
    expect(pool.connect).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledTimes(2);
    expect(query.mock.calls.filter(([sql]) => sql.includes('pg_advisory_unlock'))).toHaveLength(2);
  });
});
