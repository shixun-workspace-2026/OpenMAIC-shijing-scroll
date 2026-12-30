import type { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { createLogger } from '@/lib/logger';
import {
  CANONICAL_POEM_ORDER_SQL,
  RENOWNED_AUTHOR_ORDER_SQL,
  isSupersededByCanonicalPreference,
} from './poetry-ranking';
import { readPoetryMapCache, writePoetryMapCache } from './poetry-map-cache';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  FEATURED_GEO_POEMS,
  POETRY_GEO_LANDMARKS,
  CHINA_ADMIN_COORDS,
  UNLOCATED_GEO_NAMES,
  resolveGeoAnchor,
  type GeoCategory,
  type GeoAnchorMatch,
  type GeoPlaceResult,
  type GeoRouteSegment,
  type PoetryGeographyAnalysis,
  type SceneryTheme,
} from '@/lib/poetry/geo-gazetteer';
import { normalizePoetryQuery, readLibraryPoem } from '@/lib/server/poetry-library';
import {
  POEM_GEOGRAPHY_VERSION,
  preparePoemGeography,
  splitPoemVerses,
} from '@/lib/poetry/poem-geography';
import { matchCuratedPoemGeography } from '@/lib/poetry/poem-geography-curated';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';
import { relatedPoemPlaceTerms } from '@/lib/poetry/related-poem-places';

const log = createLogger('PoetryGeography');

const llmPlaceSchema = z.object({
  ancientName: z.string().trim().min(1).max(60),
  modernName: z.string().trim().max(100).default(''),
  province: z.string().trim().max(40).default(''),
  region: z.string().trim().max(40).default(''),
  category: z.enum(['city', 'landmark', 'mountain', 'water', 'frontier']).catch('landmark'),
  matchedPhrase: z.string().trim().max(80).default(''),
  confidence: z.enum(['explicit', 'inferred', 'mythical']).catch('explicit'),
  landform: z.string().trim().max(120).default(''),
  climateSeason: z.string().trim().max(120).default(''),
  sceneryTags: z.array(z.string().trim().min(1).max(20)).max(6).catch([]),
  geoExplanation: z.string().trim().max(400).default(''),
  historicalNote: z.string().trim().max(260).default(''),
  scenicQuery: z.string().trim().max(60).default(''),
  sceneryPrompt: z.string().trim().max(320).default(''),
  locationNote: z.string().trim().max(240).default(''),
});

const llmResponseSchema = z.object({
  poem: z.object({
    title: z.string().trim().min(1).max(80),
    author: z.string().trim().max(40).default('佚名'),
    dynasty: z.string().trim().max(20).default(''),
    verses: z.array(z.string().trim().min(1)).min(1).max(256),
  }),
  summary: z.string().trim().min(1).max(240),
  places: z.array(llmPlaceSchema).max(48),
  expressionNotes: z
    .array(
      z.object({
        phrase: z.string().trim().min(1).max(60),
        kind: z.enum(['office', 'generic', 'natural', 'other']).catch('other'),
        explanation: z.string().trim().min(1).max(300),
      }),
    )
    .max(48)
    .catch([]),
  verseGeography: z
    .array(
      z.object({
        verseIndex: z.number().int().min(0),
        mentions: z
          .array(
            z.object({
              placeIndex: z.number().int().min(0),
              phrase: z.string().trim().min(1).max(80),
              role: z.string().trim().max(60),
            }),
          )
          .max(48),
      }),
    )
    .max(256)
    .catch([]),
  relations: z
    .array(
      z.object({
        kind: z.enum(['journey', 'imagined', 'message', 'gaze', 'reference']).catch('reference'),
        placeIndices: z.array(z.number().int().min(0)).min(1).max(48),
        verseIndices: z.array(z.number().int().min(0)).min(1).max(256),
        label: z.string().trim().min(1).max(80),
        evidence: z.string().trim().min(1).max(600),
      }),
    )
    .max(64)
    .catch([]),
  routes: z
    .array(
      z.object({
        fromIndex: z.number().int().min(0),
        toIndex: z.number().int().min(0),
        label: z.string().trim().min(1).max(60),
        distanceNote: z.string().trim().max(80).default(''),
      }),
    )
    .max(64)
    .catch([]),
});

// Common non-toponyms stay explanations even if a model labels them as places.
function expressionKind(name: string): 'office' | 'generic' | 'natural' | 'other' | undefined {
  if (
    /^(?:率府|左卫率府|右卫率府|左衛率府|右衛率府|朝廷|翰林院|翰林|尚书省|尚書省|中书省|中書省|御史台|御史臺)$/u.test(
      name,
    )
  )
    return /朝廷/u.test(name) ? 'other' : 'office';
  if (/^(?:故山|故园|故園|故乡|故鄉|家山|乡关|鄉關|异乡|異鄉|他乡|他鄉|天涯|海角)$/u.test(name))
    return 'generic';
  if (
    /^(?:风飙|風飆|风飘|風飄|风雨|風雨|春风|春風|秋风|秋風|明月|落日|夕阳|夕陽|烟雨|煙雨)$/u.test(
      name,
    )
  )
    return 'natural';
  if (/^(?:圣朝|聖朝|皇朝|本朝|当朝|當朝|盛世)$/u.test(name)) return 'other';
}

function normalizeProvinceKey(province?: string): string {
  return (province ?? '')
    .trim()
    .replace(/(?:省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区)$/u, '');
}

const PROVINCE_LEVEL_ADMIN_KEYS = new Set([
  '北京',
  '天津',
  '上海',
  '重庆',
  '河北',
  '山西',
  '内蒙古',
  '辽宁',
  '吉林',
  '黑龙江',
  '江苏',
  '浙江',
  '安徽',
  '福建',
  '江西',
  '山东',
  '河南',
  '湖北',
  '湖南',
  '广东',
  '广西',
  '海南',
  '四川',
  '贵州',
  '云南',
  '西藏',
  '陕西',
  '甘肃',
  '青海',
  '宁夏',
  '新疆',
  '台湾',
  '香港',
  '澳门',
]);

function extractClaimedProvince(place: z.infer<typeof llmPlaceSchema>): string {
  const fromField = normalizeProvinceKey(place.province);
  if (fromField) return fromField;
  const cleanedModern = place.modernName.replace(/^(?:约在|位于|地处|在)?今?/u, '').trim();
  const explicitMatch = cleanedModern.match(
    /^(黑龙江|内蒙古|[^省市区县\s]{2,4})(?:省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区)/u,
  );
  if (explicitMatch?.[1]) return normalizeProvinceKey(explicitMatch[1]);
  for (const prov of PROVINCE_LEVEL_ADMIN_KEYS) {
    if (cleanedModern.startsWith(prov)) return prov;
  }
  return '';
}

/** Match the actual toponym, never a city invented inside its generated explanation. */
function reviewedPlaceAnchor(
  place: z.infer<typeof llmPlaceSchema>,
  locationCertain: boolean,
): GeoAnchorMatch | null {
  if (!locationCertain) return null;
  const name = place.ancientName.trim();
  if (Object.hasOwn(UNLOCATED_GEO_NAMES, name)) return null;
  const claimedProvinceNorm = extractClaimedProvince(place);
  const matchingLandmarks = POETRY_GEO_LANDMARKS.filter(
    (entry) => entry.name === name || entry.ancientNames.includes(name),
  );
  const landmark =
    matchingLandmarks.find((entry) => entry.name === name) ??
    (claimedProvinceNorm
      ? matchingLandmarks.find(
          (entry) => normalizeProvinceKey(entry.province) === claimedProvinceNorm,
        )
      : undefined) ??
    matchingLandmarks[0];
  const admin = Object.hasOwn(CHINA_ADMIN_COORDS, name) ? CHINA_ADMIN_COORDS[name] : undefined;
  const expectedProvinceNorm = normalizeProvinceKey(admin?.province ?? landmark?.province);
  if (expectedProvinceNorm && claimedProvinceNorm && expectedProvinceNorm !== claimedProvinceNorm) {
    return null;
  }
  // Keep cities at city scale instead of replacing them with a scenic-site alias.
  if (admin) return { ...admin, coordSource: 'admin-fallback' as const, sceneryTheme: admin.theme };
  const city = resolveGeoAnchor({ ancientName: name, category: place.category });
  if (city?.coordSource === 'admin-fallback') {
    if (claimedProvinceNorm && normalizeProvinceKey(city.province) !== claimedProvinceNorm) return null;
    return city;
  }
  if (landmark) {
    return {
      lng: landmark.lng,
      lat: landmark.lat,
      province: landmark.province,
      region: landmark.region,
      coordSource: 'gazetteer',
      sceneryTheme: landmark.sceneryTheme,
      defaultImage: landmark.defaultImage,
      landmark,
      locationNote: landmark.locationNote,
    };
  }
  // For a reviewed geographic entity, use an administrative area as an explicitly
  // approximate anchor (preferring city-level matches over provincial capitals).
  const modern = place.modernName.replace(/^(?:约在|位于|地处|在)?今?/u, '').trim();
  if (!modern) return null;
  const candidates = Object.entries(CHINA_ADMIN_COORDS).filter(
    ([, entry]) =>
      !claimedProvinceNorm || normalizeProvinceKey(entry.province) === claimedProvinceNorm,
  );
  const sortedCandidates = candidates.sort(([a], [b]) => {
    const aIsProv = PROVINCE_LEVEL_ADMIN_KEYS.has(a) ? 1 : 0;
    const bIsProv = PROVINCE_LEVEL_ADMIN_KEYS.has(b) ? 1 : 0;
    if (aIsProv !== bIsProv) return aIsProv - bIsProv;
    return b.length - a.length;
  });
  const adminEntry = sortedCandidates.find(([key]) => modern.includes(key));
  const regional = adminEntry?.[1];
  if (regional) {
    return { ...regional, coordSource: 'admin-fallback' as const, sceneryTheme: regional.theme };
  }
  const fallback = resolveGeoAnchor({
    ancientName: name,
    modernName: '',
    province: place.province,
    category: place.category,
  });
  if (
    fallback &&
    claimedProvinceNorm &&
    normalizeProvinceKey(fallback.province) &&
    normalizeProvinceKey(fallback.province) !== claimedProvinceNorm
  ) {
    return null;
  }
  return fallback;
}

interface LibraryMatchRow {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly dynasty: string;
  readonly collection: string;
  readonly paragraphs: string[];
}

export interface RelatedPoemSummary {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly dynasty: string;
  readonly collection: string;
  readonly preview: string;
}


async function getPool() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  const { pool } = await getServerPersistenceProvider(databaseUrl);
  return pool;
}


export function geographyCacheKey(query: string, author?: string, poemId?: string): string {
  const norm =
    normalizePoetryQuery(query) + (author?.trim() ? `:author:${normalizePoetryQuery(author)}` : '');
  return createHash('sha256')
    .update(`verse-geography-v${POEM_GEOGRAPHY_VERSION}:${norm}${poemId ? ':id:' + poemId : ''}`)
    .digest('hex');
}

function matchFeaturedPoem(query: string): PoetryGeographyAnalysis | null {
  const norm = normalizePoetryQuery(query);
  if (!norm) return null;
  for (const item of FEATURED_GEO_POEMS) {
    const titleNorm = normalizePoetryQuery(item.poem.title);
    const fullNorm = normalizePoetryQuery(item.poem.verses.join(''));
    const queryNorm = normalizePoetryQuery(item.query);
    if (norm === titleNorm || norm === queryNorm || (norm.length >= 4 && fullNorm.includes(norm))) {
      return item;
    }
  }
  return null;
}

const CLASSIC_GEO_POETS = [
  '李白',
  '杜甫',
  '王维',
  '白居易',
  '苏轼',
  '辛弃疾',
  '孟浩然',
  '王昌龄',
  '王之涣',
  '刘禹锡',
  '杜牧',
  '李商隐',
  '岑参',
  '高适',
  '柳宗元',
  '韩愈',
  '陆游',
  '范仲淹',
  '欧阳修',
  '张继',
  '王勃',
  '崔颢',
  '李贺',
  '韦应物',
  '贺知章',
  '陈子昂',
  '张若虚',
  '陶渊明',
  '屈原',
  '曹操',
  '李清照',
  '柳永',
  '姜夔',
  '晏殊',
  '秦观',
  '周邦彦',
  '杨万里',
  '范成大',
  '王安石',
  '元稹',
  '温庭筠',
  '孟郊',
  '贾岛',
  '张九龄',
  '卢纶',
  '王翰',
  '刘长卿',
];

const COLLATION_NOTE_SQL_REGEX =
  '(〖|〗|□|句不重录|云云|原注|按：|以下缺|缺文|见《|全唐诗|唐诗纪事)';

function cleanPoemLineText(line: string): string {
  return line
    .replace(/（[^（）]*(?:〖|〗|句不重录|云云|原注|一作|见《|按：)[^（）]*）/gu, '')
    .replace(/\([^()]*(?:〖|〗|句不重录|云云|原注|一作|见《|按：)[^()]*\)/gu, '')
    .replace(/〖[^〗]*〗/gu, '')
    .trim();
}

function cleanLibraryParagraphs(paragraphs: readonly string[]): string[] {
  const cleaned = paragraphs
    .map(cleanPoemLineText)
    .filter((line) => line.length >= 2 && !/^[（(]?(?:〖|句次|曰「|见《|原注|按：)/u.test(line));
  return cleaned.length > 0 ? cleaned : [...paragraphs];
}

async function lookupPoemInLibrary(
  query: string,
  author?: string,
): Promise<LibraryMatchRow | null> {
  const pool = await getPool();
  if (!pool) return null;
  const norm = normalizePoetryQuery(query);
  if (!norm) return null;
  const authorFilter = author?.trim() ?? '';

  try {
    // Fast exact-title lookup first (essential for 1-character titles like 《潮》《雪》《风》).
    if (norm.length === 1) {
      const exactTitleRes = await pool.query<LibraryMatchRow>(
        `SELECT id, title, author, dynasty, collection, paragraphs
           FROM poetry_library
          WHERE normalized_title = $1
            AND ($2::text = '' OR author = $2)
            AND paragraphs::text !~ '${COLLATION_NOTE_SQL_REGEX}'
          ORDER BY
            ${CANONICAL_POEM_ORDER_SQL},
            ${RENOWNED_AUTHOR_ORDER_SQL},
            CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END,
            length(title)
          LIMIT 1`,
        [norm, authorFilter],
      );
      if (exactTitleRes.rows[0]) {
        return {
          ...exactTitleRes.rows[0],
          paragraphs: cleanLibraryParagraphs(exactTitleRes.rows[0].paragraphs),
        };
      }
    }

    const terms = query
      .trim()
      .split(/[\s，。！？；、]+/u)
      .map(normalizePoetryQuery)
      .filter((t) => t.length >= (norm.length === 1 ? 1 : 2))
      .slice(0, 6);
    if (terms.length === 0) terms.push(norm);

    const res = await pool.query<LibraryMatchRow>(
      `SELECT id, title, author, dynasty, collection, paragraphs
         FROM poetry_library
        WHERE NOT EXISTS (SELECT 1 FROM unnest($1::text[]) term WHERE strpos(search_text, term) = 0)
          AND ($3::text = '' OR author = $3)
        ORDER BY
          CASE WHEN normalized_title = $2 THEN 0
               WHEN normalized_author = $2 THEN 1
               WHEN strpos(normalized_title, $2) > 0 AND char_length(normalized_title) <= 16 THEN 2
               ELSE 3 END,
          CASE WHEN (char_length(normalized_title) >= 2 OR normalized_title = $2)
                    AND normalized_title NOT IN ('句', '断句', '残句', '佚句', '存目', '失题')
                    AND paragraphs::text !~ '${COLLATION_NOTE_SQL_REGEX}'
               THEN 0 ELSE 1 END,
          ${CANONICAL_POEM_ORDER_SQL},
          ${RENOWNED_AUTHOR_ORDER_SQL},
          CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END,
          length(title)
        LIMIT 1`,
      [terms, norm, authorFilter],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      ...row,
      paragraphs: cleanLibraryParagraphs(row.paragraphs),
    };
  } catch (err) {
    log.warn(
      'Poetry library context lookup failed:',
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

export async function findRelatedPoemsByPlace(
  placeName: string,
  limit = 6,
): Promise<RelatedPoemSummary[]> {
  const pool = await getPool();
  if (!pool) return [];
  const terms = relatedPoemPlaceTerms(placeName);
  if (!terms.length) return [];
  try {
    const res = await pool.query<RelatedPoemSummary>(
      `SELECT id, title, author, dynasty, collection,
              left(coalesce(paragraphs->>0, '') || coalesce(paragraphs->>1, ''), 120) AS preview
         FROM poetry_library
        WHERE EXISTS (SELECT 1 FROM unnest($1::text[]) AS term WHERE strpos(search_text, term) > 0)
          AND normalized_title <> ''
          AND char_length(normalized_title) >= 2
          AND normalized_title NOT IN ('句', '断句', '残句', '佚句', '存目', '失题', '联句')
          AND strpos(title, '□') = 0
          AND strpos(author, '□') = 0
          AND strpos(title, '存目') = 0
          AND strpos(title, '残句') = 0
          AND strpos(title, '佚句') = 0
          AND jsonb_array_length(paragraphs) >= 2
          AND char_length(coalesce(paragraphs->>0, '')) >= 4
          AND paragraphs::text !~ '${COLLATION_NOTE_SQL_REGEX}'
        ORDER BY
          CASE WHEN EXISTS (SELECT 1 FROM unnest($1::text[]) AS term WHERE strpos(normalized_title, term) > 0) THEN 0 ELSE 1 END,
          CASE WHEN author = ANY($3::text[]) THEN 0 ELSE 1 END,
          CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END,
          CASE WHEN jsonb_array_length(paragraphs) BETWEEN 2 AND 8 THEN 0 ELSE 1 END,
          char_length(normalized_title),
          id
        LIMIT $2`,
      [terms, Math.max(1, Math.min(limit, 12)) * 4, CLASSIC_GEO_POETS],
    );
    const seen = new Set<string>();
    return res.rows.filter((row) => {
      const key = `${normalizePoetryQuery(row.author)}:${normalizePoetryQuery(row.title)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, Math.max(1, Math.min(limit, 12))).map((row) => ({
      ...row,
      preview: cleanPoemLineText(row.preview),
    }));
  } catch (err) {
    log.warn(
      'Reverse place-to-poem lookup failed:',
      err instanceof Error ? err.message : String(err),
    );
    return [];
  }
}

export async function findHomonymousPoemsByTitle(
  title: string,
  excludeAuthor = '',
  excludePreview = '',
  limit = 6,
): Promise<RelatedPoemSummary[]> {
  const normTitle = normalizePoetryQuery(title);
  if (!normTitle) return [];
  const pool = await getPool();
  if (!pool) return [];
  const normExcludeAuthor = normalizePoetryQuery(
    excludeAuthor.replace(/^[（(][^）)]+[）)]/u, ''),
  );
  const normExcludePreview = normalizePoetryQuery(excludePreview).slice(0, 16);

  try {
    const res = await pool.query<RelatedPoemSummary>(
      `SELECT id, title, author, dynasty, collection,
              left(coalesce(paragraphs->>0, '') || coalesce(paragraphs->>1, ''), 120) AS preview
         FROM poetry_library
        WHERE normalized_title = $1
          AND char_length(coalesce(paragraphs->>0, '')) >= 4
          AND paragraphs::text !~ '${COLLATION_NOTE_SQL_REGEX}'
        ORDER BY
          ${CANONICAL_POEM_ORDER_SQL},
          ${RENOWNED_AUTHOR_ORDER_SQL},
          CASE WHEN strpos(title, '□') > 0 OR strpos(author, '□') > 0 THEN 1 ELSE 0 END,
          CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END,
          length(title),
          id
        LIMIT $2`,
      [normTitle, Math.max(1, Math.min(limit, 12)) * 4],
    );

    const seen = new Set<string>();
    const results: RelatedPoemSummary[] = [];
    for (const row of res.rows) {
      const cleanedPreview = cleanPoemLineText(row.preview);
      const rowAuthor = normalizePoetryQuery(
        (row.author ?? '').replace(/^[（(][^）)]+[）)]/u, ''),
      );
      const rowPreview = normalizePoetryQuery(cleanedPreview).slice(0, 16);
      if (
        normExcludeAuthor &&
        rowAuthor === normExcludeAuthor &&
        (!normExcludePreview || !rowPreview || rowPreview === normExcludePreview)
      ) {
        continue;
      }
      const fp = `${rowAuthor}|${rowPreview}`;
      if (seen.has(fp)) continue;
      seen.add(fp);
      results.push({ ...row, preview: cleanedPreview });
      if (results.length >= limit) break;
    }
    return results;
  } catch (err) {
    log.warn(
      'Homonymous poem lookup failed:',
      err instanceof Error ? err.message : String(err),
    );
    return [];
  }
}

async function readCachedAnalysis(key: string): Promise<PoetryGeographyAnalysis | null> {
  try {
    const pool = await getPool();
    if (!pool) return null;
    return await readPoetryMapCache<PoetryGeographyAnalysis>(pool, key);
  } catch (error) {
    log.warn('Failed to read geography cache:', error instanceof Error ? error.message : String(error));
    return null;
  }
}

async function writeCachedAnalysis(
  key: string,
  queryText: string,
  payload: PoetryGeographyAnalysis,
): Promise<void> {
  try {
    const pool = await getPool();
    if (!pool) return;
    await writePoetryMapCache(pool, key, queryText, payload);
  } catch (err) {
    log.warn('Failed to write geography cache:', err instanceof Error ? err.message : String(err));
  }
}

export async function persistSceneryImageInCache(
  query: string,
  placeId: string,
  imageUrl: string,
): Promise<void> {
  const key = geographyCacheKey(query);
  const existing = (await readCachedAnalysis(key)) ?? matchFeaturedPoem(query);
  if (!existing) return;
  const updated: PoetryGeographyAnalysis = {
    ...existing,
    cached: true,
    places: existing.places.map((p) =>
      p.id === placeId ? { ...p, sceneryImageUrl: imageUrl } : p,
    ),
  };
  await writeCachedAnalysis(key, query, updated);
}

function inferThemeFromCategory(category: GeoCategory, region: string): SceneryTheme {
  if (category === 'frontier' || /塞|大漠|西域|河西|草原/.test(region)) return 'frontier';
  if (category === 'mountain') return 'mountain';
  if (category === 'water') return /三峡|峡/.test(region) ? 'gorge' : 'lake';
  if (/江南|吴越|水乡|苏|杭/.test(region)) return 'jiangnan';
  if (/三峡|巴蜀|峡/.test(region)) return 'gorge';
  return 'capital';
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('MODEL_JSON_PARSE_FAILED');
  }
  const slice = candidate.slice(start, end + 1);
  try {
    return JSON.parse(slice);
  } catch {
    // Repair common LLM JSON glitches (trailing commas before } or ])
    const repaired = slice.replace(/,\s*([}\]])/g, '$1').replace(/[\u0000-\u0019]+/g, ' ');
    return JSON.parse(repaired);
  }
}

const GEO_SYSTEM_PROMPT = [
  '你是「诗境舆图」的中国古典诗词历史地理学者。请严格根据用户提供的诗句与补全的整首诗上下文，解析其中涉及的地理元素。',
  '规则：',
  '1. 只输出一个严格合法的 JSON 对象（字符串内不要出现未转义的英文双引号 "，引号请用中文「」），不要输出任何额外解释。',
  '2. verses 保留完整诗文，逗号、句号、分号等断句，每个五言/七言分句单独一项（带原标点），禁止漏句或只留地理句。若提供了诗库原文，严格按所给 verses 的顺序与分句。',
  '3. places 列全诗所有明确地名（最多48处），不要只选核心地点或把不同地名合为一处：',
  '   - 优先抽取诗中明确写到的古地名、名胜、山川、水系、关隘（confidence="explicit"）。',
  '   - places 允许为空数组。诗中缺少可确认的地名时保留完整原诗，说明没有可定位地名，不要为了地图效果补造地点。',
  '   - 官署/官职、朝廷称呼、故山/故乡等泛称、风飙/明月等自然描写先区分词义，不作为明确地名。机构的所在地和写作背景如有充分依据，可用真实地名作为独立的背景关联项（confidence="inferred"），不得把机构/意象本身当成地图地点。',
  '   - 将容易与地名混淆的原文词语记入 expressionNotes:[{"phrase":"原文词语","kind":"office|generic|natural|other","explanation":"简洁释义"}]，如率府、圣朝、故山、风飙。',
  '   - 如果地名属于神话/虚指（如蓬莱、广寒宫、瑶池），请标记 confidence="mythical"。',
  '   - 同名消歧：结合整首诗与作者判断（例如陶渊明「南山」指江西庐山，王维「南山」指陕西终南山）。',
  '   - modernName 按可确认的范围写古今对应，位置待考时留空并填写 locationNote。区分同名地名的时代、任官背景和上下文，不能按最知名地点强配。',
  '4. verseGeography 按 verseIndex（verses 的0基索引）逐句列出所有 mentions，每项 placeIndex 引用 places，phrase 为该句中对应地名的原文，role 简述地点作用。无地名的句子 mentions=[]，不可硬配背景地点。',
  '5. relations 用 kind 区分 journey实际行程、imagined设想/计划、message消息、gaze遥望、reference并列提及。placeIndices按关系顺序，verseIndices列涉及的诗句，evidence必须引用原文，label用中文说明。跨句连续路线合为一条关系，勿按地名出现顺序乱连。消息、遥望、并列关系不作为旅行路线。如诗中确实包含行旅或设想路线，请在 relations 和 routes 中同时标注起点到终点。',
  '6. geoExplanation 根据可确认的地理与原文解释诗意。scenicQuery 在有可靠依据对应真实景点时填写，地域泛称、位置待考或未确认子景点时留空。',
  '7. 行文保持温润克制的古典诗词赏析笔调：用事实自然交代实景、古今对应与诗中畅想即可，禁止使用「不能据此认定」「仅作示意锚点」「不对应单一景点」「非精确轨迹」「不表示精确边界」「非实走记录」等生硬的免责声明式套话。',
  '新增字段格式：verseGeography:[{"verseIndex":0,"mentions":[{"placeIndex":0,"phrase":"诗中地名","role":"听闻消息的地域"}]}], relations:[{"kind":"imagined","placeIndices":[0,1],"verseIndices":[0],"label":"设想的归乡路线","evidence":"诗句原文"}]。每个place另可写locationNote。',
  'JSON 结构（还须包含上述 verseGeography 和 relations 字段）：',
  '{"poem":{"title":"","author":"","dynasty":"","verses":[""]},"summary":"","places":[{"ancientName":"","modernName":"","province":"","region":"","category":"city|landmark|mountain|water|frontier","matchedPhrase":"","confidence":"explicit|inferred|mythical","landform":"","climateSeason":"","sceneryTags":[""],"geoExplanation":"","historicalNote":"","scenicQuery":"","sceneryPrompt":""}],"routes":[{"fromIndex":0,"toIndex":1,"label":"","distanceNote":""}]}',
].join('\n');

export async function analyzePoetryGeography(
  req: NextRequest,
  input: {
    readonly query: string;
    readonly title?: string;
    readonly author?: string;
    readonly poemId?: string;
  },
): Promise<PoetryGeographyAnalysis> {
  const query = input.query.trim();
  const edition = input.poemId ? await readLibraryPoem(input.poemId) : null;
  if (input.poemId && (!edition || (input.author && edition.author !== input.author))) {
    throw new Error('未找到该作者对应的馆藏版本。');
  }
  const matchesEdition = (poem: PoetryGeographyAnalysis['poem']) =>
    !edition ||
    (poem.author === edition.author &&
      normalizePoetryQuery(poem.verses.join('')) ===
        normalizePoetryQuery(edition.paragraphs.join('')));
  const curated = matchCuratedPoemGeography(query);
  if (
    curated &&
    matchesEdition(curated.poem) &&
    (!input.author || curated.poem.author === input.author.trim())
  )
    return preparePoemGeography(curated);
  const key = geographyCacheKey(query, input.author, input.poemId);

  // 1. Check PG cache first (may also include previously generated AI scenery images for featured poems)
  const cached = await readCachedAnalysis(key);
  if (cached && !isSupersededByCanonicalPreference(query, input.author, cached.poem)) {
    return preparePoemGeography({ ...cached, cached: true });
  }

  // 2. Check curated instant showcase poems
  const featured = matchFeaturedPoem(query);
  if (
    featured &&
    matchesEdition(featured.poem) &&
    (!input.author || featured.poem.author === input.author.trim())
  ) {
    return preparePoemGeography(featured);
  }

  // 3. Enrich with local PostgreSQL chinese-poetry corpus
  const libraryMatch = edition ?? (await lookupPoemInLibrary(input.title || query, input.author));

  // 4. Call configured DeepSeek / LLM for structured extraction & disambiguation
  const { model, providerId, apiKey, thinkingConfig, serverManaged } =
    await resolveModelFromRequest(req, {}, 'chat-adapter');
  if (isProviderKeyRequired(providerId) && !apiKey) {
    throw new Error('请先在模型设置中配置语言模型后再解析诗词地理。');
  }

  const userPrompt = libraryMatch
    ? JSON.stringify(
        {
          userInput: query,
          matchedLibraryPoem: {
            title: libraryMatch.title,
            author: libraryMatch.author,
            dynasty: libraryMatch.dynasty || libraryMatch.collection,
            verses: splitPoemVerses(libraryMatch.paragraphs),
          },
        },
        null,
        2,
      )
    : JSON.stringify(
        {
          userInput: query,
          ...(input.title ? { titleHint: input.title } : {}),
          ...(input.author ? { authorHint: input.author } : {}),
        },
        null,
        2,
      );

  let validated: z.infer<typeof llmResponseSchema> | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const llmRes = await callLLM(
        {
          model,
          system: GEO_SYSTEM_PROMPT,
          messages: [{ role: 'user', content: userPrompt }],
          maxOutputTokens: 10000,
          maxRetries: 0,
          abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(30000)]),
        },
        'poetry-geography',
        undefined,
        thinkingConfig ?? { mode: 'disabled', enabled: false },
        { serverManaged },
      );
      const parsedJson = extractJsonObject(llmRes.text);
      validated = llmResponseSchema.parse(parsedJson);
      break;
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      log.warn(`Geography LLM/JSON attempt ${attempt + 1} failed:`, rawMsg);
      if (req.signal.aborted) {
        throw new Error('请求已取消。');
      }
      if (attempt === 1) {
        if (/invalid json|unexpected token|fetch failed|timeout|aborted/i.test(rawMsg)) {
          throw new Error('上游大模型响应异常，请再点一次「寻迹定位」重试。');
        }
        throw new Error('模型返回的地理数据格式异常，请再点一次「寻迹定位」重试。');
      }
    }
  }
  if (!validated) {
    throw new Error('模型返回的地理数据格式异常，请稍后重试。');
  }

  // If the user had a typo in query (e.g. "问官军收河南河北") but the LLM recognized a curated poem,
  // use the curated analysis directly so all 6 places & routes remain complete.
  const curatedByTitle = matchCuratedPoemGeography(validated.poem.title);
  if (
    curatedByTitle &&
    matchesEdition(curatedByTitle.poem) &&
    (!input.author || curatedByTitle.poem.author === input.author.trim())
  ) {
    const resolvedCurated = preparePoemGeography({ ...curatedByTitle, query });
    await writeCachedAnalysis(key, query, resolvedCurated);
    return resolvedCurated;
  }

  const verses = splitPoemVerses(libraryMatch?.paragraphs ?? validated.poem.verses);
  const clauseAlignmentValid =
    validated.poem.verses.length === verses.length &&
    validated.poem.verses.every(
      (line, idx) => normalizePoetryQuery(line) === normalizePoetryQuery(verses[idx]),
    );
  const expressionNotes = [
    ...new Map(
      validated.expressionNotes
        .filter((note) => verses.some((verse) => verse.includes(note.phrase)))
        .map((note) => [note.phrase, note]),
    ).values(),
  ];

  // Keep the extraction indices stable until all mentions and relations are checked.
  const usedPlaceIds = new Set<string>();
  const allocatePlaceId = (baseId: string, index: number): string => {
    const candidate = usedPlaceIds.has(baseId) ? `${baseId}-${index}` : baseId;
    usedPlaceIds.add(candidate);
    return candidate;
  };
  const candidates = validated.places.map((p, index): GeoPlaceResult | null => {
    const nonPlaceKind = expressionKind(p.ancientName);
    const nameInPoem = verses.some((verse) => verse.includes(p.ancientName));
    if (nonPlaceKind) {
      if (nameInPoem) {
        const explanation = {
          office: '古代官署或官职名称，具体位置需结合任官史料考证。',
          generic: '故乡或归隐之地的泛称，具体所指待考。',
          natural: '诗中的自然景象描写。',
          other: '对朝廷或时代的称呼。',
        }[nonPlaceKind];
        const previous = expressionNotes.findIndex((note) => note.phrase === p.ancientName);
        const note = { phrase: p.ancientName, kind: nonPlaceKind, explanation };
        if (previous >= 0) expressionNotes[previous] = note;
        else expressionNotes.push(note);
      }
      return null;
    }
    if (p.confidence !== 'inferred' && !nameInPoem) return null;
    if (p.confidence === 'mythical') {
      return {
        id: allocatePlaceId(
          `place-${index}-${normalizePoetryQuery(p.ancientName).slice(0, 12)}`,
          index,
        ),
        ...p,
        lng: null,
        lat: null,
        coordSource: 'none',
        sceneryTheme: inferThemeFromCategory(p.category, p.region),
        sceneryImageUrl: null,
      };
    }

    const anchor = reviewedPlaceAnchor(p, true);

    const baseId =
      anchor?.landmark?.id ?? `place-${index}-${normalizePoetryQuery(p.ancientName).slice(0, 12)}`;
    return {
      id: allocatePlaceId(baseId, index),
      ancientName: p.ancientName,
      modernName: p.modernName || anchor?.landmark?.modernName || anchor?.province || '位置待考',
      province: anchor?.province ?? p.province ?? '',
      region: anchor?.region ?? p.region ?? '',
      category: p.category,
      matchedPhrase: p.confidence === 'inferred' ? '' : p.ancientName,
      confidence: p.confidence,
      lng: anchor?.lng ?? null,
      lat: anchor?.lat ?? null,
      coordSource: anchor?.coordSource ?? 'none',
      landform: p.landform || anchor?.landmark?.landform || '',
      climateSeason: p.climateSeason || anchor?.landmark?.climate || '',
      sceneryTags: p.sceneryTags,
      geoExplanation: p.geoExplanation,
      historicalNote: p.historicalNote,
      scenicQuery: anchor ? anchor.landmark?.scenicQuery || p.scenicQuery || p.ancientName : undefined,
      sceneryPrompt: p.sceneryPrompt,
      sceneryTheme: anchor?.sceneryTheme ?? inferThemeFromCategory(p.category, p.region),
      sceneryImageUrl: anchor?.defaultImage ?? null,
      locationNote: !anchor
        ? p.locationNote || '古今对应位置待考。'
        : anchor.locationNote || p.locationNote || undefined,
    };
  });
  const groundedPlaces = candidates.filter((place): place is GeoPlaceResult => place !== null);

  const verseGeography = clauseAlignmentValid
    ? validated.verseGeography
        .map((binding) => ({
          verseIndex: binding.verseIndex,
          mentions: binding.mentions
            .filter(
              (mention) =>
                candidates[mention.placeIndex] &&
                candidates[mention.placeIndex]!.confidence !== 'inferred' &&
                mention.phrase.includes(candidates[mention.placeIndex]!.ancientName) &&
                verses[binding.verseIndex]?.includes(mention.phrase),
            )
            .map((mention) => ({
              placeId: candidates[mention.placeIndex]!.id,
              phrase: mention.phrase,
              role: mention.role,
            })),
        }))
        .filter((binding) => binding.verseIndex < verses.length)
    : undefined;
  const normalizeEvidence = (text: string) => text.replace(/[\s\p{P}\p{S}]/gu, '');
  const relations = clauseAlignmentValid
    ? validated.relations
        .filter((relation) => {
          if (new Set(relation.placeIndices).size !== relation.placeIndices.length) return false;
          if (!relation.placeIndices.every((index) => candidates[index])) return false;
          if (!relation.verseIndices.every((index) => verses[index])) return false;
          const source = normalizeEvidence(
            relation.verseIndices.map((index) => verses[index]).join(''),
          );
          const evidence = normalizeEvidence(relation.evidence);
          return evidence.length >= 2 && source.includes(evidence);
        })
        .map((relation, index) => ({
          id: `poem-relation-${index}`,
          kind: relation.kind,
          label: relation.label,
          evidence: relation.evidence,
          verseIndices: relation.verseIndices,
          placeIds: relation.placeIndices.map((index) => candidates[index]!.id),
        }))
    : [];
  const relationRoutes: GeoRouteSegment[] = relations.flatMap((relation) => {
    if (relation.kind !== 'journey' && relation.kind !== 'imagined') return [];
    const kind = relation.kind;
    return relation.placeIds.slice(1).flatMap((toId, index) => {
      const fromId = relation.placeIds[index];
      const fromIndex = groundedPlaces.findIndex((place) => place.id === fromId);
      const toIndex = groundedPlaces.findIndex((place) => place.id === toId);
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        groundedPlaces[fromIndex].lng === null ||
        groundedPlaces[toIndex].lng === null
      ) {
        return [];
      }
      const shared = (verseGeography ?? []).filter((binding) =>
        relation.verseIndices.includes(binding.verseIndex) &&
        [fromId, toId].every((id) => binding.mentions.some((m) => m.placeId === id)),
      );
      return [
        {
          fromIndex,
          toIndex,
          kind,
          relationId: relation.id,
          verseIndices: shared.length ? shared.map((b) => b.verseIndex) : relation.verseIndices,
          label: `${groundedPlaces[fromIndex].ancientName} → ${groundedPlaces[toIndex].ancientName}`,
          distanceNote:
            relation.kind === 'imagined'
              ? '诗中畅想的归途脉络'
              : '诗中行旅脉络',
        },
      ];
    });
  });

  // Also preserve explicit travel routes from validated.routes when not contradicted by non-travel relations.
  const nonTravelPairs = new Set(
    relations
      .filter((r) => r.kind !== 'journey' && r.kind !== 'imagined')
      .flatMap((r) =>
        r.placeIds.flatMap((a) => r.placeIds.filter((b) => b !== a).map((b) => `${a}->${b}`)),
      ),
  );
  const existingPairs = new Set(
    relationRoutes.map((r) => `${groundedPlaces[r.fromIndex]?.id}->${groundedPlaces[r.toIndex]?.id}`),
  );
  const extraRoutes: GeoRouteSegment[] = validated.routes.flatMap((route) => {
    const fromCandidate = candidates[route.fromIndex];
    const toCandidate = candidates[route.toIndex];
    if (!fromCandidate || !toCandidate || fromCandidate.id === toCandidate.id) return [];
    const fromIndex = groundedPlaces.findIndex((p) => p.id === fromCandidate.id);
    const toIndex = groundedPlaces.findIndex((p) => p.id === toCandidate.id);
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      groundedPlaces[fromIndex].lng === null ||
      groundedPlaces[toIndex].lng === null
    ) {
      return [];
    }
    const pairKey = `${fromCandidate.id}->${toCandidate.id}`;
    if (existingPairs.has(pairKey) || nonTravelPairs.has(pairKey)) return [];
    existingPairs.add(pairKey);
    return [
      {
        fromIndex,
        toIndex,
        kind: 'journey' as const,
        label: route.label || `${fromCandidate.ancientName} → ${toCandidate.ancientName}`,
        distanceNote: route.distanceNote || '诗中行程示意',
      },
    ];
  });
  const validRoutes: GeoRouteSegment[] = [...relationRoutes, ...extraRoutes];

  const analysis: PoetryGeographyAnalysis = preparePoemGeography({
    query,
    poem: {
      ...(libraryMatch ? { id: libraryMatch.id } : {}),
      title: validated.poem.title,
      author: edition?.author || validated.poem.author || libraryMatch?.author || '佚名',
      dynasty: validated.poem.dynasty || libraryMatch?.dynasty || '',
      verses,
    },
    summary: validated.summary,
    places: groundedPlaces,
    routes: validRoutes,
    geographyVersion: POEM_GEOGRAPHY_VERSION,
    ...(verseGeography ? { verseGeography } : {}),
    ...(relations.length ? { relations } : {}),
    expressionNotes: expressionNotes.filter(
      (note) => !groundedPlaces.some((place) => place.ancientName === note.phrase),
    ),
    cached: false,
  });

  await writeCachedAnalysis(key, query, analysis);
  return analysis;
}

export interface ResolvedTracePlace {
  readonly id: string;
  readonly name: string;
  readonly modernName: string;
  readonly province: string;
  readonly region: string;
  readonly lng: number;
  readonly lat: number;
  readonly category: GeoCategory;
  readonly landform: string;
  readonly climate: string;
  readonly sceneryTheme: SceneryTheme;
  readonly scenicQuery: string;
  readonly historicalNote: string;
  readonly locationNote?: string;
}

const tracePlaceLlmSchema = z.object({
  found: z.boolean(),
  name: z.string().trim().max(40).default(''),
  modernName: z.string().trim().max(100).default(''),
  province: z.string().trim().max(40).default(''),
  cityOrCounty: z.string().trim().max(40).default(''),
  region: z.string().trim().max(40).default(''),
  category: z.enum(['city', 'landmark', 'mountain', 'water', 'frontier']).catch('city'),
  landform: z.string().trim().max(100).default(''),
  climate: z.string().trim().max(100).default(''),
  historicalNote: z.string().trim().max(260).default(''),
  scenicQuery: z.string().trim().max(60).default(''),
  locationNote: z.string().trim().max(200).default(''),
});

const TRACE_PLACE_SYSTEM_PROMPT = `你是中国历史地理与古典诗词地名考证专家。用户会输入一个古今地名、古州郡名、县名、名山大川或关隘名称。
请考证该地名对应的中国（含古代丝绸之路西域）真实地理实体，且只输出严格 JSON，不要包含 Markdown 代码块或额外说明：
{
  "found": true,
  "name": "规范古今地名（优先保留用户输入的古称或标准名）",
  "modernName": "今XX省XX市（XX区/县）",
  "province": "标准现代省级行政区名，如 河北省 / 陕西省 / 江苏省",
  "cityOrCounty": "最精确的今地级市或县级市/县名（不带省名），如 衡水 / 临漳 / 蓬莱",
  "region": "所属诗词地域，如 燕赵 / 江南 / 关中 / 巴蜀 / 齐鲁 / 河西",
  "category": "city | landmark | mountain | water | frontier",
  "landform": "简明地貌水系（15-35字）",
  "climate": "简明气候与物候（15-35字）",
  "historicalNote": "古今沿革与代表诗词/历史典故（35-95字）",
  "scenicQuery": "最适合检索当地风景照的现代名称",
  "locationNote": "若该古地名同时指代州治与广义地域（如古九州），简要注明（可为空）"
}
规则：
1. 若输入不是中国历史地理/现实地理中存在的地名（如纯虚构神话、无意义乱码、普通名词或人名），必须返回 {"found": false}。
2. province 必须是标准现代中国省级行政区名（不能写“江南”“中原”等大区），cityOrCounty 必须是具体到市或县的现代地名。`;

function tracePlaceCacheKey(query: string): string {
  const norm = query.trim().replace(/[\s，。、·\-—（）()《》「」『』]/gu, '');
  const hash = createHash('sha256').update(`trace-place:v1:${norm}`).digest('hex').slice(0, 24);
  return `trace-place:v1:${hash}`;
}

export async function resolveUnknownTracePlace(
  req: NextRequest,
  rawQuery: string,
): Promise<ResolvedTracePlace | null> {
  const query = rawQuery.trim();
  if (!query || query.length > 40) return null;

  // 1. Fast local gazetteer check (covers aliases & modern admin cities without calling LLM)
  const localAnchor = resolveGeoAnchor({ ancientName: query, modernName: query });
  if (localAnchor) {
    const landmark = localAnchor.landmark;
    return {
      id: landmark?.id ?? `resolved-${createHash('sha1').update(query).digest('hex').slice(0, 10)}`,
      name: landmark?.name ?? query,
      modernName: landmark?.modernName ?? `${localAnchor.province}${query}`,
      province: localAnchor.province,
      region: localAnchor.region,
      lng: localAnchor.lng,
      lat: localAnchor.lat,
      category: landmark?.category ?? 'city',
      landform: landmark?.landform ?? '',
      climate: landmark?.climate ?? '',
      sceneryTheme: localAnchor.sceneryTheme,
      scenicQuery: landmark?.scenicQuery ?? query,
      historicalNote: '',
      ...(localAnchor.locationNote ? { locationNote: localAnchor.locationNote } : {}),
    };
  }

  // 2. Check PostgreSQL persistent cache
  const cacheKey = tracePlaceCacheKey(query);
  try {
    const pool = await getPool();
    if (pool) {
      const cached = await readPoetryMapCache<ResolvedTracePlace | { notFound: true }>(pool, cacheKey);
      if (cached) {
        return 'notFound' in cached ? null : cached;
      }
    }
  } catch {
    // Proceed to LLM resolution on cache read failure
  }

  // 3. Resolve via configured LLM and ground coordinates strictly with resolveGeoAnchor
  const { model, providerId, apiKey, thinkingConfig, serverManaged } =
    await resolveModelFromRequest(req, {}, 'chat-adapter');
  if (isProviderKeyRequired(providerId) && !apiKey) {
    return null;
  }

  const llmRes = await callLLM(
    {
      model,
      system: TRACE_PLACE_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `请考证地名：「${query}」` }],
      maxOutputTokens: 700,
      maxRetries: 0,
      abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(18_000)]),
    },
    'poetry-geography-place',
    undefined,
    thinkingConfig ?? { mode: 'disabled', enabled: false },
    { serverManaged },
  );

  const parsed = tracePlaceLlmSchema.parse(extractJsonObject(llmRes.text));
  if (!parsed.found) {
    return null;
  }

  const anchor = resolveGeoAnchor({
    ancientName: parsed.name || query,
    modernName: `${parsed.province}${parsed.cityOrCounty} ${parsed.modernName}`.trim(),
    province: parsed.province,
  });
  if (!anchor) {
    return null;
  }

  const place: ResolvedTracePlace = {
    id: `ai-place-${createHash('sha1').update(query).digest('hex').slice(0, 10)}`,
    name: parsed.name || query,
    modernName: parsed.modernName || `${anchor.province}${parsed.cityOrCounty || query}`,
    province: anchor.province,
    region: parsed.region || anchor.region,
    lng: anchor.lng,
    lat: anchor.lat,
    category: parsed.category,
    landform: parsed.landform,
    climate: parsed.climate,
    sceneryTheme: anchor.sceneryTheme,
    scenicQuery: parsed.scenicQuery || parsed.cityOrCounty || parsed.name || query,
    historicalNote: parsed.historicalNote,
    ...(parsed.locationNote ? { locationNote: parsed.locationNote } : {}),
  };

  try {
    const pool = await getPool();
    if (pool) {
      await writePoetryMapCache(pool, cacheKey, query, place);
    }
  } catch {
    // Non-fatal cache write failure
  }

  return place;
}
