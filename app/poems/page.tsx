import type { Metadata } from 'next';
import '../../tokens.css';
import { PoetryPicker } from './poetry-picker';

export const metadata: Metadata = { title: '选择诗词 · 诗境' };

export default async function PoemsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; poemId?: string }>;
}) {
  const params = await searchParams;
  return <PoetryPicker initialQuery={params.q ?? ''} initialPoemId={params.poemId ?? ''} />;
}
