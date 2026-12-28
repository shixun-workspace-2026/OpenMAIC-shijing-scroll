import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { cookiesAreSecure } from '@/lib/server/cookie-secure';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { withSchemaBootstrapLock } from '@/lib/persistence/schema-bootstrap-lock';
import type { ConnectableQueryable } from '@openmaic/storage/server/reference';
import { OWNER_ROLES, type OwnerAuthMethod, type OwnerAuthRequest } from '@/lib/server/identity';
import { normalizeLearnerAvatar, SCHOLAR_USER_AVATAR } from '@/lib/poetry/yunjian';
import {
  deriveFallbackPoetryCode,
  GENDER_OPTIONS,
  isAllowedAvatarPath,
  isValidBirthday,
  MAX_REGION_LENGTH,
  MAX_SIGNATURE_LENGTH,
  MBTI_OPTIONS,
  POETRY_CODE_PREFIX,
  ZODIAC_OPTIONS,
} from '@/lib/poetry/user-profile';
import type { AccountUser } from '@/lib/shijing-account-types';

export const SHIJING_SESSION_COOKIE = 'shijing_session';
export const SHIJING_USER_OWNER_PREFIX = 'user:';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const SESSION_TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

export type ShijingUser = AccountUser;

export const registerCredentialsSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, '用户名至少需要 2 个字符')
    .max(32, '用户名最多 32 个字符')
    .regex(/^[a-zA-Z0-9_\-\u4e00-\u9fff]+$/, '用户名仅支持中英文、数字、下划线或连字符'),
  password: z.string().min(6, '密码至少需要 6 位').max(72, '密码最多 72 位'),
  displayName: z.string().trim().max(32, '昵称最多 32 个字符').optional(),
});

export const loginCredentialsSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名').max(32),
  password: z.string().min(1, '请输入密码').max(72),
});

export const profileUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1, '请输入昵称').max(32, '昵称最多 32 个字符').optional(),
    avatar: z
      .string()
      .trim()
      .max(200, '头像地址过长')
      .refine(isAllowedAvatarPath, '请选择内置诗境头像或通过上传更换头像')
      .optional(),
    signature: z
      .string()
      .trim()
      .max(MAX_SIGNATURE_LENGTH, `个性签名最多 ${MAX_SIGNATURE_LENGTH} 个字符`)
      .optional(),
    gender: z.enum(GENDER_OPTIONS, { error: '性别选项无效' }).optional(),
    birthday: z
      .string()
      .trim()
      .refine(isValidBirthday, '请输入有效的出生日期（YYYY-MM-DD）')
      .optional(),
    zodiac: z
      .string()
      .trim()
      .refine(
        (value) => value === '' || (ZODIAC_OPTIONS as readonly string[]).includes(value),
        '星座选项无效',
      )
      .optional(),
    mbti: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .refine(
        (value) => value === '' || (MBTI_OPTIONS as readonly string[]).includes(value),
        'MBTI 类型无效',
      )
      .optional(),
    region: z
      .string()
      .trim()
      .max(MAX_REGION_LENGTH, `所在地区最多 ${MAX_REGION_LENGTH} 个字符`)
      .optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, '未提供需要更新的资料项');

export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export interface Queryable {
  query<TRow extends Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<{ rows: TRow[] }>;
}

const SCHEMA_READY_KEY = Symbol.for('openmaic.shijing-auth.schema-ready.v3');
const globalAuth = globalThis as typeof globalThis & {
  [SCHEMA_READY_KEY]?: WeakMap<Queryable, Promise<void>>;
};

export async function authDatabase(): Promise<Queryable> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured');
  }
  const { pool } = await getServerPersistenceProvider(databaseUrl);
  return pool as unknown as Queryable;
}

export async function authTransaction<T>(body: (tx: Queryable) => Promise<T>): Promise<T> {
  const db = await authDatabase();
  await ensureAuthSchema(db);
  const provider = await getServerPersistenceProvider(process.env.DATABASE_URL!.trim());
  return provider.withTransaction(body);
}

export async function ensureAuthSchema(db?: Queryable): Promise<void> {
  const queryable = db ?? (await authDatabase());
  const ready = (globalAuth[SCHEMA_READY_KEY] ??= new WeakMap());
  const pending = ready.get(queryable);
  if (pending) return pending;

  const run = async (queryable: Queryable) => {
    await queryable.query(`
      CREATE TABLE IF NOT EXISTS shijing_users (
        id            TEXT PRIMARY KEY,
        username      TEXT NOT NULL UNIQUE,
        display_name  TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        avatar        TEXT NOT NULL DEFAULT '/poetry/characters/learner/scholar-avatar-left.png',
        created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryable.query(`
      ALTER TABLE shijing_users
        ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user',
        ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
        ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS poetry_code TEXT,
        ADD COLUMN IF NOT EXISTS signature TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS gender TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS birthday TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS zodiac TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS mbti TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS region TEXT NOT NULL DEFAULT ''
    `);
    await backfillMissingPoetryCodes(queryable);
    await deduplicateLegacyDisplayNames(queryable);
    await queryable.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS shijing_users_poetry_code_idx
      ON shijing_users (poetry_code)
      WHERE poetry_code IS NOT NULL AND poetry_code <> ''
    `);
    await queryable.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS shijing_users_display_name_lower_idx
      ON shijing_users (lower(btrim(display_name)))
    `);
    await queryable.query(`
      CREATE TABLE IF NOT EXISTS shijing_user_avatars (
        user_id    TEXT PRIMARY KEY REFERENCES shijing_users(id) ON DELETE CASCADE,
        bytes      BYTEA NOT NULL,
        mime_type  TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryable.query(`
      CREATE TABLE IF NOT EXISTS shijing_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await queryable.query(`
      CREATE INDEX IF NOT EXISTS shijing_sessions_user_id_idx
      ON shijing_sessions (user_id)
    `);
  };

  // Reuse the application's dedicated-connection lock across workers. A pool's
  // IF NOT EXISTS statements can still race on PostgreSQL's system catalog.
  const bootstrap = async () => {
    if ('connect' in queryable && typeof queryable.connect === 'function') {
      await withSchemaBootstrapLock(queryable as ConnectableQueryable, run);
    } else {
      // Injected queryables (including PGlite) already use a single connection.
      await run(queryable);
    }
  };
  const task = bootstrap().catch((err) => {
    ready.delete(queryable);
    throw err;
  });
  ready.set(queryable, task);
  return task;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = scryptSync(password, salt, expected.length);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function readCookieFromHeaders(headers: Headers, name: string): string | undefined {
  const raw = headers.get('cookie');
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0 || part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function sessionCookieHeader(token: string): string {
  const secure = cookiesAreSecure() ? '; Secure' : '';
  return (
    `${SHIJING_SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; ` +
    `Max-Age=${SESSION_TTL_SECONDS}${secure}`
  );
}

export function clearSessionCookieHeader(): string {
  const secure = cookiesAreSecure() ? '; Secure' : '';
  return `${SHIJING_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function ownerIdForUser(userId: string): string {
  return `${SHIJING_USER_OWNER_PREFIX}${userId}`;
}

export interface UserRow extends Record<string, unknown> {
  id: string;
  username: string;
  display_name: string;
  poetry_code?: string | null;
  password_hash?: string;
  avatar: string;
  signature?: string | null;
  gender?: string | null;
  birthday?: string | null;
  zodiac?: string | null;
  mbti?: string | null;
  region?: string | null;
  created_at: Date | string;
  role: 'user' | 'admin';
  status: 'active' | 'disabled';
  last_login_at: Date | string | null;
}

export function toShijingUser(row: UserRow): ShijingUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    poetryCode: row.poetry_code?.trim() || deriveFallbackPoetryCode(row.id),
    avatar: normalizeLearnerAvatar(row.avatar),
    signature: row.signature ?? '',
    gender: row.gender ?? '',
    birthday: row.birthday ?? '',
    zodiac: row.zodiac ?? '',
    mbti: row.mbti ?? '',
    region: row.region ?? '',
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    role: row.role,
    status: row.status,
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
  };
}

function generateRandomPoetryCode(): string {
  return `${POETRY_CODE_PREFIX}${randomInt(100000, 1000000)}`;
}

async function allocateUniquePoetryCode(db: Queryable, seedId?: string): Promise<string> {
  const candidates: string[] = [];
  if (seedId) candidates.push(deriveFallbackPoetryCode(seedId));
  for (let i = 0; i < 16; i += 1) {
    candidates.push(generateRandomPoetryCode());
  }
  for (const candidate of candidates) {
    const exists = await db.query<{ id: string }>(
      `SELECT id FROM shijing_users WHERE poetry_code = $1 LIMIT 1`,
      [candidate],
    );
    if (exists.rows.length === 0) return candidate;
  }
  // Extremely unlikely fallback: 8-digit code
  return `${POETRY_CODE_PREFIX}${randomInt(10000000, 100000000)}`;
}

async function backfillMissingPoetryCodes(db: Queryable): Promise<void> {
  const missing = await db.query<{ id: string }>(
    `SELECT id FROM shijing_users
      WHERE poetry_code IS NULL OR btrim(poetry_code) = ''
      ORDER BY created_at ASC, id ASC`,
  );
  for (const row of missing.rows) {
    const code = await allocateUniquePoetryCode(db, row.id);
    await db.query(
      `UPDATE shijing_users SET poetry_code = $2
        WHERE id = $1 AND (poetry_code IS NULL OR btrim(poetry_code) = '')`,
      [row.id, code],
    );
  }
}

async function deduplicateLegacyDisplayNames(db: Queryable): Promise<void> {
  const dupes = await db.query<{ norm: string }>(
    `SELECT lower(btrim(display_name)) AS norm
       FROM shijing_users
      GROUP BY lower(btrim(display_name))
     HAVING COUNT(*) > 1`,
  );
  for (const group of dupes.rows) {
    const members = await db.query<{ id: string; display_name: string }>(
      `SELECT id, display_name FROM shijing_users
        WHERE lower(btrim(display_name)) = $1
        ORDER BY created_at ASC, id ASC`,
      [group.norm],
    );
    for (let i = 1; i < members.rows.length; i += 1) {
      const member = members.rows[i]!;
      const suffix = `·${member.id.slice(0, 4)}`;
      const base = member.display_name.trim().slice(0, Math.max(1, 32 - suffix.length));
      await db.query(`UPDATE shijing_users SET display_name = $2 WHERE id = $1`, [
        member.id,
        `${base}${suffix}`,
      ]);
    }
  }
}

async function mintSession(
  db: Queryable,
  userId: string,
): Promise<{ token: string; setCookie: string }> {
  const token = randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await db.query(
    `INSERT INTO shijing_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
    [tokenHash, userId, expiresAt],
  );
  return { token, setCookie: sessionCookieHeader(token) };
}

export class ShijingAuthError extends Error {
  constructor(
    readonly code:
      | 'USERNAME_TAKEN'
      | 'DISPLAY_NAME_TAKEN'
      | 'INVALID_CREDENTIALS'
      | 'AUTH_UNAVAILABLE'
      | 'ACCOUNT_DISABLED',
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function registerShijingUser(input: {
  username: string;
  password: string;
  displayName?: string;
}, options: { welcomeClassroom?: boolean } = {}): Promise<{ user: ShijingUser; setCookie: string }> {
  const normalized = normalizeUsername(input.username);
  const displayName = input.displayName?.trim() || input.username.trim();
  const userId = randomBytes(12).toString('hex');
  const passwordHash = hashPassword(input.password);

  try {
    const insertUser = async (db: Queryable) => {
      const existingUsername = await db.query<{ id: string }>(
        `SELECT id FROM shijing_users WHERE username = $1 LIMIT 1`,
        [normalized],
      );
      if (existingUsername.rows.length > 0) {
        throw new ShijingAuthError('USERNAME_TAKEN', 409, '该用户名已被注册，请换一个或直接登录。');
      }
      const existingName = await db.query<{ id: string }>(
        `SELECT id FROM shijing_users WHERE lower(btrim(display_name)) = lower(btrim($1)) LIMIT 1`,
        [displayName],
      );
      if (existingName.rows.length > 0) {
        throw new ShijingAuthError(
          'DISPLAY_NAME_TAKEN',
          409,
          '该昵称已被其他诗友使用，请换一个昵称。',
        );
      }
      const poetryCode = await allocateUniquePoetryCode(db);
      const inserted = await db.query<UserRow>(
        `INSERT INTO shijing_users (id, username, display_name, poetry_code, password_hash, avatar, last_login_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       RETURNING *`,
        [userId, normalized, displayName, poetryCode, passwordHash, SCHOLAR_USER_AVATAR],
      );
      const user = toShijingUser(inserted.rows[0]!);
      const { setCookie } = await mintSession(db, user.id);
      return { user, setCookie };
    };
    if (options.welcomeClassroom) {
      // Account, session and welcome classroom commit together. A failed copy
      // leaves no half-registered account that would refuse the user's retry.
      await ensureAuthSchema();
      const { createWelcomeClassroom } = await import('@/lib/server/poetry-welcome-classroom');
      return await createWelcomeClassroom(ownerIdForUser(userId), insertUser);
    }
    return await authTransaction(insertUser);
  } catch (err) {
    if (err instanceof ShijingAuthError) throw err;
    const pgErr = err as { code?: string; constraint?: string };
    if (pgErr?.code === '23505') {
      if (pgErr.constraint?.includes('display_name')) {
        throw new ShijingAuthError(
          'DISPLAY_NAME_TAKEN',
          409,
          '该昵称已被其他诗友使用，请换一个昵称。',
        );
      }
      throw new ShijingAuthError('USERNAME_TAKEN', 409, '该用户名已被注册，请换一个或直接登录。');
    }
    throw err;
  }
}

export async function loginShijingUser(input: {
  username: string;
  password: string;
}): Promise<{ user: ShijingUser; setCookie: string }> {
  const normalized = normalizeUsername(input.username);
  return authTransaction(async (db) => {
    const found = await db.query<UserRow>(
      `SELECT *
       FROM shijing_users
      WHERE username = $1 FOR UPDATE`,
      [normalized],
    );
    const row = found.rows[0];
    // Constant-time scrypt execution prevents timing-based username enumeration.
    const dummyHash =
      '00000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000';
    const passwordOk = verifyPassword(input.password, row?.password_hash || dummyHash);
    if (!row || !row.password_hash || !passwordOk) {
      throw new ShijingAuthError('INVALID_CREDENTIALS', 401, '用户名或密码不正确。');
    }
    if (row.status !== 'active') {
      throw new ShijingAuthError('ACCOUNT_DISABLED', 403, '账号已停用，请联系管理员。');
    }
    const updated = await db.query<UserRow>(
      'UPDATE shijing_users SET last_login_at = now() WHERE id = $1 RETURNING *',
      [row.id],
    );
    const user = toShijingUser(updated.rows[0]!);
    const { setCookie } = await mintSession(db, user.id);
    return { user, setCookie };
  });
}

export async function lookupUserBySessionToken(
  token: string | undefined,
): Promise<ShijingUser | null> {
  if (!token || !SESSION_TOKEN_PATTERN.test(token)) return null;
  if (!process.env.DATABASE_URL?.trim()) return null;
  const db = await authDatabase();
  await ensureAuthSchema(db);

  const tokenHash = hashSessionToken(token);
  const result = await db.query<UserRow>(
    `SELECT u.*
       FROM shijing_sessions s
       JOIN shijing_users u ON u.id = s.user_id
      WHERE s.token_hash = $1
        AND s.expires_at > NOW()
        AND u.status = 'active'`,
    [tokenHash],
  );
  const row = result.rows[0];
  return row ? toShijingUser(row) : null;
}

export async function getSessionUserFromHeaders(headers: Headers): Promise<ShijingUser | null> {
  const token = readCookieFromHeaders(headers, SHIJING_SESSION_COOKIE);
  return lookupUserBySessionToken(token);
}

export async function updateShijingProfile(
  userId: string,
  patch: ProfileUpdateInput,
): Promise<ShijingUser | null> {
  const db = await authDatabase();
  await ensureAuthSchema(db);

  if (patch.displayName !== undefined) {
    const conflict = await db.query<{ id: string }>(
      `SELECT id FROM shijing_users
        WHERE lower(btrim(display_name)) = lower(btrim($1))
          AND id <> $2
        LIMIT 1`,
      [patch.displayName, userId],
    );
    if (conflict.rows.length > 0) {
      throw new ShijingAuthError(
        'DISPLAY_NAME_TAKEN',
        409,
        '该昵称已被其他诗友使用，请换一个昵称。',
      );
    }
  }

  if (
    patch.avatar !== undefined &&
    patch.avatar.startsWith('/api/auth/avatar/') &&
    !patch.avatar.startsWith(`/api/auth/avatar/${userId}`)
  ) {
    throw new ShijingAuthError('INVALID_CREDENTIALS', 403, '无权引用其他用户的自定义头像。');
  }

  const sets: string[] = [];
  const params: unknown[] = [userId];
  const push = (column: string, value: unknown) => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };

  if (patch.displayName !== undefined) push('display_name', patch.displayName);
  if (patch.avatar !== undefined) push('avatar', patch.avatar);
  if (patch.signature !== undefined) push('signature', patch.signature);
  if (patch.gender !== undefined) push('gender', patch.gender);
  if (patch.birthday !== undefined) push('birthday', patch.birthday);
  if (patch.zodiac !== undefined) push('zodiac', patch.zodiac);
  if (patch.mbti !== undefined) push('mbti', patch.mbti);
  if (patch.region !== undefined) push('region', patch.region);

  if (sets.length === 0) return null;

  try {
    const result = await db.query<UserRow>(
      `UPDATE shijing_users SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return result.rows[0] ? toShijingUser(result.rows[0]) : null;
  } catch (err) {
    const pgErr = err as { code?: string; constraint?: string };
    if (pgErr?.code === '23505' && pgErr.constraint?.includes('display_name')) {
      throw new ShijingAuthError(
        'DISPLAY_NAME_TAKEN',
        409,
        '该昵称已被其他诗友使用，请换一个昵称。',
      );
    }
    throw err;
  }
}

export async function isShijingDisplayNameAvailable(
  displayName: string,
  excludeUserId?: string,
): Promise<boolean> {
  const trimmed = displayName.trim();
  if (!trimmed || trimmed.length > 32) return false;
  if (!process.env.DATABASE_URL?.trim()) return true;
  const db = await authDatabase();
  await ensureAuthSchema(db);
  const res = excludeUserId
    ? await db.query<{ id: string }>(
        `SELECT id FROM shijing_users
          WHERE lower(btrim(display_name)) = lower(btrim($1))
            AND id <> $2
          LIMIT 1`,
        [trimmed, excludeUserId],
      )
    : await db.query<{ id: string }>(
        `SELECT id FROM shijing_users
          WHERE lower(btrim(display_name)) = lower(btrim($1))
          LIMIT 1`,
        [trimmed],
      );
  return res.rows.length === 0;
}

export async function updateShijingDisplayName(
  userId: string,
  displayName: string,
): Promise<ShijingUser | null> {
  return updateShijingProfile(userId, { displayName });
}

export async function saveShijingUserAvatar(
  userId: string,
  bytes: Buffer,
  mimeType: string,
): Promise<{ user: ShijingUser; avatarUrl: string } | null> {
  const avatarUrl = `/api/auth/avatar/${encodeURIComponent(userId)}?v=${Date.now()}`;
  return authTransaction(async (db) => {
    await db.query(
      `INSERT INTO shijing_user_avatars (user_id, bytes, mime_type, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id) DO UPDATE
         SET bytes = EXCLUDED.bytes,
             mime_type = EXCLUDED.mime_type,
             updated_at = NOW()`,
      [userId, bytes, mimeType],
    );
    const updated = await db.query<UserRow>(
      `UPDATE shijing_users SET avatar = $2 WHERE id = $1 RETURNING *`,
      [userId, avatarUrl],
    );
    if (!updated.rows[0]) return null;
    return { user: toShijingUser(updated.rows[0]), avatarUrl };
  });
}

export async function readShijingUserAvatar(
  userId: string,
): Promise<{ bytes: Buffer; mimeType: string } | null> {
  if (!process.env.DATABASE_URL?.trim()) return null;
  const db = await authDatabase();
  await ensureAuthSchema(db);
  const result = await db.query<{ bytes: Uint8Array | Buffer; mime_type: string }>(
    `SELECT bytes, mime_type FROM shijing_user_avatars WHERE user_id = $1 LIMIT 1`,
    [userId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    bytes: Buffer.isBuffer(row.bytes) ? row.bytes : Buffer.from(row.bytes),
    mimeType: row.mime_type || 'image/webp',
  };
}

export async function revokeSessionFromHeaders(headers: Headers): Promise<string> {
  const token = readCookieFromHeaders(headers, SHIJING_SESSION_COOKIE);
  if (token && SESSION_TOKEN_PATTERN.test(token) && process.env.DATABASE_URL?.trim()) {
    try {
      const db = await authDatabase();
      await ensureAuthSchema(db);
      await db.query(`DELETE FROM shijing_sessions WHERE token_hash = $1`, [
        hashSessionToken(token),
      ]);
    } catch {
      // Clearing the browser cookie still signs the client out cleanly.
    }
  }
  return clearSessionCookieHeader();
}

export async function countOwnerCourses(ownerId: string): Promise<number> {
  if (!ownerId || !process.env.DATABASE_URL?.trim()) return 0;
  try {
    const db = await authDatabase();
    const res = await db.query<{ count: string | number }>(
      `SELECT COUNT(*)::int AS count
         FROM stage_meta
        WHERE owner_id = $1
          AND deleted_at IS NULL`,
      [ownerId],
    );
    return Number(res.rows[0]?.count ?? 0);
  } catch {
    return 0;
  }
}

/**
 * Native OpenMAIC OwnerAuthMethod backed by `shijing_session`.
 *
 * - Valid session cookie -> authenticates as `user:<id>` (`kind: 'user'`).
 * - Absent or expired cookie -> returns `not-applicable` so core seamlessly
 *   falls back to the anonymous guest session without ever wedging
 *   a visitor in 401 loops.
 */
export const shijingSessionAuthMethod: OwnerAuthMethod = {
  name: 'shijing-session',
  async authenticate(req: OwnerAuthRequest) {
    const token = readCookieFromHeaders(req.headers, SHIJING_SESSION_COOKIE);
    if (!token) return { status: 'not-applicable' };
    const user = await lookupUserBySessionToken(token);
    if (!user) return { status: 'not-applicable' };
    return {
      status: 'authenticated',
      principal: {
        ownerId: ownerIdForUser(user.id),
        kind: 'user',
        roles: new Set<string>([
          OWNER_ROLES.coursePublish,
          ...(user.role === 'admin' ? [OWNER_ROLES.admin] : []),
        ]),
        assurance: 'verified',
        channel: 'web',
      },
    };
  },
  async authenticateFromContext() {
    try {
      const store = await cookies();
      const token = store.get(SHIJING_SESSION_COOKIE)?.value;
      if (!token) return { status: 'not-applicable' };
      const user = await lookupUserBySessionToken(token);
      if (!user) return { status: 'not-applicable' };
      return {
        status: 'authenticated',
        principal: {
          ownerId: ownerIdForUser(user.id),
          kind: 'user',
          roles: new Set<string>([
            OWNER_ROLES.coursePublish,
            ...(user.role === 'admin' ? [OWNER_ROLES.admin] : []),
          ]),
          assurance: 'verified',
          channel: 'web',
        },
      };
    } catch {
      return { status: 'not-applicable' };
    }
  },
  describeStoredOwner(ownerId: string) {
    if (!ownerId.startsWith(SHIJING_USER_OWNER_PREFIX)) return undefined;
    return {
      kind: 'user',
      roles: new Set<string>([OWNER_ROLES.coursePublish]),
    };
  },
};
