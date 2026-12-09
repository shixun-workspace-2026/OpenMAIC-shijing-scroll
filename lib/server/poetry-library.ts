import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import type { LibraryPoem, PoetrySearchResult } from '@/lib/poetry/library-types';

export function normalizePoetryQuery(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .toLowerCase();
}

let statistics:
  | { expires: number; collections: Array<{ name: string; count: number }> }
  | undefined;

export async function searchPoetryLibrary(
  query: string,
  collection: string,
  page: number,
): Promise<PoetrySearchResult> {
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const terms = query.trim().split(/\s+/).map(normalizePoetryQuery).filter(Boolean).slice(0, 8);
  const pageSize = 12;
  const result = await pool.query(
    `
    SELECT id,title,author,dynasty,genre,collection,
      left(coalesce(paragraphs->>0,'') || coalesce(paragraphs->>1,''),180) AS preview,
      count(*) OVER()::integer AS total
    FROM poetry_library
    WHERE ($2='' OR collection=$2)
      AND normalized_title <> ''
      AND char_length(coalesce(paragraphs->>0, '')) >= 4
      AND NOT EXISTS (SELECT 1 FROM unnest($1::text[]) term WHERE strpos(search_text,term)=0)
    ORDER BY CASE
      WHEN $3<>'' AND normalized_title=$3 THEN 0
      WHEN $3<>'' AND normalized_author=$3 THEN 1
      WHEN $3<>'' AND strpos(normalized_title,$3)>0 THEN 2
      ELSE 3 END,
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
    [terms, collection, normalizePoetryQuery(query), pageSize, (page - 1) * pageSize],
  );
  if (!statistics || statistics.expires < Date.now()) {
    const grouped = await pool.query<{ name: string; count: number }>(
      'SELECT collection AS name,count(*)::integer AS count FROM poetry_library GROUP BY collection ORDER BY count DESC',
    );
    statistics = { expires: Date.now() + 60_000, collections: grouped.rows };
  }
  return {
    poems: result.rows.map(({ total: _total, ...row }) => row),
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
