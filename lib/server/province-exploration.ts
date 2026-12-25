import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { FEATURED_GEO_POEMS } from '@/lib/poetry/geo-gazetteer';
import {
  canonicalProvinceName,
  provinceLandmarks,
  provinceSearchTerms,
  type ProvinceExplorationResult,
  type ProvincePoem,
} from '@/lib/poetry/province-exploration';
import { resolvePhotoProfile } from '@/lib/poetry/geo-photo-policy';
import {
  curatedPhotos,
  ensureGallerySchema,
  galleryPhotos,
  readGalleryState,
} from './poetry-geo-photos';

const PAGE_SIZE = 12;
const cache = new Map<string, { expires: number; value: Promise<ProvinceExplorationResult> }>();

async function readProvince(province: string, offset: number): Promise<ProvinceExplorationResult> {
  if (!process.env.DATABASE_URL?.trim()) throw new Error('诗词库尚未连接，请稍后重试。');
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL);
  const terms = provinceSearchTerms(province);
  const featuredTitles = FEATURED_GEO_POEMS.filter((item) =>
    item.places.some((place) => canonicalProvinceName(place.province) === province),
  ).map((item) => item.poem.title);
  const patterns = terms.map(({ term }) => `%${term.replace(/[\\%_]/g, '\\$&')}%`);
  const query = (titleOnly: boolean) =>
    pool.query<ProvincePoem>(
      `WITH distinct_works AS (
       SELECT DISTINCT ON (author, paragraphs)
         id, title, author, dynasty, collection, normalized_title, paragraphs
       FROM poetry_library
       WHERE (normalized_title LIKE ANY($1::text[]) OR (NOT $7::boolean AND paragraphs::text LIKE ANY($1::text[])))
         AND char_length(normalized_title) >= 2
         AND normalized_title NOT IN ('句', '断句', '残句', '佚句', '存目', '失题', '联句')
         AND title NOT LIKE '%□%' AND author NOT LIKE '%□%'
         AND jsonb_array_length(paragraphs) >= 2
       ORDER BY author, paragraphs,
         CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 0 ELSE 1 END,
         char_length(normalized_title), id
     ), candidates AS (
       SELECT * FROM distinct_works
       ORDER BY CASE WHEN normalized_title LIKE ANY($1::text[]) THEN 0 ELSE 1 END,
         CASE WHEN normalized_title = ANY($6::text[]) THEN 0 ELSE 1 END,
         CASE WHEN author = ANY($5::text[]) THEN 0 ELSE 1 END, id
       LIMIT $2 OFFSET $3
     )
     SELECT p.id, p.title, p.author, p.dynasty, p.collection,
       left(coalesce(p.paragraphs->>0, '') || coalesce(p.paragraphs->>1, ''), 120) AS preview,
       hit."placeId", hit."placeName", hit.term AS "matchedPhrase"
     FROM candidates p
     JOIN LATERAL (
       SELECT t.* FROM jsonb_to_recordset($4::jsonb) AS t(term text, "placeId" text, "placeName" text)
       WHERE strpos(p.normalized_title, t.term) > 0 OR strpos(p.paragraphs::text, t.term) > 0
       ORDER BY CASE WHEN strpos(p.normalized_title, t.term) > 0 THEN 0 ELSE 1 END,
         char_length(t.term) DESC, t."placeId"
       LIMIT 1
     ) hit ON true`,
      [
        patterns,
        PAGE_SIZE + 1,
        offset,
        JSON.stringify(terms),
        ['李白', '杜甫', '苏轼', '白居易', '王维', '陆游', '刘禹锡', '李清照', '张继'],
        featuredTitles,
        titleOnly,
      ],
    );
  let result = terms.length ? await query(true) : { rows: [] as ProvincePoem[] };
  // Title hits form the first stable pages. Search verses only when those pages are exhausted.
  if (terms.length && result.rows.length < PAGE_SIZE + 1) result = await query(false);

  const photos: ProvinceExplorationResult['photos'] = {};
  if (offset === 0) {
    await ensureGallerySchema();
    // Read already-approved selections only. Province clicks never trigger image search or AI review.
    await Promise.all(
      provinceLandmarks(province).map(async (place) => {
        try {
          const profile = resolvePhotoProfile(place.name, place.modernName, place.scenicQuery);
          const state = await readGalleryState(profile);
          const photo = galleryPhotos(state, curatedPhotos(profile))[0];
          if (!photo) return;
          const params = new URLSearchParams({
            place: place.name,
            modernName: place.modernName,
            raw: '1',
            photoId: photo.id,
          });
          photos[place.id] = {
            url: `/api/poetry/geography/photo?${params}`,
            caption: photo.caption || place.name,
          };
        } catch {
          /* An unavailable gallery leaves a text-only landmark card. */
        }
      }),
    );
  }
  return {
    province,
    poems: result.rows.slice(0, PAGE_SIZE),
    nextOffset: result.rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null,
    photos,
  };
}

export async function readProvinceExploration(value: string, offset = 0) {
  const province = canonicalProvinceName(value);
  if (!province) throw new Error('请选择有效的省级行政区。');
  const key = `${province}:${offset}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  if (cache.size >= 64) cache.delete(cache.keys().next().value!);
  const valuePromise = readProvince(province, offset).catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { expires: Date.now() + 60_000, value: valuePromise });
  return valuePromise;
}
