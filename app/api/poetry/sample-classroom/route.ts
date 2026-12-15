import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { isSameOriginJsonRequest } from '@/lib/persistence/owner-claim-http';
import { isStageIdTakenError } from '@/lib/persistence/owner-bound-document-store';
import { ownerWriteErrorResponse } from '@/lib/persistence/owner-merges';
import { buildSampleClassroom, SAMPLE_STAGE_PREFIX } from '@/lib/poetry/sample-classroom';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { ownerJson } from '@/lib/server/agent-runtime/route-response';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { sanitizeSceneContent } from '@/lib/server/sanitize-scene-content';
import { getStageAccessDb, readStageAccessIncludingDeleted } from '@/lib/server/stage-access';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  if (!isServerPersistenceConfigured()) {
    return Response.json({ error: '样课需要连接诗境数据库。' }, { status: 503 });
  }
  if (!isSameOriginJsonRequest(req)) {
    return Response.json({ error: '请从诗境站内打开样课。' }, { status: 403 });
  }

  return withRequestOwner(req, async (principal, headers) => {
    const { ownerId } = principal;
    headers.set('Cache-Control', 'no-store');
    try {
      const db = await getStageAccessDb();
      // This also finds a guest sample that has since been claimed into the account.
      const existing = await db.query<{ stage_id: string }>(
        `SELECT stage_id FROM stage_meta
           WHERE owner_id=$1 AND starts_with(stage_id, $2) AND deleted_at IS NULL
           ORDER BY stage_id LIMIT 1`,
        [ownerId, SAMPLE_STAGE_PREFIX],
      );
      if (existing.rows[0]) return ownerJson({ id: existing.rows[0].stage_id }, 200, headers);

      const store = await getOwnerScopedDocumentStore(principal);
      const ownerHash = createHash('sha256').update(ownerId).digest('hex').slice(0, 24);
      // Prefer a deterministic id so concurrent requests create one copy. Deleted ids
      // are tombstoned by the store, so reopening after a deletion creates a new copy.
      for (let attempt = 0; ; attempt++) {
        const id = `${SAMPLE_STAGE_PREFIX}${ownerHash}-${attempt}`;
        try {
          const document = sanitizeSceneContent(buildSampleClassroom(id));
          await store.createDocument(document);
          return ownerJson({ id }, 201, headers);
        } catch (error) {
          if (!isStageIdTakenError(error)) throw error;
          const current = await readStageAccessIncludingDeleted(id, db);
          if (!current || current.ownerId !== ownerId) throw error;
          if (!current.deletedAt) return ownerJson({ id }, 200, headers);
        }
      }
    } catch (error) {
      const refusal = ownerWriteErrorResponse(error, headers);
      if (refusal) return refusal;
      console.error('[poetry-sample] Could not open the sample classroom', error);
      return ownerJson({ error: '样课暂时无法打开，请稍后重试。' }, 503, headers);
    }
  });
}
