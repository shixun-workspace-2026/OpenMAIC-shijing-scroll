'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, LoaderCircle, Search } from 'lucide-react';
import { PublicationCard } from '@/components/poetry/publication-card';
import { publicationRequest } from '@/lib/poetry/publication-client';
import type { PublicationPage, PublicationSummary } from '@/lib/poetry/publication-types';
import styles from '@/components/poetry/publication-styles.module.css';

export function Plaza() {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState({ q: '', page: 1 });
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify(query);
  const [result, setResult] = useState<{
    key: string;
    data: PublicationPage<PublicationSummary>;
  } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const data = result?.key === key ? result.data : null;
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query.q, page: String(query.page) });
    publicationRequest<PublicationPage<PublicationSummary>>(`/api/poetry/plaza?${params}`, {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult({ key, data });
          setError(null);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setError({ key, message: error instanceof Error ? error.message : '广场暂不可用。' });
      });
    return () => controller.abort();
  }, [key, retry, query.q, query.page]);
  const search = (event: FormEvent) => {
    event.preventDefault();
    setQuery({ q: input.trim(), page: 1 });
  };
  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <span>诗</span>诗境
        </Link>
        <nav>
          <Link href="/">首页</Link>
          <Link href="/poems">诗词选篇</Link>
          <Link href="/mine">我的书斋</Link>
        </nav>
      </header>
      <section className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>一诗一境 · 与你共赏</p>
          <h1>
            作品广场<span className={styles.titleSeal}>赏</span>
          </h1>
          <p>有人把诗写成风景，有人循着风景，走进诗里。</p>
        </div>
        <Link href="/mine" className={styles.primary}>
          发布我的作品
          <ChevronRight size={17} />
        </Link>
      </section>
      <section className={styles.discovery} aria-label="作品浏览">
        <div className={styles.searchRow}>
          <div>
            <h2>共赏诗境</h2>
            <p className={styles.muted}>
              {data ? `${data.total} 份创作 · 按最新发布排列` : '每一份创作，都是一次与诗的重逢。'}
            </p>
          </div>
          <form className={styles.search} onSubmit={search}>
            <Search size={17} />
            <input
              type="search"
              placeholder="搜索诗名、作者或作品"
              aria-label="搜索公开作品"
              maxLength={100}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
            <button type="submit">搜索</button>
          </form>
        </div>
        {error?.key === key ? (
          <div className={styles.empty} role="alert">
            <p>{error.message}</p>
            <button className={styles.secondary} onClick={() => setRetry(retry + 1)}>
              重新加载
            </button>
          </div>
        ) : !data ? (
          <div className={styles.empty}>
            <LoaderCircle className={styles.spin} />
            正在收集诗意…
          </div>
        ) : data.items.length ? (
          <>
            <div className={styles.grid}>
              {data.items.map((work, index) => (
                <PublicationCard key={work.id} work={work} index={index} />
              ))}
            </div>
            <div className={styles.pagination}>
              <button
                disabled={query.page === 1}
                onClick={() => setQuery({ ...query, page: query.page - 1 })}
              >
                <ChevronLeft size={16} />
                上一页
              </button>
              <span>
                第 {data.page} / {Math.max(1, Math.ceil(data.total / data.pageSize))} 页
              </span>
              <button
                disabled={query.page * data.pageSize >= data.total}
                onClick={() => setQuery({ ...query, page: query.page + 1 })}
              >
                下一页
                <ChevronRight size={16} />
              </button>
            </div>
          </>
        ) : (
          <div className={styles.empty}>
            <BookOpen size={40} />
            <h3>{query.q ? '没有找到相关作品' : '广场初开，静候第一份诗意'}</h3>
            <p>
              {query.q
                ? '换个诗名或作者，再寻一程。'
                : '从我的书斋发布作品，让更多人看见你的诗境。'}
            </p>
            {query.q ? (
              <button
                className={styles.secondary}
                onClick={() => {
                  setInput('');
                  setQuery({ q: '', page: 1 });
                }}
              >
                查看全部作品
              </button>
            ) : (
              <Link href="/mine" className={styles.primary}>
                前往我的书斋
              </Link>
            )}
          </div>
        )}
      </section>
      <footer className={styles.footer}>
        一诗一画，声画成片入画境；随卷寻踪，舆图万里赏山河。
      </footer>
    </main>
  );
}
