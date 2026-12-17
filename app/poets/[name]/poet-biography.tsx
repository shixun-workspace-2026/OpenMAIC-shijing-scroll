'use client';

import Link from 'next/link';
import { useCallback, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  LoaderCircle,
  ScrollText,
  Search,
  X,
} from 'lucide-react';
import type { PoetAuthorDetailResult } from '@/lib/poetry/author-types';
import styles from '../poets.module.css';

export function PoetBiography({
  initialData,
  back,
}: {
  readonly back: string;
  readonly initialData: PoetAuthorDetailResult;
}) {
  const [data, setData] = useState<PoetAuthorDetailResult>(initialData);
  const [poemQueryInput, setPoemQueryInput] = useState(initialData.query);
  const [activePoemQuery, setActivePoemQuery] = useState(initialData.query);
  const [failed, setFailed] = useState(false);
  const [loadingPoems, setLoadingPoems] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);

  const { author, alternates, poems, totalPoems, page, pageSize } = data;
  const hasDistinctOriginal =
    Boolean(author.bioOriginal) && author.bioOriginal.trim() !== author.bio.trim();

  const fetchPoems = useCallback(
    async (nextQ: string, nextPage: number) => {
      setFailed(false);
      setLoadingPoems(true);
      try {
        const params = new URLSearchParams();
        if (author.dynasty) params.set('dynasty', author.dynasty);
        if (nextQ.trim()) params.set('q', nextQ.trim());
        params.set('page', String(nextPage));
        params.set('pageSize', String(pageSize));
        const res = await fetch(
          `/api/poetry/authors/${encodeURIComponent(author.name)}?${params.toString()}`,
        );
        if (!res.ok) throw new Error('作品加载失败');
        const payload = (await res.json()) as PoetAuthorDetailResult;
        setData(payload);
        const url = new URL(window.location.href);
        url.searchParams.set('page', String(nextPage));
        if (nextQ) url.searchParams.set('q', nextQ);
        else url.searchParams.delete('q');
        window.history.replaceState(null, '', url);
      } catch {
        setFailed(true);
      } finally {
        setLoadingPoems(false);
      }
    },
    [author.dynasty, author.name, pageSize],
  );

  const handlePoemSearch = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = poemQueryInput.trim();
    setActivePoemQuery(trimmed);
    void fetchPoems(trimmed, 1);
  };

  const handleClearPoemSearch = () => {
    setPoemQueryInput('');
    setActivePoemQuery('');
    void fetchPoems('', 1);
  };

  const totalPages = Math.max(1, Math.ceil(totalPoems / pageSize));
  const returnToBio =
    '/poets/' +
    encodeURIComponent(author.name) +
    '?' +
    new URLSearchParams({
      dynasty: author.dynasty,
      q: data.query,
      page: String(page),
      catalog: back,
    });
  const itineraryHref =
    '/map?' + new URLSearchParams({ mode: 'poet', poet: author.name, from: returnToBio });

  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <div className={styles.container}>
        <div className={styles.breadcrumb}>
          <Link href={back} className={styles.backLink}>
            <ArrowLeft size={15} />
            返回诗人列传
          </Link>
          <Link href="#author-works" className={styles.backLink}>
            查看{author.name}作品
            <ArrowRight size={14} />
          </Link>
        </div>

        {/* Biography Scroll Card */}
        <article className={styles.bioCard} aria-labelledby="poet-bio-title">
          <div className={styles.bioTop}>
            <div className={styles.bioHeading}>
              {author.dynasty && <span className={styles.bioSealLarge}>{author.dynasty}</span>}
              <div>
                <h1 id="poet-bio-title" className={styles.bioName}>
                  {author.name}
                </h1>
                {author.nameOriginal && author.nameOriginal !== author.name && (
                  <span className={styles.bioOriginalName}>原书写作：{author.nameOriginal}</span>
                )}
              </div>
            </div>

            <div className={styles.bioActions}>
              <Link href={itineraryHref} className={styles.actionSecondary}>
                <Compass size={15} />
                行迹图
              </Link>
              <Link
                href={`/poems?q=${encodeURIComponent(author.name)}`}
                className={styles.actionPrimary}
              >
                <BookOpen size={15} />
                选诗开课
              </Link>
            </div>
          </div>

          <div className={styles.bioMetaRow}>
            <span className={styles.bioStat}>
              <ScrollText size={13} />
              馆藏收录 {author.poemCount.toLocaleString('zh-CN')} 首作品
            </span>
            {author.sources.map((src) => (
              <span key={src} className={styles.sourceTag}>
                收录于 · {src}
              </span>
            ))}
          </div>

          {alternates.length > 0 && (
            <div className={styles.alternateRow}>
              <span>古籍中另有同名作者：</span>
              {alternates.map((alt) => (
                <Link
                  key={alt.id}
                  href={`/poets/${encodeURIComponent(alt.name)}?dynasty=${encodeURIComponent(alt.dynasty)}&catalog=${encodeURIComponent(back)}`}
                  className={styles.alternateLink}
                >
                  {alt.dynasty || '历代'} · {alt.name}
                  {alt.poemCount > 0 ? `（${alt.poemCount}首）` : ''}
                </Link>
              ))}
            </div>
          )}

          {author.hasBio ? (
            <p className={styles.bioBody}>
              {showOriginal && hasDistinctOriginal ? author.bioOriginal : author.bio}
            </p>
          ) : (
            <p className={styles.bioEmpty}>
              古籍作者库暂未收录「{author.name}
              」的独立小传，下方已为你汇集馆藏中署名该作者的全部诗作，点选任意一首即可校对并生成专属声画课堂。
            </p>
          )}

          <div className={styles.bioFooter}>
            <span>传记底本：chinese-poetry 开源古籍库（MIT）· 简体校读版</span>
            {hasDistinctOriginal && (
              <button
                type="button"
                className={styles.toggleOriginalBtn}
                onClick={() => setShowOriginal((prev) => !prev)}
              >
                {showOriginal ? '切回简体校读' : '对照原书繁体'}
              </button>
            )}
          </div>
        </article>

        {/* Poet's Works in Library */}
        <section
          id="author-works"
          className={styles.worksSection}
          aria-labelledby="poet-works-title"
        >
          <div className={styles.worksHeader}>
            <h2 id="poet-works-title" className={styles.worksTitle}>
              {author.name}作品集
              <span className={styles.worksSub}>
                {activePoemQuery
                  ? `检索「${activePoemQuery}」命中 ${totalPoems.toLocaleString('zh-CN')} 首`
                  : `共 ${totalPoems.toLocaleString('zh-CN')} 首 · 点选阅读原诗`}
              </span>
            </h2>

            {author.poemCount > 6 && (
              <form className={styles.searchForm} onSubmit={handlePoemSearch}>
                <div className={styles.searchInputWrap}>
                  <Search size={15} className={styles.searchIcon} aria-hidden="true" />
                  <input
                    type="text"
                    className={styles.searchInput}
                    value={poemQueryInput}
                    onChange={(e) => setPoemQueryInput(e.target.value)}
                    placeholder={`在 ${author.name} 的作品中检索篇名或诗句…`}
                    aria-label="检索该诗人作品"
                  />
                  {poemQueryInput && (
                    <button
                      type="button"
                      className={styles.clearBtn}
                      onClick={handleClearPoemSearch}
                      aria-label="清空诗作搜索"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <button type="submit" className={styles.searchBtn} disabled={loadingPoems}>
                  筛诗
                </button>
              </form>
            )}
          </div>

          {failed ? (
            <div role="alert" className={styles.stateBox}>
              作品加载失败，请重新检索。
              <button type="button" className={styles.pageBtn} onClick={handleClearPoemSearch}>
                查看全部作品
              </button>
            </div>
          ) : loadingPoems ? (
            <div className={styles.stateBox}>
              <LoaderCircle size={20} className={styles.spin} />
              <p>正在检阅 {author.name} 的作品…</p>
            </div>
          ) : poems.length === 0 ? (
            <div className={styles.stateBox}>
              <p>
                {activePoemQuery
                  ? `在 ${author.name} 的作品中未找到包含「${activePoemQuery}」的篇目。`
                  : `馆藏诗库暂未检索到署名「${author.name}」的单篇诗作。`}
              </p>
              {activePoemQuery && (
                <button type="button" className={styles.pageBtn} onClick={handleClearPoemSearch}>
                  查看全部作品
                </button>
              )}
            </div>
          ) : (
            <>
              <div className={styles.worksGrid}>
                {poems.map((poem) => (
                  <Link
                    key={poem.id}
                    href={
                      '/poems/' +
                      encodeURIComponent(poem.id) +
                      '?catalog=' +
                      encodeURIComponent(returnToBio)
                    }
                    className={styles.poemCard}
                  >
                    <div>
                      <div className={styles.poemCardTop}>
                        <h3 className={styles.poemTitle}>{poem.title}</h3>
                        <span className={styles.poemCollection}>
                          {poem.collection || poem.genre}
                        </span>
                      </div>
                      <p className={styles.poemPreview}>{poem.preview}</p>
                    </div>
                    <div className={styles.poemCardFoot}>
                      <span>
                        {poem.dynasty} · {poem.author}
                      </span>
                      <span className={styles.cardArrow}>
                        读原诗 <ArrowRight size={13} />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>

              {totalPages > 1 && (
                <div className={styles.pagination} aria-label="作品分页">
                  <button
                    type="button"
                    className={styles.pageBtn}
                    disabled={loadingPoems || page <= 1}
                    onClick={() => void fetchPoems(activePoemQuery, page - 1)}
                  >
                    <ChevronLeft size={15} /> 上一页
                  </button>
                  <span className={styles.pageInfo}>
                    第 {page} / {totalPages.toLocaleString('zh-CN')} 页
                  </span>
                  <button
                    type="button"
                    className={styles.pageBtn}
                    disabled={loadingPoems || page >= totalPages}
                    onClick={() => void fetchPoems(activePoemQuery, page + 1)}
                  >
                    下一页 <ChevronRight size={15} />
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
