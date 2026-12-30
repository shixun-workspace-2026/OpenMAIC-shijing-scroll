import type { Metadata } from 'next';
import { Suspense } from 'react';
import { loadInitialPlazaPage } from '@/lib/server/poetry-publications';
import '../../tokens.css';
import { Plaza } from './plaza';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '作品广场 · 诗境',
  description: '与学子们共赏古诗词声画、朗诵与课件。',
};

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default async function PlazaPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = (await searchParams) ?? {};
  const rawPage = Number(firstParam(sp.page));
  const initialQuery = {
    q: firstParam(sp.q).trim().slice(0, 100),
    author: firstParam(sp.author).trim().slice(0, 80),
    page: Number.isInteger(rawPage) && rawPage > 0 && rawPage <= 100000 ? rawPage : 1,
  };
  const initialData = await loadInitialPlazaPage(initialQuery);
  return (
    <Suspense fallback={<main role="status">正在展开作品广场…</main>}>
      <Plaza initialData={initialData} initialQuery={initialQuery} />
    </Suspense>
  );
}
