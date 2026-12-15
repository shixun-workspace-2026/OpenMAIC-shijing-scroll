import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { resolveGeoAnchor } from '@/lib/poetry/geo-gazetteer';
import {
  findPoetItinerary,
  itineraryToGeographyAnalysis,
  type PoetItinerary,
  type PoetItineraryStop,
} from '@/lib/poetry/poet-itineraries';
import { normalizePoetryQuery } from '@/lib/server/poetry-library';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';

const itineraryStopSchema = z.object({
  placeName: z.string().trim().min(1).max(40),
  modernName: z.string().trim().min(1).max(80),
  province: z.string().trim().max(30).default(''),
  yearLabel: z.string().trim().min(1).max(40),
  stage: z.enum(['youth', 'travel', 'official', 'exile', 'recluse']).default('travel'),
  stageNote: z.string().trim().min(1).max(48),
  event: z.string().trim().min(1).max(220),
  poems: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(40),
        verse: z.string().trim().min(1).max(80),
      }),
    )
    .max(3)
    .default([]),
});

const itineraryResponseSchema = z.object({
  name: z.string().trim().min(1).max(20),
  dynasty: z.string().trim().max(16).default(''),
  epithet: z.string().trim().max(40).default('历代名家'),
  lifespan: z.string().trim().max(24).default('生卒年不详'),
  summary: z.string().trim().min(1).max(200),
  stops: z.array(itineraryStopSchema).min(1).max(8),
});

function cacheKeyForPoet(name: string): string {
  return `poet-itinerary:v1:${normalizePoetryQuery(name)}`;
}

async function ensureItineraryCacheTable() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  try {
    const { pool } = await getServerPersistenceProvider(databaseUrl);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS poetry_geography_cache (
        query_key TEXT PRIMARY KEY,
        query_text TEXT NOT NULL,
        result_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    return pool;
  } catch {
    return null;
  }
}

async function readCachedItinerary(key: string): Promise<PoetItinerary | null> {
  const pool = await ensureItineraryCacheTable();
  if (!pool) return null;
  try {
    const res = await pool.query<{ result_json: PoetItinerary }>(
      'SELECT result_json FROM poetry_geography_cache WHERE query_key = $1',
      [key],
    );
    const cached = res.rows[0]?.result_json;
    return cached && Array.isArray(cached.stops) && cached.stops.length > 0 ? cached : null;
  } catch {
    return null;
  }
}

async function writeCachedItinerary(
  key: string,
  poetName: string,
  itinerary: PoetItinerary,
): Promise<void> {
  const pool = await ensureItineraryCacheTable();
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO poetry_geography_cache (query_key, query_text, result_json, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (query_key)
       DO UPDATE SET query_text = EXCLUDED.query_text, result_json = EXCLUDED.result_json, updated_at = NOW()`,
      [key, poetName, JSON.stringify(itinerary)],
    );
  } catch {
    // Non-fatal cache write error
  }
}

async function fetchPoetReferenceFromDb(poetName: string): Promise<{
  dynasty: string;
  bio: string;
  samplePoems: Array<{ title: string; preview: string }>;
}> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return { dynasty: '', bio: '', samplePoems: [] };
  try {
    const { pool } = await getServerPersistenceProvider(databaseUrl);
    const norm = normalizePoetryQuery(poetName);
    const [authorRes, poemsRes] = await Promise.all([
      pool
        .query<{ dynasty: string; bio: string; short_bio: string }>(
          `SELECT dynasty, COALESCE(bio, '') AS bio, COALESCE(short_bio, '') AS short_bio
           FROM poetry_authors
           WHERE normalized_name = $1
           ORDER BY poem_count DESC, id
           LIMIT 1`,
          [norm],
        )
        .catch(() => ({ rows: [] as Array<{ dynasty: string; bio: string; short_bio: string }> })),
      pool
        .query<{ title: string; preview: string }>(
          `SELECT title,
             left(coalesce(paragraphs->>0, '') || coalesce(paragraphs->>1, ''), 60) AS preview
           FROM poetry_library
           WHERE normalized_author = $1
             AND normalized_title <> ''
             AND char_length(coalesce(paragraphs->>0, '')) >= 4
           ORDER BY length(title), id
           LIMIT 8`,
          [norm],
        )
        .catch(() => ({ rows: [] as Array<{ title: string; preview: string }> })),
    ]);
    const row = authorRes.rows[0];
    return {
      dynasty: row?.dynasty?.trim() || '',
      bio: (row?.bio || row?.short_bio || '').trim().slice(0, 1200),
      samplePoems: poemsRes.rows,
    };
  } catch {
    return { dynasty: '', bio: '', samplePoems: [] };
  }
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('MODEL_JSON_PARSE_FAILED');
  const slice = candidate.slice(start, end + 1);
  try {
    return JSON.parse(slice);
  } catch {
    return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1').replace(/[\u0000-\u0019]+/g, ' '));
  }
}

const ITINERARY_SYSTEM_PROMPT = [
  '你是「诗境舆图」的中国古典文学史与历史地理学者。请根据提供的诗人小传、馆藏作品和公认史实，按时间先后梳理该诗人一生最重要的 3 至 6 个驻地行迹。',
  '规则：',
  '1. 只输出一个严格合法的 JSON 对象（字符串内不要出现未转义英文双引号 "，引号用中文「」），不要输出多余解释。',
  '2. 每个地点必须有明确历史依据，不得编造诗人从未去过的地方；modernName 写明「省 + 市」（例如「江苏省苏州市」「安徽省滁州市」），方便系统精准定位经纬度。',
  '3. stage 只能取 youth / travel / official / exile / recluse 之一。',
  '4. 每个站点配 1–2 首与该地或该时期相关的代表诗作（优先选用提供的馆藏作品，确保诗题和名句准确无误）。',
  'JSON 结构：',
  '{"name":"","dynasty":"","epithet":"","lifespan":"","summary":"","stops":[{"placeName":"","modernName":"","province":"","yearLabel":"","stage":"youth|travel|official|exile|recluse","stageNote":"","event":"","poems":[{"title":"","verse":""}]}]}',
].join('\n');

export async function getOrGeneratePoetItinerary(
  req: NextRequest,
  rawPoetName: string,
): Promise<{
  itinerary: PoetItinerary;
  analysis: ReturnType<typeof itineraryToGeographyAnalysis>;
  cached: boolean;
}> {
  const poetName = rawPoetName.trim();
  if (!poetName) {
    throw new Error('请提供诗人姓名。');
  }

  // 1. Instant curated showcase poets
  const curated = findPoetItinerary(poetName);
  if (curated) {
    return {
      itinerary: curated,
      analysis: itineraryToGeographyAnalysis(curated),
      cached: true,
    };
  }

  // 2. PostgreSQL cache check
  const key = cacheKeyForPoet(poetName);
  const cached = await readCachedItinerary(key);
  if (cached) {
    return {
      itinerary: cached,
      analysis: itineraryToGeographyAnalysis(cached),
      cached: true,
    };
  }

  // 3. Gather local DB bio + poems and synthesize structured itinerary via LLM
  const ref = await fetchPoetReferenceFromDb(poetName);
  const { model, providerId, apiKey, thinkingConfig, serverManaged } =
    await resolveModelFromRequest(req, {}, 'chat-adapter');
  if (isProviderKeyRequired(providerId) && !apiKey) {
    throw new Error('请先在设置中配置语言模型。');
  }

  const promptLines = [
    `诗人姓名：${poetName}`,
    ref.dynasty ? `朝代：${ref.dynasty}` : '',
    ref.bio ? `人物小传：\n${ref.bio}` : '',
    ref.samplePoems.length > 0
      ? `馆藏作品参考：\n${ref.samplePoems.map((p) => `- 《${p.title}》：${p.preview}`).join('\n')}`
      : '',
  ].filter(Boolean);

  const result = await callLLM(
    {
      model,
      system: ITINERARY_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: promptLines.join('\n\n') }],
      maxOutputTokens: 1600,
      maxRetries: 1,
      abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(25_000)]),
    },
    'poetry-itinerary',
    undefined,
    thinkingConfig ?? { mode: 'disabled', enabled: false },
    { serverManaged },
  );

  const parsed = itineraryResponseSchema.parse(extractJsonObject(result.text));
  const groundedStops: PoetItineraryStop[] = [];
  parsed.stops.forEach((stop, index) => {
    const anchor = resolveGeoAnchor({
      ancientName: stop.placeName,
      modernName: stop.modernName,
      province: stop.province,
      category: 'city',
    });
    if (!anchor) return;
    groundedStops.push({
      id: `${normalizePoetryQuery(parsed.name)}-${index + 1}-${anchor.landmark?.id ?? index}`,
      ...(anchor.landmark ? { landmarkId: anchor.landmark.id } : {}),
      placeName: anchor.landmark?.name ?? stop.placeName,
      modernName: stop.modernName || anchor.landmark?.modernName || stop.placeName,
      province: stop.province || anchor.province,
      region: anchor.region,
      lng: anchor.lng,
      lat: anchor.lat,
      category: anchor.landmark?.category ?? 'city',
      landform: anchor.landmark?.landform ?? '',
      climate: anchor.landmark?.climate ?? '',
      sceneryTheme: anchor.sceneryTheme,
      yearLabel: stop.yearLabel,
      stage: stop.stage,
      stageNote: stop.stageNote,
      event: stop.event,
      poems: stop.poems,
    });
  });

  if (groundedStops.length === 0) {
    throw new Error(`暂未整理出「${poetName}」可定位的地理行迹，请尝试其他诗人。`);
  }

  const itinerary: PoetItinerary = {
    id: `dyn-${normalizePoetryQuery(parsed.name)}`,
    name: parsed.name || poetName,
    dynasty: parsed.dynasty || ref.dynasty,
    epithet: parsed.epithet || '历代名家',
    lifespan: parsed.lifespan || '生卒年不详',
    summary: parsed.summary,
    stops: groundedStops,
  };

  await writeCachedItinerary(key, poetName, itinerary);
  return {
    itinerary,
    analysis: itineraryToGeographyAnalysis(itinerary),
    cached: false,
  };
}
