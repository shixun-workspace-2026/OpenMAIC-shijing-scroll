'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Menu, X } from 'lucide-react';
import { useEffect, useRef, type MouseEvent } from 'react';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ShijingBgmControl } from '@/components/poetry/shijing-bgm-control';
import styles from './shijing-navigation.module.css';

const entries = [
  ['/', '寻诗'],
  ['/poems', '选诗'],
  ['/poets', '诗人列传'],
  ['/classrooms', '诗词课堂'],
  ['/poets/chat', '诗人对话'],
  ['/feihualing', '飞花令'],
  ['/map', '诗境舆图'],
  ['/plaza', '作品广场'],
  ['/mine', '我的书斋'],
] as const;
export function ShijingNavigation({ onNavigate }: { onNavigate: (href: string) => void }) {
  const path = usePathname();
  const directory = useRef<HTMLDetailsElement>(null);
  const home = path === '/';
  const classroom = /^\/classroom\/[^/]+/.test(path);
  const header = useRef<HTMLElement>(null);
  const activeSection = /^\/(classroom|generation-preview)(\/|$)/.test(path)
    ? '/classrooms'
    : entries.filter(([href]) => path === href || (href !== '/' && path.startsWith(href + '/')))
        .sort(([a], [b]) => b.length - a.length)[0]?.[0];

  useEffect(() => {
    function dismiss(event: Event) {
      if (directory.current?.open && !header.current?.contains(event.target as Node))
        directory.current.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && directory.current?.open) {
        directory.current.open = false;
        directory.current.querySelector('summary')?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  if (!activeSection) return null;

  function navigate(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    if (directory.current) directory.current.open = false;
    if (path === href) {
      if (home) window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (home) {
      try {
        sessionStorage.setItem('shijing:home-scroll-y', String(window.scrollY));
      } catch {
        /* optional */
      }
    }
    onNavigate(href);
  }

  const navigation = (className: string) => (
    <nav aria-label="诗境导航" className={`${styles.links} ${className}`}>
      {entries.map(([href, label]) => (
        <Link
          key={href} data-start={href === '/poets/chat' || href === '/plaza' ? '' : undefined}
          href={href}
          prefetch={false}
          aria-current={href === activeSection ? 'page' : undefined}
          onClick={(event) => navigate(event, href)}
        >
          {label}
        </Link>
      ))}
    </nav>
  );

  return (
    <header ref={header} className={styles.header} data-home={home} data-classroom={classroom}>
      <button type="button" className={styles.skip} onClick={() => {
        const content = document.querySelector<HTMLElement>('main, [role="main"]');
        if (!content) return;
        if (!content.hasAttribute('tabindex')) content.tabIndex = -1;
        content.focus({ preventScroll: true });
        content.scrollIntoView({ block: 'start' });
        window.scrollBy(0, -(header.current?.offsetHeight ?? 0));
      }}>跳至正文</button>
      <div className={styles.bar}>
        <Link
          href="/"
          className={styles.brand}
          onClick={(event) => navigate(event, '/')}
          aria-label="诗境首页"
        >
          <span className={styles.brandMark} aria-hidden="true">
            <BookOpen size={17} />
          </span>
          诗境{!home && <span className={styles.context}>{entries.find(([href]) => href === activeSection)?.[1]}</span>}
        </Link>
        {navigation(styles.desktopNav)}
        <details ref={directory} className={styles.directory} key={path} suppressHydrationWarning>
          <summary className={styles.menu}>
            <Menu size={18} className={styles.menuIcon} aria-hidden="true" />
            <X size={18} className={styles.closeIcon} aria-hidden="true" />
            目录
          </summary>
          {navigation(styles.mobileNav)}
        </details>
        <div className={styles.music}>
          <ShijingBgmControl compact showInitialHint={home} />
        </div>
        <div className={styles.tools}>
          <ShijingAuthMenu compact />
        </div>
      </div>
    </header>
  );
}

