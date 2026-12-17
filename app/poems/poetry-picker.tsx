'use client';

/**
 * 诗词选篇页。
 *
 * 职责包括离线诗库搜索、诗词详情加载、手工录入、自定义摘录和启动课程生成。
 * 用户只有在明确点击确认后才会创建 Generation Run；搜索和预览都不会产生课程。
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { RunApiError, runApiErrorText } from '@/lib/generation-run-client/api';
import { startClassicRun } from '@/lib/generation-run-client/start';
import { useI18n } from '@/lib/hooks/use-i18n';
import {
  courseGenerationUsable,
  requireModelCapabilities,
} from '@/lib/model-settings/capabilities';
import { customPoemFromInput, type CustomPoemInput } from '@/lib/poetry/catalog';
import type {
  LibraryPoem,
  LibraryPoemSummary,
  PoetrySearchResult,
} from '@/lib/poetry/library-types';
import { MotuanCompanion } from '@/components/poetry/motuan-companion';
import { SampleClassroomButton } from '@/components/poetry/sample-classroom-button';
import { poetBioHref } from '@/lib/poetry/author-types';
import styles from './poetry-picker.module.css';

export function PoetryPicker({
  initialCollection = '',
  initialPage = 1,
  initialManual = false,
  initialQuery = '',
  initialPoemId = '',
  missedQuery = '',
}: {
  readonly initialCollection?: string;
  readonly initialPage?: number;
  readonly initialManual?: boolean;
  readonly initialQuery?: string;
  readonly initialPoemId?: string;
  readonly missedQuery?: string;
} = {}) {
  const router = useRouter();
  const { t } = useI18n();
  const gateOpen = useAccessCodeGateOpen();
  const starting = useRef(false);
  const detailRequest = useRef<AbortController | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [collection, setCollection] = useState(initialCollection);
  const [page, setPage] = useState(initialPage);
  const [result, setResult] = useState<PoetrySearchResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<LibraryPoem | null>(null);
  const [detailLoading, setDetailLoading] = useState<string | null>(null);
  const [original, setOriginal] = useState(false);
  const [manual, setManual] = useState(initialManual);
  const [custom, setCustom] = useState<CustomPoemInput>({
    title: initialManual ? initialQuery.slice(0, 70) : '',
    author: '',
    text: '',
  });
  const titleRef = useRef<HTMLInputElement>(null);
  function openManual() {
    if (!custom.title && !custom.text && !custom.author)
      setCustom({ ...custom, title: (query || missedQuery).trim().slice(0, 70) });
    setManual(true);
    requestAnimationFrame(() => titleRef.current?.focus());
  }
  const [excerpt, setExcerpt] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 查询改动会防抖并通过取消旧请求防止过期搜索结果覆盖新结果。
  // 0 延迟用于空查询的首次加载，非空查询延迟 250ms，减少输入过程中的请求量。
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setSearchError(false);
    const timer = setTimeout(
      () => {
        const params = new URLSearchParams({ q: query, collection, page: String(page) });
        void fetch(`/api/poetry?${params}`, { signal: controller.signal })
          .then(async (response) => {
            if (!response.ok) throw new Error('search');
            return (await response.json()) as PoetrySearchResult;
          })
          .then((data) => {
            if (!controller.signal.aborted) {
              setResult(data);
              setLoading(false);
            }
          })
          .catch(() => {
            if (!controller.signal.aborted) {
              setSearchError(true);
              setLoading(false);
            }
          });
      },
      query.trim() ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, collection, page, retry]);
  useEffect(() => () => detailRequest.current?.abort(), []);

  const urlParams = new URLSearchParams();
  if (query) urlParams.set('q', query);
  if (collection) urlParams.set('collection', collection);
  if (page > 1) urlParams.set('page', String(page));
  if (manual) urlParams.set('manual', '1');
  if (missedQuery && !query && !collection) urlParams.set('missed', missedQuery);
  const pickerHref = '/poems?' + urlParams;
  const currentPoem = selected?.id || detailLoading;
  useEffect(() => {
    if (!currentPoem && initialPoemId && !manual && !error && !query && page === 1) return;
    const next = new URL(pickerHref, location.origin);
    if (!manual && currentPoem) next.searchParams.set('poemId', currentPoem);
    if (location.href !== next.href) window.history.replaceState(null, '', next);
  }, [pickerHref, currentPoem, initialPoemId, manual, error, query, page]);
  // 支持从诗人传记等页面通过 poemId 深链接直接打开作品详情。
  // Auto-load a specific poem when arriving via `/poems?poemId=...` (e.g. from a poet biography page)
  useEffect(() => {
    if (!initialPoemId) return;
    const controller = new AbortController();
    detailRequest.current = controller;
    void fetch(`/api/poetry?id=${encodeURIComponent(initialPoemId)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('poem');
        return (await response.json()) as { poem?: LibraryPoem };
      })
      .then((data) => {
        if (!controller.signal.aborted && data?.poem) {
          setSelected(data.poem);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('暂时无法读取这篇作品，请从列表重新选择。');
      });
    return () => controller.abort();
  }, [initialPoemId]);

  const selectedText = selected?.paragraphs.join('\n') ?? '';
  // 超长诗或超过展示上限的作品不能直接整篇提交；需要用户显式提供学习摘录，
  // 这样模型不会因超长原文而丢失控制，也能保留作品归属和标题信息。
  const needsExcerpt =
    selectedText.length > 2000 ||
    selectedText.split(/(?<=[，。！？；!?;])|\r?\n/u).filter((s) => s.trim()).length > 32 ||
    (selected?.title.length ?? 0) > 70;
  let source: CustomPoemInput | undefined;
  try {
    const input = manual
      ? custom
      : selected
        ? {
            title: selected.title.slice(0, 70),
            author: selected.author.slice(0, 70),
            text: needsExcerpt ? excerpt : selectedText,
          }
        : undefined;
    if (input) {
      customPoemFromInput(input);
      source = input;
    }
  } catch {
    /* Confirmation waits for a valid text or excerpt. */
  }

  async function choose(poem: LibraryPoemSummary) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setDetailLoading(poem.id);
    setSelected(null);
    setError(null);
    setOriginal(false);
    setExcerpt('');
    try {
      const response = await fetch(`/api/poetry?id=${encodeURIComponent(poem.id)}`, {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('detail');
      const data = (await response.json()) as { poem: LibraryPoem };
      if (!controller.signal.aborted) {
        setSelected(data.poem);
        setDetailLoading(null);
        if (window.matchMedia('(max-width: 53.99rem)').matches) {
          requestAnimationFrame(() => {
            const preview = document.getElementById('picker-reading');
            preview?.focus({ preventScroll: true });
            preview?.scrollIntoView({ block: 'start' });
          });
        }
      }
    } catch {
      if (!controller.signal.aborted) {
        setError(t('poetry.detailError'));
        setDetailLoading(null);
      }
    }
  }

  async function confirmPoem() {
    // starting 用 ref 做同步锁，防止同一渲染周期内连续点击生成两个课程。
    if (!source || starting.current) return;
    starting.current = true;
    setPending(true);
    setError(null);
    try {
      const capabilities = await requireModelCapabilities();
      if (!capabilities || !courseGenerationUsable(capabilities))
        throw new Error(t('poetry.unavailable'));
      const run = await startClassicRun({
        customPoem: source,
        materialIds: [],
        interactive: false,
        taskEngine: false,
        capabilities,
      });
      router.push(`/generation-preview?run=${encodeURIComponent(run.id)}`);
    } catch (cause) {
      setError(
        cause instanceof RunApiError
          ? runApiErrorText(cause, t)
          : cause instanceof Error
            ? cause.message
            : t('poetry.failed'),
      );
      starting.current = false;
      setPending(false);
    }
  }

  function clearSelection() {
    detailRequest.current?.abort();
    setSelected(null);
    setDetailLoading(null);
    setError(null);
    setOriginal(false);
    setExcerpt('');
  }
  function changeQuery(value: string) {
    clearSelection();
    setQuery(value);
    setPage(1);
  }

  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <section className={styles.intro} aria-labelledby="picker-title">
        <p className={styles.eyebrow}>{t('poetry.step')}</p>
        <h1 id="picker-title">{t('poetry.title')}</h1>
        {missedQuery && !query && !collection && !manual ? (
          <p className={styles.searchMiss} role="status">
            诗库没有找到「{missedQuery}」。可以从下方选一首诗，或手动录入原文。
          </p>
        ) : (
          <p>{t('poetry.hint')}</p>
        )}
      </section>
      {selected && !manual && (
        <a href="#picker-reading" className={styles.quickRead}>
          已选《{selected.title}》 · 查看原文 ↓
        </a>
      )}
      <div className={styles.layout}>
        <section id="picker-library" className={styles.library} aria-label={t('poetry.source')}>
          <div className={styles.toolbar}>
            <label className={styles.collectionFilter}>
              <span>{t('poetry.collection')}</span>
              <select
                value={collection}
                disabled={pending}
                onChange={(event) => {
                  clearSelection();
                  setCollection(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">{t('poetry.allCollections')}</option>
                {(result?.collections ?? []).map((book) => (
                  <option value={book.name} key={book.name}>
                    {book.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className={styles.manualToggle}
              type="button"
              aria-pressed={manual}
              disabled={pending}
              onClick={() => {
                detailRequest.current?.abort();
                setDetailLoading(null);
                if (manual) setManual(false);
                else openManual();
                setError(null);
              }}
            >
              {manual ? t('poetry.returnLibrary') : t('poetry.custom')}
            </button>
          </div>
          {manual ? (
            <div className={styles.customFields}>
              <p>{t('poetry.customHint')}</p>
              <div className={styles.fieldRow}>
                <label>
                  {t('poetry.poemTitle')}
                  <input
                    maxLength={70}
                    ref={titleRef}
                    value={custom.title}
                    disabled={pending}
                    onChange={(event) => setCustom({ ...custom, title: event.target.value })}
                  />
                </label>
                <label>
                  {t('poetry.author')}
                  <input
                    maxLength={70}
                    value={custom.author}
                    disabled={pending}
                    onChange={(event) => setCustom({ ...custom, author: event.target.value })}
                  />
                </label>
              </div>
              <label>
                {t('poetry.text')}
                <textarea
                  rows={10}
                  maxLength={2000}
                  value={custom.text}
                  disabled={pending}
                  onChange={(event) => setCustom({ ...custom, text: event.target.value })}
                />
              </label>
              <p className={styles.meta}>{t('poetry.sourceHint')}</p>
            </div>
          ) : (
            <>
              <label className={styles.search}>
                <Search aria-hidden="true" />
                <input
                  type="search"
                  maxLength={100}
                  value={query}
                  disabled={pending}
                  placeholder={t('poetry.search')}
                  aria-label={t('poetry.search')}
                  onChange={(event) => changeQuery(event.target.value)}
                />
                {query && (
                  <button
                    type="button"
                    aria-label={t('poetry.clear')}
                    disabled={pending}
                    onClick={() => changeQuery('')}
                  >
                    <X />
                  </button>
                )}
              </label>
              <div className={styles.resultHeading} aria-live="polite">
                <Link
                  href={'/poets?' + new URLSearchParams({ mode: 'works', q: query, collection })}
                >
                  按作者、朝代或体裁筛选 →
                </Link>
                <span>
                  {loading
                    ? t('poetry.searching')
                    : result
                      ? t('poetry.resultCount', { count: result.total.toLocaleString() })
                      : '—'}
                </span>
              </div>
              {loading ? (
                <div className={styles.skeleton} aria-label={t('poetry.searching')} role="status">
                  {[0, 1, 2, 3].map((n) => (
                    <div key={n}>
                      <i />
                      <i />
                    </div>
                  ))}
                </div>
              ) : searchError ? (
                <div className={styles.notice} role="alert">
                  <p>{t('poetry.searchError')}</p>
                  <button type="button" onClick={() => setRetry(retry + 1)}>
                    {t('common.retry')}
                  </button>
                </div>
              ) : result?.poems.length ? (
                <div className={styles.results}>
                  {result.poems.map((poem, index) => {
                    const authorHref = poetBioHref(poem.author, poem.dynasty);
                    return (
                      <div key={poem.id} className={styles.poemRowWrap}>
                        <button
                          type="button"
                          className={styles.poemRow}
                          aria-pressed={selected?.id === poem.id}
                          disabled={pending}
                          onClick={() => {
                            setManual(false);
                            void choose(poem);
                          }}
                        >
                          <span className={styles.rowNumber}>
                            {String((page - 1) * 12 + index + 1).padStart(2, '0')}
                          </span>
                          <span className={styles.rowBody}>
                            <span className={styles.rowTitle}>
                              <strong>{poem.title}</strong>
                              <span>
                                {poem.dynasty ? `${poem.dynasty} · ` : ''}
                                {poem.author}
                              </span>
                            </span>
                            <span className={styles.snippet}>
                              {poem.matchedLine || poem.preview}
                            </span>
                            <span className={styles.collectionBadge}>{poem.collection}</span>
                          </span>
                          <span className={styles.rowArrow}>
                            {detailLoading === poem.id ? (
                              <LoaderCircle className={styles.spinner} />
                            ) : selected?.id === poem.id ? (
                              <Check />
                            ) : (
                              <ArrowRight />
                            )}
                          </span>
                        </button>
                        {authorHref && (
                          <Link
                            href={authorHref}
                            className={styles.rowAuthorLink}
                            title={`查看 ${poem.author} 的诗人传记`}
                          >
                            {poem.author} · 传
                          </Link>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className={styles.notice}>
                  <Search />
                  <p>{t('poetry.noMatch')}</p>
                  <button
                    type="button"
                    onClick={() => {
                      clearSelection();
                      setCollection('');
                      changeQuery('');
                    }}
                  >
                    浏览全部
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearSelection();
                      openManual();
                    }}
                  >
                    手动录入
                  </button>
                </div>
              )}
              {!loading && !searchError && result && result.total > result.pageSize && (
                <nav className={styles.pagination} aria-label={t('poetry.pagination')}>
                  <button
                    type="button"
                    disabled={pending || page === 1}
                    aria-label={t('poetry.previous')}
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft />
                  </button>
                  <span>
                    {page} / {Math.ceil(result.total / result.pageSize)}
                  </span>
                  <button
                    type="button"
                    disabled={pending || page * result.pageSize >= result.total}
                    aria-label={t('poetry.next')}
                    onClick={() => setPage(page + 1)}
                  >
                    <ChevronRight />
                  </button>
                </nav>
              )}
            </>
          )}
          <footer className={styles.sourceNote}>
            <span>
              {t('poetry.corpusCount', { count: result?.libraryTotal.toLocaleString() ?? '—' })}
            </span>
            <a
              href="https://github.com/chinese-poetry/chinese-poetry"
              target="_blank"
              rel="noreferrer"
            >
              chinese-poetry <ExternalLink />
            </a>
          </footer>
        </section>
        <section
          id="picker-reading"
          tabIndex={-1}
          className={styles.preview}
          aria-labelledby="selection-preview"
        >
          <div className={styles.previewHead}>
            <a className={styles.returnLibrary} href="#picker-library">
              ← 选篇
            </a>
            <h2 id="selection-preview">{t('poetry.preview')}</h2>
            {selected && !manual && (
              <Link
                href={
                  '/poems/' +
                  selected.id +
                  '?catalog=' +
                  encodeURIComponent(pickerHref + '&poemId=' + selected.id)
                }
              >
                读原诗
              </Link>
            )}
            {selected && !manual && (
              <button type="button" disabled={pending} onClick={() => setOriginal(!original)}>
                {original ? t('poetry.simplified') : t('poetry.original')}
              </button>
            )}
          </div>
          <div className={styles.paper} aria-live="polite">
            {detailLoading ? (
              <div className={styles.empty}>
                <LoaderCircle className={styles.spinner} />
                <p>{t('poetry.loadingText')}</p>
              </div>
            ) : (manual ? source : selected) ? (
              <>
                <span className={styles.paperMark} aria-hidden="true">
                  {selected && !manual ? selected.genre : '诗'}
                </span>
                <h3>
                  {manual ? custom.title : original ? selected!.original.title : selected!.title}
                </h3>
                <p className={styles.poet}>
                  {manual ? (
                    (() => {
                      const manualAuthor = custom.author?.trim() ?? '';
                      const href = poetBioHref(manualAuthor);
                      return href ? (
                        <Link
                          href={href}
                          className={styles.poetBioLink}
                          title={`查看 ${manualAuthor} 传记`}
                        >
                          {manualAuthor}
                          <span className={styles.poetBioTag}>小传 →</span>
                        </Link>
                      ) : (
                        manualAuthor || t('poetry.unknownAuthor')
                      );
                    })()
                  ) : (
                    <>
                      {[selected!.collection, selected!.dynasty].filter(Boolean).join(' · ')}
                      {(selected!.collection || selected!.dynasty) && selected!.author ? ' · ' : ''}
                      {(() => {
                        const displayAuthor = original
                          ? selected!.original.author
                          : selected!.author;
                        const href = poetBioHref(selected!.author, selected!.dynasty);
                        return href ? (
                          <Link
                            href={href}
                            className={styles.poetBioLink}
                            title={`查看 ${selected!.author} 的诗人传记`}
                          >
                            {displayAuthor}
                            <span className={styles.poetBioTag}>查看传记 →</span>
                          </Link>
                        ) : (
                          displayAuthor
                        );
                      })()}
                    </>
                  )}
                </p>
                <div className={styles.verses}>
                  {(manual
                    ? custom.text.split('\n')
                    : original
                      ? selected!.original.paragraphs
                      : selected!.paragraphs
                  ).map((verse, index) => (
                    <p key={index}>{verse}</p>
                  ))}
                </div>
                {selected && !manual && (
                  <a
                    className={styles.originalLink}
                    href={selected.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('poetry.sourceLink')} <ExternalLink />
                  </a>
                )}
              </>
            ) : (
              <div className={styles.empty}>
                <BookOpen />
                <h3>{t('poetry.emptyTitle')}</h3>
                <p>{t('poetry.empty')}</p>
              </div>
            )}
          </div>
          {selected && !manual && needsExcerpt && (
            <label className={styles.excerpt}>
              {t('poetry.excerptHint')}
              <textarea
                rows={4}
                maxLength={2000}
                value={excerpt}
                disabled={pending}
                onChange={(event) => setExcerpt(event.target.value)}
              />
            </label>
          )}
          <div className={styles.previewFoot}>
            {!manual &&
              !detailLoading &&
              selected &&
              /(?:^| · )枫桥夜泊$/u.test(selected.title) &&
              /(?:^|[）)\s])张继$/u.test(selected.author) && (
                <div className={styles.sampleChoice}>
                  <SampleClassroomButton label="打开《枫桥夜泊》完整样课" />
                  <p>样课采用「江枫渔火对愁眠」版本。下方可按所选原文生成课堂。</p>
                </div>
              )}
            <p>{t('poetry.confirmHint')}</p>
            <button
              type="button"
              className={styles.primary}
              disabled={!gateOpen || !source || pending || !!detailLoading}
              aria-busy={pending}
              onClick={() => void confirmPoem()}
            >
              {pending ? t('poetry.starting') : t('poetry.confirm')}
              {pending ? <LoaderCircle className={styles.spinner} /> : <ArrowRight />}
            </button>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
          </div>
        </section>
      </div>
      <MotuanCompanion hostSignal={{ scopeKey: 'poetry-picker' }} />
    </main>
  );
}
