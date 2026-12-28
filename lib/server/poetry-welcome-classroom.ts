import { createHash } from 'node:crypto';
import type { Queryable } from '@openmaic/storage/document/pg';
import { buildSampleClassroom, SAMPLE_STAGE_PREFIX } from '@/lib/poetry/sample-classroom';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';

/** Register a new account in the same transaction as its independent, private sample. */
export async function createWelcomeClassroom<T>(
  ownerId: string,
  register: (db: Queryable) => Promise<T>,
): Promise<T> {
  const ownerHash = createHash('sha256').update(ownerId).digest('hex').slice(0, 24);
  const id = `${SAMPLE_STAGE_PREFIX}${ownerHash}-0`;
  const store = await getOwnerScopedDocumentStore(ownerId);
  let result!: T;
  await store.createDocument(buildSampleClassroom(id), {
    inTransaction: async (db) => { result = await register(db); },
  });
  return result;
}
