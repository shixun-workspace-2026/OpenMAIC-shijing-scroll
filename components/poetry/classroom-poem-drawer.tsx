'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, ExternalLink } from 'lucide-react';
import type { PPTTextElement } from '@openmaic/dsl';
import type { Scene } from '@/lib/types/stage';
import { poems as catalogPoems } from '@/lib/poetry/catalog';
import {
  FEATURED_GEO_POEMS,
  buildPoetryMapHref,
  type PoetryGeographyAnalysis,
} from '@/lib/poetry/geo-gazetteer';
import { currentClassroomVerses, resolveMapVerse } from '@/lib/poetry/classroom-geography';
import {
  preparePoemGeography,
  resolveVerseGeographyAction,
  type VerseGeographyAction,
} from '@/lib/poetry/poem-geography';
import { WENGUANJUN_GEOGRAPHY } from '@/lib/poetry/poem-geography-curated';
import { canonicalPoemNoteKey } from '@/lib/poetry/poem-note-key';
import { poetBioHref } from '@/lib/poetry/author-types';
import { isPlaceholderAuthorSubtitle, type PoetryFilmManifest } from '@/lib/poetry/film';
import type { LibraryPoem, PoetrySearchResult } from '@/lib/poetry/library-types';
import { PoetryCompanionPanel } from './poetry-companion-panel';
import styles from './classroom-poem-drawer.module.css';
import { useResizablePanel } from './use-resizable-panel';
import { matchStudyVerse } from '@/lib/poetry/study-note-client';
import type { ClassroomStudyNotes } from './study-notes/classroom-panel';
import noteStyles from './study-notes/study-notes.module.css';
import { requestNotebookExcerpt } from '@/lib/poetry/notebook-client';
import type { ExcerptKind } from '@/lib/poetry/notebook-types';
import { SentenceActions } from './study-notes/sentence-actions';
import actionStyles from './study-notes/sentence-actions.module.css';

const DRAWER_OPEN_KEY = 'shijing_classroom_poem_drawer_open_v1';
const DRAWER_LARGE_KEY = 'shijing_classroom_poem_drawer_large_v1';
const POEM_GEOGRAPHY_CACHE_MAX = 64;
const POEM_GEOGRAPHY_CACHE = new Map<string, PoetryGeographyAnalysis | null>();
const POEM_GEOGRAPHY_INFLIGHT = new Map<string, Promise<PoetryGeographyAnalysis | null>>();

const LOCAL_CURATED_GEO_POEMS: readonly PoetryGeographyAnalysis[] = [
  WENGUANJUN_GEOGRAPHY,
  ...FEATURED_GEO_POEMS,
];

function matchLocalPoemGeographyEdition(
  poem: ResolvedClassroomPoem,
): PoetryGeographyAnalysis | null {
  const normTitle = normalizeForMatch(poem.title);
  if (!normTitle || normTitle === '当前诗词') return null;
  const normAuthor = normalizeForMatch(poem.author);
  for (const candidate of LOCAL_CURATED_GEO_POEMS) {
    if (normalizeForMatch(candidate.poem.title) !== normTitle) continue;
    const candAuthor = normalizeForMatch(candidate.poem.author);
    if (normAuthor && candAuthor && normAuthor !== candAuthor) continue;
    if (poem.verses.length >= 2 && !matchesManifestEdition(candidate.poem.verses, poem.verses)) {
      continue;
    }
    return preparePoemGeography(candidate);
  }
  return null;
}

function writePoemGeographyCache(key: string, analysis: PoetryGeographyAnalysis | null): void {
  if (POEM_GEOGRAPHY_CACHE.size >= POEM_GEOGRAPHY_CACHE_MAX) {
    const oldest = POEM_GEOGRAPHY_CACHE.keys().next().value;
    if (oldest !== undefined) POEM_GEOGRAPHY_CACHE.delete(oldest);
  }
  POEM_GEOGRAPHY_CACHE.set(key, analysis);
}

export interface ResolvedClassroomPoem {
  readonly poemId?: string;
  readonly title: string;
  readonly author: string;
  readonly dynasty: string;
  readonly verses: readonly string[];
  readonly notes: readonly string[];
  readonly excerpt?: boolean;
}

export interface ClassroomPoemDrawerProps {
  readonly stageId: string;
  readonly returnPath?: string;
  readonly studyNotes?: Pick<ClassroomStudyNotes, 'context' | 'summary' | 'annotate'>;
  readonly stageTitle: string;
  readonly scenes: readonly Scene[];
  readonly currentScene: Scene | null | undefined;
  readonly poetryFilmManifest: PoetryFilmManifest | null;
  readonly mode: 'recitation' | 'lecture';
  readonly activeRecitationVerse?: string;
  readonly activeLectureText?: string;
  readonly onOpenMap?: () => void;
  readonly onPoemResolved?: (poem: ResolvedClassroomPoem) => void;
  readonly onJumpToShot?: (shotIndex: number) => void;
  readonly onJumpToScene?: (sceneId: string) => void;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

function cleanPoemTitle(raw: string): string {
  const bracketed = raw.match(/《([^》]+)》/)?.[1];
  const base = (bracketed || raw)
    .replace(/（节选）|\(节选\)/g, '')
    .replace(/(?:完整朗诵|声画成片|互动课堂|精讲|古诗词|课堂).*$/g, '')
    .trim();
  return base;
}

function normalizeForMatch(text: string): string {
  return text.replace(/[\s，。！？；：、“”‘’《》【】（）().,!?;:'"·—-]/g, '');
}

function splitToVerses(lines: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of lines) {
    const pieces = raw
      .split(/(?<=[，。！？；!?;])|\r?\n/u)
      .map((s) => s.trim())
      .filter((s) => s.length >= 4 && s.length <= 28);
    for (const piece of pieces) {
      // Filter out obvious instructional/meta headers
      if (
        /^(?:第[一二三四五六七八九十\d]+[幕镜课节]|学习目标|课堂小结|思考|练习|赏析|注释|板书|导入|拓展|作者简介|诗歌意象)/.test(
          piece,
        )
      ) {
        continue;
      }
      const norm = normalizeForMatch(piece);
      if (norm.length < 4 || seen.has(norm)) continue;
      // Require predominantly CJK characters for poetry lines
      const cjkCount = (norm.match(/[\u4e00-\u9fff]/g) ?? []).length;
      if (cjkCount / norm.length < 0.75) continue;
      seen.add(norm);
      out.push(piece);
    }
  }
  return out;
}

function extractManifestVerses(manifest: PoetryFilmManifest | null): string[] {
  if (!manifest?.shots.length) return [];
  const lines: string[] = [];
  for (const shot of manifest.shots) {
    if (shot.verseText) lines.push(shot.verseText);
  }
  return splitToVerses(lines).slice(0, 24);
}

function matchesManifestEdition(
  candidateVerses: readonly string[],
  manifestVerses: readonly string[],
): boolean {
  if (manifestVerses.length === 0) return true;
  const candidateNorm = candidateVerses.map(normalizeForMatch).join('');
  return manifestVerses.every((line) => {
    const norm = normalizeForMatch(line);
    return norm.length < 4 || candidateNorm.includes(norm);
  });
}

function extractLocalPoem(
  stageTitle: string,
  scenes: readonly Scene[],
  manifest: PoetryFilmManifest | null,
): ResolvedClassroomPoem {
  const cleanTitle = cleanPoemTitle(manifest?.title || stageTitle || '当前诗词');
  const manifestVerses = extractManifestVerses(manifest);

  // 1. Exact match against built-in curated catalog (gives author + notes immediately),
  //    while keeping the classroom's actual recited verses when the film manifest uses a variant edition.
  const curated = catalogPoems.find(
    (p) =>
      p.title === cleanTitle ||
      stageTitle.includes(p.title) ||
      (manifest?.title && manifest.title.includes(p.title)),
  );
  if (curated) {
    const useManifestVerses =
      manifestVerses.length >= 2 &&
      (manifestVerses.length >= curated.verses.length ||
        !matchesManifestEdition(curated.verses, manifestVerses));
    return {
      title: curated.title,
      author: curated.author,
      dynasty: '唐',
      verses: useManifestVerses ? manifestVerses : curated.verses,
      notes: curated.notes,
      excerpt: 'excerpt' in curated ? curated.excerpt : undefined,
    };
  }

  // 2. Extract author hint from manifest subtitle (e.g. "唐 · 孟浩然" or "孟浩然")
  const rawSub = (manifest?.subtitle || '').trim();
  let author = '';
  let dynasty = '';
  if (rawSub && !isPlaceholderAuthorSubtitle(rawSub, cleanTitle)) {
    const dynastyMatch = rawSub.match(/^(先秦|两汉|汉末|汉|魏晋|晋|南北朝|隋|唐|五代|宋|北宋|南宋|金|元|明|清)\s*[·•\s]+(.+)$/);
    if (dynastyMatch) {
      dynasty = dynastyMatch[1];
      author = dynastyMatch[2].trim();
    } else if (rawSub.length <= 12) {
      author = rawSub;
    }
  }

  // 3. Collect verse lines from poetry film shots first, then early slide text elements
  const candidateLines: string[] = [...manifestVerses];
  if (candidateLines.length < 2) {
    for (const scene of scenes.slice(0, 6)) {
      if (scene?.content?.type !== 'slide') continue;
      const elements = scene.content.canvas?.elements ?? [];
      for (const el of elements) {
        if (el.type === 'text' && typeof (el as PPTTextElement).content === 'string') {
          candidateLines.push(stripHtml((el as PPTTextElement).content));
        }
      }
    }
  }

  return {
    title: cleanTitle || stageTitle || '当前诗词',
    author,
    dynasty,
    verses: manifestVerses.length >= 2 ? manifestVerses : splitToVerses(candidateLines).slice(0, 24),
    notes: [],
  };
}

function extractCurrentSlideText(scene: Scene | null | undefined): string {
  if (!scene) return '';
  const parts: string[] = [];
  if (scene.title) parts.push(scene.title);
  if (scene.content?.type === 'slide') {
    for (const el of scene.content.canvas?.elements ?? []) {
      if (el.type === 'text' && typeof (el as PPTTextElement).content === 'string') {
        parts.push(stripHtml((el as PPTTextElement).content));
      }
    }
  }
  return normalizeForMatch(parts.join(' '));
}

export function ClassroomPoemDrawer({
  stageId,
  returnPath,
  studyNotes,
  stageTitle,
  scenes,
  currentScene,
  poetryFilmManifest,
  mode,
  activeRecitationVerse = '',
  activeLectureText = '',
  onOpenMap,
  onPoemResolved,
  onJumpToShot,
  onJumpToScene,
}: ClassroomPoemDrawerProps) {
  const [open, setOpen] = useState(false);
  const { anchorRef: resizeAnchorRef, panelRef: resizePanelRef, layout: resizeLayout, handles: resizeHandles, panelStyle: resizePanelStyle } = useResizablePanel('诗卷', open, 228);
  const drawerId = useId();
  const collapsedTriggerRef = useRef<HTMLButtonElement>(null);
  const collapseButtonRef = useRef<HTMLButtonElement>(null);
  const [largeFont, setLargeFont] = useState(false);
  const [selectedVerses, setSelectedVerses] = useState('');
  const [enriched, setEnriched] = useState<{
    readonly forTitle: string;
    readonly poem: ResolvedClassroomPoem;
  } | null>(null);
  const [enrichmentDoneFor, setEnrichmentDoneFor] = useState<string>('');
  const [fetchedGeo, setFetchedGeo] = useState<{
    readonly key: string;
    readonly analysis: PoetryGeographyAnalysis | null;
  } | null>(null);

  const localPoem = useMemo(
    () => extractLocalPoem(stageTitle, scenes, poetryFilmManifest),
    [stageTitle, scenes, poetryFilmManifest],
  );

  // Hydrate persisted open/font preferences asynchronously after mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const savedOpen = window.localStorage.getItem(DRAWER_OPEN_KEY);
        if (savedOpen === 'false') {
          setOpen(false);
        } else if (savedOpen === 'true') {
          setOpen(true);
        } else if (window.innerWidth >= 1560) {
          setOpen(true);
        }
        if (window.localStorage.getItem(DRAWER_LARGE_KEY) === 'true') {
          setLargeFont(true);
        }
      } catch {
        // Ignore storage restrictions
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Enrich non-catalog classrooms (e.g.《春晓》or any 389k library poem) with clean full text & author
  useEffect(() => {
    const title = localPoem.title.trim();
    if (!title || title === '当前诗词') return;
    const isAlreadyCurated = catalogPoems.some((p) => p.title === title);
    if (isAlreadyCurated) return;

    const controller = new AbortController();
    const fetchSearch = async (q: string): Promise<PoetrySearchResult | null> => {
      const res = await fetch(`/api/poetry?q=${encodeURIComponent(q)}&page=1`, {
        signal: controller.signal,
      });
      if (!res.ok) return null;
      return (await res.json()) as PoetrySearchResult;
    };

    const query = localPoem.author ? `${title} ${localPoem.author}` : title;

    void fetchSearch(query)
      .then(async (firstSearch) => {
        if (controller.signal.aborted) return;
        const normTitle = normalizeForMatch(title);
        let search = firstSearch;
        let candidates = (search?.poems ?? []).filter(
          (p) => normalizeForMatch(p.title) === normTitle,
        );
        // If author hint was noisy or mismatched, fall back to title-only search and disambiguate by verses.
        if (candidates.length === 0 && localPoem.author) {
          search = await fetchSearch(title);
          if (controller.signal.aborted) return;
          candidates = (search?.poems ?? []).filter(
            (p) => normalizeForMatch(p.title) === normTitle,
          );
        }
        if (candidates.length === 0) return;

        const localVerseNorms = localPoem.verses.map(normalizeForMatch).filter(Boolean);

        // Pick the exact title match, preferring one whose preview overlaps the classroom's verses
        const match =
          candidates.find((c) => {
            const normPreview = normalizeForMatch(c.preview);
            return localVerseNorms.some(
              (v) => v.length >= 4 && normPreview.includes(v.slice(0, 5)),
            );
          }) ?? candidates[0];

        if (!match) return;

        const detailRes = await fetch(`/api/poetry?id=${encodeURIComponent(match.id)}`, {
          signal: controller.signal,
        });
        if (!detailRes.ok || controller.signal.aborted) return;
        const detailPayload = (await detailRes.json()) as { poem?: LibraryPoem };
        const full = detailPayload.poem;
        if (!full || controller.signal.aborted) return;

        const fullVerses = full.paragraphs
          .flatMap((p) => p.split(/(?<=[，。！？；!?;])/u))
          .map((s) => s.trim())
          .filter(Boolean);
        const manifestVerses = extractManifestVerses(poetryFilmManifest);
        const shouldUseFullVerses =
          fullVerses.length > 0 &&
          (manifestVerses.length < 2 || matchesManifestEdition(fullVerses, manifestVerses));

        setEnriched({
          forTitle: title,
          poem: {
            ...(shouldUseFullVerses ? { poemId: full.id } : {}),
            title: full.title,
            author: full.author || localPoem.author,
            dynasty: full.dynasty || localPoem.dynasty,
            verses: shouldUseFullVerses ? fullVerses : localPoem.verses,
            notes: localPoem.notes,
          },
        });
      })
      .catch(() => {
        // Keep local extracted poem on network failure
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setEnrichmentDoneFor(title);
        }
      });

    return () => controller.abort();
  }, [
    localPoem.title,
    localPoem.author,
    localPoem.dynasty,
    localPoem.verses,
    localPoem.notes,
    poetryFilmManifest,
  ]);

  const poem = enriched && enriched.forTitle === localPoem.title ? enriched.poem : localPoem;

  const editionKey = useMemo(
    () =>
      poem.poemId
        ? `id:${poem.poemId}`
        : canonicalPoemNoteKey({
            title: poem.title,
            author: poem.author,
            verses: poem.verses,
          }),
    [poem.poemId, poem.title, poem.author, poem.verses],
  );

  const localGeoAnalysis = useMemo(() => matchLocalPoemGeographyEdition(poem), [poem]);

  const trimmedLocalTitle = localPoem.title.trim();
  const needsLibraryEnrichment = Boolean(
    trimmedLocalTitle &&
      trimmedLocalTitle !== '当前诗词' &&
      !catalogPoems.some((p) => p.title === trimmedLocalTitle),
  );
  const readyForGeoFetch = !needsLibraryEnrichment || enrichmentDoneFor === trimmedLocalTitle;

  const sharedGeoAnalysis: PoetryGeographyAnalysis | null =
    localGeoAnalysis ??
    (fetchedGeo?.key === editionKey
      ? fetchedGeo.analysis
      : (POEM_GEOGRAPHY_CACHE.get(editionKey) ?? null));

  useEffect(() => {
    if (localGeoAnalysis || !readyForGeoFetch) return;
    const title = poem.title.trim();
    if (!title || title === '当前诗词' || poem.verses.length === 0) return;
    if (POEM_GEOGRAPHY_CACHE.has(editionKey)) return;

    let active = true;
    const existing = POEM_GEOGRAPHY_INFLIGHT.get(editionKey);
    const request =
      existing ??
      (async (): Promise<PoetryGeographyAnalysis | null> => {
        try {
          const res = await fetch('/api/poetry/geography', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              ...(poem.poemId ? { poemId: poem.poemId } : {}),
              query: poem.verses.join(''),
              title,
              ...(poem.author ? { author: poem.author } : {}),
            }),
          });
          if (!res.ok) return null;
          const payload = (await res.json()) as { analysis?: PoetryGeographyAnalysis };
          if (!payload.analysis) return null;
          const prepared = preparePoemGeography(payload.analysis);
          // Guard against homonymous edition mismatch when poemId is absent.
          if (
            !poem.poemId &&
            poem.verses.length >= 2 &&
            prepared.poem.verses.length > 0 &&
            !matchesManifestEdition(prepared.poem.verses, poem.verses)
          ) {
            return null;
          }
          writePoemGeographyCache(editionKey, prepared);
          return prepared;
        } catch {
          return null;
        } finally {
          POEM_GEOGRAPHY_INFLIGHT.delete(editionKey);
        }
      })();

    if (!existing) {
      POEM_GEOGRAPHY_INFLIGHT.set(editionKey, request);
    }

    void request.then((analysis) => {
      if (active) {
        setFetchedGeo({ key: editionKey, analysis });
      }
    });

    return () => {
      active = false;
    };
  }, [editionKey, localGeoAnalysis, poem.author, poem.poemId, poem.title, poem.verses, readyForGeoFetch]);

  const lastReportedPoemKeyRef = useRef<string>('');
  useEffect(() => {
    if (poem === enriched?.poem || catalogPoems.some((entry) => entry.title === poem.title)) {
      const reportKey = `${poem.poemId ?? ''}|${poem.title}|${poem.author}|${poem.dynasty}|${poem.verses.join('\n')}`;
      if (lastReportedPoemKeyRef.current === reportKey) return;
      lastReportedPoemKeyRef.current = reportKey;
      onPoemResolved?.(poem);
    }
  }, [poem, enriched, onPoemResolved]);

  const activeContextNorm = useMemo(() => {
    if (mode === 'recitation') {
      return normalizeForMatch(activeRecitationVerse);
    }
    return normalizeForMatch(activeLectureText) || extractCurrentSlideText(currentScene);
  }, [mode, activeRecitationVerse, currentScene, activeLectureText]);

  const isVerseHighlighted = (verse: string): boolean => {
    if (!activeContextNorm) return false;
    const normVerse = normalizeForMatch(verse);
    if (normVerse.length < 4) return false;
    return (
      activeContextNorm.includes(normVerse) ||
      (normVerse.length >= 5 && activeContextNorm.includes(normVerse.slice(0, 5)))
    );
  };

  const handleToggleOpen = (next: boolean) => {
    setOpen(next);
    requestAnimationFrame(() => {
      (next ? collapseButtonRef : collapsedTriggerRef).current?.focus({ preventScroll: true });
    });
    try {
      window.localStorage.setItem(DRAWER_OPEN_KEY, next ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleLarge = () => {
    setLargeFont((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(DRAWER_LARGE_KEY, next ? 'true' : 'false');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const findJumpTarget = (
    verse: string,
  ):
    | { readonly kind: 'shot'; readonly shotIndex: number }
    | { readonly kind: 'scene'; readonly sceneId: string }
    | null => {
    const normVerse = normalizeForMatch(verse);
    if (normVerse.length < 4) return null;
    const probe = normVerse.slice(0, 5);

    if (mode === 'recitation' && onJumpToShot && poetryFilmManifest?.shots.length) {
      const idx = poetryFilmManifest.shots.findIndex((shot) => {
        const shotNorm = normalizeForMatch(`${shot.verseText} ${shot.caption}`);
        return shotNorm.includes(normVerse) || shotNorm.includes(probe);
      });
      if (idx >= 0) return { kind: 'shot', shotIndex: idx };
    }

    if (mode === 'lecture' && onJumpToScene && scenes.length > 0) {
      const matched = scenes.find((scene) => {
        const slideNorm = extractCurrentSlideText(scene);
        return slideNorm.includes(normVerse) || slideNorm.includes(probe);
      });
      if (matched) return { kind: 'scene', sceneId: matched.id };
    }

    return null;
  };

  const authorHref = poetBioHref(poem.author, poem.dynasty);
  const classroomFromPath = returnPath || '/classroom/' + encodeURIComponent(stageId);
  const currentMapVerses = currentClassroomVerses(
    poem.verses,
    mode === 'recitation' ? activeRecitationVerse : activeLectureText,
    mode === 'lecture' ? extractCurrentSlideText(currentScene) : '',
  );
  const mapHrefForVerse = (verse?: string) =>
    buildPoetryMapHref({
      poemId: poem.poemId,
      query: poem.title,
      title: poem.title,
      author: poem.author,
      verse,
      source: 'poem',
      from: classroomFromPath,
    });
  const verseActionForLine = (verse: string, indexHint?: number): VerseGeographyAction => {
    if (!sharedGeoAnalysis) return { kind: 'none' };
    const resolvedIdx = resolveMapVerse(sharedGeoAnalysis.poem.verses, verse, indexHint);
    return resolveVerseGeographyAction(sharedGeoAnalysis, resolvedIdx);
  };
  const geographyLinkForAction = (
    action: VerseGeographyAction,
    verse: string,
  ): { href: string; label: string; onSelect?: () => void } | undefined => {
    if (action.kind === 'none') return undefined;
    if (action.kind === 'region') {
      return {
        href: buildPoetryMapHref({
          placeId: action.regionId,
          from: classroomFromPath,
        }),
        label: action.label,
        onSelect: onOpenMap,
      };
    }
    return {
      href: mapHrefForVerse(verse),
      label: action.label,
      onSelect: onOpenMap,
    };
  };
  const singleCurrentVerse = currentMapVerses.length === 1 ? currentMapVerses[0] : undefined;
  const singleCurrentVerseHasGeo =
    Boolean(singleCurrentVerse) && verseActionForLine(singleCurrentVerse!).kind !== 'none';
  const mapHref = mapHrefForVerse(singleCurrentVerseHasGeo ? singleCurrentVerse : undefined);

  return (
    <aside ref={resizeAnchorRef} style={resizeLayout} className={styles.anchor} data-open={open} aria-label="当前所学诗词原文" lang="zh-CN">
        <button
          type="button"
          className={styles.collapsedTab}
          ref={collapsedTriggerRef}
          inert={open}
          aria-hidden={open}
          onClick={() => handleToggleOpen(true)}
          title={`展开《${poem.title}》原文`}
          aria-expanded={open}
          aria-controls={drawerId}
        >
          <span className={styles.tabSeal} aria-hidden="true">
            诗
          </span>
          <span className={styles.tabLabel}>诗卷</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      <div ref={resizePanelRef} style={resizePanelStyle} id={drawerId} className={styles.drawer} inert={!open} aria-hidden={!open}>
        {resizeHandles}
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <div className={styles.titleRow}>
              <span className={styles.miniSeal} aria-hidden="true">
                诗
              </span>
              <h3 className={styles.poemTitle} title={`《${poem.title}》`}>
                《{poem.title}》{poem.excerpt ? '·节选' : ''}
              </h3>
            </div>
            {(poem.dynasty || poem.author) && (
              <div className={styles.authorRow}>
                <span>{poem.dynasty ? `${poem.dynasty} ·` : ''}</span>
                {authorHref ? (
                  <a
                    href={authorHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.authorLink}
                    title={`新标签页查看 ${poem.author} 诗人传记`}
                  >
                    {poem.author}
                    <ExternalLink size={10} aria-hidden="true" />
                  </a>
                ) : (
                  <span>{poem.author}</span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className={styles.collapseBtn}
            ref={collapseButtonRef}
            onClick={() => handleToggleOpen(false)}
            title="收到左边栏"
            aria-expanded={true}
          >
            <ChevronLeft size={13} aria-hidden="true" />
            收起
          </button>
        </div>

        <div className={styles.body}>
          {studyNotes && poem.verses.length > 0 && (
            <div className={noteStyles.actions}>
              <button
                type="button"
                className={noteStyles.excerptButton}
                onClick={() =>
                  requestNotebookExcerpt({
                    stageId,
                    kind: 'poem',
                    text: poem.verses.join('\n'),
                    poemTitle: poem.title,
                    poemAuthor: poem.author,
                    label: poem.excerpt ? '诗卷 · 节选' : '诗卷 · 全诗',
                  })
                }
              >
                {poem.excerpt ? '节选收入札记' : '全诗收入札记'}
              </button>
              {selectedVerses && (
                <button
                  type="button"
                  className={noteStyles.excerptButton}
                  onClick={() => {
                    requestNotebookExcerpt({
                      stageId,
                      kind: 'verse',
                      text: selectedVerses,
                      poemTitle: poem.title,
                      poemAuthor: poem.author,
                      label: '诗卷 · 所选诗句',
                    });
                    setSelectedVerses('');
                  }}
                >
                  所选诗句收入札记
                </button>
              )}
            </div>
          )}
          {poem.verses.length > 0 ? (
            <div
              className={`${styles.verses} ${largeFont ? styles.versesLarge : ''}`}
              onMouseUp={(event) => {
                if (!studyNotes) return;
                const selected = window.getSelection();
                if (
                  !selected ||
                  selected.isCollapsed ||
                  !selected.anchorNode ||
                  !selected.focusNode ||
                  !event.currentTarget.contains(selected.anchorNode) ||
                  !event.currentTarget.contains(selected.focusNode)
                )
                  return;
                const range = selected.getRangeAt(0);
                const lines = Array.from(event.currentTarget.querySelectorAll('[data-verse-text]'))
                  .filter((el) => range.intersectsNode(el))
                  .map((el) => el.getAttribute('data-verse-text') ?? '');
                setSelectedVerses(lines.join('\n'));
              }}
            >
              {poem.verses.map((line, idx) => {
                const active = isVerseHighlighted(line);
                const jumpTarget = findJumpTarget(line);
                const verseIndex = matchStudyVerse(studyNotes?.context ?? null, line);
                const verse = verseIndex === null ? null : studyNotes?.context?.verses[verseIndex];
                const count = verse
                  ? (studyNotes?.summary?.verseCounts[verse.key] ?? 0)
                  : (studyNotes?.summary?.verseTextCounts?.[line] ?? 0);
                const jumpToVerse = () => {
                  if (jumpTarget?.kind === 'shot') onJumpToShot?.(jumpTarget.shotIndex);
                  else if (jumpTarget?.kind === 'scene') onJumpToScene?.(jumpTarget.sceneId);
                };
                const className = `${styles.verseLine} ${studyNotes || jumpTarget ? styles.verseClickable : ''} ${active ? styles.verseActive : ''}`;
                const geoLink = geographyLinkForAction(verseActionForLine(line, idx), line);
                if (!studyNotes)
                  return (
                    <div key={`${idx}-${line}`}>
                      {jumpTarget ? (
                        <button
                          key={`${idx}-${line}`}
                          type="button"
                          className={className}
                          data-verse-text={line}
                          title={
                            jumpTarget.kind === 'shot'
                              ? '点击跳至该句朗诵分镜'
                              : '点击跳至该句讲解课件'
                          }
                          onClick={jumpToVerse}
                        >
                          {line}
                        </button>
                      ) : (
                        <p key={`${idx}-${line}`} className={className} data-verse-text={line}>
                          {line}
                        </p>
                      )}
                      {geoLink && (
                        <a
                          href={geoLink.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={geoLink.onSelect}
                          className={styles.mapLink}
                        >
                          {geoLink.label} ↗
                        </a>
                      )}
                    </div>
                  );
                return (
                  <SentenceActions
                    key={`${idx}-${line}`}
                    label="诗句操作"
                    geography={geoLink}
                    count={count}
                    onExcerpt={() =>
                      verseIndex === null
                        ? requestNotebookExcerpt({
                            stageId,
                            kind: 'verse',
                            text: line,
                            poemTitle: poem.title,
                            poemAuthor: poem.author,
                            label: '诗卷 · 原诗',
                          })
                        : studyNotes.annotate(verseIndex)
                    }
                    jump={
                      jumpTarget
                        ? {
                            label: jumpTarget.kind === 'shot' ? '跳至本句朗诵' : '跳至本句讲解',
                            onSelect: jumpToVerse,
                          }
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      className={className}
                      data-verse-text={line}
                      title="单击选择摘录或课堂跳转"
                      aria-label={`诗句操作：${line}${count ? `，已有 ${count} 处摘录` : ''}`}
                    >
                      {count > 0 && (
                        <span className={actionStyles.verseMark} aria-hidden="true">
                          ●
                        </span>
                      )}
                      {line}
                    </button>
                  </SentenceActions>
                );
              })}
            </div>
          ) : (
            <p className={styles.emptyText}>当前课堂正在加载诗词原文…</p>
          )}

          <PoetryCompanionPanel
            title={poem.title}
            author={poem.author}
            fallbackNotes={poem.notes}
            compact
            large={largeFont}
            readMoreHref={
              poem.title
                ? '/seek?' +
                  new URLSearchParams({
                    q: poem.author ? `${poem.author} ${poem.title}` : poem.title,
                  })
                : undefined
            }
            onExcerpt={
              studyNotes
                ? (kind: ExcerptKind, text: string) =>
                    requestNotebookExcerpt({
                      stageId,
                      kind,
                      text,
                      poemTitle: poem.title,
                      poemAuthor: poem.author,
                      label: '诗卷 · 古籍伴读',
                    })
                : undefined
            }
          />
        </div>

        <div className={styles.footer}>
          <span className={styles.modeTag}>
            <span className={styles.modeDot} aria-hidden="true" />
            {mode === 'recitation' ? '读诗同步' : '课件同步'}
          </span>
          <div className={styles.footerActions}>
            <button
              type="button"
              className={styles.sizeBtn}
              onClick={handleToggleLarge}
              title={largeFont ? '切回标准字号' : '放大诗文字号'}
            >
              {largeFont ? 'A-' : 'A+'}
            </button>
            <a
              href={mapHref}
              onClick={onOpenMap}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.mapLink}
              title={`在诗境舆图寻迹《${poem.title}》`}
            >
              <Compass size={11} aria-hidden="true" />
              {singleCurrentVerseHasGeo ? '本句舆图' : '全诗舆图'}
            </a>
          </div>
        </div>
      </div>
    </aside>
  );
}
