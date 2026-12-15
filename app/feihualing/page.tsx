import type { Metadata } from 'next';
import { Feihualing } from './game';

export const metadata: Metadata = { title: '飞花令 · 诗境' };

export default function Page() {
  return <Feihualing />;
}
