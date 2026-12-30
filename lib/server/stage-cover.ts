import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { ensureStageFirstFrame } from './stage-first-frame';
import { assetReferencePrincipalsForOwner } from '@/lib/persistence/owner-assets';

type RecordValue = Record<string, unknown>;

const DECORATIVE_ASSET_PATTERN = /^\/poetry\/(?:stage-corners|characters|icons|ui)\//i;

function asRecord(value: unknown): RecordValue {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordValue) : {};
}

export function isUsableCoverRef(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (DECORATIVE_ASSET_PATTERN.test(trimmed)) return false;
  if (/^data:image\/svg/i.test(trimmed)) return false;
  return true;
}

export function isExternalOrStaticImageRef(ref: string): boolean {
  return /^https?:\/\//i.test(ref) || /^\/poetry\//.test(ref) || /^data:image\//i.test(ref);
}

/**
 * Extract the best AI-generated cover candidates from a single raw `document_scenes.data` entry.
 * Prefers poetry-film video posters (guaranteed scenic 16:9 keyframes), then slide images,
 * then slide image backgrounds.
 */
export function extractSceneCoverCandidates(rawScene: unknown): {
  poster: string | null;
  image: string | null;
} {
  let parsed: unknown = rawScene;
  if (typeof rawScene === 'string') {
    try {
      parsed = JSON.parse(rawScene);
    } catch {
      return { poster: null, image: null };
    }
  }

  const scene = asRecord(parsed);
  const content = asRecord(scene.content);
  const canvas = asRecord(content.canvas);
  const elements = Array.isArray(canvas.elements) ? canvas.elements : [];

  let poster: string | null = null;
  let image: string | null = null;

  for (const rawEl of elements) {
    const el = asRecord(rawEl);
    if (el.type === 'video' && !poster && isUsableCoverRef(el.poster)) {
      poster = el.poster.trim();
    } else if (el.type === 'image' && !image && isUsableCoverRef(el.src)) {
      image = el.src.trim();
    }
    if (poster && image) break;
  }

  if (!image) {
    const bg = asRecord(canvas.background);
    const bgImg = asRecord(bg.image);
    if (bg.type === 'image' && isUsableCoverRef(bgImg.src)) {
      image = bgImg.src.trim();
    }
  }

  return { poster, image };
}

/**
 * Pick the best default cover from an already-published plaza snapshot payload
 * (`{ scenes, filmManifest }`), ensuring private asset IDs exist in `allowedAssetIds`.
 */
export function extractCoverFromPublicPayload(
  rawPayload: unknown,
  allowedAssetIds?: readonly string[],
): string | null {
  let parsed: unknown = rawPayload;
  if (typeof rawPayload === 'string') {
    try {
      parsed = JSON.parse(rawPayload);
    } catch {
      return null;
    }
  }

  const data = asRecord(parsed);
  const allowed = allowedAssetIds ? new Set(allowedAssetIds) : null;
  const isAccessible = (ref: unknown): ref is string => {
    if (!isUsableCoverRef(ref)) return false;
    const trimmed = ref.trim();
    if (!allowed || isExternalOrStaticImageRef(trimmed)) return true;
    return allowed.has(trimmed);
  };

  const filmManifest = asRecord(data.filmManifest);
  const shots = Array.isArray(filmManifest.shots) ? filmManifest.shots : [];
  for (const rawShot of shots) {
    const shot = asRecord(rawShot);
    if (isAccessible(shot.posterRef)) {
      return shot.posterRef.trim();
    }
  }

  const scenes = Array.isArray(data.scenes) ? data.scenes : [];
  for (const rawScene of scenes) {
    const scene = asRecord(rawScene);
    const media = Array.isArray(scene.media) ? scene.media : [];
    for (const rawItem of media) {
      const item = asRecord(rawItem);
      if (item.kind === 'image' && isAccessible(item.ref)) {
        return item.ref.trim();
      }
    }
  }

  return null;
}

const backgroundRepairQueue: string[] = [];
const backgroundRepairQueued = new Set<string>();
let backgroundRepairRunning = false;

/**
 * Schedule legacy video first-frame extraction out of band so listing `/api/poetry/mine`
 * never blocks on FFmpeg decoding. Processes at most one stage at a time in the background.
 */
function scheduleBackgroundFirstFrameRepairs(stageIds: readonly string[]): void {
  let added = false;
  for (const stageId of stageIds) {
    if (!stageId || backgroundRepairQueued.has(stageId)) continue;
    backgroundRepairQueued.add(stageId);
    backgroundRepairQueue.push(stageId);
    added = true;
  }
  if (!added || backgroundRepairRunning) return;
  backgroundRepairRunning = true;
  void (async () => {
    try {
      while (backgroundRepairQueue.length > 0) {
        const nextId = backgroundRepairQueue.shift()!;
        try {
          await ensureStageFirstFrame(nextId);
        } catch (error) {
          console.warn(`Background first-frame repair failed for ${nextId}:`, error);
        } finally {
          backgroundRepairQueued.delete(nextId);
        }
      }
    } finally {
      backgroundRepairRunning = false;
    }
  })();
}

/**
 * Fast-path batch cover lookup for `/api/poetry/mine`.
 *
 * Returns persisted video posters (or slide images) in 3 small batch SQL queries
 * without reading binary blobs or invoking FFmpeg on the request path. Any legacy
 * video stage still missing its opening-frame poster is repaired asynchronously in
 * the background and picked up on subsequent loads.
 */
export async function listStageCoverRefs(
  stageIds: readonly string[],
): Promise<Record<string, string>> {
  const uniqueIds = Array.from(new Set(stageIds.filter(Boolean)));
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!uniqueIds.length || !databaseUrl) return {};

  const persistence = await getServerPersistenceProvider(databaseUrl);
  const [scenesRes, metaRes] = await Promise.all([
    persistence.pool.query<{ stage_id: string; data: unknown }>(
      `
      SELECT stage_id, data
      FROM document_scenes
      WHERE stage_id = ANY($1::text[])
      ORDER BY stage_id, scene_order, id
      `,
      [uniqueIds],
    ),
    persistence.pool.query<{ stage_id: string; owner_id: string }>(
      'SELECT stage_id, owner_id FROM stage_meta WHERE stage_id = ANY($1::text[]) AND deleted_at IS NULL',
      [uniqueIds],
    ),
  ]);

  const ownerByStage = new Map<string, string>();
  for (const row of metaRes.rows) {
    ownerByStage.set(String(row.stage_id), String(row.owner_id));
  }

  const firstPoster = new Map<string, string>();
  const firstImage = new Map<string, string>();
  const videoStages = new Set<string>();

  for (const row of scenesRes.rows) {
    const stageId = String(row.stage_id);
    const scene = asRecord(typeof row.data === 'string' ? JSON.parse(row.data) : row.data);
    const elements = asRecord(asRecord(scene.content).canvas).elements;
    if (Array.isArray(elements) && elements.some((el) => asRecord(el).type === 'video')) {
      videoStages.add(stageId);
    }
    const { poster, image } = extractSceneCoverCandidates(row.data);
    if (poster && !firstPoster.has(stageId)) {
      firstPoster.set(stageId, poster);
    }
    if (image && !firstImage.has(stageId)) {
      firstImage.set(stageId, image);
    }
  }

  // Batch-verify all candidate internal asset IDs in a single query (no blob reads, no N+1)
  const assetIdsToVerify = new Set<string>();
  for (const ref of firstPoster.values()) {
    if (!isExternalOrStaticImageRef(ref)) assetIdsToVerify.add(ref);
  }
  for (const ref of firstImage.values()) {
    if (!isExternalOrStaticImageRef(ref)) assetIdsToVerify.add(ref);
  }

  const validAssetPrincipals = new Map<string, Set<string>>();
  if (assetIdsToVerify.size > 0) {
    const assetRes = await persistence.pool.query<{ id: string; principal: string }>(
      `SELECT e.id, e.principal
       FROM asset_entries e
       JOIN asset_blobs b ON b.content_hash = e.content_hash
       WHERE e.id = ANY($1::text[]) AND e.mime LIKE 'image/%'`,
      [Array.from(assetIdsToVerify)],
    );
    for (const row of assetRes.rows) {
      let set = validAssetPrincipals.get(row.id);
      if (!set) {
        set = new Set<string>();
        validAssetPrincipals.set(row.id, set);
      }
      set.add(row.principal);
    }
  }

  const isRefAccessibleForStage = (stageId: string, ref: string | undefined): ref is string => {
    if (!ref) return false;
    if (isExternalOrStaticImageRef(ref)) return true;
    const owner = ownerByStage.get(stageId);
    if (!owner) return false;
    const principals = validAssetPrincipals.get(ref);
    if (!principals) return false;
    return assetReferencePrincipalsForOwner(owner).some((p) => principals.has(p));
  };

  const covers: Record<string, string> = {};
  const needsBackgroundRepair: string[] = [];

  for (const stageId of uniqueIds) {
    const poster = firstPoster.get(stageId);
    const image = firstImage.get(stageId);
    if (isRefAccessibleForStage(stageId, poster)) {
      covers[stageId] = poster;
      continue;
    }
    if (isRefAccessibleForStage(stageId, image)) {
      covers[stageId] = image;
    }
    if (videoStages.has(stageId)) {
      needsBackgroundRepair.push(stageId);
    }
  }

  if (needsBackgroundRepair.length > 0) {
    scheduleBackgroundFirstFrameRepairs(needsBackgroundRepair);
  }

  return covers;
}
