import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { assetReferencePrincipalsForOwner } from '@/lib/persistence/owner-assets';
import { getOwnerScopedDocumentStore } from './agent-runtime/owner-scoped-documents';
import { storeGeneratedAssetOrThrow } from './store-generated-asset';
import { extractVideoFirstFrame } from './video-first-frame';

const pending = new Map<string, Promise<string | null>>();

export function ensureStageFirstFrame(stageId: string): Promise<string | null> {
  const key = `${process.env.DATABASE_URL}:${stageId}`;
  const existing = pending.get(key);
  if (existing) return existing;
  const work = repair(stageId).finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}

async function repair(stageId: string): Promise<string | null> {
  const p = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const source = await p.pool.query<{
    owner_id: string;
    scene_id: string;
    element: { id: string; src?: string; mediaRef?: string; poster?: string };
  }>(
    `SELECT m.owner_id,s.id AS scene_id,v.element FROM stage_meta m
     JOIN document_scenes s ON s.stage_id=m.stage_id
     CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.data->'content'->'canvas'->'elements','[]'::jsonb)) WITH ORDINALITY AS v(element,n)
     WHERE m.stage_id=$1 AND m.deleted_at IS NULL AND v.element->>'type'='video'
     ORDER BY s.scene_order,s.id,v.n`,
    [stageId],
  );
  for (const row of source.rows) {
    const ref = row.element.mediaRef || row.element.src;
    if (!ref) continue;
    const entries = await p.pool.query<{ id: string; principal: string; content_hash: string }>(
      "SELECT id,principal,content_hash FROM asset_entries WHERE id=$1 AND principal=ANY($2::text[]) AND mime LIKE 'video/%'",
      [ref, assetReferencePrincipalsForOwner(row.owner_id)],
    );
    let video = entries.rows[0];
    let localBytes: Uint8Array | undefined;
    if (!video && /^\/poetry\/.+\.mp4$/.test(ref)) {
      // Bundled sample videos are local, never fetch a user-supplied URL.
      try {
        const root = await realpath(path.join(process.cwd(), 'public', 'poetry'));
        const file = await realpath(path.join(process.cwd(), 'public', ref));
        if (!file.startsWith(root + path.sep)) continue;
        localBytes = await readFile(file);
        video = {
          id: ref,
          principal: '',
          content_hash: `sha256-${createHash('sha256').update(localBytes).digest('hex')}`,
        };
      } catch {
        continue;
      }
    }
    if (!video) continue;
    if (row.element.poster) {
      const cached = await p.pool.query<{ id: string; principal: string }>(
        `SELECT id,principal FROM asset_entries WHERE id=$1 AND principal=ANY($2::text[]) AND mime='image/jpeg'
         AND meta->>'firstFrameOf'=$3`,
        [row.element.poster, assetReferencePrincipalsForOwner(row.owner_id), video.content_hash],
      );
      if (cached.rows[0]) {
        try {
          const frame = await p.assetStore.resolve(
            { key: cached.rows[0].principal },
            cached.rows[0].id,
          );
          if (frame?.bytes[0] === 255 && frame.bytes[1] === 216) return cached.rows[0].id;
        } catch {
          /* A metadata row without readable image bytes must be repaired too. */
        }
      }
    }
    let jpeg: Uint8Array;
    try {
      const bytes =
        localBytes ?? (await p.assetStore.resolve({ key: video.principal }, video.id))?.bytes;
      if (!bytes) continue;
      jpeg = await extractVideoFirstFrame(bytes);
    } catch (error) {
      console.warn(`Skipping unreadable video ${ref} when extracting ${stageId}'s cover:`, error);
      continue;
    }
    const coverId = await storeGeneratedAssetOrThrow({
      ownerId: row.owner_id,
      stageId,
      bytes: jpeg,
      mimeType: 'image/jpeg',
      kind: 'poster',
      firstFrameOf: video.content_hash,
    });
    const store = await getOwnerScopedDocumentStore(row.owner_id);
    const changed = await store.mutateScene(stageId, row.scene_id, (scene) => {
      if (!scene || scene.content.type !== 'slide') return null;
      const element = scene.content.canvas.elements.find((el) => el.id === row.element.id);
      if (!element || element.type !== 'video' || (element.mediaRef || element.src) !== ref)
        return null;
      element.poster = coverId;
      return scene;
    });
    return changed ? coverId : null;
  }
  return null;
}
