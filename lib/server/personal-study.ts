import type { StudyData } from '@/lib/poetry/study-cache';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import {
  listActiveGenerationRuns,
  listStageMediaSummaries,
  runSnapshot,
} from '@/lib/server/generation/run/store';
import { listStageCoverRefs } from '@/lib/server/stage-cover';

/**
 * Shared server-side loader for `/api/poetry/mine` and `/mine` SSR first-paint.
 * Returns stages sorted newest-first alongside active generation runs, media
 * summaries, and pre-resolved cover asset refs (no blob reads / no FFmpeg).
 */
export async function loadPersonalStudyForOwner(ownerId: string): Promise<StudyData> {
  const store = await getOwnerScopedDocumentStore(ownerId);
  const [stages, runs, stageRuns] = await Promise.all([
    store.listDocuments(),
    listActiveGenerationRuns(ownerId),
    typeof listStageMediaSummaries === 'function'
      ? listStageMediaSummaries(ownerId)
      : Promise.resolve({}),
  ]);
  const sortedStages = [...stages].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const hasStageRuns = stageRuns && Object.keys(stageRuns).length > 0;
  const stageCovers = await listStageCoverRefs(sortedStages.map((stage) => stage.id)).catch(
    () => ({}),
  );
  const hasStageCovers = Object.keys(stageCovers).length > 0;
  return {
    stages: sortedStages,
    runs: runs.map(runSnapshot),
    ...(hasStageRuns ? { stageRuns } : {}),
    ...(hasStageCovers ? { stageCovers } : {}),
  };
}
