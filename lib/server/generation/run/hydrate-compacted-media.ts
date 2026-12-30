import { isConcreteMediaAddress } from '@openmaic/dsl';
import { poetryFrameElementId, poetryShotElementId } from '@/lib/poetry/media-plan';
import type { GenerationRunMediaState } from './types';
import type { StoredRun } from './store';

interface SceneElementLike {
  readonly id?: unknown;
  readonly type?: unknown;
  readonly top?: unknown;
  readonly left?: unknown;
  readonly src?: unknown;
  readonly mediaRef?: unknown;
  readonly poster?: unknown;
}

interface SceneRowLike {
  readonly scene_order: number;
  readonly data: unknown;
}

export interface CompactedMediaQueryable {
  query<Row = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

function usableAssetRef(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^ast_[A-Za-z0-9_-]+$/u.test(trimmed)) return trimmed;
  if (isConcreteMediaAddress(trimmed)) return trimmed;
  return undefined;
}

function readingOrder(a: SceneElementLike, b: SceneElementLike): number {
  const aTop = typeof a.top === 'number' ? a.top : 0;
  const bTop = typeof b.top === 'number' ? b.top : 0;
  if (Math.abs(aTop - bTop) > 24) return aTop - bTop;
  const aLeft = typeof a.left === 'number' ? a.left : 0;
  const bLeft = typeof b.left === 'number' ? b.left : 0;
  return aLeft - bLeft;
}

function extractSceneVisuals(rawData: unknown): {
  videos: Array<{ assetId: string; posterAssetId?: string }>;
  images: Array<{ assetId: string }>;
} {
  let parsed = rawData;
  if (typeof rawData === 'string') {
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return { videos: [], images: [] };
    }
  }
  const scene = parsed as { content?: { canvas?: { elements?: unknown } } } | null;
  const rawElements = Array.isArray(scene?.content?.canvas?.elements)
    ? (scene!.content!.canvas!.elements as SceneElementLike[])
    : [];

  const videos = rawElements
    .filter((el) => el?.type === 'video')
    .sort(readingOrder)
    .map((el) => {
      const assetId = usableAssetRef(el.mediaRef) ?? usableAssetRef(el.src);
      const posterAssetId = usableAssetRef(el.poster);
      return assetId ? { assetId, ...(posterAssetId ? { posterAssetId } : {}) } : null;
    })
    .filter((item): item is { assetId: string; posterAssetId?: string } => item !== null);

  const images = rawElements
    .filter((el) => el?.type === 'image')
    .sort(readingOrder)
    .map((el) => {
      const assetId = usableAssetRef(el.mediaRef) ?? usableAssetRef(el.src);
      return assetId ? { assetId } : null;
    })
    .filter((item): item is { assetId: string } => item !== null);

  return { videos, images };
}

/**
 * Pure reconstruction of `media` states from persisted `document_scenes` rows
 * when a completed generation run has already been compacted (its transient
 * `generation_run_steps` rows were deleted after the retention window).
 */
export function reconstructCompactedRunMedia(
  run: Pick<StoredRun, 'state' | 'stageId' | 'outline'>,
  sceneRows: readonly SceneRowLike[],
): Record<string, GenerationRunMediaState> {
  if (run.state !== 'completed' || !run.stageId || !run.outline || sceneRows.length === 0) {
    return {};
  }

  const hydrated: Record<string, GenerationRunMediaState> = {};
  const outlines = run.outline.outlines ?? [];
  const plan = run.outline.poetryPlan;
  const sortedScenes = [...sceneRows].sort((a, b) => a.scene_order - b.scene_order);
  const visualsByOrder = new Map<number, ReturnType<typeof extractSceneVisuals>>();
  const orderedVisuals = sortedScenes.map((row) => {
    const visuals = extractSceneVisuals(row.data);
    visualsByOrder.set(row.scene_order, visuals);
    return visuals;
  });

  const shotByElementId = new Map<string, NonNullable<typeof plan>['shots'][number]>();
  if (plan) {
    for (const shot of plan.shots) {
      shotByElementId.set(poetryShotElementId(plan, shot.id), shot);
    }
  }

  outlines.forEach((outline, idx) => {
    const visuals = visualsByOrder.get(outline.order) ?? orderedVisuals[idx];
    if (!visuals) return;

    const requests = outline.mediaGenerations ?? [];
    const videoReqs = requests.filter((req) => req.type === 'video' && !req.referenceOnly);
    const imageReqs = requests.filter((req) => req.type === 'image' && !req.referenceOnly);

    videoReqs.forEach((req, vIdx) => {
      const video = visuals.videos[vIdx];
      if (!video) return;
      hydrated[req.elementId] = {
        mediaType: 'video',
        status: 'done',
        assetId: video.assetId,
        ...(video.posterAssetId ? { posterAssetId: video.posterAssetId } : {}),
      };
      const planShot = shotByElementId.get(req.elementId);
      if (planShot && video.posterAssetId) {
        const frameId = poetryFrameElementId(planShot.startFrameId);
        if (!hydrated[frameId]) {
          hydrated[frameId] = {
            mediaType: 'image',
            status: 'done',
            assetId: video.posterAssetId,
          };
        }
      }
    });

    imageReqs.forEach((req, iIdx) => {
      const image = visuals.images[iIdx];
      if (!image) return;
      hydrated[req.elementId] = {
        mediaType: 'image',
        status: 'done',
        assetId: image.assetId,
      };
    });
  });

  // Fallback for poetry plans whose scene/outline order did not align 1:1.
  if (plan && Object.keys(hydrated).length === 0) {
    const allVideos = orderedVisuals.flatMap((v) => v.videos);
    const allImages = orderedVisuals.flatMap((v) => v.images);
    let vCursor = 0;
    let iCursor = 0;
    for (const shot of plan.shots) {
      if (shot.method === 'still') {
        const img = allImages[iCursor++];
        if (!img) continue;
        const frameId = poetryFrameElementId(shot.startFrameId);
        hydrated[frameId] = { mediaType: 'image', status: 'done', assetId: img.assetId };
      } else {
        const vid = allVideos[vCursor++];
        if (!vid) continue;
        const shotElId = poetryShotElementId(plan, shot.id);
        hydrated[shotElId] = {
          mediaType: 'video',
          status: 'done',
          assetId: vid.assetId,
          ...(vid.posterAssetId ? { posterAssetId: vid.posterAssetId } : {}),
        };
        if (vid.posterAssetId) {
          const frameId = poetryFrameElementId(shot.startFrameId);
          if (!hydrated[frameId]) {
            hydrated[frameId] = {
              mediaType: 'image',
              status: 'done',
              assetId: vid.posterAssetId,
            };
          }
        }
      }
    }
  }

  return hydrated;
}

export async function hydrateCompactedRunMediaFromStage(
  run: StoredRun,
  queryable: CompactedMediaQueryable,
): Promise<Record<string, GenerationRunMediaState>> {
  if (run.state !== 'completed' || !run.stageId || !run.outline) return {};
  const result = await queryable.query<SceneRowLike>(
    'SELECT scene_order, data FROM document_scenes WHERE stage_id = $1 ORDER BY scene_order ASC',
    [run.stageId],
  );
  return reconstructCompactedRunMedia(run, result.rows);
}
