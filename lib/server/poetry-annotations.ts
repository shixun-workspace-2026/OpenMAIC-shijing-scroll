import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { normalizePoetryQuery } from '@/lib/server/poetry-library';
import { poems as catalogPoems } from '@/lib/poetry/catalog';
import type {
  PoetryCompanionData,
  PoetryCompanionPoet,
  PoetryNoteItem,
} from '@/lib/poetry/companion-types';

interface AnnotationRow {
  title: string;
  author: string;
  dynasty: string;
  tags: string[] | null;
  remark: string;
  translation: string;
  appreciation: string;
  source: string;
}

interface PoetRow {
  name: string;
  dynasty: string;
  short_bio: string;
  bio: string;
  poem_count: number;
}

export function cleanCompanionTitle(raw: string): string {
  const bracketed = raw.match(/《([^》]+)》/)?.[1];
  return (bracketed || raw)
    .replace(/（节选）|\(节选\)/g, '')
    .replace(/(?:完整朗诵|声画成片|互动课堂|精讲|古诗词|课堂).*$/g, '')
    .trim();
}

export function cleanCompanionAuthor(raw: string): { dynasty: string; author: string } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '未署名' || trimmed === '佚名') {
    return { dynasty: '', author: trimmed };
  }
  const match = trimmed.match(/^(先秦|两汉|汉末|汉|魏晋|晋|南北朝|隋|唐|五代|宋|辽|金|元|明|清)\s*[·•\s]+(.+)$/);
  if (match) {
    return { dynasty: match[1]!, author: match[2]!.trim() };
  }
  return { dynasty: '', author: trimmed };
}

export function parseRemarkToNotes(rawRemark: string): PoetryNoteItem[] {
  const lines = rawRemark
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const items: PoetryNoteItem[] = [];
  for (const line of lines) {
    const cleaned = line.replace(/^[①②③④⑤⑥⑦⑧⑨⑩\d]+[.、．)\]]\s*/, '');
    const colonMatch = cleaned.match(/^([^：:]{1,22})[：:]\s*(.+)$/);
    if (colonMatch) {
      const term = colonMatch[1]!.trim();
      const explanation = colonMatch[2]!.trim();
      // Avoid mis-splitting long narrative sentences that happen to contain a colon
      if (term.length <= 16 && !/[，。！？；]/.test(term)) {
        items.push({ term, explanation });
        continue;
      }
    }
    items.push({ term: '', explanation: cleaned });
  }
  return items;
}

export function splitParagraphs(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((p) => p.replace(/^[\u3000\s]+/, '').trim())
    .filter(Boolean);
}

export async function lookupPoetryCompanion(input: {
  title: string;
  author?: string;
  strictAuthor?: boolean;
}): Promise<PoetryCompanionData> {
  const cleanedTitle = cleanCompanionTitle(input.title || '');
  const { dynasty: parsedDynasty, author: cleanedAuthor } = cleanCompanionAuthor(
    input.author || '',
  );

  const normalizedTitle = normalizePoetryQuery(cleanedTitle);
  const baseTitleCandidate = cleanedTitle.split(/[·•—\-/（(]/)[0]?.trim() || cleanedTitle;
  const normalizedBaseTitle = normalizePoetryQuery(baseTitleCandidate);
  const normalizedAuthor = normalizePoetryQuery(cleanedAuthor);

  let row: AnnotationRow | undefined;
  let poet: PoetryCompanionPoet | null = null;

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && (normalizedTitle || normalizedAuthor)) {
    try {
      const { pool } = await getServerPersistenceProvider(databaseUrl);

      const [annotationResult, poetResult] = await Promise.all([
        normalizedTitle
          ? pool
              .query<AnnotationRow>(
                `
                SELECT title, author, dynasty, tags, remark, translation, appreciation, source
                FROM poetry_annotations
                WHERE (normalized_title = $1 OR ($2 <> '' AND normalized_title = $2))
                  AND ($3 = '' OR normalized_author = $3)
                ORDER BY
                  CASE WHEN normalized_title = $1 THEN 0 ELSE 1 END,
                  CASE WHEN $3 <> '' AND normalized_author = $3 THEN 0 ELSE 1 END,
                  (length(remark) + length(appreciation) + length(translation)) DESC
                LIMIT 1
                `,
                [normalizedTitle, normalizedBaseTitle, normalizedAuthor],
              )
              .catch(() => ({ rows: [] as AnnotationRow[] }))
          : Promise.resolve({ rows: [] as AnnotationRow[] }),
        normalizedAuthor
          ? pool
              .query<PoetRow>(
                `
                SELECT name, dynasty, short_bio, bio, poem_count
                FROM poetry_authors
                WHERE normalized_name = $1
                ORDER BY poem_count DESC, length(bio) DESC
                LIMIT 1
                `,
                [normalizedAuthor],
              )
              .catch(() => ({ rows: [] as PoetRow[] }))
          : Promise.resolve({ rows: [] as PoetRow[] }),
      ]);

      row = annotationResult.rows[0];

      // If no exact author-matched annotation was found, retry title-only match
      // unless strictAuthor is requested for a known poet (prevents cross-poet same-title collisions).
      const hasKnownAuthor =
        Boolean(normalizedAuthor) && cleanedAuthor !== '佚名' && cleanedAuthor !== '未署名';
      if (!row && normalizedTitle && normalizedAuthor && !(input.strictAuthor && hasKnownAuthor)) {
        const titleOnly = await pool
          .query<AnnotationRow>(
            `
            SELECT title, author, dynasty, tags, remark, translation, appreciation, source
            FROM poetry_annotations
            WHERE normalized_title = $1
            ORDER BY (length(remark) + length(appreciation) + length(translation)) DESC
            LIMIT 1
            `,
            [normalizedTitle],
          )
          .catch(() => ({ rows: [] as AnnotationRow[] }));
        row = titleOnly.rows[0];
      }

      const poetRow = poetResult.rows[0];
      if (poetRow) {
        poet = {
          name: poetRow.name,
          dynasty: poetRow.dynasty,
          shortBio: poetRow.short_bio,
          bio: poetRow.bio,
          poemCount: poetRow.poem_count,
        };
      } else if (row?.author) {
        // Fallback: lookup poet by the matched annotation's author name
        const resolvedAuthorNorm = normalizePoetryQuery(row.author);
        if (resolvedAuthorNorm && resolvedAuthorNorm !== normalizedAuthor) {
          const fallbackPoet = await pool
            .query<PoetRow>(
              `
              SELECT name, dynasty, short_bio, bio, poem_count
              FROM poetry_authors
              WHERE normalized_name = $1
              ORDER BY poem_count DESC, length(bio) DESC
              LIMIT 1
              `,
              [resolvedAuthorNorm],
            )
            .catch(() => ({ rows: [] as PoetRow[] }));
          const p = fallbackPoet.rows[0];
          if (p) {
            poet = {
              name: p.name,
              dynasty: p.dynasty,
              shortBio: p.short_bio,
              bio: p.bio,
              poemCount: p.poem_count,
            };
          }
        }
      }
    } catch {
      // Graceful fallback below
    }
  }

  // Fallback to built-in curated catalog notes if DB had no annotation row
  const hasKnownAuthor =
    Boolean(normalizedAuthor) && cleanedAuthor !== '佚名' && cleanedAuthor !== '未署名';
  const curated = catalogPoems.find((item) => {
    if (normalizePoetryQuery(item.title) !== normalizedTitle) return false;
    if (input.strictAuthor && hasKnownAuthor) {
      return normalizePoetryQuery(item.author).includes(normalizedAuthor);
    }
    return true;
  });

  const notes = row?.remark
    ? parseRemarkToNotes(row.remark)
    : curated?.notes.length
      ? parseRemarkToNotes(curated.notes.join('\n'))
      : [];
  const translation = row?.translation ? splitParagraphs(row.translation) : [];
  const appreciation = row?.appreciation ? splitParagraphs(row.appreciation) : [];
  const tags = Array.isArray(row?.tags) ? row.tags : [];

  return {
    foundAnnotation: notes.length > 0 || translation.length > 0 || appreciation.length > 0,
    title: row?.title || cleanedTitle,
    author: row?.author || cleanedAuthor || curated?.author || '',
    dynasty: row?.dynasty || poet?.dynasty || parsedDynasty || (curated ? '唐' : ''),
    notes,
    translation,
    appreciation,
    tags,
    source: row?.source || (curated ? 'catalog' : ''),
    poet,
  };
}
