import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getScrollPoet } from '@/lib/poetry/scroll-poets';
import { PoetChat } from './poet-chat';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const poet = getScrollPoet((await params).slug);
  return { title: poet ? `与${poet.name}对谈 · 诗境` : '诗境' };
}

export default async function PoetPage({ params }: Props) {
  const poet = getScrollPoet((await params).slug);
  if (!poet) notFound();
  return <PoetChat poet={poet} />;
}
