import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import type { PublicationSummary } from '@/lib/poetry/publication-types';
import { publicMediaUrl, publicationDate } from '@/lib/poetry/publication-client';
import styles from './publication-styles.module.css';

export function PublicationCard({ work, index = 0 }: { work: PublicationSummary; index?: number }) {
  return (
    <article className={styles.card}>
      <Link
        href={`/plaza/${encodeURIComponent(work.id)}`}
        className={styles.cover}
        data-tone={index % 3}
        aria-label={`观看 ${work.title}`}
      >
        {work.coverRef ? (
          <img src={publicMediaUrl(work.id, work.coverRef, work.revision)} alt="" loading="lazy" />
        ) : (
          <>
            <span className={styles.coverLabel}>诗境 · 公开作品</span>
            <span className={styles.coverTitle}>{work.title}</span>
            <span className={styles.seal}>赏</span>
          </>
        )}
        <span className={styles.coverTag}>{work.sceneCount} 幕诗境</span>
      </Link>
      <div className={styles.cardBody}>
        <h2>
          <Link href={`/plaza/${encodeURIComponent(work.id)}`}>
            {work.title}
            <ArrowUpRight size={18} />
          </Link>
        </h2>
        <p>{work.description || '把诗中的风景，留在眼前。'}</p>
        <div className={styles.byline}>
          <span>{work.authorName}</span>
          <time dateTime={work.publishedAt}>{publicationDate(work.publishedAt)}</time>
        </div>
      </div>
    </article>
  );
}
