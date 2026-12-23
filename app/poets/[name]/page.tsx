import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { readPoetryAuthorDetail } from '@/lib/server/poetry-authors';
import { readStoredPoetItinerary } from '@/lib/server/poetry-itinerary-cache';
import { PoetBiography } from './poet-biography';
import styles from '../poets.module.css';

export const dynamic = 'force-dynamic';

function decodeAuthorParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ name: string }>;
}): Promise<Metadata> {
  const { name } = await params;
  const decoded = decodeAuthorParam(name);
  return {
    title: `${decoded} · 诗人列传 · 诗境`,
    description: `阅读「${decoded}」的古籍小传与馆藏收录诗作，一键生成古诗词声画课堂。`,
  };
}

export default async function PoetDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ name: string }>;
  searchParams: Promise<{ dynasty?: string; q?: string; page?: string; catalog?: string }>;
}) {
  const [{ name }, query] = await Promise.all([params, searchParams]);
  const decodedName = decodeAuthorParam(name);
  const dynasty = query.dynasty ?? '';
  const q = query.q ?? '';
  const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
  const back =
    typeof query.catalog === 'string' && query.catalog.startsWith('/poets/gallery?')
      ? query.catalog.replace('/poets/gallery?', '/poets?')
      : typeof query.catalog === 'string' && query.catalog.startsWith('/poets?')
        ? query.catalog
        : '/poets';

  const detail = await readPoetryAuthorDetail(decodedName, {
    dynasty,
    query: q,
    page,
    pageSize: 12,
  });

  if (!detail) {
    return (
      <main className={`${styles.page} shijingTokens`} lang="zh-CN">
        <div className={styles.container} style={{ paddingTop: 64 }}>
          <div className={styles.stateBox}>
            <h1 className={styles.title} style={{ fontSize: 26 }}>
              未找到诗人「{decodedName}」
            </h1>
            <p className={styles.subtitle}>
              馆藏传记与诗库中暂未检索到该作者，可以回诗人列传搜一搜其他名家。
            </p>
            <Link href={back} className={styles.actionPrimary} style={{ marginTop: 8 }}>
              <ArrowLeft size={15} />
              返回诗人列传
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const itinerary = await readStoredPoetItinerary(detail.author.name, detail.author.dynasty);
  return (
    <PoetBiography
      key={detail.author.id}
      initialData={detail}
      initialItinerary={itinerary}
      back={back}
    />
  );
}
