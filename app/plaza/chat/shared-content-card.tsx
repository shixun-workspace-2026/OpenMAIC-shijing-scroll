'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, BookOpen, Compass, ScrollText, SquarePlay } from 'lucide-react';
import type { ChatShareCard } from '@/lib/poetry/chat-share';
import type { PublicPublication } from '@/lib/poetry/publication-types';
import { publicMediaUrl } from '@/lib/poetry/publication-client';
import { ShijingLink } from '@/components/poetry/shijing-link';
import styles from './content-sharing.module.css';

const kinds = {
  poem: { name: '原诗', action: '读原诗', Icon: BookOpen },
  map: { name: '舆图', action: '查看舆图', Icon: Compass },
  biography: { name: '小传', action: '阅读小传', Icon: ScrollText },
  work: { name: '作品', action: '观看作品', Icon: SquarePlay },
};

export function SharedContentCard({ card, preview = false }: { card: ChatShareCard; preview?: boolean }) {
  const meta = kinds[card.kind];
  const [work, setWork] = useState<{ href: string; data: PublicPublication | null; status: 'ready' | 'unavailable' | 'error' } | null>(null);
  const [retry, setRetry] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    if (card.kind !== 'work') return;
    const controller = new AbortController();
    void fetch('/api/poetry/plaza/' + card.href.split('/').at(-1), { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (response.status === 404 || response.status === 410) {
          if (!controller.signal.aborted) setWork({ href: card.href, data: null, status: 'unavailable' });
          return;
        }
        if (!response.ok) throw new Error('Work request failed');
        const data = await response.json() as PublicPublication;
        if (!controller.signal.aborted) setWork({ href: card.href, data, status: 'ready' });
      }).catch(() => { if (!controller.signal.aborted) setWork({ href: card.href, data: null, status: 'error' }); });
    return () => controller.abort();
  }, [card.href, card.kind, retry]);
  const current = work?.href === card.href ? work : null;
  const unavailable = card.kind === 'work' && current?.status === 'unavailable';
  const failed = card.kind === 'work' && current?.status === 'error';
  const cover = current?.data?.coverRef && !imageFailed
    ? publicMediaUrl(current.data.id, current.data.coverRef, current.data.revision, { thumb: true }) : '';
  const body = <>
    <span className={styles.cardType}><meta.Icon size={16} aria-hidden="true" />{meta.name}</span>
    {cover && <img className={styles.cover} src={cover} alt="" loading="lazy" onError={() => setImageFailed(true)} />}
    <strong>{current?.data?.title || card.title}</strong>
    {card.subtitle && <span className={styles.cardSubtitle}>{card.subtitle}</span>}
    {card.excerpt && <span className={styles.excerpt}>{card.excerpt}</span>}
    <span className={styles.cardAction}>{unavailable ? '作品已撤回或暂不可查看' : meta.action}
      {!unavailable && <ArrowUpRight size={15} aria-hidden="true" />}</span>
  </>;
  const content = preview || unavailable
    ? <span className={styles.card} aria-label={`${meta.name}卡片：${card.title}`}>{body}</span>
    : <ShijingLink className={styles.card} href={card.href} aria-label={`${meta.action}：${card.title}`}>{body}</ShijingLink>;
  return <span className={styles.message}>{content}{failed && <span className={styles.hint} role="status">
    封面暂时无法读取，仍可打开作品。 <button type="button" onClick={() => setRetry(value => value + 1)}>重试</button>
  </span>}</span>;
}
