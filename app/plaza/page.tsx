import type { Metadata } from 'next';
import { Suspense } from 'react';
import '../../tokens.css';
import { Plaza } from './plaza';
export const metadata: Metadata = {
  title: '作品广场 · 诗境',
  description: '与学子们共赏古诗词声画、朗诵与课件。',
};
export default function PlazaPage() {
  return (
    <Suspense fallback={<main role="status">正在展开作品广场…</main>}>
      <Plaza />
    </Suspense>
  );
}
