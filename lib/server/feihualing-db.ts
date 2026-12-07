import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  canonicalLine,
  extractOrderedClauses,
  normalizeLine,
  type FeihualingExternalMatch,
  type FeihualingResolver,
} from '@/lib/poetry/feihualing';

interface LibraryRow {
  title: string;
  author: string;
  collection: string;
  paragraphs: string[];
  source_path: string | null;
  source_commit: string | null;
}

const HAN_ONLY = /^\p{Script=Han}+$/u;
const MAX_CANDIDATE_ROWS = 40;
const MAX_DECK_ITEMS = 24;

function buildSourceUrl(row: Pick<LibraryRow, 'source_path' | 'source_commit'>): string | undefined {
  if (!row.source_path || !row.source_commit) return undefined;
  return `https://github.com/chinese-poetry/chinese-poetry/blob/${row.source_commit}/${row.source_path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
}

/**
 * Verify that `normalizedTarget` matches 1 to 4 exact consecutive clauses
 * inside a single work's paragraphs (no mid-clause fragments, no cross-work splicing).
 */
export function matchVerseInParagraphs(
  paragraphs: readonly string[],
  normalizedTarget: string,
  meta: { title: string; author: string; source?: string },
): FeihualingExternalMatch | null {
  if (!normalizedTarget || !HAN_ONLY.test(normalizedTarget)) return null;
  const groups = extractOrderedClauses(paragraphs);
  for (const clauses of groups) {
    const keys = clauses.map(normalizeLine);
    for (let start = 0; start < keys.length; start += 1) {
      if (!normalizedTarget.startsWith(keys[start])) continue;
      let joined = '';
      for (let offset = 0; offset < 4 && start + offset < keys.length; offset += 1) {
        const next = keys[start + offset];
        if (!next || !HAN_ONLY.test(next)) break;
        joined += next;
        if (!normalizedTarget.startsWith(joined)) break;
        if (joined === normalizedTarget) {
          return {
            verse: [clauses.slice(start, start + offset + 1).join('，'), meta.author, meta.title],
            ...(meta.source ? { source: meta.source } : {}),
            keys: keys.slice(start, start + offset + 1).map(canonicalLine),
          };
        }
      }
    }
  }
  return null;
}

async function queryLibraryPool() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  try {
    const { pool } = await getServerPersistenceProvider(databaseUrl);
    return pool;
  } catch {
    return null;
  }
}

export async function lookupFeihualingVerseInDb(
  normalizedInput: string,
): Promise<FeihualingExternalMatch | null> {
  if (!normalizedInput || normalizedInput.length < 2 || !HAN_ONLY.test(normalizedInput)) {
    return null;
  }
  const pool = await queryLibraryPool();
  if (!pool) return null;

  try {
    // search_text in poetry_library is lowercased NFKC text without punctuation.
    const result = await pool.query<LibraryRow>(
      `SELECT title, author, collection, paragraphs, source_path, source_commit
       FROM poetry_library
       WHERE strpos(search_text, $1) > 0
       ORDER BY CASE collection
         WHEN '唐诗' THEN 0
         WHEN '宋词' THEN 1
         WHEN '诗经' THEN 2
         WHEN '楚辞' THEN 3
         WHEN '曹操诗集' THEN 4
         WHEN '纳兰性德诗集' THEN 5
         WHEN '南唐二主词' THEN 6
         WHEN '花间集' THEN 7
         WHEN '宋诗' THEN 8
         WHEN '元曲' THEN 9
         ELSE 10 END,
         length(title), id
       LIMIT $2`,
      [normalizedInput, MAX_CANDIDATE_ROWS],
    );

    for (const row of result.rows) {
      if (!Array.isArray(row.paragraphs)) continue;
      const match = matchVerseInParagraphs(row.paragraphs, normalizedInput, {
        title: row.title,
        author: row.author,
        source: buildSourceUrl(row),
      });
      if (match) return match;
    }
  } catch {
    // Fall back gracefully to static corpus if poetry_library isn't imported yet.
  }
  return null;
}

export async function lookupFeihualingDeckInDb(
  normalizedCommand: string,
): Promise<FeihualingExternalMatch[]> {
  if (!normalizedCommand || normalizedCommand.length !== 1 || !HAN_ONLY.test(normalizedCommand)) {
    return [];
  }
  const pool = await queryLibraryPool();
  if (!pool) return [];

  try {
    const result = await pool.query<LibraryRow>(
      `SELECT title, author, collection, paragraphs, source_path, source_commit
       FROM poetry_library
       WHERE strpos(search_text, $1) > 0
         AND collection IN ('唐诗', '宋词', '宋诗', '诗经', '楚辞', '曹操诗集', '纳兰性德诗集', '南唐二主词', '花间集', '元曲')
       ORDER BY CASE collection
         WHEN '唐诗' THEN 0
         WHEN '宋词' THEN 1
         WHEN '诗经' THEN 2
         WHEN '楚辞' THEN 3
         WHEN '宋诗' THEN 4
         ELSE 5 END,
         id
       LIMIT 120`,
      [normalizedCommand],
    );

    const seen = new Set<string>();
    const items: FeihualingExternalMatch[] = [];
    for (const row of result.rows) {
      if (!Array.isArray(row.paragraphs)) continue;
      const source = buildSourceUrl(row);
      for (const clauses of extractOrderedClauses(row.paragraphs)) {
        for (const clause of clauses) {
          const normalized = normalizeLine(clause);
          if (
            !normalized.includes(normalizedCommand) ||
            normalized.length < 4 ||
            normalized.length > 16 ||
            !HAN_ONLY.test(normalized)
          ) {
            continue;
          }
          const key = canonicalLine(normalized);
          if (seen.has(key)) continue;
          seen.add(key);
          items.push({
            verse: [clause, row.author, row.title],
            ...(source ? { source } : {}),
            keys: [key],
          });
          if (items.length >= MAX_DECK_ITEMS) return items;
        }
      }
    }
    return items;
  } catch {
    return [];
  }
}

export const dbFeihualingResolver: FeihualingResolver = {
  lookupVerse: lookupFeihualingVerseInDb,
  lookupDeck: lookupFeihualingDeckInDb,
};
