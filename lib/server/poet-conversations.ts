import { randomUUID } from 'node:crypto';
import { applySchemaMigrations, type SchemaMigrationSet } from '@openmaic/storage/pg-migrations';
import { fenceOwnerWrite } from '@/lib/persistence/owner-merges';
import {
  getServerPersistenceProvider,
  type ServerPersistenceProvider,
} from '@/lib/persistence/server-provider';
import type { PoetMessage, PoetThread, PoetThreadSummary } from '@/lib/poetry/poet-conversations';

const migrations: SchemaMigrationSet = {
  store: 'shijing-poet-threads',
  migrations: [
    {
      version: 1,
      name: 'baseline',
      up: `
        CREATE TABLE IF NOT EXISTS shijing_poet_threads (
          owner_id text NOT NULL,
          poet_slug text NOT NULL,
          id uuid NOT NULL,
          title text NOT NULL,
          messages jsonb NOT NULL,
          revision integer NOT NULL DEFAULT 1,
          updated_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (owner_id, poet_slug, id)
        );
        CREATE INDEX IF NOT EXISTS shijing_poet_threads_recent_idx
          ON shijing_poet_threads (owner_id, poet_slug, updated_at DESC, id);
      `,
    },
  ],
};

const initialized = new WeakMap<ServerPersistenceProvider, Promise<number[]>>();

export async function getPoetThreadStorage(): Promise<ServerPersistenceProvider> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error('Poet history database is unavailable');
  const provider = await getServerPersistenceProvider(connectionString);
  let ready = initialized.get(provider);
  if (!ready) {
    ready = applySchemaMigrations(provider.pool, migrations).catch((error: unknown) => {
      initialized.delete(provider);
      throw error;
    });
    initialized.set(provider, ready);
  }
  await ready;
  return provider;
}

interface SummaryRow extends Record<string, unknown> {
  id: string;
  title: string;
  updated_at: Date;
}

interface ThreadRow extends SummaryRow {
  revision: number;
  messages: PoetMessage[];
}

interface PoetThreadScope {
  ownerId: string;
  slug: string;
}

export interface StoredPoetThread {
  thread: PoetThread;
  revision: number;
}

function summary(row: SummaryRow): PoetThreadSummary {
  return { id: row.id, title: row.title, updatedAt: row.updated_at.toISOString() };
}

function storedThread(row: ThreadRow): StoredPoetThread {
  return {
    thread: { ...summary(row), messages: row.messages },
    revision: row.revision,
  };
}

export async function listPoetThreads(
  { pool }: ServerPersistenceProvider,
  { ownerId, slug }: PoetThreadScope,
): Promise<PoetThreadSummary[]> {
  const { rows } = await pool.query<SummaryRow>(
    `SELECT id, title, updated_at FROM shijing_poet_threads
      WHERE owner_id = $1 AND poet_slug = $2
      ORDER BY updated_at DESC, id DESC LIMIT 100`,
    [ownerId, slug],
  );
  return rows.map(summary);
}

export async function readPoetThread(
  { pool }: ServerPersistenceProvider,
  { ownerId, slug }: PoetThreadScope,
  id: string,
): Promise<StoredPoetThread | null> {
  const { rows } = await pool.query<ThreadRow>(
    `SELECT id, title, updated_at, messages, revision FROM shijing_poet_threads
      WHERE owner_id = $1 AND poet_slug = $2 AND id = $3`,
    [ownerId, slug, id],
  );
  return rows[0] ? storedThread(rows[0]) : null;
}

export function appendPoetTurn(
  { withTransaction }: ServerPersistenceProvider,
  { ownerId, slug }: PoetThreadScope,
  existing: StoredPoetThread | null,
  question: PoetMessage,
  answer: PoetMessage,
): Promise<PoetThread | null> {
  return withTransaction(async (tx) => {
    await fenceOwnerWrite(tx, ownerId);
    const messages = JSON.stringify([...(existing?.thread.messages ?? []), question, answer]);
    const result = existing
      ? await tx.query<ThreadRow>(
          `UPDATE shijing_poet_threads
            SET messages = $5::jsonb, revision = revision + 1, updated_at = now()
            WHERE owner_id = $1 AND poet_slug = $2 AND id = $3 AND revision = $4
            RETURNING id, title, updated_at, messages, revision`,
          [ownerId, slug, existing.thread.id, existing.revision, messages],
        )
      : await tx.query<ThreadRow>(
          `INSERT INTO shijing_poet_threads (owner_id, poet_slug, id, title, messages)
            VALUES ($1, $2, $3, $4, $5::jsonb)
            RETURNING id, title, updated_at, messages, revision`,
          [
            ownerId,
            slug,
            randomUUID(),
            Array.from(question.content.replace(/\s+/g, ' ')).slice(0, 36).join(''),
            messages,
          ],
        );
    return result.rows[0] ? storedThread(result.rows[0]).thread : null;
  });
}
