'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './admin-navigation.module.css';

const links = [
  { href: '/admin/users', label: '用户管理' },
  { href: '/admin/poetry', label: '诗词管理' },
  { href: '/admin/publications', label: '公开作品管理' },
  { href: '/admin/social', label: '聊天管理' },
  { href: '/admin/geography', label: '舆图配图管理' },
  { href: '/admin/ai-logs', label: 'AI 对话日志' },
  { href: '/admin/observability', label: '系统监控' },
] as const;

export function AdminNavigation() {
  const pathname = usePathname();

  return (
    <nav className={styles.navigation} aria-label="管理后台导航">
      {links.map(({ href, label }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            className={styles.link}
            data-active={active}
            aria-current={active ? 'page' : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
