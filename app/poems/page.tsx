import type { Metadata } from 'next';
import '../../tokens.css';
import { readLibraryFilters } from '@/lib/poetry/library-filters';
import { isExplicitGenreThemeQuery, looksLikeThemeOrQuestion } from '@/lib/poetry/query-denoise';
import {
  readLibraryPoem,
  readPoetryFacets,
  searchPoetryLibrary,
} from '@/lib/server/poetry-library';
import { PoetryPicker } from './poetry-picker';

export const metadata: Metadata = { title: '选诗 · 诗境' };

export default async function PoemsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const read = (key: string) => (typeof params[key] === 'string' ? params[key] : undefined);
  const rawFollowups = params.followup;
  const followups = (
    Array.isArray(rawFollowups) ? rawFollowups : rawFollowups ? [rawFollowups] : []
  )
    .map((item) => item.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 6);
  const missed = read('missed')?.slice(0, 100) ?? '';
  const query = read('q')?.slice(0, 100) ?? missed;
  const poemId = read('poemId') ?? '';
  const collection = read('collection')?.slice(0, 40) ?? '';
  const page = Math.max(1, Math.min(10000, Number.parseInt(read('page') ?? '', 10) || 1));
  const filters = readLibraryFilters(read);
  const manual = read('manual') === '1';

  // Keep thematic / AI-semantic / follow-up queries client-fetched so SSR never
  // blocks navigation on an LLM call; standard browse and literal lookups render
  // directly from the warm server cache on the very first HTML paint.
  const canSsrSearch =
    !manual &&
    followups.length === 0 &&
    !isExplicitGenreThemeQuery(query) &&
    !looksLikeThemeOrQuestion(query);

  const [facets, rawInitialResult] = await Promise.all([
    readPoetryFacets().catch(() => ({ dynasties: [], genres: [] })),
    canSsrSearch
      ? searchPoetryLibrary(query, collection, page, filters).catch(() => null)
      : Promise.resolve(null),
  ]);

  // If a literal lookup for a 3+ char general query returned 0 hits, let the
  // client call `/api/poetry` so Layer 3 AI semantic recommendations can run.
  const deferToSemantic =
    rawInitialResult !== null &&
    rawInitialResult.total === 0 &&
    query.trim().length >= 3 &&
    (!filters.field || filters.field === 'all');

  const initialResult = deferToSemantic ? null : rawInitialResult;
  const targetPoemId = manual ? '' : poemId || initialResult?.poems[0]?.id || '';
  const initialPoem = targetPoemId ? await readLibraryPoem(targetPoemId).catch(() => null) : null;

  return (
    <PoetryPicker
      key={JSON.stringify(params)}
      initial={{
        query,
        followups,
        poemId,
        collection,
        page,
        filters,
        missed,
        manual,
        sourceText: read('text') === 'source',
        advanced: read('advanced') === '1',
      }}
      facets={{ dynasties: facets.dynasties, genres: facets.genres }}
      initialResult={initialResult}
      initialPoem={initialPoem}
    />
  );
}
