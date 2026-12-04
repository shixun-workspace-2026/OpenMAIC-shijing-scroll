'use client';

import type { MouseEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel';
import { poems } from '@/lib/poetry/catalog';
import type { StageListItem } from '@/lib/utils/stage-storage';
import styles from './scroll-discover.module.css';

interface ScrollDiscoverProps {
  readonly onNavigate: (href: string, verse?: string) => void;
  readonly authMode: 'guest' | 'user';
  readonly recent: readonly StageListItem[];
  readonly authUserName?: string;
}

const functions = [
  {
    title: '诗词导读',
    description: '读原文、听名句，逐句读懂诗里的景物。',
    href: '/reading',
    image: '/poetry/scroll/panel-01.webp',
    position: '42% 45%',
  },
  {
    title: '飞花令',
    description: '选一个令字，和诗境轮流接五轮。',
    href: '/feihualing',
    image: '/poetry/scroll/panel-03.webp',
    position: '91% 49%',
  },
  {
    title: '诗人对话',
    description: '选一位诗人聊聊，回看你们的对话。',
    href: '/poets/chat',
    image: '/poetry/scroll/panel-04.webp',
    position: '21% 45%',
  },
  {
    title: '诗歌课堂',
    description: '观看意境样片，或从诗库选篇生成课堂。',
    href: '/classrooms',
    image: '/poetry/fengqiao-night.webp',
    position: '48% 58%',
  },
] as const;
const shelfArt = {
  'fengqiao-yebo': {
    image: '/poetry/fengqiao-night.webp',
    position: '52% 49%',
  },
  'jingye-si': {
    image: '/poetry/scroll/poets/li-bai.webp',
    position: '50% 37%',
  },
  'changhen-ge': {
    image: '/poetry/scroll/panel-04.webp',
    position: '45% 19%',
  },
};

export function ScrollDiscover({
  onNavigate,
  authMode,
  recent,
  authUserName,
}: ScrollDiscoverProps) {
  const workTitle = authMode === 'user' ? '我的作品' : '游客课堂';

  function openPage(event: MouseEvent<HTMLAnchorElement>, href: string, verse?: string) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    onNavigate(href, verse);
  }

  return (
    <div className={styles.contents}>
      <section id="discover" className={styles.discover} aria-labelledby="discover-title">
        <div className={styles.heading}>
          <h2 id="discover-title">循卷读诗</h2>
          <p>挑一篇入画，听讲解，也可以随时停下来问一句。</p>
        </div>
        <div className={styles.functions}>
          {functions.map((entry) => {
            return (
              <a
                className={styles.functionLink}
                key={entry.href}
                href={entry.href}
                onClick={(event) => openPage(event, entry.href)}
              >
                <span className={styles.functionImage}>
                  <img
                    src={entry.image}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    style={{ objectPosition: entry.position }}
                  />
                </span>
                <span className={styles.functionText}>
                  <strong>{entry.title}</strong>
                  <span>{entry.description}</span>
                </span>
                <ArrowRight className={styles.functionArrow} aria-hidden="true" />
              </a>
            );
          })}
        </div>
      </section>

      <section id="poems" className={styles.shelf} aria-labelledby="poem-shelf-title">
        <div className={styles.heading}>
          <h2 id="poem-shelf-title">诗词选篇</h2>
          <a
            className={styles.textLink}
            href="/poems"
            onClick={(event) => openPage(event, '/poems')}
          >
            进入书库 <ArrowRight size={18} aria-hidden="true" />
          </a>
        </div>
        <Carousel
          opts={{
            align: 'start',
            slidesToScroll: 1,
            breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } },
          }}
          aria-label="精选诗词"
        >
          <CarouselContent>
            {poems.map((poem) => {
              const href = `/poems?poem=${poem.id}`;
              const verse = poem.verses.slice(0, 2).join('');
              const art = shelfArt[poem.id];
              return (
                <CarouselItem className={styles.slide} key={poem.id}>
                  <a
                    className={styles.poemCard}
                    href={href}
                    onClick={(event) => openPage(event, href, verse)}
                  >
                    <div className={styles.poemImage}>
                      <img
                        src={art.image}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        style={{ objectPosition: art.position }}
                      />
                    </div>
                    <div className={styles.poemText}>
                      <span className={styles.byline}>唐 · {poem.author}</span>
                      <h3>
                        {poem.title}
                        {'excerpt' in poem ? '（节选）' : ''}
                      </h3>
                      <p>{verse}</p>
                      <ArrowRight className={styles.poemArrow} size={19} aria-hidden="true" />
                    </div>
                  </a>
                </CarouselItem>
              );
            })}
          </CarouselContent>
          <div className={styles.carouselControls}>
            <CarouselPrevious aria-label="上一组诗词" />
            <CarouselNext aria-label="下一组诗词" />
          </div>
        </Carousel>

        <section id="recent" className={styles.recent} aria-labelledby="recent-title">
          <div className={styles.recentHeading}>
            <h2 id="recent-title">
              {authMode === 'user' && authUserName ? `${authUserName} 的作品` : workTitle}
            </h2>
            <ShijingAuthMenu compact />
          </div>
          {recent.length ? (
            <ul className={styles.recentList}>
              {recent.map((stage) => {
                const href = `/classroom/${encodeURIComponent(stage.id)}`;
                return (
                  <li key={stage.id}>
                    <a href={href} onClick={(event) => openPage(event, href)}>
                      <span>{stage.name}</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.empty}>
              {authMode === 'user'
                ? '你的课堂作品会出现在这里。'
                : '从书库选一首诗创建课堂，之后可以从这里继续。'}
            </p>
          )}
        </section>
      </section>
    </div>
  );
}
