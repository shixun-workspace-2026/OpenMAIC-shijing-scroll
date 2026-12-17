'use client';
import plaza from './plaza-ink.module.css';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ShijingState } from '@/components/poetry/shijing-state';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  MessagesSquare,
  UserRoundPlus,
  Upload,
  X,
} from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { PublicationCard } from '@/components/poetry/publication-card';
import { publicationRequest } from '@/lib/poetry/publication-client';
import type { PublicationPage, PublicationSummary } from '@/lib/poetry/publication-types';
import styles from '@/components/poetry/publication-styles.module.css';

export function Plaza() {
  const params = useSearchParams();
  const page = Number(params.get('page'));
  const query = {
    q: (params.get('q') ?? '').trim().slice(0, 100),
    page: Number.isInteger(page) && page > 0 && page <= 100000 ? page : 1,
  };
  const [input, setInput] = useState(query.q);
  useEffect(() => {
    const onBack = () =>
      setInput((new URLSearchParams(location.search).get('q') ?? '').slice(0, 100));
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);
  function setQuery(next: typeof query) {
    const entries = new URLSearchParams();
    if (next.q) entries.set('q', next.q);
    if (next.page > 1) entries.set('page', String(next.page));
    const url = '/plaza' + (entries.size ? '?' + entries.toString() : '');
    if (url !== location.pathname + location.search) history.pushState(null, '', url);
    else setRetry((n) => n + 1);
    setInput(next.q);
    document.getElementById('plaza-results')?.focus({ preventScroll: true });
    document.getElementById('plaza-results')?.scrollIntoView({ block: 'start' });
  }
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
        <nav className={plaza.invitations} aria-label="广场与诗友">
          <ShijingLink href="/plaza/chat?view=group">
            <MessagesSquare size={18} /> 广场群聊
          </ShijingLink>
          <ShijingLink href="/plaza/chat?view=friends">
            <UserRoundPlus size={17} /> 找好友
          </ShijingLink>
          <ShijingLink href="/mine">
            <Upload size={17} /> 发布我的作品
          </ShijingLink>
        </nav>
      </section>
      <section className={styles.discovery} aria-label="作品浏览">
        <div className={[styles.searchRow, plaza.toolbar].join(' ')}>
          <div>
            <h2 id="plaza-results" tabIndex={-1}>
              {query.q ? '搜索结果' : '新近发布'}
            </h2>
            <p className={styles.muted} role="status">
              {data ? `${data.total} 份作品` : '检索中'}
            </p>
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
            {(input || query.q) && (
              <button
                type="button"
                aria-label="清除搜索，查看所有作品"
                onClick={() => setQuery({ q: '', page: 1 })}
              >
                <X size={17} />
              </button>
            )}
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
                <PublicationCard key={work.id} work={work} index={index} returnQuery={query} />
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
            title={
              query.page > 1 ? '本页已没有作品' : query.q ? '没有找到相关作品' : '还没有公开作品'
            }
            detail={
              query.page > 1
                ? '有作品已撤回，回到第一页继续浏览。'
                : query.q
                  ? '可以换个作者，或去诗库查找这首诗的原文。'
                  : '可以先去选一首诗，在书斋里发布作品，或与诗友聊聊喜欢的诗句。'
            }
            action={
              query.page > 1 ? (
                <button
                  className={styles.secondary}
                  onClick={() => setQuery({ q: query.q, page: 1 })}
                >
                  回到第一页
                </button>
              ) : query.q ? (
                <div className={plaza.fallback}>
                  <button
                    className={styles.secondary}
                    onClick={() => {
                      setInput('');
                      setQuery({ q: '', page: 1 });
                    }}
                  >
                    查看全部作品
                  </button>
                  <ShijingLink
                    className={styles.primary}
                    href={'/poems?q=' + encodeURIComponent(query.q)}
                  >
                    去诗库找原文
                  </ShijingLink>
                </div>
              ) : (
                <div className={plaza.fallback}>
                  <ShijingLink className={styles.primary} href="/poems">
                    选诗创作
                  </ShijingLink>
                  <ShijingLink className={styles.secondary} href="/mine">
                    前往我的书斋
                  </ShijingLink>
                </div>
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
