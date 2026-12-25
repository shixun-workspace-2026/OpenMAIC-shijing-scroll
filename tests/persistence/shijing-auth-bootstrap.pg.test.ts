import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { ensureAuthSchema } from '@/lib/server/shijing-auth';

const contractUrl = process.env.PG_CONTRACT_URL;

describe.skipIf(!contractUrl)('account schema concurrency on PostgreSQL', () => {
  it.each([false, true])('starts concurrent instances while preserving legacy accounts: %s', async (legacy) => {
    const schema = 'shijing_auth_bootstrap_' + randomUUID().replaceAll('-', '');
    const admin = new Pool({ connectionString: contractUrl });
    const pools: Pool[] = [];
    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
      for (let i = 0; i < 6; i += 1) {
        pools.push(new Pool({ connectionString: contractUrl, options: `-c search_path=${schema}`, max: 2 }));
      }
      if (legacy) {
        await pools[0].query(`CREATE TABLE shijing_users (
          id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL,
          password_hash TEXT NOT NULL, avatar TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now()
        )`);
        await pools[0].query(`INSERT INTO shijing_users
          (id,username,display_name,password_hash,avatar)
          VALUES ('legacy','legacy','旧学子','original-hash','/avatar')`);
      }
      const results = await Promise.allSettled(pools.map(pool => ensureAuthSchema(pool)));
      expect(results.filter(result => result.status === 'rejected')).toEqual([]);
      if (legacy) {
        const { rows } = await pools[0].query('SELECT id,password_hash,poetry_code FROM shijing_users');
        expect(rows).toEqual([{ id: 'legacy', password_hash: 'original-hash', poetry_code: expect.stringMatching(/^SJ-/) }]);
      }
    } finally {
      await Promise.all(pools.map(pool => pool.end()));
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.end();
    }
  }, 30000);
});
