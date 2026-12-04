import type { Metadata } from 'next';
import { findPoem } from '@/lib/poetry/catalog';
import '../../tokens.css';
import { PoetryPicker } from './poetry-picker';

export const metadata: Metadata = { title: '选择诗词 · 诗境' };

export default async function PoemsPage({
  searchParams,
}: {
  searchParams: Promise<{ poem?: string | string[] }>;
}) {
  const poem = findPoem((await searchParams).poem);
  return <PoetryPicker key={poem?.id ?? 'library'} initialPoemId={poem?.id} />;
}
