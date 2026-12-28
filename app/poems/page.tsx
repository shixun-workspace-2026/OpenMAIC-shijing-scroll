import type { Metadata } from 'next';
import '../../tokens.css';
import { readLibraryFilters } from '@/lib/poetry/library-filters';
import { readPoetryFacets } from '@/lib/server/poetry-library';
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
  const facets = await readPoetryFacets().catch(() => ({ dynasties: [], genres: [] }));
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
        manual: read('manual') === '1',
        sourceText: read('text') === 'source',
        advanced: read('advanced') === '1',
      }}
      facets={{ dynasties: facets.dynasties, genres: facets.genres }}
    />
  );
}
