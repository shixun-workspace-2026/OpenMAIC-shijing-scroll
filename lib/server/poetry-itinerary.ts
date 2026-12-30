import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { sameBiographyDynasty } from '@/lib/poetry/biography-geography';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { resolveGeoAnchor } from '@/lib/poetry/geo-gazetteer';
import { enrichYearLabelWithEra } from '@/lib/poetry/chinese-era-calendar';
import {
  findPoetItinerary,
  itineraryToGeographyAnalysis,
  type PoetItinerary,
  type PoetItineraryStop,
} from '@/lib/poetry/poet-itineraries';
import { normalizePoetryQuery } from '@/lib/server/poetry-library';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';
import { readStoredPoetItinerary, writeStoredPoetItinerary } from './poetry-itinerary-cache';

const itineraryStopSchema = z.object({
  placeName: z.string().trim().min(1).max(40),
  modernName: z.string().trim().min(1).max(80),
  province: z.string().trim().max(30).default(''),
  yearLabel: z.string().trim().min(1).max(60),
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


async function fetchPoetReferenceFromDb(poetName: string, dynasty = ''): Promise<{
  dynasty: string;
  bio: string;
  samplePoems: Array<{ title: string; preview: string }>;
}> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return { dynasty: '', bio: '', samplePoems: [] };
  try {
    const { pool } = await getServerPersistenceProvider(databaseUrl);
    const norm = normalizePoetryQuery(poetName);
    const dynasties = dynasty === '宋' ? ['宋', '北宋', '南宋'] :
      ['北宋', '南宋'].includes(dynasty) ? [dynasty, '宋'] : dynasty ? [dynasty] : [];
    const [authorRes, poemsRes] = await Promise.all([
      pool
        .query<{ dynasty: string; bio: string; short_bio: string }>(
          `SELECT dynasty, COALESCE(bio, '') AS bio, COALESCE(short_bio, '') AS short_bio
           FROM poetry_authors
           WHERE normalized_name = $1
             AND (cardinality($2::text[])=0 OR dynasty=ANY($2::text[]))
           ORDER BY poem_count DESC, id
           LIMIT 1`,
          [norm, dynasties],
        )
        .catch(() => ({ rows: [] as Array<{ dynasty: string; bio: string; short_bio: string }> })),
      pool
        .query<{ title: string; preview: string }>(
          `SELECT title,
             left(coalesce(paragraphs->>0, '') || coalesce(paragraphs->>1, ''), 60) AS preview
           FROM poetry_library
           WHERE normalized_author = $1
             AND (cardinality($2::text[])=0 OR dynasty=ANY($2::text[]))
             AND normalized_title <> ''
             AND char_length(coalesce(paragraphs->>0, '')) >= 4
           ORDER BY length(title), id
           LIMIT 8`,
          [norm, dynasties],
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
  '2. 每个地点必须有明确历史依据，不得编造诗人从未去过的地方；placeName 写该时期单个核心驻地名称（例如「润州」「临淄」「鄄城」），不要把多个城市或大区拼成一个复合地名（避免「江南（润州、越州一带）」），客居多地的背景写入 event；province 必须填写单个标准现代省级行政区名（如「江苏省」「山东省」），不得填「江南」「关中」等大区或跨省拼接；modernName 写明「省 + 市（+ 区/县）」（例如「江苏省镇江市」「山东省淄博市临淄区」「安徽省滁州市」），方便系统精准定位经纬度。',
  '3. yearLabel 必须统一采用「年号纪年（公元年份）」格式（如「开元十二至十三年（724—725年）」「元丰元年至二年（约1078—1079年）」），不得只写纯公元数字；若确无年号（如先秦）或年代无考，可据实注明。',
  '4. stage 只能取 youth / travel / official / exile / recluse 之一。',
  '5. 每个站点配 1–2 首与该地或该时期相关的代表诗作（优先选用提供的馆藏作品，确保诗题和名句准确无误）。',
  'JSON 结构：',
  '{"name":"","dynasty":"","epithet":"","lifespan":"","summary":"","stops":[{"placeName":"","modernName":"","province":"","yearLabel":"","stage":"youth|travel|official|exile|recluse","stageNote":"","event":"","poems":[{"title":"","verse":""}]}]}',
].join('\n');

export class ItineraryAuthRequiredError extends Error {
  constructor() {
    super('登录后即可为您实时梳理该诗人的生平行迹，您也可先浏览精选名家行迹。');
  }
}

export async function getOrGeneratePoetItinerary(
  req: NextRequest,
  rawPoetName: string,
  dynasty = '',
  options: { allowGenerate?: boolean } = {},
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
  if (curated && (!dynasty || sameBiographyDynasty(curated.dynasty,dynasty))) {
    return {
      itinerary: curated,
      analysis: itineraryToGeographyAnalysis(curated),
      cached: true,
    };
  }

  // 2. PostgreSQL cache check
  const cached = await readStoredPoetItinerary(poetName,dynasty);
  if (cached) {
    return {
      itinerary: cached,
      analysis: itineraryToGeographyAnalysis(cached),
      cached: true,
    };
  }

  // 3. Gather local DB bio + poems and synthesize structured itinerary via LLM
  if (options.allowGenerate === false) {
    throw new ItineraryAuthRequiredError();
  }
  const ref = await fetchPoetReferenceFromDb(poetName, dynasty);
  const { model, providerId, apiKey, thinkingConfig, serverManaged } =
    await resolveModelFromRequest(req, {}, 'chat-adapter');
  if (isProviderKeyRequired(providerId) && !apiKey) {
    throw new Error('暂未能实时梳理该诗人行迹，您可先浏览精选名家。');
  }

  const promptLines = [
    `诗人姓名：${poetName}`,
    dynasty || ref.dynasty ? `朝代：${dynasty || ref.dynasty}` : '',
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
  if (normalizePoetryQuery(parsed.name)!==normalizePoetryQuery(poetName) ||
      (dynasty && !sameBiographyDynasty(parsed.dynasty || ref.dynasty,dynasty))) {
    throw new Error('行迹结果与请求的诗人或朝代不一致，请重新查询。');
  }
  const resolvedDynasty = parsed.dynasty || ref.dynasty;
  const groundedStops: PoetItineraryStop[] = [];
  parsed.stops.forEach((stop, index) => {
    const anchor = resolveGeoAnchor({
      ancientName: stop.placeName,
      modernName: stop.modernName,
      province: stop.province,
      category: 'city',
    });
    groundedStops.push({
      id: `${normalizePoetryQuery(parsed.name)}-${index + 1}-${anchor?.landmark?.id ?? index}`,
      ...(anchor?.landmark ? { landmarkId: anchor.landmark.id } : {}),
      placeName: stop.placeName,
      modernName: stop.modernName || anchor?.landmark?.modernName || stop.placeName,
      province: anchor?.province || stop.province,
      region: anchor?.region,
      lng: anchor?.lng,
      lat: anchor?.lat,
      category: anchor?.landmark?.category ?? 'city',
      landform: anchor?.landmark?.landform ?? '',
      climate: anchor?.landmark?.climate ?? '',
      sceneryTheme: anchor?.sceneryTheme,
      locationNote: anchor?.locationNote || (!anchor ? '具体位置待考，保留该站与原文。' : undefined),
      scenicQuery: anchor?.landmark?.scenicQuery,
      yearLabel: enrichYearLabelWithEra(stop.yearLabel, resolvedDynasty),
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
    dynasty: resolvedDynasty,
    epithet: parsed.epithet || '历代名家',
    lifespan: parsed.lifespan || '生卒年不详',
    summary: parsed.summary,
    stops: groundedStops,
  };

  await writeStoredPoetItinerary(itinerary);
  return {
    itinerary,
    analysis: itineraryToGeographyAnalysis(itinerary),
    cached: false,
  };
}
