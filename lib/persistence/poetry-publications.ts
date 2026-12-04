import { changeAssetRoots } from '@openmaic/storage/asset/pg';
import type { Queryable, WithTransaction } from '@openmaic/storage/document/pg';

export const PUBLICATION_ROOT_KIND = 'shijing-publication';
export const publicationPrincipal = (id: string) => `shijing-publication:${id}`;
export const publicationRootId = (id: string, revision: number) => `${id}:${revision}`;
const ready = new WeakMap<object, Promise<void>>();

export async function ensurePublicationSchema(provider: {
  pool: object;
  withTransaction: WithTransaction;
}) {
  const previous = ready.get(provider.pool);
  if (previous) return previous;
  const promise = provider
    .withTransaction(async (tx) => {
      await tx.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('shijing.publications.schema.v1', 0))",
      );
      await tx.query(`CREATE TABLE IF NOT EXISTS shijing_publications (
      id TEXT PRIMARY KEY,
      stage_id TEXT NOT NULL UNIQUE,
      owner_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('published','withdrawn','removed')),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      author_name TEXT NOT NULL,
      cover_ref TEXT,
      cover_source TEXT,
      revision INTEGER NOT NULL DEFAULT 1,
      scene_count INTEGER NOT NULL DEFAULT 0,
      published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      payload JSONB NOT NULL DEFAULT '{}',
      asset_ids TEXT[] NOT NULL DEFAULT '{}'
    )`);
      await tx.query(
        'CREATE INDEX IF NOT EXISTS shijing_publications_owner_idx ON shijing_publications(owner_id, stage_id)',
      );
      await tx.query(
        "CREATE INDEX IF NOT EXISTS shijing_publications_public_idx ON shijing_publications(published_at DESC, id) WHERE status = 'published'",
      );
    })
    .catch((error) => {
      ready.delete(provider.pool);
      throw error;
    });
  ready.set(provider.pool, promise);
  return promise;
}

/** A separate, post-document-delete transaction: never combine roots with document reference maintenance. */
export async function cleanupDeletedPublicationsIn(
  tx: Queryable,
  stageIds?: string[],
): Promise<void> {
  const exists = await tx.query("SELECT to_regclass('shijing_publications') AS relation");
  if (!exists.rows[0]?.relation || stageIds?.length === 0) return;
  const result = await tx.query<{ id: string; revision: number; asset_ids: string[] }>(
    `
    SELECT p.id, p.revision, p.asset_ids FROM shijing_publications p
    WHERE ($1::text[] IS NULL OR p.stage_id = ANY($1::text[]))
      AND (NOT EXISTS (SELECT 1 FROM stage_meta m JOIN document_stages s ON s.id=m.stage_id
        WHERE m.stage_id=p.stage_id AND m.owner_id=p.owner_id AND m.deleted_at IS NULL))
      AND (p.status = 'published' OR cardinality(p.asset_ids) > 0)
    ORDER BY p.id FOR UPDATE`,
    [stageIds ?? null],
  );
  if (!result.rows.length) return;
  await changeAssetRoots(tx, {
    remove: result.rows.map((row) => ({
      rootKind: PUBLICATION_ROOT_KIND,
      rootId: publicationRootId(row.id, row.revision),
      assetIds: row.asset_ids,
    })),
    principals: result.rows.map((row) => publicationPrincipal(row.id)),
  });
  await tx.query(
    "UPDATE shijing_publications SET status='withdrawn', payload='{}', asset_ids='{}', cover_ref=NULL, updated_at=now() WHERE id=ANY($1::text[])",
    [result.rows.map((row) => row.id)],
  );
}
