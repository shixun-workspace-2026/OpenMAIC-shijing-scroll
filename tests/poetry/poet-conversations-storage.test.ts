import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { expect, it, vi } from 'vitest';
import type { PoetMessage } from '@/lib/poetry/poet-conversations';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  appendPoetTurn,
  getPoetThreadStorage,
  listPoetThreads,
  readPoetThread,
} from '@/lib/server/poet-conversations';

function message(role: PoetMessage['role'], content: string): PoetMessage {
  return { id: randomUUID(), role, content };
}

it('persists a thread by owner and poet and refuses to overwrite a newer reply', async () => {
  const db = new PGlite();
  try {
    await db.waitReady;
    const connectionString = `postgres://poet-thread-${randomUUID()}`;
    vi.stubEnv('DATABASE_URL', connectionString);
    vi.stubEnv('ASSET_S3_BUCKET', '');
    const query = (sql: string, values?: unknown[]) => db.query(sql, values);
    await getServerPersistenceProvider(
      connectionString,
      () =>
        ({
          query,
          connect: async () => ({ query, release() {} }),
          end: async () => {},
        }) as never,
    );

    const scope = { ownerId: 'anon:reader', slug: 'li-bai' };
    const initial = [
      message('user', '这句诗何意？'),
      message('assistant', '可从比喻入手。'),
    ] as const;
    const storage = await getPoetThreadStorage();
    const fresh = await appendPoetTurn(storage, scope, null, ...initial);
    if (!fresh) throw new Error('Expected a saved thread');
    expect(await listPoetThreads(storage, scope)).toEqual([
      { id: fresh.id, title: initial[0].content, updatedAt: fresh.updatedAt },
    ]);
    expect(await listPoetThreads(storage, { ...scope, ownerId: 'anon:other' })).toEqual([]);
    expect(await readPoetThread(storage, { ...scope, slug: 'wang-wei' }, fresh.id)).toBeNull();
    expect(await readPoetThread(storage, { ...scope, ownerId: 'anon:other' }, fresh.id)).toBeNull();

    const snapshot = await readPoetThread(storage, scope, fresh.id);
    if (!snapshot) throw new Error('Expected to read the saved thread');
    const next = [
      message('user', '再说说声音。'),
      message('assistant', '留意句末的节奏。'),
    ] as const;
    expect((await appendPoetTurn(storage, scope, snapshot, ...next))?.messages).toEqual([
      ...initial,
      ...next,
    ]);
    expect(await appendPoetTurn(storage, scope, snapshot, ...next)).toBeNull();
    expect((await readPoetThread(storage, scope, fresh.id))?.thread.messages).toEqual([
      ...initial,
      ...next,
    ]);
  } finally {
    vi.unstubAllEnvs();
    await db.close();
  }
}, 20_000);
