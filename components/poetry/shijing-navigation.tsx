'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Menu, MessagesSquare, X } from 'lucide-react';
import { useEffect, useRef, type MouseEvent } from 'react';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ShijingBgmControl } from '@/components/poetry/shijing-bgm-control';
import styles from './shijing-navigation.module.css';

// Keep the order identical on wide and narrow screens. Conversations stay
// within reach even when the rest of the directory is collapsed.
const groups = [
  {
    name: '品读',
    links: [['/', '寻诗'], ['/poems', '选诗'], ['/reading', '诗词导读'], ['/poets', '诗人列传']],
  },
  {
    name: '游学',
    links: [['/classrooms', '诗词课堂'], ['/feihualing', '飞花令'], ['/map', '诗境舆图']],
  },
  {
    name: '雅集',
    links: [['/poets/chat', '诗人对话'], ['/plaza', '作品广场'], ['/mine', '我的书斋']],
  },
] as const;
const chat = ['/plaza/chat', '会话'] as const;
const entries: readonly (readonly [string, string])[] = [
  ...groups[0].links,
  ...groups[1].links,
  ...groups[2].links,
  chat,
];

export function ShijingNavigation({ onNavigate }: { onNavigate: (href: string) => void }) {
  const path = usePathname();
  const directory = useRef<HTMLDetailsElement>(null);
  const home = path === '/';
  const classroom = /^\/classroom\/[^/]+/.test(path);
  const header = useRef<HTMLElement>(null);
  const active = /^\/(classroom|generation-preview)(\/|$)/.test(path)
    ? entries.find(([href]) => href === '/classrooms')
    : /^\/privacy(\/|$)/.test(path)
      ? (['/privacy', '隐私与保护'] as const)
      : /^\/terms(\/|$)/.test(path)
        ? (['/terms', '用户协议'] as const)
        : entries
            .filter(([href]) => path === href || (href !== '/' && path.startsWith(href + '/')))
            .sort(([a], [b]) => b.length - a.length)[0];

  useEffect(() => {
    function dismiss(event: Event) {
      const target = directory.current;
      if (target?.open && !target.contains(event.target as Node)) target.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented && directory.current?.open) {
        directory.current.open = false;
        directory.current.querySelector('summary')?.focus({ preventScroll: true });
      }
    }
    const desktop = window.matchMedia('(min-width: 1121px)');
    function closeWide() {
      if (desktop.matches && directory.current) directory.current.open = false;
    }
    desktop.addEventListener('change', closeWide);
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      desktop.removeEventListener('change', closeWide);
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  if (!active) return null;

  function navigate(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) return;
    event.preventDefault();
    if (directory.current?.open) {
      directory.current.open = false;
      directory.current.querySelector('summary')?.focus({ preventScroll: true });
    }
    if (path === href) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (home) {
      try {
        sessionStorage.setItem('shijing:home-scroll-y', String(window.scrollY));
      } catch {
        /* storage is optional */
      }
    }
    onNavigate(href);
  }

  const navigation = (className: string) => (
    <nav aria-label="诗境导航" className={`${styles.links} ${className}`}>
      {groups.map(({ name, links }) => (
        <div className={styles.group} key={name}>
          <span className={styles.legend}>{name}</span>
          {links.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              prefetch={false}
              aria-current={href === active[0] ? 'page' : undefined}
              onClick={(event) => navigate(event, href)}
            >
              {label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <header ref={header} className={styles.header} data-home={home} data-classroom={classroom} lang="zh-CN">
      <button type="button" className={styles.skip} onClick={() => {
        const content = document.querySelector<HTMLElement>('main, [role="main"]');
        if (!content) return;
        if (!content.hasAttribute('tabindex')) content.tabIndex = -1;
        content.focus({ preventScroll: true });
        content.scrollIntoView({ block: 'start' });
        window.scrollBy(0, -(header.current?.offsetHeight ?? 0));
      }}>跳至正文</button>
      <div className={styles.bar}>
        <Link href="/" className={styles.brand} onClick={(event) => navigate(event, '/')} aria-label="诗境首页">
          <span className={styles.brandMark} aria-hidden="true"><BookOpen size={19} strokeWidth={1.6} /></span>
          诗境
          {!home && <span className={styles.context}>{active[1]}</span>}
        </Link>
        {navigation(styles.desktopNav)}
        <details ref={directory} className={styles.directory} key={path} suppressHydrationWarning>
          <summary className={styles.menu}>
            <Menu size={18} className={styles.menuIcon} aria-hidden="true" />
            <X size={18} className={styles.closeIcon} aria-hidden="true" />
            目录
          </summary>
          <div className={styles.sheet}>
            {navigation(styles.mobileNav)}
            <div className={styles.listening}>
              <span className={styles.listeningLabel}>书斋雅乐</span>
              <ShijingBgmControl compact popDirection="up" />
            </div>
          </div>
        </details>
        <Link
          href={chat[0]}
          prefetch={false}
          className={styles.messages}
          aria-current={active[0] === chat[0] ? 'page' : undefined}
          aria-label="会话"
          title="广场群聊、好友与私信"
          onClick={(event) => navigate(event, chat[0])}
        >
          <MessagesSquare size={17} strokeWidth={1.75} aria-hidden="true" />
          <span>{chat[1]}</span>
        </Link>
        <div className={styles.music}>
          <ShijingBgmControl compact showInitialHint={home} />
        </div>
        <div className={styles.tools}>
          <ShijingAuthMenu compact onRoute={navigate} />
        </div>
      </div>
    </header>
  );
}
