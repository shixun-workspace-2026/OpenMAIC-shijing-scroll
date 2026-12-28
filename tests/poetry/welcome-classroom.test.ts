import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { loginShijingUser, ownerIdForUser, registerShijingUser } from '@/lib/server/shijing-auth';
import { SAMPLE_STAGE_PREFIX } from '@/lib/poetry/sample-classroom';
import { NextRequest } from 'next/server';

const identity = vi.hoisted(() => ({ ownerId: 'welcome-test-guest', kind: 'anonymous' }));
vi.mock('@/lib/server/identity/with-owner', () => ({
  withRequestOwner: async (_request: Request, handler: (principal: unknown, headers: Headers) => Promise<Response>) =>
    handler({ ...identity, roles: new Set(), assurance: 'verified' }, new Headers()),
}));
import { POST as register } from '@/app/api/auth/register/route';
import { POST as openSample } from '@/app/api/poetry/sample-classroom/route';

let db: PGlite;
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://welcome-classroom-test');
  vi.stubEnv('ASSET_S3_BUCKET', '');
  db = new PGlite();
  await db.waitReady;
  const pool = {
    query: (sql: string, values?: unknown[]) => db.query(sql, values),
    connect: async () => ({
      query: (sql: string, values?: unknown[]) => db.query(sql, values),
      release() {},
    }),
    async end() {},
  };
  await getServerPersistenceProvider(process.env.DATABASE_URL!, () => pool as never);
}, 30000);
afterAll(async () => { await db.close(); vi.unstubAllEnvs(); });

it('registers through the public route with one completed, private welcome classroom', async () => {
  const response = await register(new Request('http://localhost/api/auth/register', {
    method: 'POST',
    headers: { origin: 'http://localhost', 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'new-scholar', password: 'welcome-secret' }),
  }));
  expect(response.status).toBe(201);
  const result = await response.json();
  expect(result.courseCount).toBe(1);
  expect(response.headers.get('set-cookie')).toContain('shijing_session=');
  const store = await getOwnerScopedDocumentStore(result.ownerId);
  const courses = await store.listDocuments();
  expect(courses).toHaveLength(1);
  expect(courses[0].id).toMatch(new RegExp(`^${SAMPLE_STAGE_PREFIX}`));
  const document = await store.loadDocument(courses[0].id);
  expect(document?.stage.name).toBe('《枫桥夜泊》');
  expect(document?.scenes).toHaveLength(2);
  expect(document?.outline?.generationComplete).toBe(true);
  const meta = await db.query('SELECT is_public, generation_complete FROM stage_meta WHERE stage_id=$1', [courses[0].id]);
  expect(meta.rows).toEqual([{ is_public: false, generation_complete: true }]);
  await loginShijingUser({ username: 'new-scholar', password: 'welcome-secret' });
  expect(await store.listDocuments()).toHaveLength(1);
  identity.ownerId = result.ownerId;
  identity.kind = 'user';
  const reopened = await openSample(new NextRequest('http://localhost/api/poetry/sample-classroom', {
    method: 'POST', headers: { origin: 'http://localhost', 'content-type': 'application/json' },
  }));
  expect(reopened.status).toBe(200);
  expect(await reopened.json()).toEqual({ id: courses[0].id });
  expect(await store.listDocuments()).toHaveLength(1);
});

it('gives another account an independent copy and rolls back a refused registration', async () => {
  const other = await registerShijingUser({ username: 'other-scholar', password: 'other-secret' }, { welcomeClassroom: true });
  const owner = ownerIdForUser(other.user.id);
  const store = await getOwnerScopedDocumentStore(owner);
  const courses = await store.listDocuments();
  expect(courses).toHaveLength(1);
  const id = courses[0].id;
  const doc = (await store.loadDocument(id))!;
  await store.putStage(id, { ...doc.stage, name: '我的修改' });
  const others = await db.query<{ name: string }>('SELECT d.name FROM document_stages d JOIN stage_meta m ON m.stage_id=d.id WHERE m.owner_id<>$1', [owner]);
  expect(others.rows.every(row => row.name === '《枫桥夜泊》')).toBe(true);
  const before = await db.query('SELECT count(*)::int AS count FROM stage_meta');
  await expect(registerShijingUser({ username: 'other-scholar', password: 'other-secret' }, { welcomeClassroom: true })).rejects.toMatchObject({ code: 'USERNAME_TAKEN' });
  expect((await db.query('SELECT count(*)::int AS count FROM stage_meta')).rows).toEqual(before.rows);
  expect((await store.loadDocument(id))?.stage.name).toBe('我的修改');
});
