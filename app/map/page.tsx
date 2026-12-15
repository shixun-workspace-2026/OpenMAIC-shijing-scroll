import { ShijingState } from '@/components/poetry/shijing-state';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PoetryMapStudio } from './poetry-map-studio';

export const metadata: Metadata = {
  title: '诗境舆图 · 诗词中的地理',
  description:
    '输入任意一句古诗，在国风宣纸舆图上定位古今地名、山川水系与诗人行迹，赏览此地景色与地理深度解析。',
};

export default function PoetryMapPage() {
  return (
    <Suspense fallback={<ShijingState kind="loading" title="正在打开舆图…" fullPage />}>
      <PoetryMapStudio />
    </Suspense>
  );
}
