'use client';
import plaza from './plaza-ink.module.css';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import { SampleClassroomButton } from '@/components/poetry/sample-classroom-button';
import { PublicationCard } from '@/components/poetry/publication-card';
import { publicationRequest } from '@/lib/poetry/publication-client';
import type { PublicationPage, PublicationSummary } from '@/lib/poetry/publication-types';
import styles from '@/components/poetry/publication-styles.module.css';

export function Plaza({
  initialData,
  initialQuery,
}: {
  initialData?: PublicationPage<PublicationSummary> | null;
  initialQuery?: { q: string; author: string; page: number };
} = {}) {
  const params = useSearchParams();
  const page = Number(params.get('page'));
  const query = {
    q: (params.get('q') ?? '').trim().slice(0, 100),
    author: (params.get('author') ?? '').trim().slice(0, 80),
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
    if (next.author) entries.set('author', next.author);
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
  const initialKey = initialQuery ? JSON.stringify(initialQuery) : null;
  const skippedInitialFetchRef = useRef(false);
  const [result, setResult] = useState<{
    key: string;
    data: PublicationPage<PublicationSummary>;
  } | null>(() => (initialData && initialKey ? { key: initialKey, data: initialData } : null));
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const data = result?.key === key ? result.data : null;
  const authorFacets = result?.data.authors ?? [];
  const allAuthorsTotal = authorFacets.reduce((sum, item) => sum + item.count, 0);
  useEffect(() => {
    if (!skippedInitialFetchRef.current && retry === 0 && initialData && initialKey === key) {
      skippedInitialFetchRef.current = true;
      return;
    }
    skippedInitialFetchRef.current = true;
    const controller = new AbortController();
    const params = new URLSearchParams({
      q: query.q,
      author: query.author,
      page: String(query.page),
    });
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
  }, [key, retry, query.q, query.author, query.page, initialData, initialKey]);
  const search = (event: FormEvent) => {
    event.preventDefault();
    setQuery({ ...query, q: input.trim(), page: 1 });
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
              {query.author ? `${query.author} 的作品` : query.q ? '搜索结果' : '新近发布'}
            </h2>
            <p className={styles.muted} role="status">
              {data
                ? data.total > 0
                  ? `${data.total} 份公开作品`
                  : query.q || query.author
                    ? '0 份匹配作品'
                    : '馆藏精选样课 · 静候诗友首发'
                : '检索中'}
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
                onClick={() => setQuery({ ...query, q: '', page: 1 })}
              >
                <X size={17} />
              </button>
            )}
            <button type="submit">搜索</button>
          </form>
        </div>
        {authorFacets.length > 0 && (
          <div className={plaza.authorFilterBar} role="tablist" aria-label="按诗友筛选作品">
            <span className={plaza.authorFilterLabel}>按诗友</span>
            <button
              type="button"
              role="tab"
              aria-selected={!query.author}
              className={plaza.authorPill}
              data-active={!query.author ? 'true' : 'false'}
              onClick={() => setQuery({ ...query, author: '', page: 1 })}
            >
              全部
              <small>{allAuthorsTotal}</small>
            </button>
            {authorFacets.map((item) => {
              const active = query.author === item.name;
              return (
                <button
                  key={item.name}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={plaza.authorPill}
                  data-active={active ? 'true' : 'false'}
                  onClick={() =>
                    setQuery({ ...query, author: active ? '' : item.name, page: 1 })
                  }
                >
                  {item.name}
                  <small>{item.count}</small>
                </button>
              );
            })}
          </div>
        )}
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
                <PublicationCard
                  key={work.id}
                  work={work}
                  index={index}
                  returnQuery={query}
                  onSelectAuthor={(authorName) =>
                    setQuery({
                      ...query,
                      author: query.author === authorName ? '' : authorName,
                      page: 1,
                    })
                  }
                />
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
        ) : !query.q && !query.author && query.page === 1 ? (
          <div style={{ display: 'grid', gap: '1.5rem' }}>
            <div className={[styles.grid, plaza.gallery].join(' ')}>
              <article
                style={{
                  border: '1px solid var(--shijing-rule)',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  background: '#fcfaf4',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <img
                  src="/poetry/fengqiao-night.webp"
                  alt="《枫桥夜泊》夜江客船样课"
                  style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', display: 'block' }}
                />
                <div style={{ padding: '1rem 1.1rem', display: 'grid', gap: '0.45rem', flex: 1 }}>
                  <span style={{ fontSize: '0.75rem', color: '#8b4236', letterSpacing: '0.1em' }}>
                    官方样课 · 唐 · 张继
                  </span>
                  <h3 style={{ margin: 0, fontFamily: 'var(--shijing-serif)', fontSize: '1.15rem' }}>
                    枫桥夜泊 · 声画互动课堂
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.86rem', color: '#5c635b', lineHeight: 1.65 }}>
                    月落乌啼霜满天，江枫渔火对愁眠。在寒山寺钟声里沉浸听讲、批注原诗。
                  </p>
                  <div style={{ marginTop: 'auto', paddingTop: '0.5rem' }}>
                    <SampleClassroomButton label="进入样课体验" />
                  </div>
                </div>
              </article>
              <article
                style={{
                  border: '1px solid var(--shijing-rule)',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  background: '#fcfaf4',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <img
                  src="/poetry/classical-gallery/qianli.webp"
                  alt="《望庐山瀑布》逐句导读"
                  style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', display: 'block' }}
                />
                <div style={{ padding: '1rem 1.1rem', display: 'grid', gap: '0.45rem', flex: 1 }}>
                  <span style={{ fontSize: '0.75rem', color: '#8b4236', letterSpacing: '0.1em' }}>
                    精选导读 · 唐 · 李白
                  </span>
                  <h3 style={{ margin: 0, fontFamily: 'var(--shijing-serif)', fontSize: '1.15rem' }}>
                    望庐山瀑布 · 诗境精读
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.86rem', color: '#5c635b', lineHeight: 1.65 }}>
                    飞流直下三千尺，疑是银河落九天。逐句细赏盛唐气魄并联动舆图寻峰。
                  </p>
                  <div style={{ marginTop: 'auto', paddingTop: '0.5rem' }}>
                    <ShijingLink className={styles.secondary} href="/reading/lushan">
                      展卷精读
                    </ShijingLink>
                  </div>
                </div>
              </article>
              <article
                style={{
                  border: '1px solid var(--shijing-rule)',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  background: '#fcfaf4',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <img
                  src="/poetry/classical-gallery/fuchun.webp"
                  alt="《滕王阁序》古画寻趣"
                  style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', display: 'block' }}
                />
                <div style={{ padding: '1rem 1.1rem', display: 'grid', gap: '0.45rem', flex: 1 }}>
                  <span style={{ fontSize: '0.75rem', color: '#8b4236', letterSpacing: '0.1em' }}>
                    精选导读 · 初唐 · 王勃
                  </span>
                  <h3 style={{ margin: 0, fontFamily: 'var(--shijing-serif)', fontSize: '1.15rem' }}>
                    滕王阁序（节选）· 落霞孤鹜
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.86rem', color: '#5c635b', lineHeight: 1.65 }}>
                    落霞与孤鹜齐飞，秋水共长天一色。读典故、辨物象，并在书斋记录札记。
                  </p>
                  <div style={{ marginTop: 'auto', paddingTop: '0.5rem' }}>
                    <ShijingLink className={styles.secondary} href="/reading/tengwangge">
                      展卷精读
                    </ShijingLink>
                  </div>
                </div>
              </article>
            </div>
            <ShijingState
              kind="empty"
              title="成为首位公开分享诗课的诗友"
              detail="挑选一首心仪古诗生成专属课堂，在「我的书斋」一键发布至广场，与同好共赏。"
              action={
                <div className={plaza.fallback}>
                  <ShijingLink className={styles.primary} href="/poems">
                    选诗创作
                  </ShijingLink>
                  <ShijingLink className={styles.secondary} href="/mine">
                    前往我的书斋
                  </ShijingLink>
                </div>
              }
            />
          </div>
        ) : (
          <ShijingState
            kind="empty"
            title={query.page > 1 ? '本页已没有作品' : '没有找到相关作品'}
            detail={
              query.page > 1
                ? '有作品已撤回，回到第一页继续浏览。'
                : '可以换个作者，或去诗库查找这首诗的原文。'
            }
            action={
              query.page > 1 ? (
                <button
                  className={styles.secondary}
                  onClick={() => setQuery({ q: query.q, author: query.author, page: 1 })}
                >
                  回到第一页
                </button>
              ) : (
                <div className={plaza.fallback}>
                  <button
                    className={styles.secondary}
                    onClick={() => {
                      setInput('');
                      setQuery({ q: '', author: '', page: 1 });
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
              )
            }
          />
        )}
      </section>
      <nav aria-label="延伸探索" className={[styles.footer, plaza.journeys].join(' ')}>
        <ShijingLink href="/reading">
          诗词导读 <ChevronRight size={15} />
        </ShijingLink>
        <ShijingLink href="/mine?tab=notes">
          我的札记 <ChevronRight size={15} />
        </ShijingLink>
      </nav>
    </main>
  );
}
