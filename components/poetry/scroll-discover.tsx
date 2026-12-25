'use client';

/**
 * 首页“诗境导览”区块。
 *
 * features 是完整功能入口，shortcuts 是次级入口；两者都拦截普通左键链接，
 * 交给父组件执行翻页导航和滚动位置保存。
 */
import type { MouseEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import styles from './scroll-discover.module.css';

const features = [
  {
    title: '诗词导读',
    description: '读原文与注释，听名句。',
    href: '/reading',
    image: '/poetry/scroll/ink/panel-04.webp',
    position: '50% 9%',
    preview: (
      <span className={styles.readingPreview}>
        <strong>落霞与孤鹜齐飞</strong>
        <span>孤鹜 · 一只野鸭</span>
      </span>
    ),
  },
  {
    title: '飞花令',
    description: '自选令字，和诗境轮流接诗。',
    href: '/feihualing',
    image: '/poetry/scroll/ink/panel-05.webp',
    position: '50% 64%',
    preview: (
      <span className={styles.gamePreview}>
        <span className={styles.gameCharacter}>月</span>
        <span className={styles.gameVerses}>
          <span>
            床前明<mark>月</mark>光
          </span>
          <span>
            海上生明<mark>月</mark>
          </span>
        </span>
      </span>
    ),
  },
  {
    title: '诗人对话',
    description: '与十位诗人聊诗句和生平。',
    href: '/poets/chat',
    image: '/poetry/scroll/ink/panel-01.webp',
    position: '50% 73%',
    preview: (
      <span className={styles.chatPreview}>
        <span>问李白</span>
        <strong>先生，瀑布为何像银河？</strong>
      </span>
    ),
  },
  {
    title: '诗词课堂',
    description: '看意境样片，用一首诗生成课堂。',
    href: '/classrooms',
    image: '/poetry/scroll/ink/panel-05.webp',
    position: '50% 30%',
    preview: <span className={styles.filmPreview}>枫桥夜泊 · 意境样片</span>,
  },
] as const;

const shortcuts = [
  {
    title: '作品广场',
    href: '/plaza',
    image: '/poetry/classical-gallery/qianli.webp',
    position: 'center 42%',
  },
  {
    title: '诗人列传',
    href: '/poets',
    image: '/poetry/poet-gallery/chapter.webp',
    position: 'center 46%',
  },
  {
    title: '诗境舆图',
    href: '/map',
    image: '/poetry/classical-gallery/fuchun.webp',
    position: 'center 54%',
  },
  {
    title: '我的书斋',
    href: '/mine',
    image: '/poetry/feihualing/pine-pavilion.webp',
    position: '76% 42%',
  },
] as const;

export function ScrollDiscover({ onNavigate }: { readonly onNavigate: (href: string) => void }) {
  function openPage(event: MouseEvent<HTMLAnchorElement>, href: string) {
    // 保留浏览器对新窗口、修饰键和非左键的原生链接行为，
    // 普通点击才使用站内翻页动画。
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
    onNavigate(href);
  }

  return (
    <section id="discover" className={styles.discover} aria-labelledby="discover-title">
      <div className={styles.heading}>
        <h2 id="discover-title">诗境导览</h2>
      </div>
      <div className={styles.features}>
        {features.map((entry) => (
          <a
            className={styles.featureCard}
            key={entry.href}
            href={entry.href}
            onClick={(event) => openPage(event, entry.href)}
          >
            <span className={styles.featureArt} aria-hidden="true">
              <img
                src={entry.image}
                alt=""
                loading="lazy"
                decoding="async"
                style={{ objectPosition: entry.position }}
              />
              {entry.preview}
            </span>
            <span className={styles.featureText}>
              <strong>{entry.title}</strong>
              <span>{entry.description}</span>
            </span>
            <span className={styles.featureArrow} aria-hidden="true">
              <ArrowRight size={19} />
            </span>
          </a>
        ))}
      </div>
      <nav aria-label="诗境其他入口" className={styles.shortcuts}>
        {shortcuts.map((entry) => (
          <a
            className={styles.shortcut}
            key={entry.href}
            href={entry.href}
            onClick={(event) => openPage(event, entry.href)}
          >
            <span className={styles.shortcutArt}>
              <img
                src={entry.image}
                alt=""
                loading="lazy"
                decoding="async"
                style={{ objectPosition: entry.position }}
              />
            </span>
            <span className={styles.shortcutLabel}>
              {entry.title} <ArrowRight aria-hidden="true" size={15} />
            </span>
          </a>
        ))}
      </nav>
    </section>
  );
}

