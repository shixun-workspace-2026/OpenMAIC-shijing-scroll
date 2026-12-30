import type { NextRequest } from 'next/server';
import type { LibraryField } from '@/lib/poetry/library-filters';
import { featuredAuthorFor } from '@/lib/poetry/featured-author-aliases';
import {
  extractOralPoetryQuery,
  isExplicitGenreThemeQuery,
  shouldPreferSemanticSearch,
} from '@/lib/poetry/query-denoise';
import { parseLookup, simplifyLookup } from './poetry-lookup';
import { CANONICAL_POEM_ORDER_SQL, RENOWNED_AUTHOR_ORDER_SQL } from './poetry-ranking';
import {
  invalidatePoetryBrowseCaches,
  isPoetryBrowseOrderReady,
  queryPoetryBrowsePage,
  rebuildPoetryBrowseOrder,
} from './poetry-browse-index';
import {
  groundSemanticPlanInLibrary,
  planSemanticPoetrySearch,
} from './poetry-semantic-search';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import type { LibraryPoem, PoetrySearchResult } from '@/lib/poetry/library-types';

import { normalizePoetryQuery } from '@/lib/poetry/normalize-query';
export { normalizePoetryQuery } from '@/lib/poetry/normalize-query';


const FACET_CACHE_TTL_MS = 30 * 60_000;
const STATS_CACHE_TTL_MS = 30 * 60_000;
const SEARCH_CACHE_TTL_MS = 15 * 60_000;
const SEARCH_CACHE_MAX_ENTRIES = 128;

let facetCache: { expires: number; dynasties: string[]; genres: string[] } | undefined;
let facetInflight: Promise<{ expires: number; dynasties: string[]; genres: string[] }> | undefined;
export async function readPoetryFacets() {
  if (facetCache && facetCache.expires > Date.now()) return facetCache;
  if (facetInflight) return facetInflight;
  facetInflight = (async () => {
    const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
    const { rows } = await pool.query<{ dynasty: string | null; genre: string | null }>(
      'SELECT dynasty, genre FROM poetry_library GROUP BY GROUPING SETS ((dynasty), (genre))',
    );
    facetCache = {
      expires: Date.now() + FACET_CACHE_TTL_MS,
      dynasties: rows
        .flatMap((row) => (row.dynasty ? [row.dynasty] : []))
        .sort((a, b) => a.localeCompare(b, 'zh-CN')),
      genres: rows
        .flatMap((row) => (row.genre ? [row.genre] : []))
        .sort((a, b) => a.localeCompare(b, 'zh-CN')),
    };
    return facetCache;
  })().finally(() => {
    facetInflight = undefined;
  });
  return facetInflight;
}

let statistics:
  | { expires: number; collections: Array<{ name: string; count: number }> }
  | undefined;
let statsInflight: Promise<Array<{ name: string; count: number }>> | undefined;

const searchCache = new Map<string, { expires: number; value: PoetrySearchResult }>();
const searchInflight = new Map<string, Promise<PoetrySearchResult>>();
const KNOWN_AUTHOR_CACHE_MAX = 512;
const knownAuthorCache = new Map<string, { verified: boolean; canonicalAuthor: string }>();

export function invalidatePoetryLibraryCaches(): void {
  facetCache = undefined;
  statistics = undefined;
  searchCache.clear();
  knownAuthorCache.clear();
  invalidatePoetryBrowseCaches();
}

async function verifyPoetryAuthorCandidate(
  pool: { query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }> },
  rawAuthor: string,
): Promise<{ verified: boolean; canonicalAuthor: string }> {
  const trimmed = rawAuthor.trim();
  const normalized = normalizePoetryQuery(simplifyLookup(trimmed));
  if (!normalized || normalized.length < 2) {
    return { verified: false, canonicalAuthor: '' };
  }
  const featured = featuredAuthorFor(trimmed) ?? featuredAuthorFor(normalized);
  if (featured) {
    return { verified: true, canonicalAuthor: featured };
  }
  const cached = knownAuthorCache.get(normalized);
  if (cached) return cached;

  let verified = false;
  try {
    const bioRes = await pool.query<{ name?: string }>(
      'SELECT name FROM poetry_authors WHERE normalized_name = $1 LIMIT 1',
      [normalized],
    );
    if (bioRes?.rows?.length) {
      verified = true;
    } else {
      const libRes = await pool.query<{ author?: string }>(
        'SELECT author FROM poetry_library WHERE normalized_author = $1 LIMIT 1',
        [normalized],
      );
      verified = Boolean(libRes?.rows?.length);
    }
  } catch {
    verified = false;
  }

  const outcome = { verified, canonicalAuthor: verified ? trimmed : '' };
  if (knownAuthorCache.size >= KNOWN_AUTHOR_CACHE_MAX) {
    const oldest = knownAuthorCache.keys().next().value;
    if (oldest !== undefined) knownAuthorCache.delete(oldest);
  }
  knownAuthorCache.set(normalized, outcome);
  return outcome;
}

export async function readPoetryCollectionStats(): Promise<Array<{ name: string; count: number }>> {
  if (statistics && statistics.expires >= Date.now()) {
    return statistics.collections;
  }
  if (statsInflight) return statsInflight;
  statsInflight = (async () => {
    const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
    const grouped = await pool.query<{ name: string; count: number }>(
      'SELECT collection AS name,count(*)::integer AS count FROM poetry_library GROUP BY collection ORDER BY count DESC',
    );
    statistics = { expires: Date.now() + STATS_CACHE_TTL_MS, collections: grouped.rows };
    return statistics.collections;
  })().finally(() => {
    statsInflight = undefined;
  });
  return statsInflight;
}

function readSearchCache(key: string): PoetrySearchResult | null {
  const hit = searchCache.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    searchCache.delete(key);
    return null;
  }
  // Refresh LRU order
  searchCache.delete(key);
  searchCache.set(key, hit);
  return hit.value;
}

function writeSearchCache(key: string, value: PoetrySearchResult): void {
  if (value.total <= 0) return;
  if (searchCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
  searchCache.set(key, { expires: Date.now() + SEARCH_CACHE_TTL_MS, value });
}

/**
 * Background startup warmup so the very first `/poems` visit hits warm in-memory
 * caches instead of forcing three full-table scans over 800k+ rows on cold boot.
 */
export async function warmPoetryLibraryCache(): Promise<void> {
  if (!process.env.DATABASE_URL?.trim()) return;
  try {
    const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL);
    const ready = await isPoetryBrowseOrderReady(pool);
    if (!ready) {
      await rebuildPoetryBrowseOrder(pool).catch(() => {});
    }
  } catch {
    // Non-fatal; fallback SQL continues to work
  }
  await readPoetryCollectionStats().catch(() => {});
  await readPoetryFacets().catch(() => {});
  await searchPoetryLibrary('', '', 1).catch(() => {});
}

export async function searchPoetryLibrary(
  query: string,
  collection: string,
  page: number,
  filters: {
    dynasty?: string;
    genre?: string;
    field?: LibraryField;
    author?: string;
    catalog?: boolean;
    allowDenoise?: boolean;
  } = {},
): Promise<PoetrySearchResult> {
  const cacheable = !filters.catalog && filters.allowDenoise !== false;
  const cacheKey = cacheable
    ? JSON.stringify([
        query.trim(),
        collection,
        page,
        filters.dynasty ?? '',
        filters.genre ?? '',
        filters.field ?? 'all',
        filters.author ?? '',
      ])
    : '';
  if (cacheable) {
    const cached = readSearchCache(cacheKey);
    if (cached) return cached;
    const inflight = searchInflight.get(cacheKey);
    if (inflight) return inflight;
  }

  const runSearch = async (): Promise<PoetrySearchResult> => {
    const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
    const { terms, normalized } = parseLookup(query);
    if (query.trim() && !normalized) terms.push('␀');
    if ((!filters.field || filters.field === 'all') && terms.length === 1 && normalized.length >= 4) {
      const names = [2, 3, 4]
        .filter((n) => normalized.length - n >= 2)
        .flatMap((n) => [normalized.slice(0, n), normalized.slice(-n)]);
      const possible = await pool.query<{ name: string }>(
        `SELECT normalized_name AS name FROM poetry_authors WHERE normalized_name=ANY($1::text[]) AND poem_count>0 ORDER BY poem_count DESC LIMIT 1`,
        [names],
      );
      const name = possible.rows[0]?.name;
      if (name) {
        const remainder = normalized.startsWith(name)
          ? normalized.slice(name.length)
          : normalized.slice(0, -name.length);
        const lookup = await pool.query(
          'SELECT id FROM poetry_library WHERE normalized_author=$1 AND normalized_title=$2 LIMIT 1',
          [name, remainder],
        );
        if (lookup.rows.length) terms.splice(0, 1, name, remainder);
      }
    }
    const pageSize = 12;

    // Ultra-fast indexed browse path when there are no free-text search terms.
    // Avoids a 1 GB / 806k-row full-table scan + sort on every `/poems` page flip.
    if (terms.length === 0) {
      const normalizedAuthorFilter = normalizePoetryQuery(simplifyLookup(filters.author ?? ''));
      const fastBrowse = await queryPoetryBrowsePage(pool, {
        collection,
        dynasty: filters.dynasty ?? '',
        genre: filters.genre ?? '',
        normalizedAuthor: normalizedAuthorFilter,
        page,
        pageSize,
        catalog: !!filters.catalog,
      });
      if (fastBrowse) {
        const collections = await readPoetryCollectionStats();
        return {
          poems: fastBrowse.poems,
          total: fastBrowse.total,
          libraryTotal: collections.reduce((sum, book) => sum + book.count, 0),
          collections,
          page,
          pageSize,
        };
      }
    }

    const normalizedAuthorFilter = normalizePoetryQuery(simplifyLookup(filters.author ?? ''));
    // Build index-friendly predicates when scope filters are active while preserving the
    // exact 10-parameter contract (so PostgreSQL picks B-Tree indexes instead of generic
    // `$x = '' OR col = $x` full-table scans).
    const collectionClause = collection ? 'collection = $2' : "($2 = '' OR collection = $2)";
    const dynastyClause = filters.dynasty ? 'dynasty = $6' : "($6 = '' OR dynasty = $6)";
    const genreClause = filters.genre ? 'genre = $7' : "($7 = '' OR genre = $7)";
    const authorClause = normalizedAuthorFilter
      ? 'normalized_author = $9'
      : "($9 = '' OR normalized_author = $9)";

    const result = await pool.query(
      `
    SELECT id,title,author,dynasty,genre,collection,
      CASE WHEN $10 THEN source_path END AS "sourcePath",
      CASE WHEN $8 IN ('all','verse') AND $3 <> '' THEN (
        SELECT line FROM jsonb_array_elements_text(paragraphs) AS l(line)
        WHERE EXISTS (SELECT 1 FROM unnest($1::text[]) term
          WHERE strpos(regexp_replace(line, '[[:space:]，。！？；、,.!?；：:]', '', 'g'), term)>0) LIMIT 1
      ) END AS "matchedLine",
      left(coalesce(paragraphs->>0,'') || coalesce(paragraphs->>1,''),180) AS preview,
      count(*) OVER()::integer AS total
    FROM poetry_library
    WHERE ${collectionClause}
      AND normalized_title <> ''
      AND char_length(coalesce(paragraphs->>0, '')) >= 4
      AND ${dynastyClause}
      AND ${genreClause}
      AND ${authorClause}
      AND NOT EXISTS (
        SELECT 1 FROM unnest($1::text[]) term
        WHERE strpos(CASE $8 WHEN 'title' THEN normalized_title WHEN 'author' THEN normalized_author ELSE search_text END, term) = 0
          OR ($8='verse' AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(paragraphs) AS line(text)
            WHERE strpos(regexp_replace(line.text, '[[:space:]，。！？；、,.!?；：:]', '', 'g'), term) > 0
          ))
      )
    ORDER BY CASE WHEN cardinality($1::text[]) > 1 THEN
      CASE WHEN normalized_title=ANY($1) AND normalized_author=ANY($1) THEN 0
        WHEN normalized_author=ANY($1) OR normalized_title=ANY($1) THEN 1 ELSE 2 END ELSE 0 END,
      CASE
      WHEN $8='all' AND $3<>'' AND normalized_author=$3 THEN 0
      WHEN $3<>'' AND normalized_title=$3 THEN 1
      WHEN $3<>'' AND normalized_author=$3 THEN 1
      WHEN $3<>'' AND strpos(normalized_title,$3)=1 THEN 2
      WHEN $3<>'' AND strpos(normalized_title,$3)>0 THEN 3
      ELSE 4 END,
      ${CANONICAL_POEM_ORDER_SQL},
      CASE WHEN strpos(title, '□') > 0 OR strpos(author, '□') > 0 THEN 1 ELSE 0 END,
      ${RENOWNED_AUTHOR_ORDER_SQL},
      CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 WHEN '诗经' THEN 2 ELSE 3 END,
      CASE WHEN char_length(normalized_title) >= 2 THEN 0 ELSE 1 END,
      length(title),title,author,id
    LIMIT $4 OFFSET $5`,
      [
        terms,
        collection,
        normalized,
        pageSize,
        (page - 1) * pageSize,
        filters.dynasty ?? '',
        filters.genre ?? '',
        filters.field ?? 'all',
        normalizedAuthorFilter,
        !!filters.catalog,
      ],
    );
    const collections = await readPoetryCollectionStats();
    const total = result.rows[0]?.total ?? 0;

    // Layer 2: Fast local oral-phrase denoising when literal lookup returns 0 hits
    // (e.g. "我想看一个水调歌头的可视版" -> "水调歌头"). Thematic/question queries
    // skip denoising so they flow cleanly into Layer 3 AI semantic search.
    if (
      total === 0 &&
      query.trim() &&
      filters.allowDenoise !== false &&
      (!filters.field || filters.field === 'all')
    ) {
      const extraction = extractOralPoetryQuery(query);
      if (extraction.changed && !extraction.isThematic) {
        const candidateQueries: string[] = [];
        if (extraction.titleHint && extraction.candidateAuthor) {
          const check = await verifyPoetryAuthorCandidate(pool, extraction.candidateAuthor);
          if (check.verified) {
            candidateQueries.push(`${check.canonicalAuthor} ${extraction.titleHint}`);
          }
          // Always fall back to the extracted title if the candidate prefix wasn't a real author
          // or if author+title combined had 0 hits (e.g. anthology variant attribution).
          candidateQueries.push(extraction.titleHint);
        } else {
          candidateQueries.push(extraction.cleaned);
        }

        for (const candidateQuery of candidateQueries) {
          const denoisedResult = await searchPoetryLibrary(candidateQuery, collection, page, {
            ...filters,
            allowDenoise: false,
          });
          if (denoisedResult.total > 0) {
            return {
              ...denoisedResult,
              semantic: {
                mode: 'denoised',
                intent: 'specific',
                summary: `已从提问中提取「${candidateQuery}」为你检索`,
                extractedQuery: candidateQuery,
                suggestedFollowups: ['同主题经典名篇', '画面感更强的', '换成宋词'],
              },
            };
          }
        }
      }
    }

    return {
      poems: result.rows.map(({ total: _total, sourcePath, matchedLine, ...row }) =>
        filters.catalog ? { ...row, sourcePath, matchedLine } : { ...row, matchedLine },
      ),
      total,
      libraryTotal: collections.reduce((sum, book) => sum + book.count, 0),
      collections,
      page,
      pageSize,
    };
  };

  if (!cacheable) return runSearch();
  const promise = runSearch()
    .then((res) => {
      writeSearchCache(cacheKey, res);
      return res;
    })
    .finally(() => {
      searchInflight.delete(cacheKey);
    });
  searchInflight.set(cacheKey, promise);
  return promise;
}

export async function readLibraryPoem(id: string): Promise<LibraryPoem | null> {
  if (!/^cp-[a-f0-9]{24}$/.test(id)) return null;
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const result = await pool.query(
    'SELECT id,title,author,dynasty,genre,collection,paragraphs,original,source_path,source_commit FROM poetry_library WHERE id=$1',
    [id],
  );
  const row = result.rows[0];
  if (!row) return null;
  const { source_path, source_commit, ...poem } = row;
  const isWerneror = source_path.startsWith('werneror/');
  const cleanCommit = source_commit.replace(/^werneror:/, '');
  const cleanPath = isWerneror ? source_path.slice('werneror/'.length) : source_path;
  return {
    ...poem,
    preview: poem.paragraphs.slice(0, 2).join(''),
    sourceUrl: isWerneror
      ? `https://github.com/Werneror/Poetry/blob/${cleanCommit}/${cleanPath.split('/').map(encodeURIComponent).join('/')}`
      : `https://github.com/chinese-poetry/chinese-poetry/blob/${source_commit}/${source_path.split('/').map(encodeURIComponent).join('/')}`,
  };
}

// Distinct source records stay browsable. Only open directly if title, author
// and the complete text agree, not merely the first two lines in a card.
export async function resolvePoetryQuery(
  query: string,
  allowSplit = true,
  options: { req?: NextRequest; allowSemantic?: boolean } = {},
): Promise<string> {
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const { terms, normalized } = parseLookup(query);
  const results = '/poems?' + new URLSearchParams({ q: query });
  const read = (id: string) =>
    '/poems/' + encodeURIComponent(id) + '?' + new URLSearchParams({ catalog: results });
  const missed = '/poems?' + new URLSearchParams({ missed: query });
  if (!normalized) return missed;
  const alias = featuredAuthorFor(query);
  if (alias) return '/poets/' + encodeURIComponent(alias);
  if (terms.length === 1 && normalized.length <= 6) {
    const names = await pool.query<{ name: string }>(
      'SELECT name FROM poetry_authors WHERE normalized_name=$1 LIMIT 1',
      [normalized],
    );
    if (names.rows.length) return '/poets/' + encodeURIComponent(names.rows[0].name);
  }
  const exact = await pool.query<{ id: string; author: string; title: string; body: string }>(
    `
   SELECT id,normalized_author AS author,normalized_title AS title,md5(regexp_replace(paragraphs::text,'[[:punct:][:space:]，。？！、；：「」]','','g')) AS body
   FROM poetry_library
   WHERE normalized_title=ANY($1::text[]) AND char_length(coalesce(paragraphs->>0,''))>=4 AND
    (normalized_title=$2 OR normalized_author||normalized_title=$2 OR normalized_title||normalized_author=$2)
   ORDER BY CASE collection WHEN '唐诗' THEN 0 WHEN '宋词' THEN 1 ELSE 2 END,id LIMIT 13`,
    [[...terms, normalized], normalized],
  );
  const rows = exact.rows;
  // The home shelf has four explicit reading defaults, not a blanket
  // first-result rule. The reader exposes every competing record.
  const curated = new Map([
    ['枫桥夜泊', '张继'],
    ['静夜思', '李白'],
    ['春晓', '孟浩然'],
    ['山居秋暝', '王维'],
  ]);
  const preferred = rows.find((row) => curated.get(row.title) === row.author);
  if (preferred) return read(preferred.id);
  if (rows.length)
    return rows.length <= 12 &&
      rows.every(
        (row) =>
          row.author === rows[0].author && row.title === rows[0].title && row.body === rows[0].body,
      )
      ? read(rows[0].id)
      : results;
  if (isExplicitGenreThemeQuery(query)) {
    return results;
  }
  const { poems, total, semantic } = await searchPoetryLibrary(query, '', 1);
  if (!total || shouldPreferSemanticSearch(query, { total, poems })) {
    if (options.allowSemantic && options.req && normalized.length >= 3) {
      const plan = await planSemanticPoetrySearch({ req: options.req, query, followups: [] });
      if (plan) {
        if (plan.intent === 'poet' && plan.poetName) {
          const poetAlias = featuredAuthorFor(plan.poetName);
          if (poetAlias) return '/poets/' + encodeURIComponent(poetAlias);
          const normPoet = normalizePoetryQuery(simplifyLookup(plan.poetName));
          if (normPoet) {
            const foundPoet = await pool.query<{ name: string }>(
              'SELECT name FROM poetry_authors WHERE normalized_name=$1 LIMIT 1',
              [normPoet],
            );
            if (foundPoet.rows[0]?.name) {
              return '/poets/' + encodeURIComponent(foundPoet.rows[0].name);
            }
          }
        }
        const collections = await readPoetryCollectionStats();
        const grounded = await groundSemanticPlanInLibrary(plan, { collections });
        // Specific single-poem match can jump straight to the poem reading page;
        // theme / question / multi-poem recommendations ALWAYS stay in /poems picker.
        if (plan.intent === 'specific' && grounded.poems.length === 1) {
          return read(grounded.poems[0].id);
        }
        if (grounded.poems.length > 0 || plan.answer) {
          return results;
        }
      }
    }
    return total ? results : missed;
  }
  if (semantic?.mode === 'denoised' && semantic.extractedQuery && allowSplit) {
    const denoisedHref = await resolvePoetryQuery(semantic.extractedQuery, false);
    return denoisedHref.startsWith('/poems?') ? results : denoisedHref;
  }
  if (total === 1) return read(poems[0].id);
  const first = poems[0];
  const preferredText = normalizePoetryQuery(first.preview);
  if (
    normalized.length >= 5 &&
    curated.get(first.title) === first.author &&
    preferredText.startsWith(normalized)
  )
    return read(first.id);
  if (
    normalized.length >= 4 &&
    poems.length === total &&
    poems.every(
      (p) =>
        normalizePoetryQuery(p.title.split('·').at(-1) ?? '') ===
          normalizePoetryQuery(first.title.split('·').at(-1) ?? '') &&
        normalizePoetryQuery(p.author.replace(/^（[^）]+）/, '')) ===
          normalizePoetryQuery(first.author.replace(/^（[^）]+）/, '')),
    )
  ) {
    const body = await pool.query(
      `SELECT count(distinct regexp_replace(paragraphs::text,'[[:punct:][:space:]，。？！、；：「」]','','g'))::int AS versions FROM poetry_library WHERE id=ANY($1::text[])`,
      [poems.map((p) => p.id)],
    );
    if (body.rows[0]?.versions === 1) return read(first.id);
  }
  if (
    allowSplit &&
    terms.length === 1 &&
    normalized.length >= 4 &&
    (normalized === normalizePoetryQuery(first.author + first.title) ||
      normalized === normalizePoetryQuery(first.title + first.author))
  )
    return resolvePoetryQuery(first.author + ' ' + first.title, false);
  if (total <= poems.length && normalized.length >= 4) {
    const same = await pool.query(
      `SELECT count(distinct (normalized_author,normalized_title,paragraphs))::int AS versions FROM poetry_library WHERE id=ANY($1::text[])`,
      [poems.map((p) => p.id)],
    );
    if (same.rows[0]?.versions === 1) return read(poems[0].id);
  }
  return results;
}
