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
  return {
    ...toSummary(row),
    nameOriginal: row.name_original,
    bio: row.bio,
    bioOriginal: row.bio_original,
    hasBio: Boolean(row.bio && row.bio.trim().length > 0),
  };
}

export async function searchPoetryAuthors(
  query: string,
  dynasty: string,
  page: number,
  pageSize = 18,
): Promise<PoetAuthorSearchResult> {
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const safePage = Math.max(1, page);
  const safePageSize = Math.min(48, Math.max(6, pageSize));
  query = simplifyLookup(query);
  const terms = query.trim().split(/\s+/).map(normalizePoetryQuery).filter(Boolean).slice(0, 6);
  const exactTerm = normalizePoetryQuery(query);
  const cleanDynasty = dynasty.trim();

  const result = await pool.query<AuthorRow>(
    `
    SELECT
      id, name, name_original, normalized_name, dynasty,
      short_bio, bio, bio_original, sources, poem_count,
      count(*) OVER()::integer AS total
    FROM poetry_authors
    WHERE ($2 = '' OR dynasty = $2)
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
      cleanDynasty,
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
      expires: Date.now() + 60_000,
      dynasties: grouped.rows,
      total: grouped.rows.reduce((sum, item) => sum + item.count, 0),
    };
  }

  return {
    authors: result.rows.map(toSummary),
    total: result.rows[0]?.total ?? 0,
    authorTotal: dynastyStatsCache.total,
    dynasties: dynastyStatsCache.dynasties,
    page: safePage,
    pageSize: safePageSize,
  };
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

  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const requestedDynasty = (options?.dynasty ?? '').trim();
  const poemQuery = simplifyLookup((options?.query ?? '').trim());
  const safePage = Math.max(1, options?.page ?? 1);
  const safePageSize = Math.min(36, Math.max(6, options?.pageSize ?? 12));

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

  return {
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
}
