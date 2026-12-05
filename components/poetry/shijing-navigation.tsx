'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Menu, X } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ShijingBgmControl } from '@/components/poetry/shijing-bgm-control';
import styles from './shijing-navigation.module.css';

const entries = [
  ['/', '长卷'],
  ['/classrooms', '诗词课堂'],
  ['/reading', '诗词导读'],
  ['/feihualing', '飞花令'],
  ['/poets/chat', '诗人对话'],
  ['/plaza', '作品广场'],
  ['/poets', '诗人列传'],
  ['/map', '诗境舆图'],
  ['/mine', '我的书斋'],
] as const;

export function ShijingNavigation({ onNavigate }: { onNavigate: (href: string) => void }) {
  const path = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = path === openPath;
  const home = path === '/';
  const isScrollRoute =
    home ||
    /^\/(reading|feihualing|classrooms)(\/|$)/.test(path) ||
    /^\/poets\/chat(\/|$)/.test(path);

  if (!isScrollRoute) return null;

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
    setOpenPath(null);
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

  return (
    <header className={styles.header} data-home={home}>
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
          诗境
        </Link>
        <button
          className={styles.menu}
          type="button"
          aria-expanded={open}
          aria-controls="shijing-navigation"
          onClick={() => setOpenPath(open ? null : path)}
        >
          {open ? <X size={18} /> : <Menu size={18} />} 目录
        </button>
        <nav id="shijing-navigation" aria-label="诗境导航" className={styles.nav} data-open={open}>
          <div className={styles.links}>
            {entries.map(([href, label]) => {
              const active =
                href === '/poets'
                  ? path === '/poets' || (path.startsWith('/poets/') && !path.startsWith('/poets/chat'))
                  : path === href || (href !== '/' && path.startsWith(href + '/'));
              return (
                <Link
                  key={href}
                  href={href}
                  prefetch={false}
                  aria-current={active ? 'page' : undefined}
                  onClick={(event) => navigate(event, href)}
                >
                  {label}
                </Link>
              );
            })}
          </div>
          <div className={styles.tools}>
            <ShijingBgmControl compact showInitialHint={home} />
            <ShijingAuthMenu compact />
          </div>
        </nav>
      </div>
    </header>
  );
}
