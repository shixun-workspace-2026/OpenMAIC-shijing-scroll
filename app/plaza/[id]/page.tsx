import type { Metadata } from 'next';
import '../../../tokens.css';
import { PublicationViewer } from '@/components/poetry/publication-viewer';
export const metadata: Metadata = { title: '诗境作品 · 共赏诗意' };
export default async function PublicWorkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PublicationViewer key={id} id={id} />;
}
