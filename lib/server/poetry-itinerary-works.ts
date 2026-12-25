import type {
  PoetItinerary,
  PoetItineraryPoem,
  VerifiedItineraryWork,
} from '@/lib/poetry/poet-itineraries';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { normalizePoetryQuery } from './poetry-library';

export interface ItineraryLibraryRow {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly lookupTitle: string;
  readonly paragraphs: unknown;
  readonly collection: string;
}

function candidateList(poems?: readonly PoetItineraryPoem[]): readonly PoetItineraryPoem[] {
  return Array.isArray(poems) ? poems.slice(0, 3) : [];
}

export function matchItineraryWorks(
  author: string,
  candidates: readonly PoetItineraryPoem[],
  rows: readonly ItineraryLibraryRow[],
): VerifiedItineraryWork[] {
  const found = new Map<string, VerifiedItineraryWork>();
  for (const { title, verse } of candidates) {
    const key = normalizePoetryQuery(title);
    const excerpt = normalizePoetryQuery(verse);
    if (!key || found.has(key) || [...excerpt].length < 5) continue;
    const matches = rows.flatMap((row) => {
      if (
        normalizePoetryQuery(row.author) !== author ||
        row.lookupTitle !== key ||
        !Array.isArray(row.paragraphs)
      )
        return [];
      const paragraphs = row.paragraphs.filter(
        (p): p is string => typeof p === 'string' && !!p.trim(),
      );
      const text = normalizePoetryQuery(paragraphs.join(''));
      return text.includes(excerpt) ? [{ row, paragraphs, text }] : [];
    });
    // Pick the complete edition among duplicates. Do not guess if a short
    // excerpt identifies two different works with the same title.
    matches.sort((a, b) => b.text.length - a.text.length || a.row.id.localeCompare(b.row.id));
    const best = matches[0];
    if (!best || matches.some((m) => !best.text.includes(m.text))) continue;
    found.set(key, {
      poemId: best.row.id,
      title: best.row.title,
      paragraphs: best.paragraphs,
      collection: best.row.collection,
    });
  }
  return [...found.values()];
}

export async function verifyItineraryWorks(
  itinerary: PoetItinerary,
  requestedName: string,
): Promise<PoetItinerary> {
  const finish = (rows: readonly ItineraryLibraryRow[], status: 'verified' | 'unavailable') => ({
    ...itinerary,
    relatedWorksStatus: status,
    stops: itinerary.stops.map((stop) => {
      const relatedWorks = matchItineraryWorks(author, candidateList(stop.poems), rows);
      return {
        ...stop,
        relatedWorks,
        // Preserve verified works first, keeping original stop poems when library lacks an exact match.
        poems:
          relatedWorks.length > 0
            ? relatedWorks.map((work) => ({ title: work.title, verse: work.paragraphs[0] }))
            : stop.poems,
      };
    }),
  });
  const author = normalizePoetryQuery(requestedName);
  if (!author || author !== normalizePoetryQuery(itinerary.name)) return finish([], 'unavailable');
  const titles = [
    ...new Set(
      itinerary.stops
        .flatMap((stop) =>
          candidateList(stop.poems).map((poem) => normalizePoetryQuery(poem.title)),
        )
        .filter(Boolean),
    ),
  ].slice(0, 24);
  if (!titles.length) return finish([], 'verified');

  try {
    const dynasty = itinerary.dynasty.trim().replace(/代$/u, '');
    const dynasties =
      dynasty === '宋'
        ? ['宋', '北宋', '南宋']
        : dynasty === '北宋' || dynasty === '南宋'
          ? [dynasty, '宋']
          : dynasty
            ? [dynasty]
            : [];
    const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
    const { rows } = await pool.query<ItineraryLibraryRow>(
      'SELECT id, title, author, normalized_title AS "lookupTitle", paragraphs, collection ' +
        'FROM poetry_library WHERE normalized_author = $1 AND normalized_title = ANY($2::text[]) ' +
        'AND (cardinality($3::text[]) = 0 OR dynasty = ANY($3::text[])) ' +
        "AND jsonb_typeof(paragraphs) = 'array' ORDER BY normalized_title, id",
      [author, titles, dynasties],
    );
    return finish(rows, 'verified');
  } catch (error) {
    console.warn('Failed to verify itinerary works', error);
    return finish([], 'unavailable');
  }
}
