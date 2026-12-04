'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import styles from './shijing-navigation.module.css';

const entries = [
  ['/', '长卷'],
  ['/reading', '诗词导读'],
  ['/feihualing', '飞花令'],
  ['/poets', '诗人对话'],
  ['/classrooms', '诗歌课堂'],
] as const;

export function ShijingNavigation({ onNavigate }: { onNavigate: (href: string) => void }) {
  const path = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = path === openPath;
  const home = path === '/';
  if (!home && !/^\/(reading|feihualing|poets|classrooms|poems)(\/|$)/.test(path)) return null;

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
    if (href === '/#recent' && home) {
      setOpenPath(null);
      return;
    }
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
          诗境
          <span aria-hidden="true" />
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
          {entries.map(([href, label]) => {
            const active = path === href || (href !== '/' && path.startsWith(href + '/'));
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
          <Link
            href="/#recent"
            prefetch={false}
            className={styles.recent}
            onClick={(event) => navigate(event, '/#recent')}
          >
            我的作品
          </Link>
        </nav>
      </div>
    </header>
  );
}
