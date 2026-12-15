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
        ) : null}
        <span className={styles.coverTag}>{work.sceneCount} 幕诗境</span>
      </Link>
      <div className={styles.cardBody}>
        <h2>
          <Link href={`/plaza/${encodeURIComponent(work.id)}`}>
            {work.title}
            <ArrowUpRight size={18} />
          </Link>
        </h2>
        {work.description?.trim() && work.description.trim() !== '无' && <p>{work.description}</p>}
        <div className={styles.byline}>
          <span>{work.authorName}</span>
          <time dateTime={work.publishedAt}>{publicationDate(work.publishedAt)}</time>
        </div>
      </div>
    </article>
  );
}
