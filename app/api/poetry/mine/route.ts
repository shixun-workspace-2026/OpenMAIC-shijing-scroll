import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { ownerApiError, ownerJson } from '@/lib/server/agent-runtime/route-response';
import {
  listActiveGenerationRuns,
  listStageMediaSummaries,
  runSnapshot,
} from '@/lib/server/generation/run/store';
import { listStageCoverRefs } from '@/lib/server/stage-cover';
import { withRequestOwner } from '@/lib/server/identity/with-owner';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  if (!isServerPersistenceConfigured()) return new Response('Not found', { status: 404 });
  return withRequestOwner(request, async ({ ownerId }, headers) => {
    headers.set('cache-control', 'no-store');
    try {
      // Personal works must stay owned even if a host exposes a shared library.
      const store = await getOwnerScopedDocumentStore(ownerId);
      const [stages, runs, stageRuns] = await Promise.all([
        store.listDocuments(),
        listActiveGenerationRuns(ownerId),
        typeof listStageMediaSummaries === 'function'
          ? listStageMediaSummaries(ownerId)
          : Promise.resolve({}),
      ]);
      const hasStageRuns = stageRuns && Object.keys(stageRuns).length > 0;
      const stageCovers = await listStageCoverRefs(stages.map((stage) => stage.id)).catch(() => ({}));
      const hasStageCovers = Object.keys(stageCovers).length > 0;
      return ownerJson(
        {
          stages,
          runs: runs.map(runSnapshot),
          ...(hasStageRuns ? { stageRuns } : {}),
          ...(hasStageCovers ? { stageCovers } : {}),
        },
        200,
        headers,
      );
    } catch {
      return ownerApiError('INTERNAL_ERROR', 500, '书斋暂时无法加载，请稍后重试。', headers);
    }
  });
}
