'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BookOpen, Menu, X } from 'lucide-react';
import { useCallback, useEffect, useRef, type MouseEvent } from 'react';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ShijingBgmControl } from '@/components/poetry/shijing-bgm-control';
import { ShijingGuideTrigger } from '@/components/poetry/shijing-usage-guide';
import { prefetchPersonalStudy } from '@/lib/poetry/study-cache';
import { guideSectionForPath } from '@/lib/poetry/usage-guide';
import { POETS_ENTRANCE_REPLAY_EVENT } from '@/lib/poetry/gallery-events';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import styles from './shijing-navigation.module.css';

const entries = [
  ['/', '长卷'],
  ['/classrooms', '诗词课堂'],
  ['/feihualing', '飞花令'],
  ['/poets/chat', '诗人对话'],
  ['/plaza', '作品广场'],
  ['/poets', '诗人列传'],
  ['/map', '诗境舆图'],
  ['/mine', '我的书斋'],
] as const;

export function ShijingNavigation({ onNavigate }: { onNavigate: (href: string) => void }) {
  const path = usePathname();
  const router = useRouter();
  const directory = useRef<HTMLDetailsElement>(null);
  const prefetched = useRef<Set<string>>(new Set());
  const warmedOwner = useRef('');
  const authLoaded = useShijingAuth((state) => state.loaded);
  const authOwnerId = useShijingAuth((state) => state.ownerId);
  const authVersion = useShijingAuth((state) => state.authVersion);
  const ownerKey = authLoaded && authOwnerId ? `${authVersion}:${authOwnerId}` : '';
  const home = path === '/';
  const classroom = /^\/classroom\/[^/]+/.test(path);
  const activeSection = /^\/(poems|classroom|generation-preview)(\/|$)/.test(path)
    ? '/classrooms'
    : /^\/(privacy|terms)(\/|$)/.test(path)
      ? path.split('/').slice(0, 2).join('/')
      : entries
          .filter(([href]) => path === href || (href !== '/' && path.startsWith(href + '/')))
          .sort(([a], [b]) => b.length - a.length)[0]?.[0];

  const warmMineForOwner = useCallback((key: string) => {
    if (!key) return;
    void prefetchPersonalStudy(key, () => {
      const state = useShijingAuth.getState();
      return `${state.authVersion}:${state.ownerId}` === key;
    });
  }, []);

  const prefetchRoute = useCallback(
    (href: string) => {
      if (href === '/mine' && ownerKey) {
        warmMineForOwner(ownerKey);
      }
      if (href === '/classrooms' && !prefetched.current.has('/poems')) {
        prefetched.current.add('/poems');
        router.prefetch('/poems');
      }
      if (href === path || prefetched.current.has(href)) return;
      prefetched.current.add(href);
      router.prefetch(href);
    },
    [ownerKey, path, router, warmMineForOwner],
  );

  // Once auth settles on any Shijing page, silently pre-warm `/poems`, `/mine`,
  // and the active user's study list during browser idle time so opening them
  // renders immediately without a loading flash.
  useEffect(() => {
    if (!ownerKey || warmedOwner.current === ownerKey) return;
    let cancelled = false;
    const runWarmup = () => {
      if (cancelled) return;
      warmedOwner.current = ownerKey;
      prefetchRoute('/poems');
      prefetchRoute('/mine');
      if (path !== '/mine') {
        warmMineForOwner(ownerKey);
      }
    };
    const idleWindow =
      typeof window !== 'undefined'
        ? (window as Window & {
            requestIdleCallback?: (
              callback: IdleRequestCallback,
              options?: IdleRequestOptions,
            ) => number;
            cancelIdleCallback?: (handle: number) => void;
          })
        : null;
    if (idleWindow && typeof idleWindow.requestIdleCallback === 'function') {
      const handle = idleWindow.requestIdleCallback(runWarmup, { timeout: 2000 });
      return () => {
        cancelled = true;
        idleWindow.cancelIdleCallback?.(handle);
      };
    }
    const timer = globalThis.setTimeout(runWarmup, 900);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [ownerKey, path, prefetchRoute, warmMineForOwner]);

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
      if (href === '/poets') window.dispatchEvent(new Event(POETS_ENTRANCE_REPLAY_EVENT));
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
          key={href}
          href={href}
          prefetch={true}
          aria-current={href === activeSection ? 'page' : undefined}
          onMouseEnter={() => prefetchRoute(href)}
          onFocus={() => prefetchRoute(href)}
          onClick={(event) => navigate(event, href)}
        >
          {label}
        </Link>
      ))}
    </nav>
  );

  return (
    <header className={styles.header} data-home={home} data-classroom={classroom}>
      <div className={styles.bar}>
        <Link
          href="/"
          className={styles.brand}
          onMouseEnter={() => prefetchRoute('/')}
          onFocus={() => prefetchRoute('/')}
          onClick={(event) => navigate(event, '/')}
          aria-label="诗境首页"
        >
          <span className={styles.brandMark} aria-hidden="true">
            <BookOpen size={17} />
          </span>
          诗境
        </Link>
        {navigation(styles.desktopNav)}
        <details ref={directory} className={styles.directory} key={path} suppressHydrationWarning>
          <summary className={styles.menu}>
            <Menu size={18} className={styles.menuIcon} aria-hidden="true" />
            <X size={18} className={styles.closeIcon} aria-hidden="true" />
            目录
          </summary>
          {navigation(styles.mobileNav)}
          <ShijingGuideTrigger
            section={guideSectionForPath(path)}
            className={styles.helpInMenu}
            showLabel
          />
        </details>
        <div className={styles.tools}>
          <ShijingBgmControl compact showInitialHint={home} />
          <div className={styles.desktopHelp}>
            <ShijingGuideTrigger section={guideSectionForPath(path)} />
          </div>
          <ShijingAuthMenu compact />
        </div>
      </div>
    </header>
  );
}
