import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { poetBioHref } from '@/lib/poetry/author-types';
import { featuredAuthorFor } from '@/lib/poetry/featured-author-aliases';
import { searchPoetryAuthors } from '@/lib/server/poetry-authors';
import { chapters, galleryPath } from './gallery/gallery-data';
import { GalleryEntrance } from './gallery/gallery-entrance';

export const metadata: Metadata = { title: '诗人列传 · 诗境' };

export default async function PoetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const read = (key: string) => {
    const value = params[key];
    return typeof value === 'string' ? value.trim().slice(0, 100) : '';
  };
  const q = read('q');
  if (params.mode === 'works' || chapters.some(({ id }) => id === params.era)) {
    const works = params.mode === 'works';
    const next = new URLSearchParams();
    const keys = works
      ? ['q', 'author', 'dynasty', 'genre', 'collection', 'field', 'page']
      : ['era', 'q', 'sort', 'view', 'collection', 'dynasty', 'page'];
    for (const key of keys) {
      const value = read(key);
      if (value) next.set(key, value);
    }
    redirect((works ? '/poems' : galleryPath) + '?' + next);
  }
  if (q) {
    const dynasty = read('dynasty');
    const alias = featuredAuthorFor(q);
    if (alias) redirect(poetBioHref(alias) ?? '/poets');
    const matches = await searchPoetryAuthors(q, dynasty, 1, 18).catch(() => null);
    const exact = matches?.authors.find(({ name }) => name === q);
    const biography = exact && poetBioHref(exact.name, dynasty);
    if (biography) redirect(biography);
    if (params.mode !== 'people') redirect('/poems?' + new URLSearchParams({ q }));
  }
  return (
    <GalleryEntrance
      chapters={chapters.map(({ id, name, desktop, phone }) => ({
        id,
        name,
        desktop,
        phone,
        href: galleryPath + '?era=' + id,
      }))}
    />
  );
}
