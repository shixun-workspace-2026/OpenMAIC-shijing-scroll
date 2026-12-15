'use client';
import plaza from './plaza-ink.module.css';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ShijingState } from '@/components/poetry/shijing-state';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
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
    <main className={`${styles.page} ${plaza.surface} shijingTokens`} lang="zh-CN">
      <section className={[styles.hero, plaza.banner].join(' ')}>
        <div>
          <h1>
            作品广场
            <span aria-hidden="true" className={styles.titleSeal}>
              赏
            </span>
          </h1>
          <p>海内存知己，天涯若比邻。</p>
        </div>
        <div className={styles.plazaActions}>
          <ShijingLink href="/plaza/chat" className={styles.primary}>
            广场群聊 · 找好友 <ChevronRight size={17} />
          </ShijingLink>
          <ShijingLink href="/mine" className={styles.secondary}>
            发布我的作品
          </ShijingLink>
        </div>
      </section>
      <section className={styles.discovery} aria-label="作品浏览">
        <div className={[styles.searchRow, plaza.toolbar].join(' ')}>
          <div>
            <h2>{query.q ? '搜索结果' : '新近发布'}</h2>
            <p className={styles.muted}>{data ? `${data.total} 份作品` : ''}</p>
          </div>
          <form className={styles.search} onSubmit={search}>
            <Search size={17} />
            <input
              type="search"
              placeholder="诗名、作者或作品"
              aria-label="搜索公开作品"
              maxLength={100}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
            <button type="submit">搜索</button>
          </form>
        </div>
        {error?.key === key ? (
          <ShijingState
            kind="error"
            title="作品暂时无法加载"
            detail={error.message}
            action={
              <button
                className={styles.secondary}
                onClick={() => {
                  setError(null);
                  setRetry((n) => n + 1);
                }}
              >
                重新加载
              </button>
            }
          />
        ) : !data ? (
          <ShijingState kind="loading" title="正在加载公开作品…" />
        ) : data.items.length ? (
          <>
            <div className={[styles.grid, plaza.gallery].join(' ')}>
              {data.items.map((work, index) => (
                <PublicationCard key={work.id} work={work} index={index} />
              ))}
            </div>
            {data.total > data.pageSize && (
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
            )}
          </>
        ) : (
          <ShijingState
            kind="empty"
            title={query.q ? '没有找到相关作品' : '还没有公开作品'}
            detail={query.q ? '换个诗名或作者试试。' : '在书斋里选择作品，发布后就能在这里看到。'}
            action={
              query.q ? (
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
                <Link className={styles.primary} href="/mine">
                  前往我的书斋
                </Link>
              )
            }
          />
        )}
      </section>
      <footer className={[styles.footer, plaza.journeys].join(' ')}>
        <ShijingLink href="/poems">
          选诗创作 <ChevronRight size={15} />
        </ShijingLink>
        <ShijingLink href="/mine?tab=notes">
          我的札记 <ChevronRight size={15} />
        </ShijingLink>
      </footer>
    </main>
  );
}
