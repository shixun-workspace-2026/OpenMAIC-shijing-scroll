'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const FOOTER_HIDDEN_PATTERNS = [
  /^\/map(\/|$)/,
  /^\/classroom(\/|$)/,
  /^\/generation-preview(\/|$)/,
  /^\/plaza\/chat(\/|$)/,
  /^\/admin(\/|$)/,
  /^\/eval(\/|$)/,
  /^\/paper-window(\/|$)/,
];

export function ShijingFooter() {
  const pathname = usePathname() || '/';
  if (FOOTER_HIDDEN_PATTERNS.some((re) => re.test(pathname))) return null;

  return (
    <footer
      lang="zh-CN"
      style={{
        borderTop: '1px solid rgba(116, 94, 68, 0.18)',
        background: '#f3ede0',
        color: '#5c635b',
        fontFamily: 'var(--shijing-sans, "Noto Sans SC", sans-serif)',
        fontSize: '0.8rem',
        padding: '1.15rem clamp(1rem, 4vw, 3rem)',
      }}
    >
      <div
        style={{
          maxWidth: '1160px',
          marginInline: 'auto',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.6rem 1.5rem',
        }}
      >
        <p style={{ margin: 0, letterSpacing: '0.03em' }}>
          <strong style={{ fontFamily: 'var(--shijing-serif, serif)', color: '#252e29', fontWeight: 600 }}>
            诗境
          </strong>
          {' · '}古典诗词沉浸学习空间 · AI 导读与对话内容仅供参考
        </p>
        <nav aria-label="合规与帮助" style={{ display: 'flex', alignItems: 'center', gap: '1.1rem', flexWrap: 'wrap' }}>
          <Link href="/privacy" style={{ color: '#5c635b', textDecoration: 'none' }}>
            隐私与未成年人保护
          </Link>
          <Link href="/terms" style={{ color: '#5c635b', textDecoration: 'none' }}>
            用户协议
          </Link>
          <Link href="/mine" style={{ color: '#5c635b', textDecoration: 'none' }}>
            我的书斋
          </Link>
        </nav>
      </div>
    </footer>
  );
}
