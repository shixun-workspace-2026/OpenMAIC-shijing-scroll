'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, LoaderCircle, Search, X } from 'lucide-react';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ShijingBgmControl } from '@/components/poetry/shijing-bgm-control';
import type { PoetAuthorSearchResult } from '@/lib/poetry/author-types';
import styles from './poets.module.css';

export function PoetsDirectory({
  initialData,
  initialQuery = '',
  initialDynasty = '',
}: {
  readonly initialData: PoetAuthorSearchResult;
  readonly initialQuery?: string;
  readonly initialDynasty?: string;
}) {
  const [data, setData] = useState<PoetAuthorSearchResult>(initialData);
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [dynasty, setDynasty] = useState(initialDynasty);
  const [page, setPage] = useState(initialData.page);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchAuthors = useCallback(
    async (nextQ: string, nextDynasty: string, nextPage: number) => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (nextQ.trim()) params.set('q', nextQ.trim());
        if (nextDynasty) params.set('dynasty', nextDynasty);
        params.set('page', String(nextPage));
        params.set('pageSize', String(data.pageSize || 18));
        const res = await fetch(`/api/poetry/authors?${params.toString()}`);
        const payload = (await res.json()) as PoetAuthorSearchResult & { error?: string };
        if (!res.ok) {
          throw new Error(payload.error || '加载诗人列传失败');
        }
        setData(payload);
        setPage(payload.page);
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载诗人列传失败');
      } finally {
        setLoading(false);
      }
    },
    [data.pageSize],
  );

  // Sync URL cleanly for shareable searches
  useEffect(() => {
    const params = new URLSearchParams();
    if (activeQuery.trim()) params.set('q', activeQuery.trim());
    if (dynasty) params.set('dynasty', dynasty);
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    const target = qs ? `/poets?${qs}` : '/poets';
    window.history.replaceState(null, '', target);
  }, [activeQuery, dynasty, page]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = queryInput.trim();
    setActiveQuery(trimmed);
    void fetchAuthors(trimmed, dynasty, 1);
  };

  const handleClear = () => {
    setQueryInput('');
    setActiveQuery('');
    void fetchAuthors('', dynasty, 1);
  };

  const handleSelectDynasty = (nextDynasty: string) => {
    setDynasty(nextDynasty);
    void fetchAuthors(activeQuery, nextDynasty, 1);
  };

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <span className={styles.seal} aria-hidden="true">
            诗
          </span>
          诗境
        </Link>
        <nav className={styles.nav} aria-label="诗人列传导航">
          <Link href="/" className={styles.navLink}>
            首页
          </Link>
          <Link href="/poems" className={styles.navLink}>
            选诗阁
          </Link>
          <Link href="/poets" className={`${styles.navLink} ${styles.navLinkActive}`}>
            诗人列传
          </Link>
          <Link href="/map" className={styles.navLink}>
            诗境舆图
          </Link>
          <Link href="/mine" className={styles.navLink}>
            我的书斋
          </Link>
          <ShijingBgmControl compact />
          <ShijingAuthMenu compact />
        </nav>
      </header>

      <div className={styles.container}>
        <section className={styles.hero} aria-labelledby="poets-heading">
          <p className={styles.eyebrow}>古籍小传 · 以人寻诗</p>
          <div className={styles.titleRow}>
            <h1 id="poets-heading" className={styles.title}>
              诗人列传
            </h1>
            <span className={styles.titleSeal} aria-hidden="true">
              传
            </span>
          </div>
          <p className={styles.subtitle}>
            收录历代诗人词客小传 {data.authorTotal.toLocaleString('zh-CN')}{' '}
            位，直连馆藏全库诗作——点开任意诗人即可读生平、览全集、一键生成声画课堂。
          </p>
        </section>

        <section className={styles.controls} aria-label="检索与朝代筛选">
          <form className={styles.searchForm} onSubmit={handleSubmit}>
            <div className={styles.searchInputWrap}>
              <Search size={16} className={styles.searchIcon} aria-hidden="true" />
              <input
                type="text"
                className={styles.searchInput}
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="搜诗人姓名、字号、籍贯或生平关键词，如 李白 / 襄阳 / 苏轼…"
                aria-label="检索诗人"
              />
              {queryInput && (
                <button
                  type="button"
                  className={styles.clearBtn}
                  onClick={handleClear}
                  aria-label="清空搜索"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button type="submit" className={styles.searchBtn} disabled={loading}>
              寻人
            </button>
          </form>

          <div className={styles.filterRow}>
            <div className={styles.dynastyChips} role="tablist" aria-label="按朝代筛选">
              <button
                type="button"
                role="tab"
                aria-selected={dynasty === ''}
                className={`${styles.chip} ${dynasty === '' ? styles.chipActive : ''}`}
                onClick={() => handleSelectDynasty('')}
              >
                全部朝代
                <span className={styles.chipCount}>{data.authorTotal.toLocaleString('zh-CN')}</span>
              </button>
              {data.dynasties.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  role="tab"
                  aria-selected={dynasty === item.name}
                  className={`${styles.chip} ${dynasty === item.name ? styles.chipActive : ''}`}
                  onClick={() => handleSelectDynasty(item.name)}
                >
                  {item.name}
                  <span className={styles.chipCount}>{item.count.toLocaleString('zh-CN')}</span>
                </button>
              ))}
            </div>

            <span className={styles.resultMeta}>
              {loading ? '翻检史卷中…' : `共 ${data.total.toLocaleString('zh-CN')} 位诗人`}
            </span>
          </div>
        </section>

        {error ? (
          <div className={styles.stateBox} role="alert">
            <p>{error}</p>
          </div>
        ) : loading && data.authors.length === 0 ? (
          <div className={styles.stateBox}>
            <LoaderCircle size={22} className={styles.spin} />
            <p>正在翻检诗人列传…</p>
          </div>
        ) : data.authors.length === 0 ? (
          <div className={styles.stateBox}>
            <p>未找到与「{activeQuery}」相关的诗人小传。</p>
            <button type="button" className={styles.pageBtn} onClick={handleClear}>
              查看全部诗人
            </button>
          </div>
        ) : (
          <>
            <div className={styles.grid}>
              {data.authors.map((author) => {
                const href = author.dynasty
                  ? `/poets/${encodeURIComponent(author.name)}?dynasty=${encodeURIComponent(author.dynasty)}`
                  : `/poets/${encodeURIComponent(author.name)}`;
                return (
                  <Link key={author.id} href={href} className={styles.card}>
                    <div>
                      <div className={styles.cardTop}>
                        <div className={styles.poetIdentity}>
                          {author.dynasty && (
                            <span className={styles.dynastySeal}>{author.dynasty}</span>
                          )}
                          <h2 className={styles.poetName}>{author.name}</h2>
                        </div>
                        {author.poemCount > 0 && (
                          <span className={styles.poemBadge}>
                            {author.poemCount.toLocaleString('zh-CN')} 首
                          </span>
                        )}
                      </div>
                      <p className={styles.cardBio}>
                        {author.shortBio || '古籍存其名录，点击查看馆藏收录诗作。'}
                      </p>
                    </div>
                    <div className={styles.cardFooter}>
                      <span className={styles.sourceTags}>
                        {author.sources.map((src) => (
                          <span key={src} className={styles.sourceTag}>
                            {src}
                          </span>
                        ))}
                      </span>
                      <span className={styles.cardArrow}>
                        览小传 <ArrowRight size={13} />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className={styles.pagination} aria-label="分页导航">
                <button
                  type="button"
                  className={styles.pageBtn}
                  disabled={loading || page <= 1}
                  onClick={() => void fetchAuthors(activeQuery, dynasty, page - 1)}
                >
                  <ChevronLeft size={15} /> 上一页
                </button>
                <span className={styles.pageInfo}>
                  第 {page} / {totalPages.toLocaleString('zh-CN')} 页
                </span>
                <button
                  type="button"
                  className={styles.pageBtn}
                  disabled={loading || page >= totalPages}
                  onClick={() => void fetchAuthors(activeQuery, dynasty, page + 1)}
                >
                  下一页 <ChevronRight size={15} />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
