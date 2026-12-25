'use client';

import Link from 'next/link';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      lang="zh-CN"
      style={{
        minHeight: 'calc(100svh - 64px)',
        display: 'grid',
        placeItems: 'center',
        padding: 'clamp(2rem, 6vw, 4.5rem) 1.25rem',
        background: '#f7f3e9',
        color: '#252e29',
        fontFamily: 'var(--shijing-sans, "Noto Sans SC", sans-serif)',
      }}
    >
      <section
        style={{
          width: 'min(520px, 100%)',
          padding: '2.2rem 2rem',
          borderRadius: '14px',
          border: '1px solid rgba(116, 94, 68, 0.22)',
          background: '#fcfaf4',
          textAlign: 'center',
          boxShadow: '0 16px 40px rgba(37, 46, 41, 0.06)',
        }}
      >
        <p
          style={{
            margin: '0 0 0.4rem',
            fontSize: '0.82rem',
            letterSpacing: '0.2em',
            color: '#8b4236',
          }}
        >
          诗境 · 书斋小憩
        </p>
        <h1
          style={{
            margin: '0 0 0.7rem',
            fontFamily: 'var(--shijing-serif, "Noto Serif SC", serif)',
            fontSize: '1.65rem',
            fontWeight: 600,
          }}
        >
          此卷一时未能展开
        </h1>
        <p
          style={{
            margin: '0 auto 1.6rem',
            fontSize: '0.92rem',
            lineHeight: 1.8,
            color: '#5c635b',
          }}
        >
          网络或服务偶有波动，你的诗藏与札记不会丢失。请稍后重试或返回首页。
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              minHeight: '40px',
              padding: '0 1.35rem',
              border: 0,
              borderRadius: '999px',
              background: '#203f39',
              color: '#fcfaf4',
              fontSize: '0.88rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            重新展开
          </button>
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '40px',
              padding: '0 1.25rem',
              borderRadius: '999px',
              border: '1px solid rgba(116, 94, 68, 0.28)',
              background: '#f7f3e9',
              color: '#252e29',
              fontSize: '0.88rem',
              textDecoration: 'none',
            }}
          >
            返回首页
          </Link>
        </div>
      </section>
    </main>
  );
}
