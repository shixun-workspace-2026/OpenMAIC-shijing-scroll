import type { Metadata } from 'next';
import '../../tokens.css';
import { PersonalStudy } from './personal-study';

export const metadata: Metadata = {
  title: '我的书斋 · 诗境',
  description: '藏诗、录札记、续前作，回案头便能接着读。',
};

export default async function MinePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialTab = tab === 'works' || tab === 'notes' || tab === 'shelf' ? tab : 'shelf';
  return <PersonalStudy initialTab={initialTab} />;
}
