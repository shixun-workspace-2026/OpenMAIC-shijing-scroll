import type { Metadata } from 'next';
import '../../tokens.css';
import { PersonalStudy } from './personal-study';

export const metadata: Metadata = { title: '我的书斋 · 诗境' };

export default async function MinePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  return <PersonalStudy initialTab={tab === 'notes' || tab === 'shelf' ? tab : 'works'} />;
}
