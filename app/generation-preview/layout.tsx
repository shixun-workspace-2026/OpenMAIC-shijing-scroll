import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../../tokens.css';

export const metadata: Metadata = { title: '课程制作 · 诗境' };

export default function GenerationPreviewLayout({ children }: { children: ReactNode }) {
  return children;
}
