'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  LoaderCircle,
  MapPin,
  ScrollText,
  Search,
  X,
} from 'lucide-react';
import type { PoetAuthorDetailResult } from '@/lib/poetry/author-types';
import { BiographyPeriods } from '@/components/poetry/period-works';
import type { YunjianQuotedExcerpt } from '@/components/poetry/yunjian-study-agent';
import { buildPoetryMapHref, findGeoLandmarksInText } from '@/lib/poetry/geo-gazetteer';
import { findPoetItinerary, type PoetItinerary } from '@/lib/poetry/poet-itineraries';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  biographyGeography,
  biographyMapHref,
  biographyPoemLinks,
  sameBiographyDynasty,
} from '@/lib/poetry/biography-geography';
import styles from '../poets.module.css';
import { ReadingNotesDock } from '@/components/poetry/study-notes/reading-notes-dock';
import { requestReadingNotebookExcerpt } from '@/lib/poetry/notebook-client';
import type { NotebookSource } from '@/lib/poetry/notebook-types';
import { PoemNotebookButton } from '@/components/poetry/study-notes/poem-notebook-button';

const MotuanCompanion = dynamic(
  () => import('@/components/poetry/motuan-companion').then((mod) => mod.MotuanCompanion),
  { ssr: false },
);
const YunjianStudyAgent = dynamic(
  () => import('@/components/poetry/yunjian-study-agent').then((mod) => mod.YunjianStudyAgent),
  { ssr: false },
);

function extractMentionedPoemTitles(text: string, limit = 2): string[] {
  const seen = new Set<string>();
  const matches = text.matchAll(/《([^《》\n]{1,16})》/gu);
  for (const match of matches) {
    const title = match[1]?.trim();
    if (title && !/传记|诗集|全集|文集|全唐诗|全宋词|新唐书|旧唐书|宋史/u.test(title)) {
      seen.add(title);
      if (seen.size >= limit) break;
    }
  }
  return [...seen];
}

function BiographySentence({
  sentence,
  author,
  original,
  works,
  onAskSentence,
  itinerary,
  notebookSource,
}: {
  itinerary: PoetItinerary | null;
  notebookSource: Omit<NotebookSource, 'id'>;
  sentence: ReturnType<typeof biographyGeography>[number];
  author: PoetAuthorDetailResult['author'];
  original: boolean;
  works: PoetAuthorDetailResult['poems'];
  onAskSentence: (excerpt: YunjianQuotedExcerpt) => void;
}) {
  const [open, setOpen] = useState(false);
  const context = {
    poet: author.name,
    dynasty: author.dynasty,
    original,
    sentenceId: sentence.id,
    excerpt: sentence.text,
  };
  const from = `/poets/${encodeURIComponent(author.name)}?dynasty=${encodeURIComponent(author.dynasty)}${original ? '&original=1' : ''}#${sentence.id}`;
  const places = [
    ...new Map(sentence.mentions.map((m) => [m.place.id + ':' + (m.stopId ?? ''), m])).values(),
  ];
  const choices = [
    ...sentence.eventStopIds.flatMap((stopId) => {
      if (places.some((mention) => mention.stopId === stopId)) return [];
      const stop = itinerary?.stops.find((item) => item.id === stopId);
      return stop ? [{
        kind: 'event' as const,
        label: `查看${author.name}此期行迹：${stop.visitLabel ?? stop.stageNote}`,
        detail: `${stop.yearLabel} · 生平事件`,
        href: biographyMapHref({ ...context, stopIds: [stopId] }),
      }] : [];
    }),
    ...places.map((mention) => {
      const stop = mention.stopId
        ? itinerary?.stops.find((item) => item.id === mention.stopId)
        : undefined;
      return {
        kind: stop ? 'event' as const : 'place' as const,
        label: stop
          ? `查看此期行迹：${stop.visitLabel ?? stop.stageNote}`
          : `查看地点：${mention.text}`,
        detail: stop ? `${stop.yearLabel} · 生平事件` : mention.relation,
        href: biographyMapHref({ ...context, mention }),
      };
    }),
    ...biographyPoemLinks(sentence.text, author.name, from, works).map((item) => ({
      kind: 'verse' as const,
      label: item.verse,
      detail: '诗句地理',
      href: item.href,
    })),
  ];
  const stopIds = [...new Set(places.flatMap((m) => (m.stopId ? [m.stopId] : [])))];
  const journeyHref =
    stopIds.length > 1 && /(?:自|从).+(?:赴|至|往|迁|徙)|(?:赴|迁往|迁至|徙至)/u.test(sentence.text)
      ? biographyMapHref({ ...context, stopIds })
      : null;
  const selectedText = () => Boolean(window.getSelection()?.toString());
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <span
          id={sentence.id}
          role="button"
          tabIndex={0}
          className={`${styles.bioSentence} ${styles.bioGeoSentence}`}
          aria-label={`传记句子操作：${sentence.text}`}
          onClick={(event) => {
            if (selectedText()) event.preventDefault();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          {sentence.text}
        </span>
      </PopoverTrigger>
      <PopoverContent
        className={styles.bioGeoChooser}
        align="start"
        aria-label="选择本句操作"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <strong>摘录与伴读</strong>
        <p>{sentence.text}</p>
        <div className={styles.bioGeoChoices}>
          <button type="button" className={styles.bioGeoAskBtn} onClick={() => {
            setOpen(false);
            requestReadingNotebookExcerpt({ ...notebookSource, text: sentence.text,
              label: `诗人传记 · ${author.name} · ${original ? '原书繁体' : '简体校读'}` });
          }}>
            <span>摘录到札记</span><small>收入当前札记</small>
          </button>
          {choices.map((choice) => (
            <a
              key={choice.href}
              href={choice.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
            >
              <span>{choice.label}</span>
              <small>{choice.detail} ↗</small>
            </a>
          ))}
          {journeyHref && (
            <a
              href={journeyHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
            >
              查看这段行程 ↗
            </a>
          )}
          <button
            type="button"
            className={styles.bioGeoAskBtn}
            onClick={() => {
              setOpen(false);
              onAskSentence({ id: sentence.id, text: sentence.text });
            }}
          >
            <span>请云间先生解读本句</span>
            <small>史传伴读 →</small>
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function PoetBiography({ initialData, initialItinerary, back = '/poets' }: {
  readonly initialData: PoetAuthorDetailResult;
  readonly initialItinerary?: PoetItinerary | null;
  readonly back?: string;
}) {
  const [data, setData] = useState<PoetAuthorDetailResult>(initialData);
  const [poemQueryInput, setPoemQueryInput] = useState(initialData.query);
  const [activePoemQuery, setActivePoemQuery] = useState(initialData.query);
  const [loadingPoems, setLoadingPoems] = useState(false);
  const searchParams = useSearchParams();
  const [showOriginal, setShowOriginal] = useState(searchParams.get('original') === '1');
  const [yunjianOpen, setYunjianOpen] = useState(false);
  const [quotedExcerpt, setQuotedExcerpt] = useState<YunjianQuotedExcerpt | null>(null);

  const { author, alternates, poems, totalPoems, page, pageSize } = data;
  const candidate = initialItinerary?.name === author.name ? initialItinerary : findPoetItinerary(author.name);
  const itinerary = candidate && (!author.dynasty || sameBiographyDynasty(candidate.dynasty,author.dynasty)) ? candidate : null;
  const hasDistinctOriginal =
    Boolean(author.bioOriginal) && author.bioOriginal.trim() !== author.bio.trim();

  const handleAskSentence = useCallback((excerpt: YunjianQuotedExcerpt) => {
    setQuotedExcerpt(excerpt);
    setYunjianOpen(true);
  }, []);

  const bioContextText = useMemo(() => {
    const bioBody = (showOriginal && hasDistinctOriginal ? author.bioOriginal : author.bio).slice(
      0,
      2600,
    );
    const sampleTitles = poems
      .slice(0, 12)
      .map((p) => `《${p.title}》`)
      .join('、');
    return [
      `诗人：${author.dynasty ? `${author.dynasty} · ` : ''}${author.name}`,
      author.sources.length ? `文献来源：${author.sources.join('、')}` : '',
      `馆藏作品数：${author.poemCount} 首`,
      bioBody ? `小传正文：\n${bioBody}` : '（馆藏暂未收录独立小传正文）',
      sampleTitles ? `馆藏部分作品：${sampleTitles}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }, [author, showOriginal, hasDistinctOriginal, poems]);

  const bioQuickPrompts = useMemo(
    () => [
      `用三句话梳理${author.name}一生的命运转折`,
      `${author.name}不同时期的诗风是怎么变化的？`,
      `${author.name}与同时代哪些诗人交游最深？`,
      `结合生平推荐最值得读的三首${author.name}代表作`,
    ],
    [author.name],
  );

  const bioPagePath = `/poets/${encodeURIComponent(author.name)}${author.dynasty ? `?dynasty=${encodeURIComponent(author.dynasty)}` : ''}`;
  const biography = useMemo(
    () =>
      biographyGeography(
        showOriginal && hasDistinctOriginal ? author.bioOriginal : author.bio,
        author.name,
        author.dynasty,
        itinerary,
      ),
    [
      showOriginal,
      hasDistinctOriginal,
      author.bioOriginal,
      author.bio,
      author.name,
      author.dynasty,
      itinerary,
    ],
  );

  const fetchPoems = useCallback(
    async (nextQ: string, nextPage: number) => {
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
        if (!res.ok) return;
        const payload = (await res.json()) as PoetAuthorDetailResult;
        setData(payload);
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
  const notebookSource: Omit<NotebookSource, 'id'> = {
    kind: 'poet', stageId: null, sceneId: null,
    poemKey: `poet:${author.id}`, poemTitle: `${author.name}传`, poemAuthor: author.name,
    verseKey: null,
    text: (showOriginal && hasDistinctOriginal ? author.bioOriginal : author.bio) || author.shortBio || `${author.name} · ${author.dynasty}`,
    label: `诗人传记 · ${author.name}`,
    pageHref: bioPagePath + (showOriginal ? (bioPagePath.includes('?') ? '&original=1' : '?original=1') : ''),
  };

  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <div className={`${styles.container} ${styles.biographyLayout}`}>
        <div className={styles.breadcrumb}>
          <Link href={back} className={styles.backLink}>
            <ArrowLeft size={15} />
            返回诗人列传
          </Link>
          <Link href={`/poems?q=${encodeURIComponent(author.name)}`} className={styles.backLink}>
            去选诗阁检索「{author.name}」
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
              {author.hasBio && <button type="button" className={styles.actionSecondary}
                onClick={() => requestReadingNotebookExcerpt(notebookSource)}>
                整篇收入札记
              </button>}
              <Link
                href={`/map?mode=poet&poet=${encodeURIComponent(author.name)}&journey=overview&from=${encodeURIComponent(`/poets/${author.name}?dynasty=${encodeURIComponent(author.dynasty)}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.actionSecondary}
              >
                <Compass size={15} />
                查看一生行迹图
              </Link>
              <Link
                href={`/poems?q=${encodeURIComponent(author.name)}`}
                className={styles.actionPrimary}
              >
                <BookOpen size={15} />选 TA 的诗生成课堂
              </Link>
            </div>
          </div>

          <div className={styles.bioMetaRow}>
            <span className={styles.bioStat}>
              <ScrollText size={13} />
              馆藏收录 {author.poemCount.toLocaleString('zh-CN')} 首作品
            </span>
            {author.sources
              .filter(
                (src) =>
                  src !== 'Werneror/Poetry' &&
                  src !== 'chinese-poetry' &&
                  src !== '诗境列传精编',
              )
              .map((src) => (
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
                  href={`/poets/${encodeURIComponent(alt.name)}?dynasty=${encodeURIComponent(alt.dynasty)}`}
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
              {biography.map((sentence) => (
                <BiographySentence
                  key={`${showOriginal}-${sentence.id}`}
                  sentence={sentence}
                  author={author}
                  original={showOriginal}
                  works={initialData.poems}
                  itinerary={itinerary}
                  notebookSource={notebookSource}
                  onAskSentence={handleAskSentence}
                />
              ))}{' '}
            </p>
          ) : (
            <p className={styles.bioEmpty}>
              古籍作者库暂未收录「{author.name}
              」的独立小传，下方已为你汇集馆藏中署名该作者的全部诗作，点选任意一首即可校对并生成专属声画课堂。
            </p>
          )}

          {itinerary && sameBiographyDynasty(itinerary.dynasty, author.dynasty) && (
            <BiographyPeriods key={itinerary.id} poet={itinerary} notebookSource={notebookSource} />
          )}
          {hasDistinctOriginal && (
            <div className={styles.bioFooter}>
              <button
                type="button"
                className={styles.toggleOriginalBtn}
                onClick={() => setShowOriginal((prev) => !prev)}
              >
                {showOriginal ? '切回简体校读' : '对照原书繁体'}
              </button>
            </div>
          )}
        </article>

        {/* Poet's Works in Library */}
        <section className={styles.worksSection} aria-labelledby="poet-works-title">
          <div className={styles.worksHeader}>
            <h2 id="poet-works-title" className={styles.worksTitle}>
              {author.name}作品集
              <span className={styles.worksSub}>
                {activePoemQuery
                  ? `检索「${activePoemQuery}」命中 ${totalPoems.toLocaleString('zh-CN')} 首`
                  : `共 ${totalPoems.toLocaleString('zh-CN')} 首 · 可收入全诗或生成声画课堂`}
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

          {loadingPoems ? (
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
                  <article key={poem.id} className={styles.poemCard}>
                  <Link
                    href={`/poems?poemId=${encodeURIComponent(poem.id)}&q=${encodeURIComponent(poem.title)}`}
                    className={styles.poemCardLink}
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
                        校对并生成课堂 <ArrowRight size={13} />
                      </span>
                    </div>
                  </Link>
                    <PoemNotebookButton poem={poem} source={notebookSource} />
                  </article>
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

      <ReadingNotesDock source={notebookSource} />
      <MotuanCompanion
        suspended={yunjianOpen}
        autoDockWithYunjian={false}
        defaultDockTopRatio={0.44}
        hostSignal={{ scopeKey: `poet-bio-${author.name}` }}
        defaultCorner="bottom-left"
        defaultBottomOffset={20}
        onRequestYunjian={() => setYunjianOpen(true)}
        handoffPrompt="想深读传记典故或生平脉络？"
        handoffLabel="请先生伴读"
      />

      <YunjianStudyAgent
        open={yunjianOpen}
        onOpen={() => setYunjianOpen(true)}
        onClose={() => setYunjianOpen(false)}
        scene="biography"
        scopeKey={`bio:${author.dynasty}:${author.name}`}
        roleSubtitle="史传伴读"
        subjectLabel={`${author.dynasty ? `${author.dynasty} · ` : ''}${author.name}传`}
        contextText={bioContextText}
        greeting={`正在伴读「${author.dynasty ? `${author.dynasty} · ` : ''}${author.name}」小传。可以问我生平转折、职官年号、交游唱和，或点传记原句直接追问。`}
        quickPrompts={bioQuickPrompts}
        quotedExcerpt={quotedExcerpt}
        onClearQuote={() => setQuotedExcerpt(null)}
        defaultAnchor="bottom-right"
        defaultBottomOffset={24}
        renderReplyActions={(replyText) => {
          const landmarks = findGeoLandmarksInText(replyText, 2);
          const titles = extractMentionedPoemTitles(replyText, 2);
          if (landmarks.length === 0 && titles.length === 0) return null;
          return (
            <>
              {landmarks.map((lm) => (
                <Link
                  key={`lm-${lm.id}`}
                  href={buildPoetryMapHref({ placeId: lm.id, from: bioPagePath })}
                  className={styles.agentActionPill}
                >
                  <MapPin size={11} />
                  舆图定位 · {lm.name}
                </Link>
              ))}
              {titles.map((title) => (
                <Link
                  key={`poem-${title}`}
                  href={`/poems?q=${encodeURIComponent(`${author.name} ${title}`)}`}
                  className={styles.agentActionPill}
                >
                  <BookOpen size={11} />
                  去选诗阁查《{title}》
                </Link>
              ))}
            </>
          );
        }}
      />
    </main>
  );
}
