import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { createLogger } from '@/lib/logger';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import type { LibraryField } from '@/lib/poetry/library-filters';
import type {
  LibraryPoemSummary,
  PoetrySearchResult,
  PoetrySemanticIntent,
  PoetrySemanticMeta,
} from '@/lib/poetry/library-types';
import { normalizePoetryQuery } from '@/lib/poetry/normalize-query';
import {
  extractFollowupConstraints,
  formatScopeRuleLabel,
  normalizeDynastyName,
  resolveEffectiveSearchScope,
  rowMatchesExcludedScope,
} from '@/lib/poetry/search-constraints';

export {
  extractFollowupConstraints,
  resolveEffectiveSearchScope,
  rowMatchesExcludedScope,
  type FollowupConstraints,
  type ScopeRule,
} from '@/lib/poetry/search-constraints';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';
import { simplifyLookup } from './poetry-lookup';

const log = createLogger('Poetry Semantic Search');

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 300;

export interface SemanticSearchPlan {
  intent: PoetrySemanticIntent;
  summary: string;
  answer: string;
  poetName: string;
  dynasty: string;
  genre: string;
  candidates: Array<{
    title: string;
    author: string;
    verseHint: string;
    reason: string;
  }>;
  fallbackKeywords: string[];
  suggestedFollowups: string[];
}

const safeTrim = (maxLen: number) =>
  z
    .unknown()
    .transform((v) => (typeof v === 'string' ? v.trim().slice(0, maxLen) : ''));

const semanticPlanSchema = z.object({
  intent: z
    .unknown()
    .transform((v) =>
      v === 'specific' || v === 'theme' || v === 'poet' || v === 'question' ? v : 'theme',
    ),
  summary: safeTrim(120).transform((s) => s || '已按你的描述为你寻诗'),
  answer: safeTrim(240),
  poetName: safeTrim(24),
  dynasty: safeTrim(16),
  genre: safeTrim(16),
  candidates: z
    .unknown()
    .transform((v) => (Array.isArray(v) ? v.slice(0, 14) : []))
    .pipe(
      z.array(
        z.object({
          title: safeTrim(48),
          author: safeTrim(24),
          verseHint: safeTrim(48),
          reason: safeTrim(72),
        }),
      ),
    )
    .transform((list) => list.filter((item) => item.title.length > 0 || item.verseHint.length > 0)),
  fallbackKeywords: z
    .unknown()
    .transform((v) =>
      Array.isArray(v)
        ? v
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x) => x.trim().slice(0, 16))
            .slice(0, 5)
        : [],
    ),
  suggestedFollowups: z
    .unknown()
    .transform((v) =>
      Array.isArray(v)
        ? v
            .filter((x): x is string => typeof x === 'string' && x.trim().length >= 2)
            .map((x) => x.trim().slice(0, 20))
            .slice(0, 4)
        : [],
    ),
});

const SEMANTIC_SEARCH_PROMPT = [
  '你是「诗境」古典诗词沉浸学习平台（支持展卷阅读、3D 诗境舆图、诗人列传与可视化诗词课堂生成）的寻诗理解助手。',
  '你的所有理解、回答与追问建议都必须紧扣「在诗境平台内选诗、品诗、看诗人列传或开启可视化诗词课堂」这一目标，输出严格合法的 JSON 对象，以便系统回查本地古典诗词库。',
  '规则：',
  '1. 只输出一个合法 JSON 对象，不要 markdown 代码块以外的多余说明，字符串内引号用中文「」。绝不推荐站外网站或非古典诗词内容。',
  '2. intent 取值规则：',
  '   - specific：用户明确指向某 1 首具体诗词（如「苏轼中秋思念弟弟的那首词」「李白写庐山瀑布的诗」「窗前明月光」）。',
  '   - poet：用户主要在找某位诗人本身且没有要求列出多首诗（如「被称为诗圣的唐代诗人」）。若已有追问要求找诗，改用 theme。',
  '   - theme：用户按主题、情绪、意象、季节、朝代、体裁、学段或场景找一类诗（如「描写送别、很悲伤的唐诗」「写月亮思乡的宋词」「适合做可视化课堂的山水诗」）。',
  '   - question：用户提出诗词知识、意象问题，或输入与诗词无关的闲聊；请在 answer 里用 1-2 句温润简短的话回应并自然引导回古典诗词阅读与选诗，同时在 candidates 推荐 6-8 首最相关的真实经典诗词。',
  '3. 若存在「后续追问」，必须综合初始需求与每一轮追问；如后一轮明确改朝代/体裁/意象（如「换成宋词」「带雨雪意象」），以后一轮为准更新筛选方向。',
  '4. candidates 必须全部是真实存在的中国古典诗词名篇（theme/question 尽量给 8-12 首，specific 给 1-3 首最贴切的），不要编造诗名或作者！',
  '   - title 写最常见的标准简体诗题或词牌名（如「水调歌头」「送元二使安西」「望庐山瀑布」），不要带书名号。',
  '   - author 写简体姓名（如「苏轼」「王维」「李白」）。',
  '   - verseHint 填该诗最著名的一句 4-10 字原句（用于精确区分同名诗或同词牌，如水调歌头填「明月几时有」）。',
  '   - reason 用 12-24 字写出这首诗为何契合用户需求（可点出画面意境或情感亮点，便于用户挑诗展卷或生成课堂）。',
  '5. dynasty 只填简称（「唐」「宋」「先秦」「汉」「魏晋」「五代」「元」「明」「清」或空字符串）；genre 只填「诗」「词」「曲」「赋」或空字符串。',
  '6. suggestedFollowups 给 3 个简短顺手、紧扣选诗细化的下一步追问词（每个 4-10 字，如「带雨雪意象」「画面感更强」「换成宋词」「更小众些」），不要和已有追问重复。',
  'JSON 结构：',
  '{"intent":"theme","summary":"","answer":"","poetName":"","dynasty":"","genre":"","candidates":[{"title":"","author":"","verseHint":"","reason":""}],"fallbackKeywords":[],"suggestedFollowups":[]}',
].join('\n');

interface CachedSemanticEntry {
  expires: number;
  plan: SemanticSearchPlan;
}

const semanticPlanCache = new Map<string, CachedSemanticEntry>();

function readCachedPlan(key: string): SemanticSearchPlan | null {
  const entry = semanticPlanCache.get(key);
  if (!entry) return null;
  if (entry.expires < Date.now()) {
    semanticPlanCache.delete(key);
    return null;
  }
  return entry.plan;
}

function writeCachedPlan(key: string, plan: SemanticSearchPlan): void {
  if (semanticPlanCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = semanticPlanCache.keys().next().value;
    if (oldest) semanticPlanCache.delete(oldest);
  }
  semanticPlanCache.set(key, { expires: Date.now() + CACHE_TTL_MS, plan });
}

export function clearSemanticSearchCache(): void {
  semanticPlanCache.clear();
}

function extractJsonObject(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Semantic search response did not contain JSON');
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

function buildPlanCacheKey(
  query: string,
  followups: string[],
  filters: { collection?: string; dynasty?: string; genre?: string; author?: string },
): string {
  return JSON.stringify({
    q: normalizePoetryQuery(simplifyLookup(query)),
    f: followups.map((item) => normalizePoetryQuery(simplifyLookup(item))).filter(Boolean),
    c: filters.collection ?? '',
    d: filters.dynasty ?? '',
    g: filters.genre ?? '',
    a: normalizePoetryQuery(simplifyLookup(filters.author ?? '')),
  });
}

export async function planSemanticPoetrySearch(options: {
  req?: NextRequest;
  query: string;
  followups?: string[];
  filters?: { collection?: string; dynasty?: string; genre?: string; author?: string };
}): Promise<SemanticSearchPlan | null> {
  const query = options.query.trim();
  const followups = (options.followups ?? []).map((item) => item.trim()).filter(Boolean).slice(0, 6);
  const filters = options.filters ?? {};
  if (!query) return null;

  const cacheKey = buildPlanCacheKey(query, followups, filters);
  const cached = readCachedPlan(cacheKey);
  if (cached) return cached;

  if (!options.req) return null;

  try {
    const { model, providerId, apiKey, thinkingConfig, serverManaged } =
      await resolveModelFromRequest(options.req, {}, 'chat-adapter');
    if (isProviderKeyRequired(providerId) && !apiKey) {
      return null;
    }

    const followupConstraints = extractFollowupConstraints(followups);
    const effectivePromptScope = resolveEffectiveSearchScope(filters, followupConstraints);
    const userParts = [`初始寻诗需求：${query}`];
    if (followups.length > 0) {
      userParts.push(
        '后续追问（按时间顺序，后一轮可细化或改写前一轮；所有候选诗目必须严格满足最新追问要求）：\n' +
          followups.map((item, idx) => `${idx + 1}. ${item}`).join('\n'),
      );
    }
    const excludeLabels = effectivePromptScope.exclude
      .map(formatScopeRuleLabel)
      .filter(Boolean);
    const explicitConstraints = [
      effectivePromptScope.collection && `诗集限定：${effectivePromptScope.collection}`,
      effectivePromptScope.dynasty && `朝代必须为：${effectivePromptScope.dynasty}`,
      effectivePromptScope.genre && `体裁必须为：${effectivePromptScope.genre}`,
      followupConstraints.clearDynasty && '不限朝代（取消此前朝代限定）',
      followupConstraints.clearGenre && '不限体裁（取消此前体裁限定）',
      excludeLabels.length > 0 && `必须严格排除：${excludeLabels.join('、')}`,
      filters.author && `作者限定：${filters.author}`,
    ].filter(Boolean);
    if (explicitConstraints.length > 0) {
      userParts.push(`必须严格遵守的筛选条件：${explicitConstraints.join('；')}`);
    }

    const timeoutSignal = AbortSignal.timeout(22_000);
    const abortSignal = options.req.signal
      ? AbortSignal.any([options.req.signal, timeoutSignal])
      : timeoutSignal;

    const llmResult = await callLLM(
      {
        model,
        system: SEMANTIC_SEARCH_PROMPT,
        messages: [{ role: 'user', content: userParts.join('\n\n') }],
        maxOutputTokens: 1800,
        maxRetries: 1,
        abortSignal,
      },
      'poetry-semantic-search',
      undefined,
      thinkingConfig ?? { mode: 'disabled', enabled: false },
      { serverManaged },
    );

    const parsed = semanticPlanSchema.parse(extractJsonObject(llmResult.text));
    const parsedDynasty = followupConstraints.clearDynasty
      ? ''
      : followupConstraints.include.dynasty || normalizeDynastyName(parsed.dynasty);
    const parsedGenre = followupConstraints.clearGenre
      ? ''
      : followupConstraints.include.genre || parsed.genre;
    const normalizedPlan: SemanticSearchPlan = {
      ...parsed,
      dynasty: parsedDynasty,
      genre: parsedGenre,
      suggestedFollowups: [...new Set(parsed.suggestedFollowups)]
        .filter((chip) => !followups.includes(chip))
        .slice(0, 3),
    };
    writeCachedPlan(cacheKey, normalizedPlan);
    return normalizedPlan;
  } catch (error) {
    log.warn('Semantic poetry search fallback failed; using standard search', {
      query,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

type GroundedRow = {
  id: string;
  title: string;
  author: string;
  dynasty: string;
  genre: string;
  collection: string;
  matchedLine: string | null;
  preview: string;
};

export async function groundSemanticPlanInLibrary(
  plan: SemanticSearchPlan,
  options: {
    collection?: string;
    followups?: readonly string[];
    filters?: {
      dynasty?: string;
      genre?: string;
      field?: LibraryField;
      author?: string;
      catalog?: boolean;
    };
    collections: Array<{ name: string; count: number }>;
  },
): Promise<PoetrySearchResult> {
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const explicitAuthor = normalizePoetryQuery(simplifyLookup(options.filters?.author ?? ''));
  const followupConstraints = extractFollowupConstraints(options.followups ?? []);
  const enforcePlanScope =
    plan.intent === 'theme' ||
    plan.intent === 'question' ||
    Boolean(followupConstraints.include.dynasty || followupConstraints.include.genre);
  const resolvedScope = resolveEffectiveSearchScope(
    {
      collection: options.collection ?? '',
      dynasty: options.filters?.dynasty ?? '',
      genre: options.filters?.genre ?? '',
    },
    followupConstraints,
    { dynasty: plan.dynasty, genre: plan.genre, enforce: enforcePlanScope },
  );
  const collection = resolvedScope.collection;
  const effectiveDynasty = resolvedScope.dynasty;
  const effectiveGenre = resolvedScope.genre;
  const effectiveExcludes = resolvedScope.exclude;
  const poems: LibraryPoemSummary[] = [];
  const seenIds = new Set<string>();
  const seenFingerprints = new Set<string>();

  const pushUnique = (row: GroundedRow, reason?: string) => {
    if (!row?.id || !row.title || seenIds.has(row.id)) return false;
    if (rowMatchesExcludedScope(row, effectiveExcludes)) return false;
    const fp = `${normalizePoetryQuery(row.title)}|${normalizePoetryQuery(row.author ?? '')}|${normalizePoetryQuery(row.preview ?? '').slice(0, 14)}`;
    if (seenFingerprints.has(fp)) return false;
    seenIds.add(row.id);
    seenFingerprints.add(fp);
    poems.push({
      id: row.id,
      title: row.title,
      author: row.author,
      dynasty: row.dynasty,
      genre: row.genre,
      collection: row.collection,
      preview: row.preview,
      ...(row.matchedLine ? { matchedLine: row.matchedLine } : {}),
      ...(reason ? { semanticReason: reason } : {}),
    });
    return true;
  };

  const candidateSelect = `
    SELECT id, title, author, dynasty, genre, collection,
      CASE WHEN $3 <> '' THEN (
        SELECT line FROM jsonb_array_elements_text(paragraphs) AS l(line)
        WHERE strpos(regexp_replace(line, '[[:space:]，。！？；、,.!?；：:]', '', 'g'), $3) > 0
        LIMIT 1
      ) END AS "matchedLine",
      left(coalesce(paragraphs->>0,'') || coalesce(paragraphs->>1,''), 180) AS preview
    FROM poetry_library
  `;
  const candidateOrder = `
    ORDER BY
      CASE WHEN $3 <> '' AND strpos(search_text, $3) > 0 THEN 0 ELSE 1 END,
      CASE WHEN $1 <> '' AND normalized_title = $1 THEN 0 ELSE 1 END,
      CASE WHEN $2 <> '' AND normalized_author = $2 THEN 0 ELSE 1 END,
      CASE WHEN strpos(title, '□') > 0 OR strpos(author, '□') > 0 THEN 1 ELSE 0 END,
      CASE WHEN $6 = '词' THEN (CASE collection WHEN '宋词' THEN 0 ELSE 1 END)
           ELSE (CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END) END,
      length(title),
      id
    LIMIT 3
  `;
  const scopeFilter = `
    ($4 = '' OR collection = $4)
    AND ($5 = '' OR dynasty = $5)
    AND ($6 = '' OR genre = $6)
    AND ($7 = '' OR normalized_author = $7)
    AND normalized_title <> ''
    AND char_length(coalesce(paragraphs->>0, '')) >= 4
  `;

  // Ground all LLM candidates in parallel using indexed B-Tree lookups first
  // (`poetry_library_title_idx` / `poetry_library_author_idx`) instead of 12 sequential
  // 806k-row full-table scans.
  const eligibleCandidates = plan.candidates.slice(0, 16);
  const groundedCandidates = await Promise.all(
    eligibleCandidates.map(async (candidate) => {
      const normTitle = normalizePoetryQuery(simplifyLookup(candidate.title));
      const normAuthor = normalizePoetryQuery(simplifyLookup(candidate.author));
      const normVerse = normalizePoetryQuery(simplifyLookup(candidate.verseHint));
      if (!normTitle && !normVerse) return null;
      if (explicitAuthor && normAuthor && normAuthor !== explicitAuthor) return null;

      const queryParams = [
        normTitle,
        normAuthor,
        normVerse,
        collection,
        effectiveDynasty,
        effectiveGenre,
        explicitAuthor,
      ];

      // Pass 1: Indexed exact title lookup (uses poetry_library_title_idx, ~1-2 ms),
      // or indexed exact author + verse lookup when title is absent.
      if (normTitle) {
        const exactRes = await pool.query<GroundedRow>(
          `${candidateSelect}
           WHERE normalized_title = $1
             AND ($2 = '' OR normalized_author = $2 OR strpos(normalized_author, $2) > 0)
             AND ${scopeFilter}
           ${candidateOrder}`,
          queryParams,
        );
        if (exactRes?.rows?.length) {
          const validRow = exactRes.rows.find((row) => !rowMatchesExcludedScope(row, effectiveExcludes));
          if (validRow) return { row: validRow, reason: candidate.reason };
        }
      }

      // Pass 2: Author-scoped fuzzy title or verse fallback (uses poetry_library_author_idx, ~2-5 ms).
      // Covers subtitled ci-pai / yuefu variants like "念奴娇" -> "念奴娇·赤壁怀古" without full scan.
      if (normAuthor) {
        const authorRes = await pool.query<GroundedRow>(
          `${candidateSelect}
           WHERE normalized_author = $2
             AND (
               ($1 <> '' AND strpos(normalized_title, $1) > 0)
               OR ($3 <> '' AND char_length($3) >= 4 AND strpos(search_text, $3) > 0)
             )
             AND ${scopeFilter}
           ${candidateOrder}`,
          queryParams,
        );
        if (authorRes?.rows?.length) {
          const validRow = authorRes.rows.find((row) => !rowMatchesExcludedScope(row, effectiveExcludes));
          if (validRow) return { row: validRow, reason: candidate.reason };
        }
      }

      return null;
    }),
  );

  for (const item of groundedCandidates) {
    if (poems.length >= 12) break;
    if (item) {
      pushUnique(item.row, item.reason);
    }
  }

  // Secondary fallback: if theme/question yielded < 4 grounded poems, supplement via
  // fallbackKeywords against the real library while preserving dynasty/genre constraints.
  if (
    poems.length < 4 &&
    (plan.intent === 'theme' || plan.intent === 'question') &&
    plan.fallbackKeywords.length > 0
  ) {
    const fallbackDynasty = effectiveDynasty || (followupConstraints.clearDynasty ? '' : plan.dynasty);
    const fallbackGenre = effectiveGenre || (followupConstraints.clearGenre ? '' : plan.genre);
    const normKeywords = plan.fallbackKeywords
      .map((kw) => normalizePoetryQuery(simplifyLookup(kw)))
      .filter((kw) => kw.length >= 2);

    if (normKeywords.length > 0) {
      const { rows } = await pool.query<GroundedRow>(
        `
        SELECT id, title, author, dynasty, genre, collection,
          (
            SELECT line FROM jsonb_array_elements_text(paragraphs) AS l(line)
            WHERE EXISTS (
              SELECT 1 FROM unnest($1::text[]) kw
              WHERE strpos(regexp_replace(line, '[[:space:]，。！？；、,.!?；：:]', '', 'g'), kw) > 0
            )
            LIMIT 1
          ) AS "matchedLine",
          left(coalesce(paragraphs->>0,'') || coalesce(paragraphs->>1,''), 180) AS preview
        FROM poetry_library
        WHERE ($2 = '' OR collection = $2)
          AND ($3 = '' OR dynasty = $3)
          AND ($4 = '' OR genre = $4)
          AND ($5 = '' OR normalized_author = $5)
          AND normalized_title <> ''
          AND char_length(coalesce(paragraphs->>0, '')) >= 4
          AND EXISTS (
            SELECT 1 FROM unnest($1::text[]) kw
            WHERE strpos(search_text, kw) > 0
          )
        ORDER BY
          CASE WHEN strpos(title, '□') > 0 OR strpos(author, '□') > 0 THEN 1 ELSE 0 END,
          CASE WHEN $4 = '词' THEN (CASE collection WHEN '宋词' THEN 0 ELSE 1 END)
               ELSE (CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END) END,
          length(title),
          id
        LIMIT 12
        `,
        [normKeywords, collection, fallbackDynasty, fallbackGenre, explicitAuthor],
      );
      for (const row of rows) {
        if (poems.length >= 10) break;
        pushUnique(row);
      }
    }
  }

  const semantic: PoetrySemanticMeta = {
    mode: 'semantic',
    intent: plan.intent,
    summary: plan.summary,
    ...(plan.answer ? { answer: plan.answer } : {}),
    ...(plan.dynasty ? { dynasty: plan.dynasty } : {}),
    ...(plan.genre ? { genre: plan.genre } : {}),
    ...(plan.poetName ? { poetName: plan.poetName } : {}),
    suggestedFollowups: plan.suggestedFollowups,
  };

  return {
    poems,
    total: poems.length,
    libraryTotal: options.collections.reduce((sum, book) => sum + book.count, 0),
    collections: options.collections,
    page: 1,
    pageSize: 12,
    semantic,
  };
}
