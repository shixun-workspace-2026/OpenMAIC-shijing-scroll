import { ShijingLink as Link } from './shijing-link';
import { ArrowUpRight } from 'lucide-react';
import type { PublicationSummary } from '@/lib/poetry/publication-types';
import { publicMediaUrl, publicationDate } from '@/lib/poetry/publication-client';
import styles from './publication-styles.module.css';

export function PublicationCard({
  work,
  index = 0,
  returnQuery,
  onSelectAuthor,
}: {
  work: PublicationSummary;
  index?: number;
  returnQuery?: { q: string; author?: string; page: number };
  onSelectAuthor?: (authorName: string) => void;
}) {
  const params = new URLSearchParams();
  if (returnQuery?.q) params.set('q', returnQuery.q);
  if (returnQuery?.author) params.set('author', returnQuery.author);
  if (returnQuery && returnQuery.page > 1) params.set('page', String(returnQuery.page));
  const href =
    '/plaza/' + encodeURIComponent(work.id) + (params.size ? '?' + params.toString() : '');
  return (
    <article className={styles.card}>
      <Link
        href={href}
        className={styles.cover}
        data-tone={index % 3}
        aria-label={`观看 ${work.title}`}
      >
        {work.coverRef ? (
          <img
            src={publicMediaUrl(work.id, work.coverRef, work.revision, { thumb: true })}
            alt=""
            loading={index < 6 ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={index < 3 ? 'high' : undefined}
          />
        ) : null}
        <span className={styles.coverTag}>{work.sceneCount} 幕诗境</span>
      </Link>
      <div className={styles.cardBody}>
        <h2>
          <Link href={href}>
            {work.title}
            <ArrowUpRight size={18} />
          </Link>
        </h2>
        {work.description?.trim() && work.description.trim() !== '无' && <p>{work.description}</p>}
        <div className={styles.byline}>
          {onSelectAuthor ? (
            <button
              type="button"
              onClick={() => onSelectAuthor(work.authorName)}
              title={`查看 ${work.authorName} 的全部公开作品`}
              style={{
                background: 'none',
                border: 0,
                padding: 0,
                font: 'inherit',
                color: 'inherit',
                cursor: 'pointer',
              }}
            >
              {work.authorName}
            </button>
          ) : (
            <span>{work.authorName}</span>
          )}
          <time dateTime={work.publishedAt}>{publicationDate(work.publishedAt)}</time>
        </div>
      </div>
    </article>
  );
}
