'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { MotuanCompanion } from '@/components/poetry/motuan-companion';
import { SampleClassroomButton } from '@/components/poetry/sample-classroom-button';
import { RunApiError, runApiErrorText } from '@/lib/generation-run-client/api';
import { startClassicRun } from '@/lib/generation-run-client/start';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import {
  courseGenerationUsable,
  requireModelCapabilities,
} from '@/lib/model-settings/capabilities';
import { poetBioHref } from '@/lib/poetry/author-types';
import { customPoemFromInput, type CustomPoemInput } from '@/lib/poetry/catalog';
import { readLibraryFilters, type LibraryFilters } from '@/lib/poetry/library-filters';
import type { LibraryPoem, PoetrySearchResult } from '@/lib/poetry/library-types';
import { looksLikeThemeOrQuestion } from '@/lib/poetry/query-denoise';
import styles from './poetry-picker.module.css';

type Props = {
  initial: {
    query: string;
    followups?: string[];
    collection: string;
    page: number;
    poemId: string;
    missed: string;
    manual: boolean;
    sourceText: boolean;
    advanced: boolean;
    filters: LibraryFilters;
  };
  facets: { dynasties: string[]; genres: string[] };
  initialResult?: PoetrySearchResult | null;
  initialPoem?: LibraryPoem | null;
};

function buildSearchTerms(
  query: string,
  followups: string[],
  collection: string,
  page: number,
  filters: LibraryFilters,
): URLSearchParams {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  for (const item of followups) params.append('followup', item);
  if (collection) params.set('collection', collection);
  if (page > 1) params.set('page', String(page));
  for (const [key, value] of Object.entries(filters)) {
    if (value && (key !== 'field' || value !== 'all')) params.set(key, value);
  }
  return params;
}

function Options({ values, current, all }: { values: string[]; current: string; all: string }) {
  return (
    <>
      <option value="">{all}</option>
      {[...new Set([...values, current].filter(Boolean))].map((value) => (
        <option key={value} value={value}>
          {value}
        </option>
      ))}
    </>
  );
}

export function PoetryPicker({ initial, facets, initialResult, initialPoem }: Props) {
  const router = useRouter();
  const { t } = useI18n();
  const gateOpen = useAccessCodeGateOpen();
  const authLoaded = useShijingAuth((state) => state.loaded);
  const authMode = useShijingAuth((state) => state.mode);
  const authUser = useShijingAuth((state) => state.user);
  const signedIn = authMode === 'user' && Boolean(authUser);
  const guestCannotCreate = authLoaded && !signedIn;
  const starting = useRef(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(initial.query);
  const [query, setQuery] = useState(initial.query);
  const [followups, setFollowups] = useState<string[]>(initial.followups ?? []);
  const [followupDraft, setFollowupDraft] = useState('');
  const [collection, setCollection] = useState(initial.collection);
  const [filters, setFilters] = useState(initial.filters);
  const [page, setPage] = useState(initial.page);
  const [manual, setManual] = useState(initial.manual);
  const [advanced, setAdvanced] = useState(
    initial.advanced ||
      Boolean(
        initial.filters.author ||
        initial.filters.dynasty ||
        initial.filters.genre ||
        initial.filters.field !== 'all',
      ),
  );
  const [chosenId, setChosenId] = useState(initial.poemId);
  const [sourceText, setSourceText] = useState(initial.sourceText);
  const [custom, setCustom] = useState<CustomPoemInput>({
    title: initial.manual ? initial.query.slice(0, 70) : '',
    author: '',
    text: '',
  });
  const [excerpt, setExcerpt] = useState('');
  const [retry, setRetry] = useState(0);
  const [detailRetry, setDetailRetry] = useState(0);
  const [searchCache] = useState(() => {
    const map = new Map<string, PoetrySearchResult>();
    if (initialResult) {
      const initialTerms = buildSearchTerms(
        initial.query,
        initial.followups ?? [],
        initial.collection,
        initial.page,
        initial.filters,
      ).toString();
      map.set(initialTerms, initialResult);
    }
    return map;
  });
  const [detailCache] = useState(() => {
    const map = new Map<string, LibraryPoem>();
    const initialSelectedId = initial.manual
      ? ''
      : initial.poemId || initialResult?.poems[0]?.id || '';
    if (initialPoem && initialSelectedId && initialPoem.id === initialSelectedId) {
      map.set(initialSelectedId, initialPoem);
    }
    return map;
  });
  const [searchState, setSearchState] = useState<{
    key: string;
    result: PoetrySearchResult | null;
  }>();
  const [detailState, setDetailState] = useState<{ id: string; poem: LibraryPoem | null }>();
  const [pending, setPending] = useState(false);
  const [pendingLabel, setPendingLabel] = useState('正在准备课堂…');
  const [error, setError] = useState('');
  const [generationUnavailable, setGenerationUnavailable] = useState(false);
  const [loginPrompted, setLoginPrompted] = useState(false);

  const params = buildSearchTerms(query, followups, collection, page, filters);
  const terms = params.toString();
  const requestKey = terms + '|' + retry;
  const cachedSearch = retry === 0 ? searchCache.get(terms) : undefined;
  const result = searchState?.key === requestKey ? searchState.result : cachedSearch;
  const searching = result === undefined;
  const selectedId = manual ? '' : chosenId || result?.poems[0]?.id || '';
  const detailKey = selectedId + '|' + detailRetry;
  const cachedDetail = detailRetry === 0 && selectedId ? detailCache.get(selectedId) : undefined;
  const selected =
    selectedId && detailState?.id === detailKey ? detailState.poem : cachedDetail;
  const detailLoading = Boolean(selectedId && selected === undefined);

  useEffect(() => {
    if (retry === 0 && searchCache.has(terms)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    let active = true;
    void fetch('/api/poetry?' + terms, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('search');
        return (await response.json()) as PoetrySearchResult;
      })
      .then((data) => {
        if (!active) return;
        searchCache.set(terms, data);
        setSearchState({ key: requestKey, result: data });
      })
      .catch(() => {
        if (!active) return;
        setSearchState({ key: requestKey, result: null });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [requestKey, terms, retry, searchCache]);

  useEffect(() => {
    if (!selectedId) return;
    if (detailRetry === 0 && detailCache.has(selectedId)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    let active = true;
    void fetch('/api/poetry?' + new URLSearchParams({ id: selectedId }), {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('detail');
        const { poem } = (await response.json()) as { poem: LibraryPoem };
        return poem;
      })
      .then((poem) => {
        if (!active) return;
        detailCache.set(selectedId, poem);
        setDetailState({ id: detailKey, poem });
      })
      .catch(() => {
        if (!active) return;
        setDetailState({ id: detailKey, poem: null });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [selectedId, detailKey, detailRetry, detailCache]);

  const reading = selected ? (sourceText ? selected.original : selected) : null;
  if (selectedId) params.set('poemId', selectedId);
  if (sourceText && selectedId) params.set('text', 'source');
  if (manual) params.set('manual', '1');
  if (initial.missed && query === initial.missed && !selectedId)
    params.set('missed', initial.missed);
  if (advanced) params.set('advanced', '1');
  const href = params.size ? '/poems?' + params : '/poems';
  useEffect(() => {
    const next = href + location.hash;
    if (location.pathname + location.search + location.hash !== next) {
      window.history.replaceState(null, '', next);
    }
  }, [href]);

  const title = manual ? custom.title.trim() : (reading?.title ?? '');
  const author = manual ? (custom.author?.trim() ?? '') : (reading?.author ?? '');
  const prefixedAuthor = selected?.author.match(
    /^[（(](先秦|两汉|汉|魏晋|南北朝|隋|唐|五代|宋|元|明|清)[）)]\s*(.+)$/u,
  );
  const authorHref =
    selected &&
    poetBioHref(prefixedAuthor?.[2] ?? selected.author, selected.dynasty || prefixedAuthor?.[1]);
  const verses = manual ? custom.text.split(/\r?\n/) : (reading?.paragraphs ?? []);
  const poemText = verses.join('\n');
  const needsExcerpt =
    !manual &&
    Boolean(
      reading &&
      (poemText.length > 2000 ||
        verses
          .join('\n')
          .split(/(?<=[，。！？；!?;])|\r?\n/u)
          .filter((part) => part.trim()).length > 32 ||
        reading.title.length > 70),
    );
  const comparable = Boolean(
    selected &&
    (selected.original.title !== selected.title ||
      selected.original.author !== selected.author ||
      selected.original.paragraphs.join('\n') !== selected.paragraphs.join('\n')),
  );
  const isSample = Boolean(
    selected &&
    /(?:^| · )枫桥夜泊$/u.test(selected.title) &&
    /(?:^|[）)\s])张继$/u.test(selected.author),
  );
  const variant =
    isSample &&
    (selected?.paragraphs.some((verse) => verse.includes('江枫渔父'))
      ? '本篇作「江枫渔父」。样课作「江枫渔火」。'
      : '样课采用「江枫渔火对愁眠」版本。');
  let source: CustomPoemInput | undefined;
  if (title && poemText.trim()) {
    const input = {
      title: title.slice(0, 70),
      author: author.slice(0, 70),
      text: needsExcerpt ? excerpt : poemText,
    };
    try {
      customPoemFromInput(input);
      source = input;
    } catch {
      /* Wait for valid text. */
    }
  }

  function resetChoice() {
    setChosenId('');
    setSourceText(false);
    setExcerpt('');
    setError('');
  }

  function runSearch(value: string) {
    resetChoice();
    setManual(false);
    setQuery(value.trim());
    setFollowups([]);
    setFollowupDraft('');
    setPage(1);
  }

  function addFollowup(raw: string) {
    const cleaned = raw.trim().slice(0, 80);
    if (!cleaned || !query.trim() || followups.length >= 6 || followups.includes(cleaned)) return;
    resetChoice();
    setManual(false);
    setPage(1);
    setFollowups((prev) => [...prev, cleaned].slice(0, 6));
    setFollowupDraft('');
  }

  function removeFollowup(index: number) {
    resetChoice();
    setPage(1);
    setFollowups((prev) => prev.filter((_, i) => i !== index));
  }

  function clearFollowups() {
    resetChoice();
    setPage(1);
    setFollowups([]);
    setFollowupDraft('');
  }

  function applyAdvanced(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFilters(readLibraryFilters((key) => String(form.get(key) ?? '')));
    runSearch(draft);
  }

  function openManual() {
    if (!custom.title && !custom.text && !custom.author) {
      setCustom({ title: (query || initial.missed).slice(0, 70), author: '', text: '' });
    }
    setManual(true);
    setError('');
    requestAnimationFrame(() => titleInput.current?.focus());
  }

  async function confirmPoem() {
    if (!source || starting.current) return;
    if (guestCannotCreate) {
      setLoginPrompted(true);
      setGenerationUnavailable(true);
      setError('请先登录账号后再生成专属课堂；未登录时可先体验《枫桥夜泊》样课。');
      return;
    }
    starting.current = true;
    setPending(true);
    setPendingLabel('正在检查生成服务…');
    setError('');
    setGenerationUnavailable(false);
    setLoginPrompted(false);
    try {
      const capabilities = await requireModelCapabilities();
      if (!capabilities || !courseGenerationUsable(capabilities)) {
        setGenerationUnavailable(true);
        throw new Error('当前无法使用课堂生成模型。你可以继续阅读，或体验《枫桥夜泊》样课。');
      }
      setPendingLabel('正在创建课堂…');
      const run = await startClassicRun({
        customPoem: source,
        materialIds: [],
        interactive: false,
        taskEngine: false,
        capabilities,
      });
      setPendingLabel('正在进入生成页面…');
      router.push('/generation-preview?' + new URLSearchParams({ run: run.id }));
    } catch (cause) {
      if (cause instanceof RunApiError && cause.status === 401) {
        setLoginPrompted(true);
        setGenerationUnavailable(true);
      }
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

  return (
    <main className={styles.page} lang="zh-CN">
      <header className={styles.masthead}>
        <h1>选诗</h1>
        <form
          role="search"
          aria-label="选诗检索"
          className={styles.search}
          onSubmit={(event) => {
            event.preventDefault();
            runSearch(draft);
          }}
        >
          <Search size={21} aria-hidden="true" />
          <input
            type="search"
            aria-label="诗名、作者或诗句"
            placeholder="搜诗名、作者、诗句，或描述想找的主题与意境"
            value={draft}
            maxLength={100}
            disabled={pending}
            onChange={(event) => setDraft(event.target.value)}
          />
          {draft && (
            <button
              type="button"
              className={styles.clear}
              disabled={pending}
              aria-label="清除搜索词"
              onClick={() => {
                setDraft('');
                runSearch('');
              }}
            >
              <X size={17} />
            </button>
          )}
          <button type="submit" className={styles.searchButton} disabled={pending}>
            搜索
          </button>
        </form>
      </header>
      <div className={styles.spread}>
        <section
          id="picker-library"
          className={styles.directory}
          aria-labelledby="picker-directory-title"
        >
          <div className={styles.sectionHeading}>
            <h2 id="picker-directory-title">{manual ? '录入原文' : '诗笺目录'}</h2>
            <button
              className={styles.textButton}
              type="button"
              disabled={pending}
              onClick={() => {
                if (manual) {
                  setManual(false);
                  setError('');
                } else openManual();
              }}
            >
              {manual ? '返回诗库' : '手动录入'}
            </button>
          </div>
          {manual ? (
            <div className={styles.manualFields}>
              <label>
                诗名
                <input
                  ref={titleInput}
                  required
                  maxLength={70}
                  value={custom.title}
                  disabled={pending}
                  onChange={(event) => setCustom({ ...custom, title: event.target.value })}
                />
              </label>
              <label>
                作者（可选）
                <input
                  maxLength={70}
                  value={custom.author}
                  disabled={pending}
                  onChange={(event) => setCustom({ ...custom, author: event.target.value })}
                />
              </label>
              <label>
                原文
                <textarea
                  required
                  rows={8}
                  maxLength={2000}
                  value={custom.text}
                  disabled={pending}
                  onChange={(event) => setCustom({ ...custom, text: event.target.value })}
                />
              </label>
            </div>
          ) : (
            <>
              <div className={styles.directoryFilters}>
                <label>
                  诗集
                  <select
                    aria-label="诗集"
                    value={collection}
                    disabled={pending}
                    onChange={(event) => {
                      setCollection(event.target.value);
                      setPage(1);
                      resetChoice();
                    }}
                  >
                    <Options
                      values={searchState?.result?.collections.map((book) => book.name) ?? []}
                      current={collection}
                      all="全部诗集"
                    />
                  </select>
                </label>
                <button
                  type="button"
                  className={styles.filterToggle}
                  aria-expanded={advanced}
                  aria-controls="advanced-poem-filter"
                  disabled={pending}
                  onClick={() => setAdvanced(!advanced)}
                >
                  高级筛选
                </button>
                {advanced && (
                  <form
                    id="advanced-poem-filter"
                    key={JSON.stringify(filters)}
                    className={styles.advancedForm}
                    onSubmit={applyAdvanced}
                  >
                    <label>
                      朝代
                      <select
                        name="dynasty"
                        aria-label="朝代"
                        defaultValue={filters.dynasty}
                        disabled={pending}
                      >
                        <Options values={facets.dynasties} current={filters.dynasty} all="不限" />
                      </select>
                    </label>
                    <label>
                      体裁
                      <select
                        name="genre"
                        aria-label="体裁"
                        defaultValue={filters.genre}
                        disabled={pending}
                      >
                        <Options values={facets.genres} current={filters.genre} all="不限" />
                      </select>
                    </label>
                    <label>
                      限定作者
                      <input
                        name="author"
                        placeholder="完整姓名"
                        maxLength={70}
                        defaultValue={filters.author}
                        disabled={pending}
                      />
                    </label>
                    <label>
                      检索范围
                      <select
                        name="field"
                        aria-label="检索范围"
                        defaultValue={filters.field}
                        disabled={pending}
                      >
                        <option value="all">不限</option>
                        <option value="title">篇名</option>
                        <option value="author">作者</option>
                        <option value="verse">诗句</option>
                      </select>
                    </label>
                    <button
                      className={styles.textButton}
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        setFilters(readLibraryFilters(() => null));
                        runSearch(draft);
                      }}
                    >
                      清除筛选
                    </button>
                    <button type="submit" className={styles.secondary} disabled={pending}>
                      应用筛选
                    </button>
                  </form>
                )}
              </div>
              {(result?.semantic || followups.length > 0) && (
                <section className={styles.semanticCard} aria-label="诗意寻诗与多轮追问">
                  <div className={styles.semanticHeader}>
                    <span className={styles.semanticBadge}>
                      {result?.semantic?.mode === 'denoised' ? '智能提取' : '诗意理解'}
                    </span>
                    <span className={styles.semanticSummary}>
                      {searching
                        ? '正在领会补充要求并重排诗笺…'
                        : (result?.semantic?.summary ?? '正在按多轮条件为你寻诗')}
                    </span>
                    {followups.length > 0 && (
                      <button
                        type="button"
                        className={styles.semanticReset}
                        disabled={pending || searching}
                        onClick={clearFollowups}
                      >
                        重置追问
                      </button>
                    )}
                  </div>
                  {result?.semantic?.answer && (
                    <p className={styles.semanticAnswer}>{result.semantic.answer}</p>
                  )}
                  {result?.semantic?.poetName && poetBioHref(result.semantic.poetName) && (
                    <div className={styles.semanticPoetRow}>
                      <Link href={poetBioHref(result.semantic.poetName)!}>
                        前往诗人列传 · {result.semantic.poetName} →
                      </Link>
                    </div>
                  )}
                  {followups.length > 0 && (
                    <div className={styles.followupTrail} aria-label="已追加的寻诗条件">
                      {followups.map((item, idx) => (
                        <span key={`${item}-${idx}`} className={styles.followupPill}>
                          <span>补充：{item}</span>
                          <button
                            type="button"
                            aria-label={`移除条件 ${item}`}
                            disabled={pending || searching}
                            onClick={() => removeFollowup(idx)}
                          >
                            <X size={12} aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <form
                    className={styles.followupForm}
                    onSubmit={(event) => {
                      event.preventDefault();
                      addFollowup(followupDraft);
                    }}
                  >
                    <input
                      type="text"
                      aria-label="继续补充寻诗要求"
                      placeholder={
                        followups.length >= 6
                          ? '已达 6 轮追问上限，可移除旧条件或重新搜索'
                          : '继续描述要求，如「带雨雪意象」「换成宋词」「更小众些」…'
                      }
                      maxLength={80}
                      value={followupDraft}
                      disabled={pending || searching || followups.length >= 6}
                      onChange={(event) => setFollowupDraft(event.target.value)}
                    />
                    <button
                      type="submit"
                      className={styles.followupSubmit}
                      disabled={
                        pending || searching || !followupDraft.trim() || followups.length >= 6
                      }
                    >
                      细化寻诗
                    </button>
                  </form>
                  {result?.semantic?.suggestedFollowups &&
                    result.semantic.suggestedFollowups.length > 0 &&
                    followups.length < 6 && (
                      <div className={styles.followupSuggestions} aria-label="快捷追问建议">
                        {result.semantic.suggestedFollowups
                          .filter((chip) => !followups.includes(chip))
                          .map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              className={styles.followupChip}
                              disabled={pending || searching}
                              onClick={() => addFollowup(chip)}
                            >
                              + {chip}
                            </button>
                          ))}
                      </div>
                    )}
                </section>
              )}
              <div className={styles.resultHeading} role="status">
                {searching
                  ? followups.length > 0 || looksLikeThemeOrQuestion(query)
                    ? '正在领会诗意并从诗库匹配…'
                    : '正在检索…'
                  : result
                    ? [
                        query && '「' + query + '」',
                        filters.dynasty,
                        filters.genre,
                        filters.author,
                        result.total.toLocaleString('zh-CN') + ' 首',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : '诗库暂时无法读取'}
              </div>
              {searching ? (
                <div className={styles.skeleton} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
              ) : !result ? (
                <p className={styles.listMessage} role="alert">
                  诗库暂时无法读取。{' '}
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={() => setRetry(retry + 1)}
                  >
                    重试检索
                  </button>
                </p>
              ) : result.poems.length === 0 ? (
                <div className={styles.listMessage}>
                  <p>
                    {query ? '试试部分诗句，或用作者和篇名组合查询。' : '此处没有符合条件的诗作。'}
                  </p>
                  <button type="button" className={styles.secondary} onClick={openManual}>
                    手动录入原文
                  </button>
                </div>
              ) : (
                <ol className={styles.results} start={(page - 1) * result.pageSize + 1}>
                  {result.poems.map((poem, index) => (
                    <li key={poem.id}>
                      <button
                        type="button"
                        className={styles.row}
                        aria-pressed={selectedId === poem.id}
                        aria-controls="picker-reading"
                        disabled={pending}
                        onClick={() => {
                          setChosenId(poem.id);
                          setSourceText(false);
                          setExcerpt('');
                          setError('');
                        }}
                      >
                        <span className={styles.rowNumber} aria-hidden="true">
                          {String((page - 1) * result.pageSize + index + 1).padStart(2, '0')}
                        </span>
                        <span className={styles.rowCopy}>
                          <strong>{poem.title}</strong>
                          <small>
                            {[poem.author, poem.dynasty, poem.collection]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                          <span className={styles.snippet}>{poem.matchedLine || poem.preview}</span>
                          {poem.semanticReason && (
                            <span className={styles.semanticReason}>{poem.semanticReason}</span>
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
              {result && (page > 1 || result.total > result.pageSize) && (
                <nav className={styles.pagination} aria-label="选诗结果分页">
                  <button
                    type="button"
                    disabled={pending || page === 1}
                    onClick={() => {
                      resetChoice();
                      setPage(page - 1);
                    }}
                  >
                    <ChevronLeft size={16} />
                    上一页
                  </button>
                  <span>
                    {page} / {Math.max(page, Math.ceil(result.total / result.pageSize))}
                  </span>
                  <button
                    type="button"
                    disabled={pending || page >= 10000 || page * result.pageSize >= result.total}
                    onClick={() => {
                      resetChoice();
                      setPage(page + 1);
                    }}
                  >
                    下一页
                    <ChevronRight size={16} />
                  </button>
                </nav>
              )}
            </>
          )}
        </section>
        <section
          id="picker-reading"
          className={styles.reading}
          aria-labelledby="picker-reading-title"
        >
          <div className={styles.sectionHeading}>
            <h2 id="picker-reading-title">展卷阅读</h2>
            {comparable && (
              <div className={styles.writingModes} aria-label="文字版本">
                <button
                  type="button"
                  aria-pressed={!sourceText}
                  disabled={pending}
                  onClick={() => {
                    setSourceText(false);
                    setExcerpt('');
                    setError('');
                  }}
                >
                  简体
                </button>
                <button
                  type="button"
                  aria-pressed={sourceText}
                  disabled={pending}
                  onClick={() => {
                    setSourceText(true);
                    setExcerpt('');
                    setError('');
                  }}
                >
                  底本文字
                </button>
              </div>
            )}
          </div>
          <div className={styles.paper} aria-live="polite">
            {detailLoading ? (
              <div className={styles.empty}>
                <LoaderCircle className={styles.spinner} /> 正在展开原文…
              </div>
            ) : selected === null ? (
              <div className={styles.empty}>
                <p>暂时无法读取所选原文。</p>
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => setDetailRetry(detailRetry + 1)}
                >
                  重试读取
                </button>
              </div>
            ) : selected || (manual && (title || poemText.trim())) ? (
              <>
                <h3>{title || '未题名'}</h3>
                <p className={styles.byline}>
                  {[author || '作者未录', selected?.dynasty, selected?.collection, selected?.genre]
                    .filter(Boolean)
                    .join(' · ')}
                  {' · '}
                  {manual ? '手动录入' : '馆藏题录'}
                </p>
                <div
                  className={styles.verses}
                  tabIndex={verses.length > 5 ? 0 : undefined}
                  aria-label="诗词原文"
                  role="region"
                >
                  {verses.map((verse, index) => (
                    <p key={index}>{verse || '\u00A0'}</p>
                  ))}
                </div>
                {verses.length > 5 && <p className={styles.scrollHint}>上下滚动阅读全文</p>}
                {selected && (
                  <a
                    href={selected.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.source}
                  >
                    原文出处 · 馆藏号 {selected.id.slice(-8)} <ExternalLink size={14} />
                  </a>
                )}
              </>
            ) : (
              <div className={styles.empty}>
                <BookOpen size={34} aria-hidden="true" />
                <p>
                  {manual
                    ? '左页录入后，可在这里核对诗文。'
                    : searching
                      ? '正在检索诗库…'
                      : '选择诗笺，在这里翻阅原文。'}
                </p>
              </div>
            )}
          </div>
          {(selected || manual) && (
            <div className={styles.actions}>
              {variant && <p className={styles.variant}>{variant}</p>}
              {needsExcerpt && (
                <label className={styles.excerpt}>
                  原文较长，请填写要用于课堂的摘录。
                  <textarea
                    maxLength={2000}
                    rows={3}
                    value={excerpt}
                    disabled={pending}
                    onChange={(event) => setExcerpt(event.target.value)}
                  />
                </label>
              )}
              {!source && title && (needsExcerpt ? excerpt.trim() : poemText.trim()) && (
                <p className={styles.variant}>
                  每节课堂最多使用 32 句，请缩短{needsExcerpt ? '摘录' : '录入原文'}。
                </p>
              )}
              <div className={styles.actionRow}>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={!gateOpen || !source || pending}
                  aria-busy={pending}
                  onMouseEnter={() => {
                    if (!guestCannotCreate) router.prefetch('/generation-preview');
                  }}
                  onFocus={() => {
                    if (!guestCannotCreate) router.prefetch('/generation-preview');
                  }}
                  onClick={() => void confirmPoem()}
                >
                  {pending
                    ? pendingLabel
                    : manual
                      ? '用录入原文生成课堂'
                      : needsExcerpt
                        ? '按摘录生成课堂'
                        : '用此版本生成课堂'}
                  {pending ? (
                    <LoaderCircle className={styles.spinner} size={16} />
                  ) : (
                    <ArrowRight size={17} />
                  )}
                </button>
                {selected && (
                  <Link
                    href={'/poems/' + selected.id + '?' + new URLSearchParams({ catalog: href })}
                    className={styles.secondary}
                  >
                    <BookOpen size={15} aria-hidden="true" />
                    独立读原诗
                  </Link>
                )}
                {isSample && (
                  <SampleClassroomButton label="进入完整样课" className={styles.secondary} />
                )}
              </div>
              {selected && authorHref && (
                <nav className={styles.readingLinks} aria-label="此篇相关入口">
                  <Link
                    href={
                      authorHref +
                      (authorHref.includes('?') ? '&' : '?') +
                      new URLSearchParams({ catalog: href })
                    }
                  >
                    查看诗人小传
                  </Link>
                </nav>
              )}
              {error && !(loginPrompted && signedIn) && (
                <div className={styles.error} role="alert">
                  <span>{error}</span>
                  {loginPrompted && !signedIn && (
                    <ShijingAuthMenu
                      compact
                      hideAvatar
                      triggerLabel="立即登录 / 注册"
                      triggerClassName={styles.primary}
                    />
                  )}
                  {generationUnavailable && !isSample && (
                    <SampleClassroomButton label="体验《枫桥夜泊》样课" className={styles.secondary} />
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
      <MotuanCompanion pageRole="picker" hostSignal={{ scopeKey: 'poetry-picker' }} />
    </main>
  );
}
