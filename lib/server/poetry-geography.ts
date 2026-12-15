import type { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { createLogger } from '@/lib/logger';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  FEATURED_GEO_POEMS,
  resolveGeoAnchor,
  type GeoCategory,
  type GeoPlaceResult,
  type GeoRouteSegment,
  type PoetryGeographyAnalysis,
  type SceneryTheme,
} from '@/lib/poetry/geo-gazetteer';
import { normalizePoetryQuery } from '@/lib/server/poetry-library';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';

const log = createLogger('PoetryGeography');

const llmPlaceSchema = z.object({
  ancientName: z.string().trim().min(1).max(60),
  modernName: z.string().trim().min(1).max(100),
  province: z.string().trim().max(40).default(''),
  region: z.string().trim().max(40).default(''),
  category: z.enum(['city', 'landmark', 'mountain', 'water', 'frontier']).default('landmark'),
  matchedPhrase: z.string().trim().max(80).default(''),
  confidence: z.enum(['explicit', 'inferred', 'mythical']).default('explicit'),
  landform: z.string().trim().max(120).default(''),
  climateSeason: z.string().trim().max(120).default(''),
  sceneryTags: z.array(z.string().trim().min(1).max(20)).max(6).default([]),
  geoExplanation: z.string().trim().max(400).default(''),
  historicalNote: z.string().trim().max(260).default(''),
  scenicQuery: z.string().trim().max(60).default(''),
  sceneryPrompt: z.string().trim().max(320).default(''),
});

const llmResponseSchema = z.object({
  poem: z.object({
    title: z.string().trim().min(1).max(80),
    author: z.string().trim().max(40).default('佚名'),
    dynasty: z.string().trim().max(20).default(''),
    verses: z.array(z.string().trim().min(1)).min(1).max(32),
  }),
  summary: z.string().trim().min(1).max(240),
  places: z.array(llmPlaceSchema).min(1).max(6),
  routes: z
    .array(
      z.object({
        fromIndex: z.number().int().min(0),
        toIndex: z.number().int().min(0),
        label: z.string().trim().min(1).max(60),
        distanceNote: z.string().trim().max(80).default(''),
      }),
    )
    .max(5)
    .default([]),
});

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

const CACHE_SCHEMA_KEY = Symbol.for('openmaic.poetry-geo.schema-ready');
const globalGeo = globalThis as typeof globalThis & { [CACHE_SCHEMA_KEY]?: Promise<void> };

async function getPool() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  const { pool } = await getServerPersistenceProvider(databaseUrl);
  return pool;
}

async function ensureGeoCacheSchema() {
  if (globalGeo[CACHE_SCHEMA_KEY]) return globalGeo[CACHE_SCHEMA_KEY];
  const run = async () => {
    const pool = await getPool();
    if (!pool) return;
    await pool.query(`
      CREATE TABLE IF NOT EXISTS poetry_geography_cache (
        cache_key   TEXT PRIMARY KEY,
        query_text  TEXT NOT NULL,
        payload     JSONB NOT NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
  };
  globalGeo[CACHE_SCHEMA_KEY] = run().catch((err) => {
    delete globalGeo[CACHE_SCHEMA_KEY];
    throw err;
  });
  return globalGeo[CACHE_SCHEMA_KEY];
}

export function geographyCacheKey(query: string): string {
  const norm = normalizePoetryQuery(query);
  return createHash('sha256').update(norm).digest('hex');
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

async function lookupPoemInLibrary(query: string): Promise<LibraryMatchRow | null> {
  const pool = await getPool();
  if (!pool) return null;
  const norm = normalizePoetryQuery(query);
  if (!norm || norm.length < 2) return null;
  const terms = query
    .trim()
    .split(/[\s，。！？；、]+/u)
    .map(normalizePoetryQuery)
    .filter((t) => t.length >= 2)
    .slice(0, 6);
  if (terms.length === 0) terms.push(norm);

  try {
    const res = await pool.query<LibraryMatchRow>(
      `SELECT id, title, author, dynasty, collection, paragraphs
         FROM poetry_library
        WHERE NOT EXISTS (SELECT 1 FROM unnest($1::text[]) term WHERE strpos(search_text, term) = 0)
        ORDER BY
          CASE WHEN normalized_title = $2 THEN 0
               WHEN strpos(normalized_title, $2) > 0 THEN 1
               ELSE 2 END,
          CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END,
          length(title)
        LIMIT 1`,
      [terms, norm],
    );
    return res.rows[0] ?? null;
  } catch (err) {
    log.warn('Poetry library context lookup failed:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function findRelatedPoemsByPlace(
  placeName: string,
  limit = 6,
): Promise<RelatedPoemSummary[]> {
  const pool = await getPool();
  if (!pool) return [];
  const clean = normalizePoetryQuery(
    placeName.replace(/(?:省|市|区|县|遗址|景区|山脉|自治区|特别行政区)$/u, ''),
  );
  if (!clean || clean.length < 2) return [];
  try {
    const res = await pool.query<RelatedPoemSummary>(
      `SELECT id, title, author, dynasty, collection,
              left(coalesce(paragraphs->>0, '') || coalesce(paragraphs->>1, ''), 120) AS preview
         FROM poetry_library
        WHERE strpos(search_text, $1) > 0
        ORDER BY
          CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END,
          length(title),
          id
        LIMIT $2`,
      [clean, Math.max(1, Math.min(limit, 12))],
    );
    return res.rows;
  } catch (err) {
    log.warn('Reverse place-to-poem lookup failed:', err instanceof Error ? err.message : String(err));
    return [];
  }
}

async function readCachedAnalysis(key: string): Promise<PoetryGeographyAnalysis | null> {
  try {
    await ensureGeoCacheSchema();
    const pool = await getPool();
    if (!pool) return null;
    const res = await pool.query<{ payload: PoetryGeographyAnalysis }>(
      `SELECT payload FROM poetry_geography_cache WHERE cache_key = $1`,
      [key],
    );
    return res.rows[0]?.payload ?? null;
  } catch {
    return null;
  }
}

async function writeCachedAnalysis(
  key: string,
  queryText: string,
  payload: PoetryGeographyAnalysis,
): Promise<void> {
  try {
    await ensureGeoCacheSchema();
    const pool = await getPool();
    if (!pool) return;
    await pool.query(
      `INSERT INTO poetry_geography_cache (cache_key, query_text, payload, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (cache_key) DO UPDATE
         SET payload = EXCLUDED.payload, updated_at = NOW()`,
      [key, queryText, JSON.stringify(payload)],
    );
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
    const repaired = slice
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u0000-\u0019]+/g, ' ');
    return JSON.parse(repaired);
  }
}

const GEO_SYSTEM_PROMPT = [
  '你是「诗境舆图」的中国古典诗词历史地理学者。请严格根据用户提供的诗句与补全的整首诗上下文，解析其中涉及的地理元素。',
  '规则：',
  '1. 只输出一个严格合法的 JSON 对象（字符串内不要出现未转义的英文双引号 "，引号请用中文「」），不要输出任何额外解释。',
  '2. verses 最多保留 8 句最核心或含地理意象的诗句（长诗节选即可），避免输出过长被截断。',
  '3. places 数组中列出 1 到 3 个最核心的地理地点：',
  '   - 优先抽取诗中明确写到的古地名、名胜、山川、水系、关隘（confidence="explicit"）。',
  '   - 如果诗句完全未明写地名（如《春晓》），请根据诗人创作背景推断最公认的关联地点（confidence="inferred"）。',
  '   - 如果地名属于神话/虚指（如蓬莱、广寒宫、瑶池），请标记 confidence="mythical"。',
  '   - 同名消歧：结合整首诗与作者判断（例如陶渊明「南山」指江西庐山，王维「南山」指陕西终南山）。',
  '   - modernName 务必写明「省 + 市 + 具体地点/县区」，例如「江苏省苏州市姑苏区寒山寺」，方便系统精准匹配权威经纬度。',
  '4. 若诗中包含空间行进（如白帝城到江陵、渭城到阳关），在 routes 中用 fromIndex/toIndex 标注先后路线。',
  '5. geoExplanation 用 2–3 句简洁优美的中文，结合地形地貌、水系或气候解释这句诗为何如此写景；scenicQuery 必须给出高德地图中与这句诗景致最契合的具体真实子景点名称（例如写瀑布写「庐山秀峰瀑布」而非大景区「庐山风景名胜区」，写古渡写「咸阳古渡遗址」而非「咸阳市」）。',
  'JSON 结构：',
  '{"poem":{"title":"","author":"","dynasty":"","verses":[""]},"summary":"","places":[{"ancientName":"","modernName":"","province":"","region":"","category":"city|landmark|mountain|water|frontier","matchedPhrase":"","confidence":"explicit|inferred|mythical","landform":"","climateSeason":"","sceneryTags":[""],"geoExplanation":"","historicalNote":"","scenicQuery":"","sceneryPrompt":""}],"routes":[{"fromIndex":0,"toIndex":1,"label":"","distanceNote":""}]}',
].join('\n');

export async function analyzePoetryGeography(
  req: NextRequest,
  input: { readonly query: string; readonly title?: string; readonly author?: string },
): Promise<PoetryGeographyAnalysis> {
  const query = input.query.trim();
  const key = geographyCacheKey(query);

  // 1. Check PG cache first (may also include previously generated AI scenery images for featured poems)
  const cached = await readCachedAnalysis(key);
  if (cached) {
    return { ...cached, cached: true };
  }

  // 2. Check curated instant showcase poems
  const featured = matchFeaturedPoem(query);
  if (featured) {
    return featured;
  }

  // 3. Enrich with local PostgreSQL chinese-poetry corpus
  const libraryMatch = await lookupPoemInLibrary(query);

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
            verses: libraryMatch.paragraphs.slice(0, 16),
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
          maxOutputTokens: 2400,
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

  // 5. Ground every place onto authoritative gazetteer / provincial coordinates
  const usedPlaceIds = new Set<string>();
  const allocatePlaceId = (baseId: string, index: number): string => {
    const candidate = usedPlaceIds.has(baseId) ? `${baseId}-${index}` : baseId;
    usedPlaceIds.add(candidate);
    return candidate;
  };
  const groundedPlaces: GeoPlaceResult[] = validated.places.map((p, index) => {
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

    const anchor = resolveGeoAnchor({
      ancientName: p.ancientName,
      modernName: p.modernName,
      province: p.province,
      category: p.category,
    });

    const baseId =
      anchor?.landmark?.id ?? `place-${index}-${normalizePoetryQuery(p.ancientName).slice(0, 12)}`;
    return {
      id: allocatePlaceId(baseId, index),
      ancientName: p.ancientName,
      modernName: p.modernName,
      province: p.province || anchor?.province || '',
      region: p.region || anchor?.region || '',
      category: p.category,
      matchedPhrase: p.matchedPhrase || p.ancientName,
      confidence: p.confidence,
      lng: anchor?.lng ?? null,
      lat: anchor?.lat ?? null,
      coordSource: anchor?.coordSource ?? 'none',
      landform: p.landform || anchor?.landmark?.landform || '',
      climateSeason: p.climateSeason || anchor?.landmark?.climate || '',
      sceneryTags: p.sceneryTags,
      geoExplanation: p.geoExplanation,
      historicalNote: p.historicalNote,
      scenicQuery: p.scenicQuery || undefined,
      sceneryPrompt: p.sceneryPrompt,
      sceneryTheme: anchor?.sceneryTheme ?? inferThemeFromCategory(p.category, p.region),
      sceneryImageUrl: anchor?.defaultImage ?? null,
    };
  });

  const validRoutes: GeoRouteSegment[] = validated.routes.filter(
    (r) =>
      r.fromIndex !== r.toIndex &&
      r.fromIndex >= 0 &&
      r.toIndex >= 0 &&
      r.fromIndex < groundedPlaces.length &&
      r.toIndex < groundedPlaces.length &&
      groundedPlaces[r.fromIndex].lng !== null &&
      groundedPlaces[r.toIndex].lng !== null,
  );

  const analysis: PoetryGeographyAnalysis = {
    query,
    poem: {
      ...(libraryMatch ? { id: libraryMatch.id } : {}),
      title: validated.poem.title,
      author: validated.poem.author || libraryMatch?.author || '佚名',
      dynasty: validated.poem.dynasty || libraryMatch?.dynasty || '',
      verses: validated.poem.verses,
    },
    summary: validated.summary,
    places: groundedPlaces,
    routes: validRoutes,
    cached: false,
  };

  await writeCachedAnalysis(key, query, analysis);
  return analysis;
}
