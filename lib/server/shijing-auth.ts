import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { cookiesAreSecure } from '@/lib/server/cookie-secure';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { OWNER_ROLES, type OwnerAuthMethod, type OwnerAuthRequest } from '@/lib/server/identity';
import { SCHOLAR_USER_AVATAR } from '@/lib/poetry/yunjian';

export const SHIJING_SESSION_COOKIE = 'shijing_session';
export const SHIJING_USER_OWNER_PREFIX = 'user:';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const SESSION_TOKEN_PATTERN = /^[a-f0-9]{64}$/i;

export interface ShijingUser {
  readonly id: string;
  readonly username: string;
  readonly displayName: string;
  readonly avatar: string;
  readonly createdAt: string;
}

export const registerCredentialsSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, '用户名至少需要 2 个字符')
    .max(32, '用户名最多 32 个字符')
    .regex(/^[a-zA-Z0-9_\-\u4e00-\u9fff]+$/, '用户名仅支持中英文、数字、下划线或连字符'),
  password: z
    .string()
    .min(6, '密码至少需要 6 位')
    .max(72, '密码最多 72 位'),
  displayName: z
    .string()
    .trim()
    .max(32, '昵称最多 32 个字符')
    .optional(),
});

export const loginCredentialsSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名').max(32),
  password: z.string().min(1, '请输入密码').max(72),
});

interface Queryable {
  query<TRow extends Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<{ rows: TRow[] }>;
}

const SCHEMA_READY_KEY = Symbol.for('openmaic.shijing-auth.schema-ready');
const globalAuth = globalThis as typeof globalThis & { [SCHEMA_READY_KEY]?: Promise<void> };

async function getDb(): Promise<Queryable> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured');
  }
  const { pool } = await getServerPersistenceProvider(databaseUrl);
  return pool as unknown as Queryable;
}

export async function ensureAuthSchema(db?: Queryable): Promise<void> {
  if (!db && globalAuth[SCHEMA_READY_KEY]) {
    return globalAuth[SCHEMA_READY_KEY];
  }
  const run = async () => {
    const queryable = db ?? (await getDb());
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

  if (db) {
    await run();
    return;
  }
  globalAuth[SCHEMA_READY_KEY] = run().catch((err) => {
    globalAuth[SCHEMA_READY_KEY] = undefined;
    throw err;
  });
  return globalAuth[SCHEMA_READY_KEY];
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

interface UserRow extends Record<string, unknown> {
  id: string;
  username: string;
  display_name: string;
  password_hash?: string;
  avatar: string;
  created_at: Date | string;
}

function toShijingUser(row: UserRow): ShijingUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatar: row.avatar || SCHOLAR_USER_AVATAR,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

async function mintSession(db: Queryable, userId: string): Promise<{ token: string; setCookie: string }> {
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
    readonly code: 'USERNAME_TAKEN' | 'INVALID_CREDENTIALS' | 'AUTH_UNAVAILABLE',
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
}): Promise<{ user: ShijingUser; setCookie: string }> {
  const db = await getDb();
  await ensureAuthSchema(db);

  const normalized = normalizeUsername(input.username);
  const displayName = input.displayName?.trim() || input.username.trim();
  const userId = randomBytes(12).toString('hex');
  const passwordHash = hashPassword(input.password);

  try {
    const inserted = await db.query<UserRow>(
      `INSERT INTO shijing_users (id, username, display_name, password_hash, avatar)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, username, display_name, avatar, created_at`,
      [userId, normalized, displayName, passwordHash, SCHOLAR_USER_AVATAR],
    );
    const user = toShijingUser(inserted.rows[0]!);
    const { setCookie } = await mintSession(db, user.id);
    return { user, setCookie };
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '23505') {
      throw new ShijingAuthError('USERNAME_TAKEN', 409, '该用户名已被注册，请换一个或直接登录。');
    }
    throw err;
  }
}

export async function loginShijingUser(input: {
  username: string;
  password: string;
}): Promise<{ user: ShijingUser; setCookie: string }> {
  const db = await getDb();
  await ensureAuthSchema(db);

  const normalized = normalizeUsername(input.username);
  const found = await db.query<UserRow>(
    `SELECT id, username, display_name, password_hash, avatar, created_at
       FROM shijing_users
      WHERE username = $1`,
    [normalized],
  );
  const row = found.rows[0];
  if (!row || !row.password_hash || !verifyPassword(input.password, row.password_hash)) {
    throw new ShijingAuthError('INVALID_CREDENTIALS', 401, '用户名或密码不正确。');
  }
  const user = toShijingUser(row);
  const { setCookie } = await mintSession(db, user.id);
  return { user, setCookie };
}

export async function lookupUserBySessionToken(token: string | undefined): Promise<ShijingUser | null> {
  if (!token || !SESSION_TOKEN_PATTERN.test(token)) return null;
  if (!process.env.DATABASE_URL?.trim()) return null;
  const db = await getDb();
  await ensureAuthSchema(db);

  const tokenHash = hashSessionToken(token);
  const result = await db.query<UserRow>(
    `SELECT u.id, u.username, u.display_name, u.avatar, u.created_at
       FROM shijing_sessions s
       JOIN shijing_users u ON u.id = s.user_id
      WHERE s.token_hash = $1
        AND s.expires_at > NOW()`,
    [tokenHash],
  );
  const row = result.rows[0];
  return row ? toShijingUser(row) : null;
}

export async function getSessionUserFromHeaders(headers: Headers): Promise<ShijingUser | null> {
  const token = readCookieFromHeaders(headers, SHIJING_SESSION_COOKIE);
  return lookupUserBySessionToken(token);
}

export async function revokeSessionFromHeaders(headers: Headers): Promise<string> {
  const token = readCookieFromHeaders(headers, SHIJING_SESSION_COOKIE);
  if (token && SESSION_TOKEN_PATTERN.test(token) && process.env.DATABASE_URL?.trim()) {
    try {
      const db = await getDb();
      await ensureAuthSchema(db);
      await db.query(`DELETE FROM shijing_sessions WHERE token_hash = $1`, [hashSessionToken(token)]);
    } catch {
      // Clearing the browser cookie still signs the client out cleanly.
    }
  }
  return clearSessionCookieHeader();
}

export async function countOwnerCourses(ownerId: string): Promise<number> {
  if (!ownerId || !process.env.DATABASE_URL?.trim()) return 0;
  try {
    const db = await getDb();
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
        roles: new Set<string>([OWNER_ROLES.coursePublish]),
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
          roles: new Set<string>([OWNER_ROLES.coursePublish]),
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
