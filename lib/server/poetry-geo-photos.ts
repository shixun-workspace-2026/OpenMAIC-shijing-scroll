import { createHash } from 'node:crypto';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { lookupCuratedGeoPhotos } from '@/lib/poetry/geo-photo-catalog';
import {
  PHOTO_POLICY_VERSION,
  matchesPhotoPoi,
  type GeoPhoto,
  type PhotoProfile,
} from '@/lib/poetry/geo-photo-policy';
import type { Queryable } from './shijing-auth';
import { AccountRequestError } from './shijing-account-route';
import { filterDownloadableGeoPhotos, reviewGeoPhotos } from './poetry-geo-photo-review';

export { filterDownloadableGeoPhotos } from './poetry-geo-photo-review';

export const photoId = (url: string) => createHash('sha256').update(url).digest('hex');
export interface GalleryState {
  selected: GeoPhoto[] | null;
  reviewed: GeoPhoto[];
  blocked: string[];
  expiresAt: number;
  revision: number;
  candidates: GeoPhoto[];
  candidatesAt: number;
}
const empty = (): GalleryState => ({
  selected: null,
  reviewed: [],
  blocked: [],
  expiresAt: 0,
  revision: 0,
  candidates: [],
  candidatesAt: 0,
});
const SCHEMA = Symbol.for('openmaic.poetry-geo-gallery.schema-v1');
const globalGallery = globalThis as typeof globalThis & { [SCHEMA]?: Promise<void> };
async function pool() {
  if (!process.env.DATABASE_URL?.trim()) return null;
  return (await getServerPersistenceProvider(process.env.DATABASE_URL.trim())).pool;
}
export async function ensureGallerySchema(tx?: Queryable): Promise<void> {
  const create = async () => {
    const db = tx ?? (await pool());
    if (!db) return;
    await db.query(`CREATE TABLE IF NOT EXISTS poetry_geo_galleries (
      place_key TEXT PRIMARY KEY,
      revision INTEGER NOT NULL DEFAULT 0,
      selected_json JSONB,
      blocked_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      candidates_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      candidates_at TIMESTAMPTZ,
      reviewed_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      review_expires_at TIMESTAMPTZ,
      policy_version TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    await db.query(`CREATE TABLE IF NOT EXISTS poetry_geo_photo_uploads (
      upload_id UUID PRIMARY KEY,
      bytes BYTEA NOT NULL,
      mime_type TEXT NOT NULL CHECK (mime_type = 'image/jpeg'),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  };
  // A caller's transaction owns its DDL; never share a promise for uncommitted DDL.
  if (tx) return create();
  if (!globalGallery[SCHEMA])
    globalGallery[SCHEMA] = create().catch((e) => {
      delete globalGallery[SCHEMA];
      throw e;
    });
  await globalGallery[SCHEMA];
}
export function curatedPhotos(profile: PhotoProfile): GeoPhoto[] {
  return lookupCuratedGeoPhotos(profile.key).map((p) => ({ ...p, id: photoId(p.imageUrl) }));
}
export function galleryPhotos(
  state: Pick<GalleryState, 'selected' | 'reviewed' | 'blocked' | 'expiresAt'>,
  catalog: readonly GeoPhoto[],
): GeoPhoto[] {
  const selected =
    state.selected ??
    (catalog.length ? catalog : state.expiresAt > Date.now() ? state.reviewed : []);
  const seen = new Set(state.blocked);
  return selected
    .filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    })
    .slice(0, 4);
}
export function validateGallerySelection(
  candidates: readonly GeoPhoto[],
  ids: readonly string[],
  blocked: readonly string[],
): GeoPhoto[] {
  if (ids.length > 4 || new Set(ids).size !== ids.length)
    throw new AccountRequestError(400, '精选图片最多四张且不能重复。');
  const available = new Map(candidates.map((p) => [p.id, p]));
  return ids.map((id) => {
    const p = available.get(id);
    if (!p || blocked.includes(id))
      throw new AccountRequestError(400, '所选图片不可用或已被屏蔽。');
    return { ...p, review: 'human' };
  });
}
export async function readGalleryState(
  profile: PhotoProfile,
  tx?: Queryable,
): Promise<GalleryState> {
  const db = tx ?? (await pool());
  if (!db) return empty();
  const result = await db.query(`SELECT * FROM poetry_geo_galleries WHERE place_key = $1`, [
    profile.key,
  ]);
  const row = result.rows[0];
  if (!row) return empty();
  return {
    selected: row.selected_json as GeoPhoto[] | null,
    reviewed: row.policy_version === PHOTO_POLICY_VERSION ? (row.reviewed_json as GeoPhoto[]) : [],
    blocked: row.blocked_json as string[],
    revision: Number(row.revision),
    candidates: row.candidates_json as GeoPhoto[],
    candidatesAt: row.candidates_at ? new Date(row.candidates_at as string | Date).getTime() : 0,
    expiresAt:
      row.policy_version === PHOTO_POLICY_VERSION && row.review_expires_at
        ? new Date(row.review_expires_at as string | Date).getTime()
        : 0,
  };
}
export async function collectPhotoCandidates(profile: PhotoProfile): Promise<GeoPhoto[]> {
  const candidates: GeoPhoto[] = [];
  const seen = new Set<string>();
  const add = (p: Omit<GeoPhoto, 'id' | 'review'>) => {
    if (!/^https?:\/\//i.test(p.imageUrl) || seen.has(p.imageUrl)) return;
    seen.add(p.imageUrl);
    candidates.push({ ...p, id: photoId(p.imageUrl), review: 'vision' });
  };
  if (process.env.AMAP_WEB_KEY?.trim()) {
    // Sequential bounded queries respect provider QPS and do not stop at the first result.
    for (const keyword of profile.queries.slice(0, 2)) {
      try {
        const params = new URLSearchParams({
          key: process.env.AMAP_WEB_KEY.trim(),
          keywords: keyword,
          extensions: 'all',
          offset: '5',
          page: '1',
          ...(profile.city ? { city: profile.city, citylimit: 'true' } : {}),
        });
        const response = await fetch(`https://restapi.amap.com/v3/place/text?${params}`, {
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) continue;
        const data = await response.json();
        if (data.status !== '1' || !Array.isArray(data.pois)) continue;
        for (const poi of data.pois) {
          if (
            typeof poi.name !== 'string' ||
            !matchesPhotoPoi(profile, {
              name: poi.name,
              city: typeof poi.cityname === 'string' ? poi.cityname : '',
              province: typeof poi.pname === 'string' ? poi.pname : '',
            })
          )
            continue;
          for (const photo of Array.isArray(poi.photos) ? poi.photos : []) {
            if (typeof photo.url !== 'string') continue;
            add({
              imageUrl: photo.url,
              source: 'amap',
              caption:
                typeof photo.title === 'string' && photo.title.trim()
                  ? photo.title.trim()
                  : poi.name,
              poiName: poi.name,
              pageUrl: `https://www.amap.com/detail/${encodeURIComponent(poi.id ?? '')}`,
            });
          }
        }
      } catch {
        /* Other exact queries can still work. */
      }
    }
  }
  // Encyclopedic images are candidates too: never publish them without visual review.
  if (!candidates.length && profile.queries[0]) {
    try {
      const response = await fetch(
        `https://zh.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(profile.queries[0])}`,
        { signal: AbortSignal.timeout(4500) },
      );
      if (response.ok) {
        const data = await response.json();
        const imageUrl = data.originalimage?.source ?? data.thumbnail?.source;
        if (
          typeof imageUrl === 'string' &&
          typeof data.title === 'string' &&
          profile.matchNames.some((n) => data.title.includes(n))
        )
          add({
            imageUrl,
            source: 'wikipedia',
            caption: data.title,
            poiName: data.title,
            pageUrl: data.content_urls?.desktop?.page ?? '',
          });
      }
    } catch {
      /* Honest empty gallery. */
    }
  }
  return candidates.slice(0, 16);
}
export async function refreshPhotoCandidates(
  profile: PhotoProfile,
  options: { validate?: boolean } = {},
): Promise<GeoPhoto[]> {
  const collected = await collectPhotoCandidates(profile);
  const candidates =
    options.validate === false ? collected : await filterDownloadableGeoPhotos(collected);
  const db = await pool();
  if (db)
    await db.query(
      `INSERT INTO poetry_geo_galleries (place_key,candidates_json,candidates_at)
    VALUES ($1,$2::jsonb,NOW()) ON CONFLICT (place_key) DO UPDATE SET candidates_json=EXCLUDED.candidates_json,candidates_at=NOW()`,
      [profile.key, JSON.stringify(candidates)],
    );
  return candidates;
}
const pending = new Map<string, Promise<void>>();
async function autoReview(profile: PhotoProfile, baseline: GalleryState): Promise<void> {
  if (pending.has(profile.key)) return pending.get(profile.key);
  const work = async () => {
    const db = await pool();
    if (!db) return; // Stable galleries need persistence for the media requests that follow.
    const candidates =
      baseline.candidatesAt > Date.now() - 3_600_000
        ? baseline.candidates
        : await refreshPhotoCandidates(profile, { validate: false });
    const reviewed = await reviewGeoPhotos(
      profile,
      candidates.filter((p) => !baseline.blocked.includes(p.id)),
    );
    await db.query(
      `UPDATE poetry_geo_galleries SET reviewed_json=$2::jsonb,
      review_expires_at=NOW()+($3::int * INTERVAL '1 second'), policy_version=$4
      WHERE place_key=$1 AND revision=$5 AND selected_json IS NULL`,
      [
        profile.key,
        JSON.stringify(reviewed),
        reviewed.length ? 86400 : 3600,
        PHOTO_POLICY_VERSION,
        baseline.revision,
      ],
    );
  };
  const promise = work().finally(() => pending.delete(profile.key));
  pending.set(profile.key, promise);
  return promise;
}
export async function resolveGallery(profile: PhotoProfile, options: { review?: boolean } = {}) {
  const catalog = curatedPhotos(profile);
  try {
    await ensureGallerySchema();
    let state = await readGalleryState(profile);
    if (
      options.review !== false &&
      state.selected === null &&
      !catalog.length &&
      state.expiresAt <= Date.now()
    ) {
      await autoReview(profile, state);
      state = await readGalleryState(profile);
    }
    const photos = await filterDownloadableGeoPhotos(galleryPhotos(state, catalog));
    return { photos, revision: state.revision };
  } catch {
    // A DB outage cannot bypass an administrator block or explicit empty override.
    return { photos: process.env.DATABASE_URL?.trim() ? [] : catalog, revision: 0 };
  }
}
export async function saveGallerySelection(
  tx: Queryable,
  profile: PhotoProfile,
  input: {
    revision: number;
    mode: 'manual' | 'automatic';
    selectedIds: string[];
    blockedIds: string[];
  },
) {
  await tx.query(
    `INSERT INTO poetry_geo_galleries (place_key) VALUES ($1) ON CONFLICT DO NOTHING`,
    [profile.key],
  );
  await tx.query('SELECT place_key FROM poetry_geo_galleries WHERE place_key=$1 FOR UPDATE', [
    profile.key,
  ]);
  const state = await readGalleryState(profile, tx);
  if (state.revision !== input.revision)
    throw new AccountRequestError(409, '图库已更新，请重新加载后再保存。');
  const available = [
    ...curatedPhotos(profile),
    ...state.candidates,
    ...state.reviewed,
    ...(state.selected ?? []),
  ];
  if (
    input.blockedIds.some(
      (id) => !available.some((p) => p.id === id) && !state.blocked.includes(id),
    )
  )
    throw new AccountRequestError(400, '屏蔽列表包含未知图片。');
  const selected = validateGallerySelection(available, input.selectedIds, input.blockedIds);
  await tx.query(
    `UPDATE poetry_geo_galleries SET selected_json=$2::jsonb, blocked_json=$3::jsonb,
    revision=revision+1, reviewed_json='[]'::jsonb, review_expires_at=NULL, updated_at=NOW() WHERE place_key=$1`,
    [
      profile.key,
      input.mode === 'manual' ? JSON.stringify(selected) : null,
      JSON.stringify([...new Set(input.blockedIds)]),
    ],
  );
  return { revision: state.revision + 1 };
}
