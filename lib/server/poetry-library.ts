import type { LibraryField } from '@/lib/poetry/library-filters';
import { featuredAuthorFor } from '@/lib/poetry/featured-author-aliases';
import { parseLookup, simplifyLookup } from './poetry-lookup';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import type { LibraryPoem, PoetrySearchResult } from '@/lib/poetry/library-types';

import { normalizePoetryQuery } from '@/lib/poetry/normalize-query';
export { normalizePoetryQuery } from '@/lib/poetry/normalize-query';


let facetCache: { expires: number; dynasties: string[]; genres: string[] } | undefined;
export async function readPoetryFacets() {
  if (facetCache && facetCache.expires > Date.now()) return facetCache;
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const { rows } = await pool.query<{ dynasty: string | null; genre: string | null }>(
    'SELECT dynasty, genre FROM poetry_library GROUP BY GROUPING SETS ((dynasty), (genre))',
  );
  facetCache = {
    expires: Date.now() + 60_000,
    dynasties: rows
      .flatMap((row) => (row.dynasty ? [row.dynasty] : []))
      .sort((a, b) => a.localeCompare(b, 'zh-CN')),
    genres: rows
      .flatMap((row) => (row.genre ? [row.genre] : []))
      .sort((a, b) => a.localeCompare(b, 'zh-CN')),
  };
  return facetCache;
}

let statistics:
  | { expires: number; collections: Array<{ name: string; count: number }> }
  | undefined;

export function invalidatePoetryLibraryCaches(): void {
  facetCache = undefined;
  statistics = undefined;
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
  } = {},
): Promise<PoetrySearchResult> {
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
    WHERE ($2='' OR collection=$2)
      AND normalized_title <> ''
      AND char_length(coalesce(paragraphs->>0, '')) >= 4
      AND ($6 = '' OR dynasty = $6)
      AND ($7 = '' OR genre = $7)
      AND ($9='' OR normalized_author=$9)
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
      CASE WHEN (collection='唐诗' AND (
          (normalized_title='静夜思' AND normalized_author='李白')
          OR (normalized_title='枫桥夜泊' AND normalized_author='张继')
          OR (normalized_title='春晓' AND normalized_author='孟浩然')
          OR (normalized_title='山居秋暝' AND normalized_author='王维')
        ))
        OR (collection='宋词' AND normalized_title='水调歌头' AND normalized_author='苏轼' AND strpos(search_text, '明月几时有') > 0)
        THEN 0 ELSE 1 END,
      CASE WHEN strpos(title, '□') > 0 OR strpos(author, '□') > 0 THEN 1 ELSE 0 END,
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
      normalizePoetryQuery(simplifyLookup(filters.author ?? '')),
      !!filters.catalog,
    ],
  );
  if (!statistics || statistics.expires < Date.now()) {
    const grouped = await pool.query<{ name: string; count: number }>(
      'SELECT collection AS name,count(*)::integer AS count FROM poetry_library GROUP BY collection ORDER BY count DESC',
    );
    statistics = { expires: Date.now() + 60_000, collections: grouped.rows };
  }
  return {
    poems: result.rows.map(({ total: _total, sourcePath, matchedLine, ...row }) =>
      filters.catalog ? { ...row, sourcePath, matchedLine } : { ...row, matchedLine },
    ),
    total: result.rows[0]?.total ?? 0,
    libraryTotal: statistics.collections.reduce((sum, book) => sum + book.count, 0),
    collections: statistics.collections,
    page,
    pageSize,
  };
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
  return {
    ...poem,
    preview: poem.paragraphs.slice(0, 2).join(''),
    sourceUrl: `https://github.com/chinese-poetry/chinese-poetry/blob/${source_commit}/${source_path.split('/').map(encodeURIComponent).join('/')}`,
  };
}

// Distinct source records stay browsable. Only open directly if title, author
// and the complete text agree, not merely the first two lines in a card.
export async function resolvePoetryQuery(query: string, allowSplit = true): Promise<string> {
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
  const { poems, total } = await searchPoetryLibrary(query, '', 1);
  if (!total) return missed;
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
