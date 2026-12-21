import type { Metadata } from 'next';
import { searchPoetryAuthors } from '@/lib/server/poetry-authors';
import {
  readPoetryFacets,
  searchPoetryLibrary,
  type LibraryField,
} from '@/lib/server/poetry-library';
import { PoetCatalog } from './poet-catalog';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '诗人列传 · 诗境' };

export default async function PoetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const param = (key: string, max = 40) =>
    typeof raw[key] === 'string' ? raw[key].slice(0, max).trim() : '';
  const author = param('author');
  const q = param('q', 100);
  const dynasty = param('dynasty');
  const genre = param('genre');
  const collection = param('collection');
  const mode = param('mode') === 'works' ? 'works' : 'people';
  const inputField = param('field');
  const field: LibraryField =
    inputField === 'title' || inputField === 'author' || inputField === 'verse'
      ? inputField
      : 'all';
  const page = Math.min(10000, Math.max(1, Number.parseInt(param('page'), 10) || 1));

  const result = await (
    mode === 'works'
      ? Promise.all([
          searchPoetryLibrary(q, collection, page, {
            dynasty,
            genre,
            field,
            author,
            catalog: true,
          }),
          readPoetryFacets(),
        ]).then(([works, facets]) => ({ mode: 'works' as const, works, facets }))
      : searchPoetryAuthors(q, dynasty, page, 18).then((people) => ({
          mode: 'people' as const,
          people,
        }))
  ).catch(() => null);

  return (
    <PoetCatalog
      filters={{ mode, q, author, dynasty, genre, collection, field, page }}
      alias={mode === 'people' ? param('alias', 20) : undefined}
      result={result}
    />
  );
}
