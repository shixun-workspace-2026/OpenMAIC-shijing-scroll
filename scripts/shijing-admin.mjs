import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Promote an existing account; callers supply one transaction-bound connection. */
export async function promoteShijingAdmin(db, rawUsername) {
  const username = String(rawUsername ?? '')
    .trim()
    .toLowerCase();
  if (!username || username.length > 32) throw new Error('请指定已注册的用户名。');
  await db.query(`ALTER TABLE shijing_users
    ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user',
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`);
  const result = await db.query(
    `UPDATE shijing_users SET role = 'admin', status = 'active' WHERE username = $1 RETURNING id, username, role`,
    [username],
  );
  if (!result.rows[0]) throw new Error('用户不存在，请先通过诗境注册该账号。');
  await db.query('DELETE FROM shijing_sessions WHERE user_id = $1', [result.rows[0].id]);
  return result.rows[0];
}

async function main() {
  if (process.argv.length !== 3 || process.argv[2].startsWith('-')) {
    throw new Error('用法：node scripts/shijing-admin.mjs 已注册用户名');
  }
  for (const name of ['.env.local', '.env']) {
    if (existsSync(name)) process.loadEnvFile(name);
  }
  if (!process.env.DATABASE_URL?.trim()) throw new Error('请配置 DATABASE_URL。');
  const { Client } = await import('pg');
  const client = new Client({ connectionString: process.env.DATABASE_URL.trim() });
  await client.connect();
  try {
    await client.query('BEGIN');
    const user = await promoteShijingAdmin(client, process.argv[2]);
    await client.query('COMMIT');
    console.log(`已将 ${user.username} 设为诗境管理员。请重新登录后访问 /admin/users。`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => {
    // Driver errors can include connection details; keep CLI diagnostics free of credentials.
    console.error('管理员设置失败。请检查用户名、DATABASE_URL 和数据库连接，并确认账号已注册。');
    process.exitCode = 1;
  });
}
