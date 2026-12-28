import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { simplifyLookup } from './poetry-lookup';
import { normalizePoetryQuery } from '@/lib/server/poetry-library';
import type { LibraryPoemSummary } from '@/lib/poetry/library-types';
import type {
  PoetAuthorDetail,
  PoetAuthorDetailResult,
  PoetAuthorSearchResult,
  PoetAuthorSummary,
} from '@/lib/poetry/author-types';

interface AuthorRow {
  id: string;
  name: string;
  name_original: string;
  normalized_name: string;
  dynasty: string;
  short_bio: string;
  bio: string;
  bio_original: string;
  sources: string[] | null;
  poem_count: number;
  total?: number;
}

const FEATURED_POETS = [
  '李白',
  '杜甫',
  '孟浩然',
  '王维',
  '白居易',
  '张继',
  '苏轼',
  '李清照',
  '辛弃疾',
  '陆游',
  '李商隐',
  '杜牧',
  '刘禹锡',
  '柳宗元',
  '王昌龄',
  '岑参',
  '李煜',
  '欧阳修',
  '王安石',
  '范仲淹',
  '柳永',
  '陶渊明',
  '屈原',
  '曹操',
  '纳兰性德',
  '马致远',
  '关汉卿',
] as const;

let dynastyStatsCache:
  | { expires: number; dynasties: Array<{ name: string; count: number }>; total: number }
  | undefined;

// Next may bundle instrumentation and page handlers separately in the same process.
const AUTHORS_CACHE = Symbol.for('openmaic.poetry-authors.cache.v2');
type AuthorCache<T> = Map<string, { expires: number; value: T }>;
const authorRuntime = globalThis as typeof globalThis & {
  [AUTHORS_CACHE]?: {
    searches: AuthorCache<PoetAuthorSearchResult>;
    details: AuthorCache<PoetAuthorDetailResult>;
  };
};
const { searches: authorSearchCache, details: authorDetailCache } = (authorRuntime[AUTHORS_CACHE] ??= {
  searches: new Map(),
  details: new Map(),
});
const AUTHOR_SEARCH_CACHE_MAX = 96;
const AUTHOR_SEARCH_CACHE_TTL_MS = 2 * 60_000;

const AUTHOR_DETAIL_CACHE_MAX = 128;
const AUTHOR_DETAIL_CACHE_TTL_MS = 2 * 60_000;

export function invalidatePoetryAuthorsCaches(): void {
  dynastyStatsCache = undefined;
  authorSearchCache.clear();
  authorDetailCache.clear();
}

function stripPunctuationCore(text: string): string {
  return text.replace(/[^\p{L}\p{N}]/gu, '');
}

function punctuationRichness(text: string): number {
  const matches = text.match(/[《》“”「」『』：；]/gu);
  return (matches ? matches.length * 3 : 0) + text.length * 0.01;
}

function bigramDiceSimilarity(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const counts = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const left = counts.get(bg) ?? 0;
    if (left > 0) {
      overlap++;
      counts.set(bg, left - 1);
    }
  }
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

/**
 * Remove near-duplicate repeated biography copies that exist in upstream open-source
 * poetry corpora (e.g., identical 全唐诗 biographies pasted 2-3x with/without 《》/“”),
 * always retaining the version with richer classical punctuation while preserving
 * genuinely distinct biographical paragraphs.
 */
export function deduplicateBiographyText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const rawParagraphs = trimmed
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  interface KeptSentence {
    text: string;
    core: string;
    paraIndex: number;
  }

  const kept: KeptSentence[] = [];
  const exactIndex = new Map<string, number>();

  rawParagraphs.forEach((paragraph, paraIndex) => {
    const sentences = paragraph
      .split(/(?<=[。！？；])\s*/u)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sentence of sentences) {
      const core = stripPunctuationCore(sentence);
      if (!core) continue;

      let dupIdx = core.length >= 6 ? exactIndex.get(core) : undefined;
      if (dupIdx === undefined && core.length >= 16) {
        for (let i = 0; i < kept.length; i++) {
          const existing = kept[i];
          if (existing.core.length < 14) continue;
          const lenRatio =
            Math.min(core.length, existing.core.length) /
            Math.max(core.length, existing.core.length);
          if (lenRatio >= 0.72 && bigramDiceSimilarity(core, existing.core) >= 0.8) {
            dupIdx = i;
            break;
          }
        }
      }

      if (dupIdx !== undefined) {
        if (punctuationRichness(sentence) > punctuationRichness(kept[dupIdx].text)) {
          kept[dupIdx].text = sentence;
          kept[dupIdx].core = core;
          exactIndex.set(core, dupIdx);
        }
        continue;
      }

      const nextIdx = kept.length;
      kept.push({ text: sentence, core, paraIndex });
      if (core.length >= 6) exactIndex.set(core, nextIdx);
    }
  });

  if (kept.length === 0) return trimmed;

  const grouped: string[] = [];
  let currentPara = kept[0].paraIndex;
  let buffer: string[] = [];
  for (const item of kept) {
    if (item.paraIndex !== currentPara && buffer.length > 0) {
      grouped.push(buffer.join(''));
      buffer = [];
      currentPara = item.paraIndex;
    }
    buffer.push(item.text);
  }
  if (buffer.length > 0) grouped.push(buffer.join(''));
  return grouped.join('\n\n');
}

function toSummary(row: AuthorRow): PoetAuthorSummary {
  return {
    id: row.id,
    name: row.name,
    dynasty: row.dynasty,
    shortBio: row.short_bio,
    poemCount: row.poem_count,
    sources: Array.isArray(row.sources) ? row.sources : [],
  };
}

function toDetail(row: AuthorRow): PoetAuthorDetail {
  const cleanBio = deduplicateBiographyText(row.bio ?? '');
  const cleanBioOriginal = deduplicateBiographyText(row.bio_original ?? '');
  return {
    ...toSummary(row),
    nameOriginal: row.name_original,
    bio: cleanBio,
    bioOriginal: cleanBioOriginal,
    hasBio: Boolean(cleanBio && cleanBio.trim().length > 0),
  };
}

export async function searchPoetryAuthors(
  query: string,
  dynasty: string | readonly string[],
  page: number,
  pageSize = 18,
): Promise<PoetAuthorSearchResult> {
  const safePage = Math.max(1, page);
  const safePageSize = Math.min(48, Math.max(6, pageSize));
  query = simplifyLookup(query);
  const terms = query.trim().split(/\s+/).map(normalizePoetryQuery).filter(Boolean).slice(0, 6);
  const exactTerm = normalizePoetryQuery(query);
  const dynasties = typeof dynasty === 'string' ? [dynasty.trim()].filter(Boolean) : dynasty;

  const cacheKey = JSON.stringify([terms, dynasties, safePage, safePageSize]);
  const cached = authorSearchCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    return cached.value;
  }

  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');

  const result = await pool.query<AuthorRow>(
    `
    SELECT
      id, name, name_original, normalized_name, dynasty,
      short_bio, sources, poem_count,
      count(*) OVER()::integer AS total
    FROM poetry_authors
    WHERE (cardinality($2::text[]) = 0 OR dynasty = ANY($2::text[]))
      AND ($3 <> '' OR name NOT IN ('不详', '无名氏', '佚名'))
      AND NOT (name IN ('李煜', '李璟', '冯延巳') AND dynasty = '唐')
      AND NOT EXISTS (
        SELECT 1 FROM unnest($1::text[]) term WHERE strpos(search_text, term) = 0
      )
    ORDER BY
      CASE
        WHEN $3 <> '' AND normalized_name = $3 THEN 0
        WHEN $3 <> '' AND strpos(normalized_name, $3) > 0 THEN 1
        ELSE 2
      END,
      CASE
        WHEN $3 = '' AND array_position($6::text[], name) IS NOT NULL THEN 0
        ELSE 1
      END,
      CASE
        WHEN $3 = '' AND array_position($6::text[], name) IS NOT NULL
          THEN array_position($6::text[], name)
        ELSE 999
      END,
      poem_count DESC,
      length(bio) DESC,
      name
    LIMIT $4 OFFSET $5
    `,
    [
      terms,
      dynasties,
      exactTerm,
      safePageSize,
      (safePage - 1) * safePageSize,
      [...FEATURED_POETS],
    ],
  );

  if (!dynastyStatsCache || dynastyStatsCache.expires < Date.now()) {
    const grouped = await pool.query<{ name: string; count: number }>(
      `
      SELECT dynasty AS name, count(*)::integer AS count
      FROM poetry_authors
      WHERE dynasty <> ''
      GROUP BY dynasty
      ORDER BY
        CASE dynasty
          WHEN '唐' THEN 0
          WHEN '宋' THEN 1
          WHEN '五代' THEN 2
          WHEN '元' THEN 3
          WHEN '清' THEN 4
          WHEN '汉末' THEN 5
          WHEN '晋' THEN 6
          WHEN '先秦' THEN 7
          ELSE 9
        END,
        count DESC
      `,
    );
    dynastyStatsCache = {
      expires: Date.now() + 2 * 60_000,
      dynasties: grouped.rows,
      total: grouped.rows.reduce((sum, item) => sum + item.count, 0),
    };
  }

  const response: PoetAuthorSearchResult = {
    authors: result.rows.map(toSummary),
    total: result.rows[0]?.total ?? 0,
    authorTotal: dynastyStatsCache.total,
    dynasties: dynastyStatsCache.dynasties,
    page: safePage,
    pageSize: safePageSize,
  };
  // Never cache empty (0-hit) results so newly imported or added poets become searchable immediately.
  if (response.total > 0) {
    if (authorSearchCache.size >= AUTHOR_SEARCH_CACHE_MAX) {
      const oldestKey = authorSearchCache.keys().next().value;
      if (oldestKey !== undefined) authorSearchCache.delete(oldestKey);
    }
    authorSearchCache.set(cacheKey, {
      expires: Date.now() + AUTHOR_SEARCH_CACHE_TTL_MS,
      value: response,
    });
  }
  return response;
}

export async function readPoetryAuthorIdentities(names: readonly string[]) {
  if (!names.length) return [];
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const result = await pool.query<{ name: string; dynasty: string }>(
    'SELECT name, dynasty FROM poetry_authors WHERE name = ANY($1::text[]) ORDER BY poem_count DESC, name, dynasty',
    [names],
  );
  return result.rows;
}

export async function readPoetryAuthorDetail(
  rawName: string,
  options?: {
    readonly dynasty?: string;
    readonly query?: string;
    readonly page?: number;
    readonly pageSize?: number;
  },
): Promise<PoetAuthorDetailResult | null> {
  const cleanName = simplifyLookup(rawName.trim());
  const normName = normalizePoetryQuery(cleanName);
  if (!normName) return null;

  const requestedDynasty = (options?.dynasty ?? '').trim();
  const poemQuery = simplifyLookup((options?.query ?? '').trim());
  const safePage = Math.max(1, options?.page ?? 1);
  const safePageSize = Math.min(36, Math.max(6, options?.pageSize ?? 12));

  const detailCacheKey = `${normName}|${requestedDynasty}|${normalizePoetryQuery(poemQuery)}|${safePage}|${safePageSize}`;
  const cachedDetail = authorDetailCache.get(detailCacheKey);
  if (cachedDetail && cachedDetail.expires > Date.now()) {
    return cachedDetail.value;
  }

  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');

  const authorRes = await pool.query<AuthorRow>(
    `
    SELECT
      id, name, name_original, normalized_name, dynasty,
      short_bio, bio, bio_original, sources, poem_count
    FROM poetry_authors
    WHERE normalized_name = $1
    ORDER BY
      CASE WHEN $2 <> '' AND dynasty = $2 THEN 0 ELSE 1 END,
      poem_count DESC,
      length(bio) DESC,
      id
    `,
    [normName, requestedDynasty],
  );

  let author: PoetAuthorDetail | null = null;
  let alternates: PoetAuthorSummary[] = [];

  if (authorRes.rows.length > 0) {
    author = toDetail(authorRes.rows[0]);
    alternates = authorRes.rows.slice(1).map(toSummary);
  } else {
    // Graceful fallback: author exists in `poetry_library` even without an upstream biography row
    const fallbackRes = await pool.query<{
      author: string;
      dynasty: string;
      cnt: number;
      collections: string[];
    }>(
      `
      SELECT
        min(author) AS author,
        min(dynasty) AS dynasty,
        count(*)::integer AS cnt,
        array_agg(DISTINCT collection) AS collections
      FROM poetry_library
      WHERE normalized_author = $1
        AND ($2 = '' OR dynasty = $2)
      `,
      [normName, requestedDynasty],
    );
    const fb = fallbackRes.rows[0];
    if (!fb || !fb.cnt) return null;
    author = {
      id: `fallback-${normName}`,
      name: fb.author || cleanName,
      nameOriginal: fb.author || cleanName,
      dynasty: fb.dynasty || requestedDynasty || '',
      shortBio: '',
      bio: '',
      bioOriginal: '',
      sources: Array.isArray(fb.collections) ? fb.collections.filter(Boolean) : [],
      poemCount: fb.cnt,
      hasBio: false,
    };
  }

  // Only scope poems by dynasty when multiple same-name poets exist across dynasties
  const shouldScopeDynasty = alternates.length > 0 && Boolean(author.dynasty);
  const poemTerms = poemQuery.split(/\s+/).map(normalizePoetryQuery).filter(Boolean).slice(0, 6);
  const exactPoemTerm = normalizePoetryQuery(poemQuery);

  const poemsRes = await pool.query<LibraryPoemSummary & { total: number }>(
    `
    SELECT
      id, title, author, dynasty, genre, collection,
      left(coalesce(paragraphs->>0, '') || coalesce(paragraphs->>1, ''), 180) AS preview,
      count(*) OVER()::integer AS total
    FROM poetry_library
    WHERE normalized_author = $1
      AND normalized_title <> ''
      AND char_length(coalesce(paragraphs->>0, '')) >= 4
      AND ($2 = '' OR dynasty = $2 OR dynasty = '')
      AND NOT EXISTS (
        SELECT 1 FROM unnest($3::text[]) term WHERE strpos(search_text, term) = 0
      )
    ORDER BY
      CASE
        WHEN $4 <> '' AND normalized_title = $4 THEN 0
        WHEN $4 <> '' AND strpos(normalized_title, $4) > 0 THEN 1
        ELSE 2
      END,
      CASE
        WHEN title = '句'
          OR title LIKE '句%'
          OR title LIKE '残句%'
          OR title = '失调名'
          OR jsonb_array_length(paragraphs) < 2
          THEN 1
        ELSE 0
      END,
      CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '宋诗' THEN 2 ELSE 3 END,
      length(title),
      title,
      id
    LIMIT $5 OFFSET $6
    `,
    [
      normName,
      shouldScopeDynasty ? author.dynasty : '',
      poemTerms,
      exactPoemTerm,
      safePageSize,
      (safePage - 1) * safePageSize,
    ],
  );

  const totalPoems = poemsRes.rows[0]?.total ?? 0;

  const detailResult: PoetAuthorDetailResult = {
    author: {
      ...author,
      poemCount: poemQuery ? author.poemCount : Math.max(author.poemCount, totalPoems),
    },
    alternates,
    poems: poemsRes.rows.map(({ total: _total, ...poem }) => poem),
    totalPoems,
    page: safePage,
    pageSize: safePageSize,
    query: poemQuery,
  };

  if (authorDetailCache.size >= AUTHOR_DETAIL_CACHE_MAX) {
    const oldestKey = authorDetailCache.keys().next().value;
    if (oldestKey !== undefined) authorDetailCache.delete(oldestKey);
  }
  authorDetailCache.set(detailCacheKey, {
    expires: Date.now() + AUTHOR_DETAIL_CACHE_TTL_MS,
    value: detailResult,
  });

  return detailResult;
}

const WARMUP_POETS = ['李白', '杜甫', '苏轼', '王维', '白居易', '李清照'] as const;

/** Best-effort background warmup so the very first visit to /poets hits warm memory caches. */
export async function warmPoetryAuthorsCache(): Promise<void> {
  try {
    const directory = await searchPoetryAuthors('', '', 1, 18);
    for (const poet of WARMUP_POETS) {
      const card = directory.authors.find((author) => author.name === poet);
      if (!card) continue;
      await readPoetryAuthorDetail(card.name, { dynasty: card.dynasty, page: 1, pageSize: 12 });
    }
  } catch {
    // Non-fatal: DB may still be starting or unconfigured in minimal setups.
  }
}
