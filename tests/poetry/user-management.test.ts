import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ensureAssetSchema, PgAssetStore } from '@openmaic/storage/asset/pg';
import { PgAssetByteStore } from '@openmaic/storage/asset/pg-bytes';
import type { Queryable } from '@openmaic/storage/document/pg';

const state = vi.hoisted(() => ({ db: null as unknown as PGlite }));
vi.mock('@/lib/persistence/server-provider', async () => {
  const { PgAssetStore } = await import('@openmaic/storage/asset/pg');
  const { PgAssetByteStore } = await import('@openmaic/storage/asset/pg-bytes');
  return {
    getServerPersistenceProvider: async () => ({
      pool: state.db,
      withTransaction: (body: (tx: unknown) => Promise<unknown>) => state.db.transaction(body),
      assetStoreIn: (tx: Queryable) =>
        new PgAssetStore(tx, {
          withTransaction: (body) => body(tx),
          byteStore: new PgAssetByteStore(tx),
        }),
    }),
  };
});

import {
  ensureAuthSchema,
  hashPassword,
  loginShijingUser,
  lookupUserBySessionToken,
  registerShijingUser,
} from '@/lib/server/shijing-auth';
import { manageShijingUsers } from '@/lib/server/shijing-admin';
import { POST as changePassword } from '@/app/api/auth/password/route';
import { promoteShijingAdmin } from '@/scripts/shijing-admin.mjs';

let adminCookie: string;
let userCookie: string;
let userId: string;
let otherId: string;
let adminId: string;
let imageRef: string;
let foreignRef: string;
const token = (cookie: string) => cookie.split('=')[1];

function request(path = '', method = 'GET', body?: unknown, cookie = adminCookie) {
  return new Request(`http://localhost/api/admin/users${path}`, {
    method,
    headers: { cookie, 'content-type': 'application/json', origin: 'http://localhost' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://user-management-test');
  state.db = new PGlite();
  // An already deployed table must migrate without replacing existing hashes.
  await state.db.exec(`CREATE TABLE shijing_users (
    id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL, avatar TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now()
  )`);
  await state.db.query(
    `INSERT INTO shijing_users VALUES ('legacy', 'legacy', '旧学子', $1, '/avatar', now())`,
    [hashPassword('legacy123')],
  );
  await ensureAuthSchema(state.db);
  const admin = await registerShijingUser({ username: 'manager', password: 'secret-admin' });
  adminId = admin.user.id;
  adminCookie = admin.setCookie.split(';')[0];
  await state.db.query(`UPDATE shijing_users SET role = 'admin' WHERE id = $1`, [adminId]);
  const user = await registerShijingUser({
    username: 'scholar',
    displayName: '青衫客',
    password: 'secret-user',
  });
  userCookie = user.setCookie.split(';')[0];
  userId = user.user.id;
  otherId = (await registerShijingUser({ username: 'other', password: 'secret-other' })).user.id;
  await state.db.exec(`
    CREATE TABLE document_stages (id TEXT PRIMARY KEY, name TEXT, description TEXT, created_at DOUBLE PRECISION, updated_at DOUBLE PRECISION, data JSONB);
    CREATE TABLE stage_meta (stage_id TEXT PRIMARY KEY, owner_id TEXT, is_public BOOLEAN DEFAULT false, generation_complete BOOLEAN DEFAULT false, deleted_at TIMESTAMPTZ);
    CREATE TABLE document_scenes (stage_id TEXT, id TEXT, scene_order DOUBLE PRECISION, data JSONB);
    CREATE TABLE generation_runs (id TEXT PRIMARY KEY, owner_id TEXT, input JSONB, state TEXT, stage_id TEXT, scenes_total INT DEFAULT 0, scenes_completed INT DEFAULT 0, error JSONB, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now());
    CREATE TABLE owner_merges (from_owner_id TEXT PRIMARY KEY, to_owner_id TEXT);
  `);
  await state.db.query(
    `INSERT INTO document_stages VALUES ('work-a', '春晓', '诗境课堂', 1000, 2000, '{}'), ('work-b', '他人作品', '', 1000, 1000, '{}'), ('deleted', '已删除', '', 1000, 1000, '{}')`,
  );
  await state.db.query(
    `INSERT INTO stage_meta VALUES ('work-a', $1, false, true, NULL), ('work-b', $2, false, true, NULL), ('deleted', $1, false, true, now())`,
    [`user:${userId}`, `user:${otherId}`],
  );
  await state.db.query(`INSERT INTO document_scenes VALUES ('work-a', 'scene1', 0, $1)`, [
    JSON.stringify({
      id: 'scene1',
      title: '春眠不觉晓',
      type: 'slide',
      content: {
        type: 'slide',
        canvas: {
          elements: [{ type: 'text', content: '<p>夜来风雨声</p><script>bad()</script>' }],
        },
      },
      actions: [{ type: 'speech', text: '花落知多少' }],
    }),
  ]);
  await state.db.query(`INSERT INTO owner_merges VALUES ('anon:claimed', $1)`, [`user:${userId}`]);
  await state.db.query(
    `INSERT INTO generation_runs (id, owner_id, input, state, stage_id) VALUES ('run-claimed', 'anon:claimed', '{"requirement":"春晓"}', 'completed', 'work-a'), ('run-other', $1, '{}', 'ended', 'work-b')`,
    [`user:${otherId}`],
  );
  await ensureAssetSchema(state.db);
  const store = new PgAssetStore(state.db, {
    withTransaction: (body) => state.db.transaction(body),
    byteStore: new PgAssetByteStore(state.db),
  });
  imageRef = await store.put(
    { key: `owner:user:${userId}` },
    new Blob(['image-bytes'], { type: 'image/png' }),
  );
  foreignRef = await store.put(
    { key: `owner:user:${otherId}` },
    new Blob(['foreign-bytes'], { type: 'image/png' }),
  );
  await state.db.query(`INSERT INTO document_scenes VALUES ('work-a', 'media-scene', 1, $1)`, [
    JSON.stringify({
      id: 'media-scene',
      title: '创作画面',
      type: 'slide',
      content: {
        canvas: {
          elements: [
            { type: 'image', src: imageRef },
            { type: 'image', src: foreignRef },
          ],
        },
      },
    }),
  ]);
});
afterAll(async () => {
  await state.db?.close();
  vi.unstubAllEnvs();
});

describe('shijing user administration', () => {
  it('migrates existing users and preserves their login', async () => {
    const legacy = await loginShijingUser({ username: 'legacy', password: 'legacy123' });
    expect(legacy.user).toMatchObject({ id: 'legacy', role: 'user', status: 'active' });
    expect(legacy.user.lastLoginAt).toBeTruthy();
  });
  it('rejects guests, ordinary users, forged role and cross-origin writes', async () => {
    expect((await manageShijingUsers(request('', 'GET', undefined, ''))).status).toBe(401);
    expect(
      (await manageShijingUsers(request('?role=admin', 'GET', undefined, userCookie))).status,
    ).toBe(403);
    const cross = request(`/${userId}`, 'PATCH', { displayName: '攻击' });
    cross.headers.set('origin', 'https://foreign.example');
    expect((await manageShijingUsers(cross)).status).toBe(403);
    expect(
      (await manageShijingUsers(request(`/${userId}`, 'PATCH', { role: 'admin' }))).status,
    ).toBe(400);
  });
  it('lists with pagination, literal searches and no credential fields', async () => {
    const response = await manageShijingUsers(request('?q=青衫&page=1&pageSize=1'));
    const result = await response.json();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(result).toMatchObject({ total: 1, page: 1, pageSize: 1 });
    expect(result.users[0]).toMatchObject({ id: userId, courseCount: 1 });
    expect(JSON.stringify(result)).not.toMatch(/password_hash|token_hash|secret-user/);
    expect((await (await manageShijingUsers(request('?q=%25'))).json()).total).toBe(0);
    expect((await manageShijingUsers(request('?page=0'))).status).toBe(400);
  });
  it('shows only the target user works and their claimed generation history', async () => {
    const result = await (await manageShijingUsers(request(`/${userId}?pageSize=1`))).json();
    expect(result.works.total).toBe(1);
    expect(result.works.items.map((w: { id: string }) => w.id)).toEqual(['work-a']);
    expect(result.runs.items.map((r: { id: string }) => r.id)).toEqual(['run-claimed']);
    expect((await manageShijingUsers(request(`/${otherId}/works/work-a`))).status).toBe(404);
    expect((await manageShijingUsers(request(`/${userId}/works/deleted`))).status).toBe(404);
    expect(
      (await manageShijingUsers(request(`/${userId}/works/work-a`, 'GET', undefined, userCookie)))
        .status,
    ).toBe(403);
    const preview = await (await manageShijingUsers(request(`/${userId}/works/work-a`))).json();
    expect(preview.scenes[0]).toMatchObject({ title: '春眠不觉晓' });
    expect(preview.scenes[0].texts.join(' ')).toContain('夜来风雨声');
    expect(JSON.stringify(preview)).not.toContain('<script>');
  });
  it('serves target-owned preview media to admins while refusing other accounts and unreferenced assets', async () => {
    const path = `/${userId}/works/work-a/media?ref=${encodeURIComponent(imageRef)}`;
    const media = await manageShijingUsers(request(path));
    expect(media.status).toBe(200);
    expect(media.headers.get('content-type')).toBe('image/png');
    expect(media.headers.get('cache-control')).toBe('no-store');
    expect(await media.text()).toBe('image-bytes');
    const rangeRequest = request(path);
    rangeRequest.headers.set('range', 'bytes=0-4');
    const partial = await manageShijingUsers(rangeRequest);
    expect(partial.status).toBe(206);
    expect(partial.headers.get('content-range')).toBe('bytes 0-4/11');
    expect(await partial.text()).toBe('image');
    const invalidRange = request(path);
    invalidRange.headers.set('range', 'bytes=99-');
    expect((await manageShijingUsers(invalidRange)).status).toBe(416);
    expect((await manageShijingUsers(request(path, 'GET', undefined, userCookie))).status).toBe(
      403,
    );
    expect(
      (await manageShijingUsers(request(`/${otherId}/works/work-a/media?ref=${imageRef}`))).status,
    ).toBe(404);
    expect(
      (await manageShijingUsers(request(`/${userId}/works/work-a/media?ref=${foreignRef}`))).status,
    ).toBe(404);
    expect(
      (await manageShijingUsers(request(`/${userId}/works/work-a/media?ref=unreferenced`))).status,
    ).toBe(404);
  });
  it('edits nicknames, disables login and invalidates existing sessions', async () => {
    expect(
      (await manageShijingUsers(request(`/${userId}`, 'PATCH', { displayName: '新昵称' }))).status,
    ).toBe(200);
    expect(
      (await manageShijingUsers(request(`/${userId}`, 'PATCH', { status: 'disabled' }))).status,
    ).toBe(200);
    expect(await lookupUserBySessionToken(token(userCookie))).toBeNull();
    await expect(
      loginShijingUser({ username: 'scholar', password: 'secret-user' }),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (await manageShijingUsers(request(`/${userId}`, 'PATCH', { status: 'active' }))).status,
    ).toBe(200);
    userCookie = (
      await loginShijingUser({ username: 'scholar', password: 'secret-user' })
    ).setCookie.split(';')[0];
  });
  it('resets passwords and revokes all sessions', async () => {
    expect(
      (
        await manageShijingUsers(
          request(`/${userId}/reset-password`, 'POST', { password: 'new-password' }),
        )
      ).status,
    ).toBe(200);
    expect(await lookupUserBySessionToken(token(userCookie))).toBeNull();
    await expect(
      loginShijingUser({ username: 'scholar', password: 'secret-user' }),
    ).rejects.toMatchObject({ status: 401 });
    userCookie = (
      await loginShijingUser({ username: 'scholar', password: 'new-password' })
    ).setCookie.split(';')[0];
    expect(
      (await manageShijingUsers(request(`/${userId}/revoke-sessions`, 'POST', {}))).status,
    ).toBe(200);
    expect(await lookupUserBySessionToken(token(userCookie))).toBeNull();
  });
  it('protects administrator accounts and returns 404 for absent users', async () => {
    for (const [suffix, method, body] of [
      ['', 'PATCH', { status: 'disabled' }],
      ['/reset-password', 'POST', { password: 'hijacked123' }],
      ['/revoke-sessions', 'POST', {}],
    ] as const) {
      expect((await manageShijingUsers(request(`/${adminId}${suffix}`, method, body))).status).toBe(
        409,
      );
    }
    expect((await manageShijingUsers(request('/missing'))).status).toBe(404);
  });
  it('requires the current password for personal changes and signs out all devices', async () => {
    const session = await loginShijingUser({ username: 'scholar', password: 'new-password' });
    const cookie = session.setCookie.split(';')[0];
    const req = (currentPassword: string) =>
      new Request('http://localhost/api/auth/password', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ currentPassword, password: 'changed-password' }),
      });
    expect((await changePassword(req('wrong-password'))).status).toBe(401);
    const changed = await changePassword(req('new-password'));
    expect(changed.status).toBe(200);
    expect(changed.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await lookupUserBySessionToken(token(cookie))).toBeNull();
    expect(
      (await loginShijingUser({ username: 'scholar', password: 'changed-password' })).user.username,
    ).toBe('scholar');
  });
  it('promotes only an explicitly named existing account and revokes its sessions', async () => {
    const session = await loginShijingUser({ username: 'legacy', password: 'legacy123' });
    await expect(promoteShijingAdmin(state.db, 'absent-user')).rejects.toThrow('用户不存在');
    const promoted = await promoteShijingAdmin(state.db, ' LEGACY ');
    expect(promoted).toMatchObject({ username: 'legacy', role: 'admin' });
    expect(await lookupUserBySessionToken(token(session.setCookie.split(';')[0]))).toBeNull();
  });
});
