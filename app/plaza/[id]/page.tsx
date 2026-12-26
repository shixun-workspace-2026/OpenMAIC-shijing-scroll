import type { Metadata } from 'next';
import '../../../tokens.css';
import { PublicationViewer } from '@/components/poetry/publication-viewer';
export const metadata: Metadata = { title: '诗境作品 · 共赏诗意' };
export default async function PublicWorkPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    q?: string | string[];
    author?: string | string[];
    page?: string | string[];
  }>;
}) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const ret = new URLSearchParams();
  if (typeof search.q === 'string' && search.q.trim()) ret.set('q', search.q.trim().slice(0, 100));
  if (typeof search.author === 'string' && search.author.trim())
    ret.set('author', search.author.trim().slice(0, 80));
  if (typeof search.page === 'string' && /^[1-9]\d{0,4}$/.test(search.page))
    ret.set('page', search.page);
  const back = '/plaza' + (ret.size ? '?' + ret.toString() : '');
  return <PublicationViewer key={id} id={id} back={back} />;
}
