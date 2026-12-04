import type { Metadata } from 'next';
import { searchPoetryAuthors } from '@/lib/server/poetry-authors';
import { PoetsDirectory } from './poets-directory';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '诗人列传 · 诗境',
  description: '浏览历代唐宋元清诗人词客小传，点诗见人、以人寻诗，一键生成古诗词声画课堂。',
};

export default async function PoetsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; dynasty?: string; page?: string }>;
}) {
  const params = await searchParams;
  const q = params.q ?? '';
  const dynasty = params.dynasty ?? '';
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const initialData = await searchPoetryAuthors(q, dynasty, page, 18);

  return (
    <PoetsDirectory initialData={initialData} initialQuery={q} initialDynasty={dynasty} />
  );
}
