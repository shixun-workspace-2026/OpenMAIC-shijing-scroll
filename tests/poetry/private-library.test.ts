import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssetPrincipal, AssetStore } from '@openmaic/storage';
import {
  configureOwnerAuthentication,
  privateLibraryReadsEnabled,
  resetOwnerAuthenticationForTests,
} from '@/lib/server/identity/registry';
import { assetPrincipalForOwner, createOwnerAssetStore } from '@/lib/persistence/owner-assets';
import { boot, courseDocument, storeFor } from '../persistence/_stage-meta-tenancy-scenarios';

let db: PGlite;
const pool = {
  query: async <TRow>(sql: string, params?: unknown[]) =>
    (await db.query(sql, params)) as { rows: TRow[] },
  connect: async () => ({
    query: (sql: string, params?: unknown[]) => db.query(sql, params),
    release() {},
  }),
  end: async () => {},
};
function enablePrivacy() {
  configureOwnerAuthentication({
    privateLibrary: true,
    methods: [{ name: 'private-test', authenticate: async () => ({ status: 'not-applicable' }) }],
  });
}
beforeAll(async () => {
  vi.stubEnv('ASSET_S3_BUCKET', '');
  vi.stubEnv('DATABASE_URL', 'postgres://private-library-test');
  db = new PGlite();
  await boot(pool, 'postgres://private-library-test');
  await storeFor(pool, 'user:alice').saveDocument(courseDocument('private-alice'));
});
beforeEach(() => {
  resetOwnerAuthenticationForTests();
  enablePrivacy();
});
afterEach(() => resetOwnerAuthenticationForTests());
afterAll(async () => {
  await db.close();
  vi.unstubAllEnvs();
});

describe('private library host policy', () => {
  it('keeps direct document, scene and stage reads within the current owner', async () => {
    expect(privateLibraryReadsEnabled()).toBe(true);
    const alice = storeFor(pool, 'user:alice');
    const bob = storeFor(pool, 'user:bob');
    expect((await alice.loadDocument('private-alice'))?.stage.id).toBe('private-alice');
    expect(await bob.loadDocument('private-alice')).toBeNull();
    expect(await bob.getScene('private-alice', 'private-alice-scene')).toBeNull();
    expect(await bob.loadStage('private-alice')).toBeNull();
    expect(await bob.listDocuments()).toEqual([]);
  });
  it('also refuses an unrelated guest while the owner still reads their course', async () => {
    expect(await storeFor(pool, 'anon:guest').loadDocument('private-alice')).toBeNull();
  });
  it('retains the existing capability-by-id behavior for hosts without the policy', async () => {
    resetOwnerAuthenticationForTests();
    expect(privateLibraryReadsEnabled()).toBe(false);
    expect((await storeFor(pool, 'user:bob').loadDocument('private-alice'))?.stage.id).toBe(
      'private-alice',
    );
  });
  it('refuses direct foreign media reads, metadata and signed byte redirects', async () => {
    const alice = assetPrincipalForOwner('user:alice');
    const bob = assetPrincipalForOwner('user:bob');
    const resolve = vi.fn(async (principal: AssetPrincipal) =>
      principal.key === alice.key ? { data: new Uint8Array([1]) } : null,
    );
    const identify = vi.fn(async (principal: AssetPrincipal) =>
      principal.key === alice.key ? { id: 'media' } : null,
    );
    const resolveIndirect = vi.fn(async (principal: AssetPrincipal) =>
      principal.key === alice.key ? { url: 'https://example.test/private' } : null,
    );
    const store = createOwnerAssetStore(
      { resolve, identify, resolveIndirect } as unknown as AssetStore,
      {
        ownerId: 'user:bob',
        queryable: { query: async () => ({ rows: [{ principal: alice.key }] }) },
      },
    );
    expect(await store.resolve(bob, 'media')).toBeNull();
    expect(await store.identify(bob, 'media')).toBeNull();
    expect(await store.resolveIndirect!(bob, 'media', {} as never)).toBeNull();
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(identify).toHaveBeenCalledTimes(1);
    expect(resolveIndirect).toHaveBeenCalledTimes(1);
  });
});
