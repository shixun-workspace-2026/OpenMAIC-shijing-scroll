import Link from 'next/link';

export default function NotFound() {
  return (
    <main
      lang="zh-CN"
      style={{
        minHeight: 'calc(100svh - 64px)',
        display: 'grid',
        placeItems: 'center',
        padding: 'clamp(2rem, 6vw, 4.5rem) 1.25rem',
        background:
          'radial-gradient(ellipse at 18% 12%, #fdfaf3 0%, transparent 50%), radial-gradient(ellipse at 86% 88%, #efe6d4 0%, transparent 54%), #f7f3e9',
        color: '#252e29',
        fontFamily: 'var(--shijing-sans, "Noto Sans SC", sans-serif)',
      }}
    >
      <section
        style={{
          width: 'min(540px, 100%)',
          padding: 'clamp(2rem, 5vw, 3.2rem) clamp(1.5rem, 4vw, 2.75rem)',
          borderRadius: '14px',
          border: '1px solid rgba(116, 94, 68, 0.22)',
          background: '#fcfaf4',
          boxShadow: '0 16px 40px rgba(37, 46, 41, 0.06)',
          textAlign: 'center',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-grid',
            placeItems: 'center',
            width: '3rem',
            height: '3rem',
            marginBottom: '1rem',
            borderRadius: '6px',
            background: '#8b4236',
            color: '#fff8ec',
            fontFamily: 'var(--shijing-serif, "Noto Serif SC", serif)',
            fontSize: '1.15rem',
            fontWeight: 700,
            transform: 'rotate(-4deg)',
            boxShadow: 'inset 0 0 0 1.5px rgba(255, 244, 224, 0.4)',
          }}
        >
          寻诗
        </span>
        <p
          style={{
            margin: '0 0 0.4rem',
            fontSize: '0.82rem',
            letterSpacing: '0.24em',
            color: '#8b4236',
            fontFamily: 'var(--shijing-serif, "Noto Serif SC", serif)',
          }}
        >
          404 · 卷帙未载
        </p>
        <h1
          style={{
            margin: '0 0 0.75rem',
            fontFamily: 'var(--shijing-inscription-font, var(--shijing-serif, serif))',
            fontSize: 'clamp(1.8rem, 4vw, 2.5rem)',
            fontWeight: 400,
            letterSpacing: '0.1em',
            color: '#1f2722',
          }}
        >
          此页未在卷中
        </h1>
        <p
          style={{
            margin: '0 auto 1.75rem',
            maxWidth: '28rem',
            fontSize: '0.94rem',
            lineHeight: 1.85,
            color: '#5c635b',
          }}
        >
          行到水穷处，坐看云起时。你访问的地址或许已迁移或输入有误，不妨回到诗境画卷，再续读诗之行。
        </p>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: '0.7rem',
          }}
        >
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '42px',
              padding: '0 1.4rem',
              borderRadius: '999px',
              background: '#203f39',
              color: '#fcfaf4',
              fontSize: '0.9rem',
              fontWeight: 600,
              letterSpacing: '0.08em',
              textDecoration: 'none',
            }}
          >
            返回诗境首页
          </Link>
          <Link
            href="/poems"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '42px',
              padding: '0 1.25rem',
              borderRadius: '999px',
              border: '1px solid rgba(116, 94, 68, 0.28)',
              background: '#f7f3e9',
              color: '#252e29',
              fontSize: '0.88rem',
              textDecoration: 'none',
            }}
          >
            前往选诗阁
          </Link>
          <Link
            href="/poets"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '42px',
              padding: '0 1.25rem',
              borderRadius: '999px',
              border: '1px solid rgba(116, 94, 68, 0.28)',
              background: '#f7f3e9',
              color: '#252e29',
              fontSize: '0.88rem',
              textDecoration: 'none',
            }}
          >
            飞天诗人列传
          </Link>
        </div>
      </section>
    </main>
  );
}
