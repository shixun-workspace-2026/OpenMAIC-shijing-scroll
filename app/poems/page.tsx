import type { Metadata } from 'next';
import '../../tokens.css';
import { PoetryPicker } from './poetry-picker';

export const metadata: Metadata = { title: '选择诗词 · 诗境' };

export default async function PoemsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    poemId?: string;
    missed?: string;
    collection?: string;
    page?: string;
    manual?: string;
  }>;
}) {
  const params = await searchParams;
  const value = (field: unknown) => (typeof field === 'string' ? field.slice(0, 100) : '');
  return (
    <PoetryPicker
      initialManual={params.manual === '1'}
      initialCollection={value(params.collection).slice(0, 40)}
      initialPage={Math.max(1, Math.min(10000, parseInt(value(params.page)) || 1))}
      initialQuery={value(params.q)}
      initialPoemId={value(params.poemId)}
      missedQuery={value(params.missed)}
    />
  );
}
