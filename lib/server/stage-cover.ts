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

/**
 * Prefer the first valid video's decoded opening frame. Missing/legacy posters
 * are repaired once and remain owned document assets, so subsequent reads reuse them.
 */
export async function listStageCoverRefs(
  stageIds: readonly string[],
): Promise<Record<string, string>> {
  const uniqueIds = Array.from(new Set(stageIds.filter(Boolean)));
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!uniqueIds.length || !databaseUrl) return {};

  const persistence = await getServerPersistenceProvider(databaseUrl);
  const result = await persistence.pool.query<{ stage_id: string; data: unknown }>(
    `
    SELECT stage_id, data
    FROM document_scenes
    WHERE stage_id = ANY($1::text[])
    ORDER BY stage_id, scene_order, id
    `,
    [uniqueIds],
  );

  const firstImage = new Map<string, string>();
  const videoStages = new Set<string>();

  for (const row of result.rows) {
    const stageId = String(row.stage_id);
    const scene = asRecord(typeof row.data === 'string' ? JSON.parse(row.data) : row.data);
    const elements = asRecord(asRecord(scene.content).canvas).elements;
    if (Array.isArray(elements) && elements.some((el) => asRecord(el).type === 'video'))
      videoStages.add(stageId);
    const { image } = extractSceneCoverCandidates(row.data);
    if (image && !firstImage.has(stageId)) {
      firstImage.set(stageId, image);
    }
  }

  const covers: Record<string, string> = {};
  // Bound video decoding: opening a library must not launch dozens of FFmpeg processes.
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(2, uniqueIds.length) }, async () => {
      while (next < uniqueIds.length) {
        const stageId = uniqueIds[next++];
        if (videoStages.has(stageId)) {
          try {
            const frame = await ensureStageFirstFrame(stageId);
            if (frame) covers[stageId] = frame;
          } catch (error) {
            console.warn(`First-frame cover unavailable for ${stageId}:`, error);
          }
          continue;
        }
        const image = firstImage.get(stageId);
        if (!image) continue;
        if (isExternalOrStaticImageRef(image)) {
          covers[stageId] = image;
          continue;
        }
        const accessible = await persistence.pool.query<{ owner_id: string }>(
          'SELECT owner_id FROM stage_meta WHERE stage_id=$1 AND deleted_at IS NULL',
          [stageId],
        );
        const owner = accessible.rows[0]?.owner_id;
        if (!owner) continue;
        const asset = await persistence.pool.query(
          "SELECT id FROM asset_entries WHERE id=$1 AND principal=ANY($2::text[]) AND mime LIKE 'image/%'",
          [image, assetReferencePrincipalsForOwner(owner)],
        );
        if (asset.rows.length) covers[stageId] = image;
      }
    }),
  );
  return covers;
}
