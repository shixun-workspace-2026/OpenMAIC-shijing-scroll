import crypto from 'node:crypto';
import type { Queryable as AuthQueryable } from '@/lib/server/shijing-auth';
import {
  ADMIN_POETRY_SOURCE,
  defaultCollectionFor,
  normalizeParagraphLines,
  type AdminPoemInput,
  type AdminPoemRecord,
  type AdminPoetryListResult,
  type AdminPoetrySourceFilter,
  type AdminPoetryStats,
} from '@/lib/poetry/admin-poetry';
import {
  invalidatePoetryLibraryCaches,
  normalizePoetryQuery,
} from '@/lib/server/poetry-library';
import { invalidatePoetryAuthorsCaches } from '@/lib/server/poetry-authors';
import { parseLookup, simplifyLookup } from '@/lib/server/poetry-lookup';

type Queryable = AuthQueryable;

interface PoemRow extends Record<string, unknown> {
  id: string;
  title: string;
  author: string;
  dynasty: string;
  genre: string;
  collection: string;
  paragraphs: string[] | string;
  source_path: string | null;
  total?: number;
}

export interface ListAdminPoemsParams {
  readonly q?: string;
  readonly dynasty?: string;
  readonly genre?: string;
  readonly source?: AdminPoetrySourceFilter;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface DuplicatePoemMatch {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly dynasty: string;
  readonly collection: string;
  readonly sourcePath: string;
}

export interface BatchImportSummary {
  readonly createdCount: number;
  readonly updatedCount: number;
  readonly skippedCount: number;
  readonly duplicates: readonly DuplicatePoemMatch[];
}

function buildNormalizedFields(input: AdminPoemInput) {
  const title = input.title.trim();
  const author = input.author.trim();
  const dynasty = input.dynasty.trim();
  const genre = input.genre.trim() || '诗';
  const collection = input.collection?.trim() || defaultCollectionFor(dynasty, genre);
  const paragraphs = normalizeParagraphLines(input.paragraphs);
  const normalizedTitle = normalizePoetryQuery(simplifyLookup(title));
  const normalizedAuthor = normalizePoetryQuery(simplifyLookup(author));
  const simplifiedText = simplifyLookup(
    [title, author, dynasty, genre, collection, ...paragraphs].join(''),
  );
  const rawText = [title, author, ...paragraphs].join('');
  const searchText = normalizePoetryQuery(
    simplifiedText === rawText ? simplifiedText : `${simplifiedText}${rawText}`,
  );
  const original = { title, author, paragraphs };
  return {
    title,
    author,
    dynasty,
    genre,
    collection,
    paragraphs,
    original,
    normalizedTitle,
    normalizedAuthor,
    searchText,
  };
}

function mapPoemRow(row: PoemRow): AdminPoemRecord {
  const paragraphs = Array.isArray(row.paragraphs)
    ? row.paragraphs.map(String)
    : typeof row.paragraphs === 'string'
      ? (JSON.parse(row.paragraphs) as string[])
      : [];
  const sourcePath = row.source_path ?? '';
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    dynasty: row.dynasty,
    genre: row.genre,
    collection: row.collection,
    paragraphs,
    sourcePath,
    isManual: sourcePath === ADMIN_POETRY_SOURCE,
  };
}

function makeAdminPoemId(): string {
  return `admin-poem-${crypto.randomBytes(10).toString('hex')}`;
}

function makeAdminAuthorId(normalizedName: string, dynasty: string): string {
  const digest = crypto
    .createHash('sha1')
    .update(`${normalizedName}|${dynasty}`)
    .digest('hex')
    .slice(0, 16);
  return `pa-admin-${digest}`;
}

async function syncAuthorRecord(
  db: Queryable,
  author: string,
  dynasty: string,
  collection: string,
  authorBio?: string,
): Promise<void> {
  const cleanAuthor = author.trim();
  const cleanDynasty = dynasty.trim();
  const normalizedName = normalizePoetryQuery(simplifyLookup(cleanAuthor));
  if (!normalizedName) return;

  const countRes = await db.query<{ cnt: number }>(
    `SELECT count(*)::int AS cnt
     FROM poetry_library
     WHERE normalized_author = $1 AND dynasty = $2`,
    [normalizedName, cleanDynasty],
  );
  const poemCount = countRes.rows[0]?.cnt ?? 0;

  const existingRes = await db.query<{
    id: string;
    bio: string | null;
    short_bio: string | null;
    sources: string[] | null;
  }>(
    `SELECT id, bio, short_bio, sources
     FROM poetry_authors
     WHERE normalized_name = $1 AND dynasty = $2
     ORDER BY poem_count DESC, id
     LIMIT 1`,
    [normalizedName, cleanDynasty],
  );
  const existing = existingRes.rows[0];
  const trimmedBio = authorBio?.trim() ?? '';

  if (existing) {
    const nextSources = Array.isArray(existing.sources) ? [...existing.sources] : [];
    if (collection && !nextSources.includes(collection)) {
      nextSources.push(collection);
    }
    const nextBio = trimmedBio || existing.bio || '';
    const nextShortBio = trimmedBio
      ? trimmedBio.slice(0, 180)
      : existing.short_bio || nextBio.slice(0, 180);
    const searchText = normalizePoetryQuery(
      simplifyLookup(`${cleanAuthor}${cleanDynasty}${nextShortBio}${nextBio}`),
    );
    await db.query(
      `UPDATE poetry_authors
       SET poem_count = $2,
           bio = $3,
           short_bio = $4,
           sources = $5::jsonb,
           search_text = CASE WHEN $6 <> '' THEN $6 ELSE search_text END
       WHERE id = $1`,
      [
        existing.id,
        poemCount,
        nextBio,
        nextShortBio,
        JSON.stringify(nextSources),
        searchText,
      ],
    );
    return;
  }

  if (poemCount <= 0) return;

  const id = makeAdminAuthorId(normalizedName, cleanDynasty);
  const shortBio = trimmedBio.slice(0, 180);
  const searchText = normalizePoetryQuery(
    simplifyLookup(`${cleanAuthor}${cleanDynasty}${shortBio}${trimmedBio}`),
  );
  await db.query(
    `INSERT INTO poetry_authors (
       id, name, name_original, normalized_name, dynasty,
       short_bio, bio, bio_original, sources, poem_count, source_commit, search_text
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12)
     ON CONFLICT (id) DO UPDATE SET
       poem_count = EXCLUDED.poem_count,
       bio = CASE WHEN EXCLUDED.bio <> '' THEN EXCLUDED.bio ELSE poetry_authors.bio END,
       short_bio = CASE WHEN EXCLUDED.short_bio <> '' THEN EXCLUDED.short_bio ELSE poetry_authors.short_bio END`,
    [
      id,
      cleanAuthor,
      cleanAuthor,
      normalizedName,
      cleanDynasty,
      shortBio,
      trimmedBio,
      trimmedBio,
      JSON.stringify(collection ? [collection] : []),
      poemCount,
      'admin-console',
      searchText,
    ],
  );
}

export async function readAdminPoetryStats(db: Queryable): Promise<AdminPoetryStats> {
  const [summaryRes, dynastiesRes, genresRes] = await Promise.all([
    db.query<{ total: number; manual_count: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE source_path = $1)::int AS manual_count
       FROM poetry_library`,
      [ADMIN_POETRY_SOURCE],
    ),
    db.query<{ name: string; count: number }>(
      `SELECT dynasty AS name, count(*)::int AS count
       FROM poetry_library
       WHERE dynasty <> ''
       GROUP BY dynasty
       ORDER BY count DESC, dynasty ASC`,
    ),
    db.query<{ name: string; count: number }>(
      `SELECT genre AS name, count(*)::int AS count
       FROM poetry_library
       WHERE genre <> ''
       GROUP BY genre
       ORDER BY count DESC, genre ASC`,
    ),
  ]);

  return {
    total: summaryRes.rows[0]?.total ?? 0,
    manualCount: summaryRes.rows[0]?.manual_count ?? 0,
    dynastyCount: dynastiesRes.rows.length,
    dynasties: dynastiesRes.rows,
    genres: genresRes.rows,
  };
}

export async function listAdminPoems(
  db: Queryable,
  params: ListAdminPoemsParams = {},
): Promise<AdminPoetryListResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, params.pageSize ?? 15));
  const dynasty = (params.dynasty ?? '').trim();
  const genre = (params.genre ?? '').trim();
  const source: AdminPoetrySourceFilter = params.source ?? 'all';
  const rawQuery = (params.q ?? '').trim();
  const { terms, normalized } = parseLookup(rawQuery);
  if (rawQuery && !normalized) terms.push('␀');

  const [rowsRes, stats] = await Promise.all([
    db.query<PoemRow>(
      `SELECT id, title, author, dynasty, genre, collection, paragraphs, source_path,
              count(*) OVER()::int AS total
       FROM poetry_library
       WHERE ($1 = '' OR dynasty = $1)
         AND ($2 = '' OR genre = $2)
         AND (
           $3 = 'all'
           OR ($3 = 'manual' AND source_path = $4)
           OR ($3 = 'corpus' AND coalesce(source_path, '') <> $4)
         )
         AND NOT EXISTS (
           SELECT 1 FROM unnest($5::text[]) AS term
           WHERE strpos(search_text, term) = 0
         )
       ORDER BY CASE WHEN source_path = $4 THEN 0 ELSE 1 END,
                CASE WHEN $6 <> '' AND normalized_title = $6 THEN 0
                     WHEN $6 <> '' AND normalized_author = $6 THEN 1
                     ELSE 2 END,
                id DESC
       LIMIT $7 OFFSET $8`,
      [
        dynasty,
        genre,
        source,
        ADMIN_POETRY_SOURCE,
        terms,
        normalized,
        pageSize,
        (page - 1) * pageSize,
      ],
    ),
    readAdminPoetryStats(db),
  ]);

  const total = rowsRes.rows[0]?.total ?? 0;
  return {
    items: rowsRes.rows.map(mapPoemRow),
    total,
    page,
    pageSize,
    stats,
  };
}

export async function findDuplicatePoem(
  db: Queryable,
  title: string,
  author: string,
  excludeId?: string,
): Promise<DuplicatePoemMatch | null> {
  const normalizedTitle = normalizePoetryQuery(simplifyLookup(title.trim()));
  const normalizedAuthor = normalizePoetryQuery(simplifyLookup(author.trim()));
  if (!normalizedTitle || !normalizedAuthor) return null;

  const res = await db.query<{
    id: string;
    title: string;
    author: string;
    dynasty: string;
    collection: string;
    source_path: string | null;
  }>(
    `SELECT id, title, author, dynasty, collection, source_path
     FROM poetry_library
     WHERE normalized_author = $1
       AND normalized_title = $2
       AND ($3 = '' OR id <> $3)
     ORDER BY CASE WHEN source_path = $4 THEN 0 ELSE 1 END, id
     LIMIT 1`,
    [normalizedAuthor, normalizedTitle, excludeId ?? '', ADMIN_POETRY_SOURCE],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    dynasty: row.dynasty,
    collection: row.collection,
    sourcePath: row.source_path ?? '',
  };
}

export async function createAdminPoem(
  db: Queryable,
  input: AdminPoemInput,
  options: { readonly allowDuplicate?: boolean } = {},
): Promise<{ readonly poem: AdminPoemRecord; readonly duplicate?: DuplicatePoemMatch }> {
  const fields = buildNormalizedFields(input);
  if (!fields.normalizedTitle || !fields.normalizedAuthor || fields.paragraphs.length === 0) {
    throw new Error('诗题、作者与正文均不能为空。');
  }

  if (!options.allowDuplicate) {
    const duplicate = await findDuplicatePoem(db, fields.title, fields.author);
    if (duplicate) {
      throw new Error(
        `馆藏中已存在 ${duplicate.author}《${duplicate.title}》（${duplicate.dynasty} · ${duplicate.collection}），如需重复录入请勾选允许重名或直接编辑原条。`,
      );
    }
  }

  const id = makeAdminPoemId();
  const res = await db.query<PoemRow>(
    `INSERT INTO poetry_library (
       id, title, author, dynasty, genre, paragraphs, original,
       source_path, source_commit, normalized_title, normalized_author,
       search_text, collection
     ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12,$13)
     RETURNING id, title, author, dynasty, genre, collection, paragraphs, source_path`,
    [
      id,
      fields.title,
      fields.author,
      fields.dynasty,
      fields.genre,
      JSON.stringify(fields.paragraphs),
      JSON.stringify(fields.original),
      ADMIN_POETRY_SOURCE,
      'admin-console',
      fields.normalizedTitle,
      fields.normalizedAuthor,
      fields.searchText,
      fields.collection,
    ],
  );

  await syncAuthorRecord(db, fields.author, fields.dynasty, fields.collection, input.authorBio);
  invalidatePoetryLibraryCaches();
  invalidatePoetryAuthorsCaches();

  return { poem: mapPoemRow(res.rows[0]) };
}

export async function updateAdminPoem(
  db: Queryable,
  id: string,
  input: AdminPoemInput,
): Promise<AdminPoemRecord | null> {
  const prevRes = await db.query<{ author: string; dynasty: string; collection: string }>(
    'SELECT author, dynasty, collection FROM poetry_library WHERE id = $1',
    [id],
  );
  const prev = prevRes.rows[0];
  if (!prev) return null;

  const fields = buildNormalizedFields(input);
  if (!fields.normalizedTitle || !fields.normalizedAuthor || fields.paragraphs.length === 0) {
    throw new Error('诗题、作者与正文均不能为空。');
  }

  const res = await db.query<PoemRow>(
    `UPDATE poetry_library
     SET title = $2,
         author = $3,
         dynasty = $4,
         genre = $5,
         paragraphs = $6::jsonb,
         original = $7::jsonb,
         normalized_title = $8,
         normalized_author = $9,
         search_text = $10,
         collection = $11
     WHERE id = $1
     RETURNING id, title, author, dynasty, genre, collection, paragraphs, source_path`,
    [
      id,
      fields.title,
      fields.author,
      fields.dynasty,
      fields.genre,
      JSON.stringify(fields.paragraphs),
      JSON.stringify(fields.original),
      fields.normalizedTitle,
      fields.normalizedAuthor,
      fields.searchText,
      fields.collection,
    ],
  );

  await syncAuthorRecord(db, fields.author, fields.dynasty, fields.collection, input.authorBio);
  if (prev.author !== fields.author || prev.dynasty !== fields.dynasty) {
    await syncAuthorRecord(db, prev.author, prev.dynasty, prev.collection);
  }
  invalidatePoetryLibraryCaches();
  invalidatePoetryAuthorsCaches();

  return res.rows[0] ? mapPoemRow(res.rows[0]) : null;
}

export async function deleteAdminPoem(
  db: Queryable,
  id: string,
): Promise<{ readonly deleted: boolean; readonly title?: string; readonly author?: string }> {
  const res = await db.query<{
    id: string;
    title: string;
    author: string;
    dynasty: string;
    collection: string;
  }>(
    `DELETE FROM poetry_library
     WHERE id = $1
     RETURNING id, title, author, dynasty, collection`,
    [id],
  );
  const removed = res.rows[0];
  if (!removed) return { deleted: false };

  await syncAuthorRecord(db, removed.author, removed.dynasty, removed.collection);
  invalidatePoetryLibraryCaches();
  invalidatePoetryAuthorsCaches();

  return { deleted: true, title: removed.title, author: removed.author };
}

export async function batchImportAdminPoems(
  db: Queryable,
  items: readonly AdminPoemInput[],
  mode: 'skip' | 'overwrite' = 'skip',
): Promise<BatchImportSummary> {
  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const duplicates: DuplicatePoemMatch[] = [];
  const touchedAuthors = new Map<string, { author: string; dynasty: string; collection: string; bio?: string }>();

  for (const item of items) {
    const fields = buildNormalizedFields(item);
    if (!fields.normalizedTitle || !fields.normalizedAuthor || fields.paragraphs.length === 0) {
      skippedCount += 1;
      continue;
    }

    const existing = await findDuplicatePoem(db, fields.title, fields.author);
    if (existing) {
      duplicates.push(existing);
      if (mode === 'skip') {
        skippedCount += 1;
        continue;
      }
      await db.query(
        `UPDATE poetry_library
         SET title = $2,
             author = $3,
             dynasty = $4,
             genre = $5,
             paragraphs = $6::jsonb,
             original = $7::jsonb,
             normalized_title = $8,
             normalized_author = $9,
             search_text = $10,
             collection = $11
         WHERE id = $1`,
        [
          existing.id,
          fields.title,
          fields.author,
          fields.dynasty,
          fields.genre,
          JSON.stringify(fields.paragraphs),
          JSON.stringify(fields.original),
          fields.normalizedTitle,
          fields.normalizedAuthor,
          fields.searchText,
          fields.collection,
        ],
      );
      updatedCount += 1;
    } else {
      await db.query(
        `INSERT INTO poetry_library (
           id, title, author, dynasty, genre, paragraphs, original,
           source_path, source_commit, normalized_title, normalized_author,
           search_text, collection
         ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12,$13)`,
        [
          makeAdminPoemId(),
          fields.title,
          fields.author,
          fields.dynasty,
          fields.genre,
          JSON.stringify(fields.paragraphs),
          JSON.stringify(fields.original),
          ADMIN_POETRY_SOURCE,
          'admin-console',
          fields.normalizedTitle,
          fields.normalizedAuthor,
          fields.searchText,
          fields.collection,
        ],
      );
      createdCount += 1;
    }

    const key = `${fields.normalizedAuthor}|${fields.dynasty}`;
    if (!touchedAuthors.has(key) || item.authorBio) {
      touchedAuthors.set(key, {
        author: fields.author,
        dynasty: fields.dynasty,
        collection: fields.collection,
        bio: item.authorBio || touchedAuthors.get(key)?.bio,
      });
    }
  }

  for (const entry of touchedAuthors.values()) {
    await syncAuthorRecord(db, entry.author, entry.dynasty, entry.collection, entry.bio);
  }
  if (createdCount > 0 || updatedCount > 0) {
    invalidatePoetryLibraryCaches();
    invalidatePoetryAuthorsCaches();
  }

  return { createdCount, updatedCount, skippedCount, duplicates };
}
