import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

const state = vi.hoisted(() => ({
  db: null as unknown as PGlite,
  ownerId: '',
  kind: 'user',
  storeFor: vi.fn(),
  runsFor: vi.fn(),
}));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({
    pool: state.db,
    withTransaction: (body: (tx: unknown) => Promise<unknown>) => state.db.transaction(body),
  }),
}));
vi.mock('@/lib/config/feature-flags', () => ({ isServerPersistenceConfigured: () => true }));
vi.mock('@/lib/server/identity/with-owner', () => ({
  withRequestOwner: async (
    _request: Request,
    handler: (principal: unknown, headers: Headers) => Promise<Response>,
  ) =>
    handler(
      { ownerId: state.ownerId, kind: state.kind },
      new Headers({ 'x-test-owner': state.ownerId }),
    ),
}));
vi.mock('@/lib/server/agent-runtime/owner-scoped-documents', () => ({
  getOwnerScopedDocumentStore: state.storeFor,
}));
vi.mock('@/lib/server/generation/run/store', () => ({
  listActiveGenerationRuns: state.runsFor,
  listStageMediaSummaries: async () => ({}),
  runSnapshot: (run: unknown) => run,
}));

import { registerShijingUser, ownerIdForUser } from '@/lib/server/shijing-auth';
import { PATCH } from '@/app/api/auth/me/route';
import { GET } from '@/app/api/poetry/mine/route';

let first: Awaited<ReturnType<typeof registerShijingUser>>;
let second: Awaited<ReturnType<typeof registerShijingUser>>;
beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://personal-study-test');
  state.db = new PGlite();
  first = await registerShijingUser({ username: 'first', password: 'secret1', displayName: '甲' });
  second = await registerShijingUser({
    username: 'second',
    password: 'secret2',
    displayName: '乙',
  });
});
afterAll(async () => {
  await state.db.close();
  vi.unstubAllEnvs();
});
beforeEach(() => {
  state.ownerId = ownerIdForUser(first.user.id);
  state.kind = 'user';
  state.storeFor.mockReset().mockImplementation(async (owner: string) => ({
    listDocuments: async () => [{ id: `${owner}-stage`, name: owner }],
  }));
  state.runsFor.mockReset().mockImplementation(async (owner: string) => [{ id: `${owner}-run` }]);
});
function patch(body: unknown, cookie = first.setCookie.split(';')[0]) {
  return PATCH(
    new Request('http://localhost/api/auth/me', {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

describe('personal study profile and ownership', () => {
  it('updates the signed-in nickname in SQL while preserving other accounts', async () => {
    const response = await patch({ displayName: '  青衫客  ' });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.json()).user.displayName).toBe('青衫客');
    const result = await state.db.query<{ username: string; display_name: string }>(
      'SELECT username, display_name FROM shijing_users ORDER BY username',
    );
    expect(result.rows).toEqual([
      { username: 'first', display_name: '青衫客' },
      { username: 'second', display_name: '乙' },
    ]);
  });
  it.each([
    { displayName: '' },
    { displayName: ' ' },
    { displayName: 'a'.repeat(33) },
    { displayName: '篡改', userId: 'another' },
  ])('rejects malformed/foreign-user update %j', async (body) => {
    expect((await patch(body)).status).toBe(400);
  });
  it('refuses guests and mismatched session/owner credentials', async () => {
    state.kind = 'anonymous';
    expect((await patch({ displayName: '游客' })).status).toBe(401);
    state.kind = 'user';
    expect((await patch({ displayName: '篡改' }, second.setCookie.split(';')[0])).status).toBe(401);
  });
  it('ignores supplied owner ids and lists the resolved owner only, including guests', async () => {
    const response = await GET(
      new Request(`http://localhost/api/poetry/mine?ownerId=${second.user.id}`),
    );
    expect(await response.json()).toEqual({
      stages: [{ id: `${state.ownerId}-stage`, name: state.ownerId }],
      runs: [{ id: `${state.ownerId}-run` }],
    });
    expect(state.storeFor).toHaveBeenLastCalledWith(state.ownerId);
    expect(state.runsFor).toHaveBeenLastCalledWith(state.ownerId);
    state.ownerId = 'anon:guest';
    state.kind = 'anonymous';
    const guest = await GET(new Request('http://localhost/api/poetry/mine'));
    expect((await guest.json()).stages[0].id).toBe('anon:guest-stage');
    expect(guest.headers.get('cache-control')).toBe('no-store');
  });
  it('returns a retryable failure with owner headers when storage fails', async () => {
    state.storeFor.mockRejectedValueOnce(new Error('database offline'));
    const response = await GET(new Request('http://localhost/api/poetry/mine'));
    expect(response.status).toBe(500);
    expect(response.headers.get('x-test-owner')).toBe(state.ownerId);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
