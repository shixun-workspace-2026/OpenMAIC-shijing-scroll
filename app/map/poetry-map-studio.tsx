'use client';
import { ReadingNotesDock } from '@/components/poetry/study-notes/reading-notes-dock';
import { ReadingExcerpt } from '@/components/poetry/study-notes/reading-excerpt';
import { GeographySectionHeading } from '@/components/poetry/geography-section-heading';
import type { ExcerptKind, NotebookSource } from '@/lib/poetry/notebook-types';
import { requestReadingNotebookExcerpt } from '@/lib/poetry/notebook-client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Compass,
  Footprints,
  GripVertical,
  LoaderCircle,
  MapPin,
  Maximize2,
  Minimize2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { type MapMountainItem } from '@/components/poetry/china-scroll-map';
const ChinaScrollMap3D = dynamic(
  () => import('@/components/poetry/china-scroll-map-3d').then((m) => m.ChinaScrollMap3D),
  { ssr: false },
);
import { PeriodWorks, usePeriodWorks } from '@/components/poetry/period-works';
import { compositionDate } from '@/lib/poetry/poet-chronology';
const YunjianStudyAgent = dynamic(
  () => import('@/components/poetry/yunjian-study-agent').then((mod) => mod.YunjianStudyAgent),
  { ssr: false },
);
import { poetBioHref } from '@/lib/poetry/author-types';
import {
  CURATED_PLACE_GROUPS,
  isExactPlaceSearchMatch,
  searchMapPlaces,
  type PlaceSearchItem,
} from '@/lib/poetry/place-search';
import {
  buildPoetryMapHref,
  FEATURED_GEO_POEMS,
  findGeoLandmarksInText,
  GEO_CATEGORY_META,
  POETRY_GEO_LANDMARKS,
  SCENERY_THEME_META,
  type GeoLandmarkEntry,
  type GeoPlaceResult,
  type PoetryGeographyAnalysis,
} from '@/lib/poetry/geo-gazetteer';
import {
  findPoetItinerary,
  itineraryToGeographyAnalysis,
  POET_ITINERARIES,
  POET_STAGE_META,
  type PoetItinerary,
} from '@/lib/poetry/poet-itineraries';
import {
  POET_STAGE_ORDER,
  buildMapJourney,
  buildStopChronicles,
  type PoetryMapLayer,
} from '@/lib/poetry/map-exploration';
import {
  POETRY_REGIONS_3D,
  regionDossierAfterPlaceSelection,
  regionForPlace3D,
} from '@/lib/poetry/poetry-regions-3d';
import type { RelatedPoemSummary } from '@/lib/server/poetry-geography';
import { PHOTO_POLICY_VERSION } from '@/lib/poetry/geo-photo-policy';
import {
  buildPoemPlaceGlosses,
  poemRouteKey,
  preparePoemGeography,
  verseMapSelection,
  verseMentionSpans,
  type PoemMapFocus,
} from '@/lib/poetry/poem-geography';
import {
  addLecturePlace,
  cleanLectureMarkdown,
  resolveMapVerse,
} from '@/lib/poetry/classroom-geography';
import { canonicalPoemNoteKey } from '@/lib/poetry/poem-note-key';
import {
  biographyPeriodFromPlace,
  biographyPlace,
  sameBiographyDynasty,
} from '@/lib/poetry/biography-geography';
import { useDraggableOffset } from '@/lib/hooks/use-draggable-offset';
import styles from './poetry-map.module.css';
import { ProvinceExplorer } from './province-explorer';
import { canonicalProvinceName, provinceLandmarks, type ProvincePoem } from '@/lib/poetry/province-exploration';

interface RealPhotoItem {
  readonly url: string;
  readonly sourceLabel: string;
  readonly caption: string;
  readonly pageUrl: string;
}

const MAX_MAP_DOSSIER_CACHE = 60;
const mapPhotoListCache = new Map<string, RealPhotoItem[]>();
const mapRelatedPoemsCache = new Map<string, RelatedPoemSummary[]>();

function readMapLru<T>(cache: Map<string, T>, key: string): T | undefined {
  if (!cache.has(key)) return undefined;
  const value = cache.get(key)!;
  cache.delete(key);
  cache.set(key, value);
  return value;
}

function writeMapLru<T>(cache: Map<string, T>, key: string, value: T): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_MAP_DOSSIER_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

interface MapSourceCard {
  readonly label: string;
  readonly note?: string;
  readonly excerpt?: string;
}

function cleanClassroomMapExcerpt(raw?: string): string {
  return cleanLectureMarkdown(raw).replace(/\n+/gu, ' ').trim();
}

interface TracePlaceDossier {
  readonly id: string;
  readonly name: string;
  readonly modernName: string;
  readonly province: string;
  readonly region: string;
  readonly lng: number | null;
  readonly lat: number | null;
  readonly category: GeoLandmarkEntry['category'];
  readonly landform: string;
  readonly climate: string;
  readonly sceneryTheme: GeoPlaceResult['sceneryTheme'];
  readonly scenicQuery?: string;
  readonly locationNote?: string;
  readonly historicalNote?: string;
  readonly preferredArchetype?: string;
  readonly returnLabel: string;
}

function normalizePoemKey(text: string): string {
  return text.replace(/[《》「」『』，。！？；、\s·—–\-]/gu, '').trim();
}

function matchFeaturedPoem(
  query: string,
  title?: string,
  author?: string,
): PoetryGeographyAnalysis | null {
  const normTitle = title ? normalizePoemKey(title) : '';
  const normQuery = normalizePoemKey(query);
  const normAuthor = author ? normalizePoemKey(author) : '';
  for (const item of FEATURED_GEO_POEMS) {
    const itemTitle = normalizePoemKey(item.poem.title);
    const itemAuthor = normalizePoemKey(item.poem.author);
    if (normAuthor && itemAuthor && itemAuthor !== normAuthor) continue;
    if (normTitle && itemTitle === normTitle) return item;
    if (normQuery.length >= 2 && itemTitle === normQuery) return item;
    if (
      normQuery.length >= 4 &&
      item.poem.verses.some((v) => normalizePoemKey(v).includes(normQuery))
    ) {
      return item;
    }
  }
  return null;
}

function firstMappablePlaceId(analysis: PoetryGeographyAnalysis): string | null {
  return (
    analysis.places.find((place) => place.lng !== null && place.lat !== null)?.id ??
    analysis.places[0]?.id ??
    null
  );
}

function traceCardToAnchorPlace(card: TracePlaceDossier): GeoPlaceResult {
  return {
    id: card.id,
    ancientName: card.name,
    modernName: card.modernName,
    province: card.province,
    region: card.region,
    category: card.category,
    matchedPhrase: card.name,
    confidence: 'explicit',
    lng: card.lng,
    lat: card.lat,
    coordSource: card.lng !== null && card.lat !== null ? 'gazetteer' : 'none',
    landform: card.landform,
    climateSeason: card.climate,
    sceneryTags: [card.name, card.region].filter(Boolean),
    geoExplanation: `${card.name}位于今${card.modernName}。正在结合全诗解析详细地理赏析…`,
    historicalNote: card.historicalNote || '',
    scenicQuery: card.scenicQuery || card.name,
    sceneryPrompt: '',
    sceneryTheme: card.sceneryTheme,
    locationNote: card.locationNote,
  };
}

function buildPendingPoemAnalysis(opts: {
  query: string;
  title?: string;
  author?: string;
  dynasty?: string;
  preview?: string;
  anchorPlace?: GeoPlaceResult | null;
}): PoetryGeographyAnalysis {
  const rawText = (opts.preview || opts.query).trim();
  const verses = rawText
    .split(/(?<=[，。！？；])/u)
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    query: opts.query,
    poem: {
      title: opts.title?.trim() || opts.query.slice(0, 16),
      author: opts.author?.trim() || '寻迹解析中',
      dynasty: opts.dynasty?.trim() || '',
      verses: verses.length > 0 ? verses : [rawText],
    },
    summary: '正在解析全诗涉及的地理坐标、山水意象与行程脉络…',
    places: opts.anchorPlace ? [opts.anchorPlace] : [],
    routes: [],
    cached: false,
  };
}

const MAP_STUDIO_STATE_KEY = 'shijing.map.studioState.v2';

let mapUnmountedInSpa = false;

/**
 * Only restore the saved sessionStorage camera/focus snapshot on an actual browser
 * reload of `/map`. Direct entries to bare `/map` (from navbar links or after visiting
 * other pages) always open in the nationwide China panorama.
 */
function isMapPageReload(): boolean {
  if (typeof window === 'undefined') return false;
  if (mapUnmountedInSpa) return false;
  const navEntry = window.performance?.getEntriesByType?.('navigation')?.[0] as
    | PerformanceNavigationTiming
    | undefined;
  if (!navEntry) return true;
  if (navEntry.type !== 'reload') return false;
  try {
    const pathname = new URL(navEntry.name).pathname.replace(/\/+$/, '') || '/';
    return pathname === '/map';
  } catch {
    return true;
  }
}

interface PersistedMapStudioState {
  version: 2;
  mapMode: 'poem' | 'poet' | 'place';
  mapLayer: PoetryMapLayer;
  queryInput: string;
  rawAnalysis: PoetryGeographyAnalysis;
  selectedPlaceId: string | null;
  activeVerseIdx: number;
  mapVerseIdx?: number;
  poemFocus: { kind: PoemMapFocus['mode']; placeId?: string };
  activeItinerary: PoetItinerary;
  poetSearchInput: string;
  placeSearchInput?: string;
  showFullJourney: boolean;
  drawerOpen: boolean;
  selectedRegionId: string | null;
  traceCard: TracePlaceDossier | null;
  provinceMode?: boolean;
  provinceName?: string | null;
  provinceDetail?: boolean;
}

export function PoetryMapStudio() {
  const searchParams = useSearchParams();
  const initialPoemId = searchParams.get('poemId')?.trim() || undefined;
  const initialPlaceParam = searchParams.get('place')?.trim() || '';
  const initialQueryParam = searchParams.get('q')?.trim() || '';
  const initialVerseParam = searchParams.get('verse')?.trim() || '';
  const initialTitleParam = searchParams.get('title')?.trim() || '';
  const initialAuthorParam = searchParams.get('author')?.trim() || '';
  const initialSourceParam = searchParams.get('source') === 'lecture' ? 'lecture' : 'poem';
  const initialExcerptParam = searchParams.get('excerpt')?.trim().slice(0, 360) || '';
  const rawVerseIndex = searchParams.get('verseIndex');
  const initialVerseIndex =
    rawVerseIndex !== null && /^\d+$/.test(rawVerseIndex) ? Number(rawVerseIndex) : undefined;
  const pendingMapTarget = useRef<{
    verse: string;
    index?: number;
    placeId?: string;
    source: 'poem' | 'lecture';
    excerpt: string;
    showSource?: boolean;
  } | null>(null);
  const previousAnalysisPlaces = useRef<PoetryGeographyAnalysis['places'] | null>(null);
  const pendingOverviewFocusRef = useRef(false);
  const [storageHydrated, setStorageHydrated] = useState(false);
  const [drawerFrame, setDrawerFrame] = useState<{
    left: number; top: number; width: number; height: number;
  } | null>(null);
  const [drawerMaximized, setDrawerMaximized] = useState(false);
  const drawerScrollBeforeMaximize = useRef(0);
  const [drawerResizing, setDrawerResizing] = useState(false);
  const resizeDrawer = (
    axis: 'top' | 'bottom' | 'left' | 'right' | 'nw' | 'ne' | 'sw' | 'se',
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (drawerMaximized || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const resizeHandle = event.currentTarget;
    resizeHandle.setPointerCapture?.(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const container = stageViewportRef.current?.getBoundingClientRect();
    const drawer = drawerRef.current?.getBoundingClientRect();
    if (!container || !drawer) return;
    setDrawerResizing(true);

    const horizontal = ['left', 'right', 'nw', 'ne', 'sw', 'se'].includes(axis);
    const vertical = ['top', 'bottom', 'nw', 'ne', 'sw', 'se'].includes(axis);
    const shrinkX = ['left', 'nw', 'sw'].includes(axis);
    const shrinkY = ['top', 'nw', 'ne'].includes(axis);
    const minWidth = Math.min(360, container.width - 24);
    const minHeight = Math.min(360, container.height - 24);

    const move = (next: PointerEvent) => {
      const dx = next.clientX - startX;
      const dy = next.clientY - startY;
      let left = drawer.left;
      let right = drawer.right;
      let top = drawer.top;
      let bottom = drawer.bottom;

      if (horizontal) {
        if (shrinkX) left = drawer.left + dx;
        else right = drawer.right + dx;
        if (shrinkX) left = Math.max(container.left + 12, Math.min(right - minWidth, left));
        else right = Math.min(container.right - 12, Math.max(left + minWidth, right));
      }

      if (vertical) {
        if (shrinkY) top = drawer.top + dy;
        else bottom = drawer.bottom + dy;
        if (shrinkY) top = Math.max(container.top + 12, Math.min(bottom - minHeight, top));
        else bottom = Math.min(container.bottom - 12, Math.max(top + minHeight, bottom));
      }

      // Store the untransformed origin so dragging and all eight resize handles
      // use the same geometry, including the mobile bottom-anchored layout.
      setDrawerFrame({
        left: left - container.left - drawerDrag.offset.x,
        top: top - container.top - drawerDrag.offset.y,
        width: right - left,
        height: bottom - top,
      });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      setDrawerResizing(false);
      if (resizeHandle.hasPointerCapture?.(event.pointerId)) {
        resizeHandle.releasePointerCapture?.(event.pointerId);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop, { once: true });
    window.addEventListener('pointercancel', stop, { once: true });
  };
  const skipAnalysisResetRawRef = useRef<PoetryGeographyAnalysis | null>(null);
  const [mapSourceNotice, setMapSourceNotice] = useState<MapSourceCard | null>(null);
  const explicitPoemTarget = Boolean(initialPoemId) ||
    (searchParams.get('mode') === 'poet' && Boolean(initialQueryParam) && searchParams.get('autoplay') === '1');
  const initialModeParam = explicitPoemTarget ? 'poem' : searchParams.get('mode')?.trim() || '';
  const requestedPoet = explicitPoemTarget ? '' : searchParams.get('poet')?.trim() || '';
  const biographySource = searchParams.get('source') === 'biography';
  const sharedMapSource = searchParams.get('source') === 'share';
  const biographyAuthor = searchParams.get('bioAuthor')?.trim() || requestedPoet;
  const biographyExcerpt = searchParams.get('excerpt')?.trim().slice(0, 600) || '';
  const requestedPlace = searchParams.get('bioPlace')?.trim() || '';
  const biographyStops = searchParams.get('stops') || '';
  const biographyDynasty = searchParams.get('dynasty')?.trim() || '';
  const biographyRelation = searchParams.get('relation')?.trim() || '';
  const recoveredStop = useMemo(
    () =>
      biographySource && requestedPlace && biographyRelation === '生平事件' && !requestedPoet
        ? biographyPeriodFromPlace(
            biographyAuthor,
            biographyDynasty,
            biographyExcerpt,
            requestedPlace,
          )
        : undefined,
    [
      biographySource,
      requestedPlace,
      biographyRelation,
      requestedPoet,
      biographyAuthor,
      biographyDynasty,
      biographyExcerpt,
    ],
  );
  const initialPoetParam = recoveredStop ? biographyAuthor : requestedPoet;
  const biographyPlaceName = recoveredStop ? '' : requestedPlace;
  const biographyStopId = recoveredStop || searchParams.get('stop')?.trim() || '';
  const initialJourneyOverview =
    (initialModeParam === 'poet' || Boolean(initialPoetParam)) &&
    searchParams.get('journey') === 'overview' &&
    !biographyStopId &&
    !biographyPlaceName;
  const biographyAppliedRef = useRef(false);
  const [biographyNotice, setBiographyNotice] = useState('');
  const rawFromParam = searchParams.get('from')?.trim() || '';
  const backHref =
    rawFromParam.startsWith('/') && !rawFromParam.startsWith('//') ? rawFromParam : '/';
  const backLabel = rawFromParam.startsWith('/plaza/chat')
    ? '返回诗友雅集'
    : rawFromParam.startsWith('/classroom/')
    ? '返回课堂'
    : rawFromParam.startsWith('/map?')
      ? '返回诗人行迹'
      : rawFromParam.startsWith('/poets')
        ? biographySource
          ? '返回传记原句'
          : '返回诗人列传'
        : '返回诗境';
  const deepLinkAppliedRef = useRef(false);

  const [mapMode, setMapMode] = useState<'poem' | 'poet' | 'place'>(
    initialModeParam === 'place'
      ? 'place'
      : initialModeParam === 'poet' || Boolean(initialPoetParam)
        ? 'poet'
        : 'poem',
  );
  const [placeSearchInput, setPlaceSearchInput] = useState('');
  const [placeDropdownOpen, setPlaceDropdownOpen] = useState(false);
  const [placeActiveIdx, setPlaceActiveIdx] = useState(0);
  const [placeKeyboardPicked, setPlaceKeyboardPicked] = useState(false);
  const [placeResolving, setPlaceResolving] = useState(false);
  const placeResolveSeqRef = useRef(0);
  const placeBlurTimerRef = useRef<number>(0);
  const [customLandmarks, setCustomLandmarks] = useState<GeoLandmarkEntry[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/poetry/landmarks', { signal: controller.signal, cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json()) as { landmarks?: GeoLandmarkEntry[] };
        if (!controller.signal.aborted && Array.isArray(body.landmarks)) {
          setCustomLandmarks(body.landmarks);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const allLandmarks = useMemo(
    () => (customLandmarks.length > 0 ? [...customLandmarks, ...POETRY_GEO_LANDMARKS] : POETRY_GEO_LANDMARKS),
    [customLandmarks],
  );

  const [placeOverviewReq, setPlaceOverviewReq] = useState(0);
  const placeSearchResults = useMemo(
    () => searchMapPlaces(placeSearchInput, 10, customLandmarks),
    [placeSearchInput, customLandmarks],
  );
  const [mapLayer, setMapLayer] = useState<PoetryMapLayer>(
    initialModeParam === 'poet' || initialPoetParam ? 'journey' : 'regions',
  );
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [activePoemId, setActivePoemId] = useState<string | null>(initialPoemId || null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [showFullJourney, setShowFullJourney] = useState(initialJourneyOverview);
  const [yunjianOpen, setYunjianOpen] = useState(false);
  const [traceCard, setTraceCard] = useState<TracePlaceDossier | null>(null);
  const [traceFocusRequest, setTraceFocusRequest] = useState(0);
  const [provinceMode, setProvinceMode] = useState(false);
  const [provinceName, setProvinceName] = useState<string | null>(null);
  const [provinceDetail, setProvinceDetail] = useState(false);
  const provinceOverview = provinceMode && !provinceDetail;
  const provinceScrollPositions = useRef(new Map<string, number>());
  const provinceContextRef = useRef({ provinceMode, provinceName, provinceOverview });
  provinceContextRef.current = { provinceMode, provinceName, provinceOverview };
  const stageViewportRef = useRef<HTMLElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (provinceOverview && inspectorRef.current) {
      inspectorRef.current.scrollTop = provinceName ? provinceScrollPositions.current.get(provinceName) ?? 0 : 0;
    }
  }, [provinceOverview, provinceName]);
  const drawerDrag = useDraggableOffset({
    containerRef: stageViewportRef,
    targetRef: drawerRef,
    storageKey: 'shijing.map.drawerOffset',
    margin: 12,
    disabled: drawerMaximized,
    ignoreSelector: 'button, a, input, textarea, [data-drawer-resize]',
  });
  const resetDrawerPosition = () => {
    drawerDrag.reset();
    setDrawerFrame(null);
  };
  const toggleDrawerMaximized = () => {
    if (!drawerMaximized) {
      drawerScrollBeforeMaximize.current = inspectorRef.current?.scrollTop ?? 0;
    } else {
      requestAnimationFrame(() => {
        if (inspectorRef.current) inspectorRef.current.scrollTop = drawerScrollBeforeMaximize.current;
      });
    }
    setDrawerMaximized((previous) => !previous);
  };
  const [activeItinerary, setActiveItinerary] = useState<PoetItinerary>(
    () => findPoetItinerary(initialPoetParam) ?? POET_ITINERARIES[0],
  );
  const [poetSearchInput, setPoetSearchInput] = useState(initialPoetParam);
  const [loadingItinerary, setLoadingItinerary] = useState(false);
  const [activeVerseIdx, setActiveVerseIdx] = useState(-1);
  const [mapVerseIdx, setMapVerseIdx] = useState(-1);
  const [expandedGlossPoemKey, setExpandedGlossPoemKey] = useState<string | null>(null);
  const [poemFocus, setPoemFocus] = useState<{
    kind: PoemMapFocus['mode'];
    placeId?: string;
    request: number;
  }>({ kind: 'country', request: 0 });

  const [queryInput, setQueryInput] = useState(initialQueryParam);
  const initialDeepLinkPoemQuery = initialQueryParam || initialTitleParam || initialVerseParam;
  const initialMatchedFeatured =
    !initialPoemId && !initialModeParam && !initialPoetParam && initialDeepLinkPoemQuery
      ? matchFeaturedPoem(initialDeepLinkPoemQuery, initialTitleParam, initialAuthorParam)
      : null;

  const [rawAnalysis, setAnalysis] = useState<PoetryGeographyAnalysis>(() => {
    if (biographySource && biographyPlaceName)
      return {
        query: biographyPlaceName,
        poem: {
          title: `${biographyAuthor}传记`,
          author: biographyAuthor,
          dynasty: biographyDynasty,
          verses: [],
        },
        summary: biographyExcerpt,
        places: [],
        routes: [],
        cached: true,
      };
    if (initialModeParam === 'poet' || initialPoetParam) {
      const target = findPoetItinerary(initialPoetParam) ?? POET_ITINERARIES[0];
      return itineraryToGeographyAnalysis(target);
    }
    if (initialMatchedFeatured) return initialMatchedFeatured;
    if (initialDeepLinkPoemQuery) {
      const lm = initialPlaceParam
        ? POETRY_GEO_LANDMARKS.find((l) => l.id === initialPlaceParam)
        : undefined;
      const anchorPlace: GeoPlaceResult | null = lm
        ? {
            id: lm.id,
            ancientName: lm.name,
            modernName: lm.modernName,
            province: lm.province,
            region: lm.region,
            category: lm.category,
            matchedPhrase: lm.name,
            confidence: 'explicit',
            lng: lm.lng,
            lat: lm.lat,
            coordSource: 'gazetteer',
            landform: lm.landform,
            climateSeason: lm.climate,
            sceneryTags: [lm.name, lm.region].filter(Boolean),
            geoExplanation: `${lm.name}位于今${lm.modernName}。正在结合全诗解析地理赏析…`,
            historicalNote: '',
            scenicQuery: lm.name,
            sceneryPrompt: '',
            sceneryTheme: lm.sceneryTheme,
          }
        : null;
      return buildPendingPoemAnalysis({
        query: initialDeepLinkPoemQuery,
        title: initialTitleParam || undefined,
        author: initialAuthorParam || undefined,
        preview: initialVerseParam || undefined,
        anchorPlace,
      });
    }
    return FEATURED_GEO_POEMS[0];
  });
  const analysis = useMemo(
    () => (mapMode === 'poem' ? preparePoemGeography(rawAnalysis) : rawAnalysis),
    [rawAnalysis, mapMode],
  );
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(() => {
    if (biographySource && biographyPlaceName) return null;
    if (initialModeParam === 'poet' || initialPoetParam) {
      const target = findPoetItinerary(initialPoetParam) ?? POET_ITINERARIES[0];
      const targetAnalysis = itineraryToGeographyAnalysis(target);
      return (!biographySource ||
        !biographyDynasty ||
        sameBiographyDynasty(target.dynasty, biographyDynasty)) &&
        target.stops.some((stop) => stop.id === biographyStopId)
        ? biographyStopId
        : firstMappablePlaceId(targetAnalysis);
    }
    if (initialMatchedFeatured) {
      return initialPlaceParam || initialMatchedFeatured.places[0]?.id || null;
    }
    if (initialDeepLinkPoemQuery) {
      return initialPlaceParam || null;
    }
    return FEATURED_GEO_POEMS[0].places[0]?.id ?? null;
  });
  const [analyzing, setAnalyzing] = useState(
    Boolean(
      !(initialModeParam === 'poet' || initialPoetParam) &&
      initialDeepLinkPoemQuery &&
      !initialMatchedFeatured,
    ),
  );
  const analysisRequestIdRef = useRef(0);
  const [error, setError] = useState<string | null>(null);

  const [realPhotos, setRealPhotos] = useState<{
    readonly placeKey: string;
    readonly items: ReadonlyArray<{
      readonly url: string;
      readonly sourceLabel: string;
      readonly caption: string;
      readonly pageUrl: string;
    }>;
  } | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [failedPhotos, setFailedPhotos] = useState<readonly string[]>([]);
  const [relatedResult, setRelatedResult] = useState<{
    key: string;
    status: 'loading' | 'ready' | 'error';
    poems: RelatedPoemSummary[];
  } | null>(null);
  const [relatedRetry, setRelatedRetry] = useState(0);
  const [homonymousResult, setHomonymousResult] = useState<{
    key: string;
    poems: RelatedPoemSummary[];
  } | null>(null);
  const [poemHistory, setPoemHistory] = useState<
    Array<{
      analysis: PoetryGeographyAnalysis;
      queryInput: string;
      selectedPlaceId: string | null;
      activeVerseIdx: number;
      mapVerseIdx: number;
    }>
  >([]);

  const mappablePlaces = useMemo(
    () => analysis.places.filter((p) => p.lng !== null && p.lat !== null),
    [analysis.places],
  );
  const mappablePlaceIds = useMemo(
    () => new Set(mappablePlaces.map((p) => p.id)),
    [mappablePlaces],
  );

  const selectedPlace = useMemo(() => {
    if (!analysis.places.length) return null;
    return (
      analysis.places.find((p) => p.id === selectedPlaceId) ??
      mappablePlaces[0] ??
      analysis.places[0]
    );
  }, [analysis.places, mappablePlaces, selectedPlaceId]);

  // Track SPA exits away from `/map` so returning via navbar opens the country overview.
  useEffect(() => {
    const mountedPath =
      typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') || '/' : '/map';
    return () => {
      if (typeof window !== 'undefined') {
        const nextPath = window.location.pathname.replace(/\/+$/, '') || '/';
        if (nextPath !== mountedPath) {
          mapUnmountedInSpa = true;
        }
      }
    };
  }, []);

  // Clicking the navbar `/map` link while already on a deep-linked `/map?...` resets to country overview.
  const searchParamsString = searchParams.toString();
  const prevSearchParamsRef = useRef(searchParamsString);
  useEffect(() => {
    const prev = prevSearchParamsRef.current;
    prevSearchParamsRef.current = searchParamsString;
    if (prev && !searchParamsString) {
      setTraceCard(null);
      setPoemHistory([]);
      setProvinceMode(false);
      setProvinceName(null);
      setProvinceDetail(false);
      setSelectedRegionId(null);
      setMapMode('poem');
      setMapLayer('regions');
      setPoemFocus((current) => ({ kind: 'country', request: current.request + 1 }));
      try {
        window.sessionStorage.removeItem(MAP_STUDIO_STATE_KEY);
      } catch {
        // Ignore unavailable sessionStorage.
      }
    }
  }, [searchParamsString]);

  // Restore previous map session ONLY on an actual reload of `/map` (never on fresh navbar entries).
  useEffect(() => {
    const hasExplicitDeepLink = Boolean(
      initialPoemId ||
      initialModeParam ||
      initialPoetParam ||
      initialDeepLinkPoemQuery ||
      biographySource ||
      requestedPlace ||
      initialPlaceParam,
    );
    if (!hasExplicitDeepLink) {
      if (!isMapPageReload()) {
        try {
          window.sessionStorage.removeItem(MAP_STUDIO_STATE_KEY);
        } catch {
          // Ignore unavailable sessionStorage.
        }
        setStorageHydrated(true);
        return;
      }
      try {
        const raw = window.sessionStorage.getItem(MAP_STUDIO_STATE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedMapStudioState>;
          if (parsed.version === 2) {
            if (parsed.rawAnalysis?.poem?.title) {
              skipAnalysisResetRawRef.current = parsed.rawAnalysis;
            }
            if (parsed.mapMode === 'poem' || parsed.mapMode === 'poet' || parsed.mapMode === 'place') {
              setMapMode(parsed.mapMode);
            }
            if (parsed.mapLayer) setMapLayer(parsed.mapLayer);
            if (typeof parsed.queryInput === 'string') setQueryInput(parsed.queryInput);
            if (typeof parsed.poetSearchInput === 'string') setPoetSearchInput(parsed.poetSearchInput);
            if (typeof parsed.placeSearchInput === 'string') setPlaceSearchInput(parsed.placeSearchInput);
            if (typeof parsed.showFullJourney === 'boolean') setShowFullJourney(parsed.showFullJourney);
            if (typeof parsed.drawerOpen === 'boolean') setDrawerOpen(parsed.drawerOpen);
            if (parsed.selectedRegionId !== undefined) setSelectedRegionId(parsed.selectedRegionId);
            if (parsed.traceCard !== undefined) setTraceCard(parsed.traceCard);
            if (parsed.provinceMode === true) {
              const name = canonicalProvinceName(parsed.provinceName ?? '');
              setProvinceMode(true);
              setProvinceName(name);
              setProvinceDetail(Boolean(name && parsed.provinceDetail));
            }
            if (parsed.activeItinerary?.id && Array.isArray(parsed.activeItinerary.stops)) {
              setActiveItinerary(parsed.activeItinerary);
            }
            if (parsed.rawAnalysis?.poem?.title) {
              setAnalysis(parsed.rawAnalysis);
            }
            if (parsed.selectedPlaceId !== undefined) {
              setSelectedPlaceId(parsed.selectedPlaceId);
            }
            if (typeof parsed.activeVerseIdx === 'number') {
              setActiveVerseIdx(parsed.activeVerseIdx);
              setMapVerseIdx(
                typeof parsed.mapVerseIdx === 'number' ? parsed.mapVerseIdx : parsed.activeVerseIdx,
              );
            }
            if (parsed.poemFocus?.kind) {
              setPoemFocus({
                kind: parsed.poemFocus.kind,
                placeId: parsed.poemFocus.placeId,
                request: 1,
              });
            }
          }
        }
      } catch {
        // Ignore corrupt or unavailable sessionStorage.
      }
    }
    setStorageHydrated(true);
    // Run once on initial client mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save reading context. Camera focus on a new visit is determined by its URL.
  useEffect(() => {
    if (!storageHydrated || analyzing || biographySource) return;
    if (rawAnalysis.places.length === 0 && !rawAnalysis.cached) return;
    try {
      const snapshot: PersistedMapStudioState = {
        version: 2,
        mapMode,
        mapLayer,
        queryInput,
        rawAnalysis,
        selectedPlaceId,
        activeVerseIdx,
        mapVerseIdx,
        poemFocus: { kind: poemFocus.kind, placeId: poemFocus.placeId },
        activeItinerary,
        poetSearchInput,
        placeSearchInput,
        showFullJourney,
        drawerOpen,
        selectedRegionId,
        traceCard,
        provinceMode,
        provinceName,
        provinceDetail,
      };
      window.sessionStorage.setItem(MAP_STUDIO_STATE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota or private-mode failures.
    }
  }, [
    storageHydrated,
    analyzing,
    biographySource,
    mapMode,
    mapLayer,
    queryInput,
    rawAnalysis,
    selectedPlaceId,
    activeVerseIdx,
    mapVerseIdx,
    poemFocus.kind,
    poemFocus.placeId,
    activeItinerary,
    poetSearchInput,
    placeSearchInput,
    showFullJourney,
    drawerOpen,
    selectedRegionId,
    traceCard,
    provinceMode,
    provinceName,
    provinceDetail,
  ]);

  useEffect(() => {
    if (skipAnalysisResetRawRef.current) {
      if (rawAnalysis === skipAnalysisResetRawRef.current) {
        skipAnalysisResetRawRef.current = null;
        previousAnalysisPlaces.current = analysis.places;
      }
      return;
    }
    const target = pendingMapTarget.current;
    // A deep-link effect can run before its spot analysis has committed.
    if (
      target?.showSource === false &&
      !analysis.places.some((place) => place.id === target.placeId)
    ) {
      return;
    }
    pendingMapTarget.current = null;
    const samePlaces = previousAnalysisPlaces.current === analysis.places;
    previousAnalysisPlaces.current = analysis.places;
    // Loading a spot's representative poem updates its text, not the selected spot.
    if (!target && samePlaces) return;
    const forceOverview = pendingOverviewFocusRef.current;
    pendingOverviewFocusRef.current = false;
    const index = target?.verse
      ? resolveMapVerse(analysis.poem.verses, target.verse, target.index)
      : null;
    setActiveVerseIdx(index ?? -1);
    setMapVerseIdx(index ?? -1);
    const place = target?.placeId && analysis.places.find((entry) => entry.id === target.placeId);
    const hasMappablePlace = analysis.places.some(
      (entry) => entry.lng !== null && entry.lat !== null,
    );
    setPoemFocus((previous) => ({
      kind: place
        ? 'place'
        : index !== null
          ? 'verse'
          : forceOverview
            ? hasMappablePlace
              ? 'overview'
              : 'country'
            : !target && previous.kind === 'country'
              ? 'country'
              : 'overview',
      placeId: place ? place.id : undefined,
      request: previous.request + 1,
    }));
    if (place) setSelectedPlaceId(place.id);
    if (target && target.showSource !== false) {
      const cleanedExcerpt =
        target.source === 'lecture' ? cleanClassroomMapExcerpt(target.excerpt) : '';
      const fallbackNote =
        target.verse && index === null ? '未匹配到原句，已展示全诗总览' : '';
      setMapSourceNotice({
        label: target.source === 'lecture' ? '来源：课堂讲解补充' : '来源：课堂诗句赏读',
        ...(fallbackNote ? { note: fallbackNote } : {}),
        ...(cleanedExcerpt ? { excerpt: cleanedExcerpt } : {}),
      });
    } else {
      setMapSourceNotice(null);
    }
  }, [analysis, rawAnalysis]);

  useEffect(() => {
    if (activeVerseIdx < 0) return;
    const frame = requestAnimationFrame(() =>
      inspectorRef.current
        ?.querySelector('[data-verse-index="' + activeVerseIdx + '"]')
        ?.scrollIntoView({ block: 'nearest' }),
    );
    return () => cancelAnimationFrame(frame);
  }, [activeVerseIdx]);

  const effectiveMapVerseIdx = activeVerseIdx < 0 ? -1 : mapVerseIdx;
  const verseSelection = useMemo(
    () => verseMapSelection(analysis, effectiveMapVerseIdx < 0 ? null : effectiveMapVerseIdx),
    [analysis, effectiveMapVerseIdx],
  );
  const selectPoemVerse = (index: number) => {
    setTraceCard(null);
    setActiveVerseIdx(index);
    const selection = verseMapSelection(analysis, index);
    const hasGeography =
      selection.placeIds.some((id) => mappablePlaceIds.has(id)) || selection.routes.length > 0;
    if (!hasGeography) return;
    setMapVerseIdx(index);
    const placeId =
      selection.placeIds.find((id) => mappablePlaceIds.has(id)) ??
      selection.contextPlaceIds.find((id) => mappablePlaceIds.has(id)) ??
      selection.placeIds[0] ??
      selection.contextPlaceIds[0];
    if (placeId) {
      setSelectedPlaceId(placeId);
      const place = analysis.places.find((entry) => entry.id === placeId);
      setSelectedRegionId((previous) => regionDossierAfterPlaceSelection(previous, place));
    }
    setPoemFocus((previous) => ({ kind: 'verse', request: previous.request + 1 }));
  };
  const selectPoemPlace = (id: string) => {
    setTraceCard(null);
    setDrawerOpen(true);
    setSelectedPlaceId(id);
    if (mapMode === 'poet') {
      setShowFullJourney(false);
    } else {
      const place = analysis.places.find((entry) => entry.id === id);
      setSelectedRegionId((previous) => regionDossierAfterPlaceSelection(previous, place));
      setPoemFocus((previous) => ({ kind: 'place', placeId: id, request: previous.request + 1 }));
    }
  };
  const showPoemOverview = () => {
    setTraceCard(null);
    setActiveVerseIdx(-1);
    setPoemFocus((previous) => ({ kind: 'overview', request: previous.request + 1 }));
  };
  const poemMapFocus = useMemo<PoemMapFocus | undefined>(() => {
    if (mapMode !== 'poem') return undefined;
    return {
      key: analysis.poem.title + ':' + poemFocus.request,
      mode: poemFocus.kind,
      fitPlaceIds:
        poemFocus.kind === 'place' && poemFocus.placeId
          ? [poemFocus.placeId]
          : verseSelection.contextPlaceIds,
      highlightedPlaceIds:
        poemFocus.kind === 'country'
          ? []
          : poemFocus.kind === 'place' && poemFocus.placeId
            ? [poemFocus.placeId]
            : verseSelection.placeIds,
      activeRouteKeys: verseSelection.routes.filter(verseSelection.routeIsActive).map(poemRouteKey),
    };
  }, [mapMode, analysis.poem.title, poemFocus, verseSelection]);

  const photoTarget = useMemo(() => {
    if (provinceOverview) return null;
    if (traceCard) {
      return {
        ancientName: traceCard.name,
        modernName: traceCard.modernName,
        scenicQuery: traceCard.scenicQuery,
      };
    }
    return selectedPlace && selectedPlace.lng !== null && selectedPlace.lat !== null
      ? {
          ancientName: selectedPlace.ancientName,
          modernName: selectedPlace.modernName,
          scenicQuery: selectedPlace.scenicQuery,
        }
      : null;
  }, [traceCard, selectedPlace, provinceOverview]);

  const activePlaceKey = photoTarget
    ? `${photoTarget.ancientName}|${photoTarget.modernName}|${photoTarget.scenicQuery ?? ''}`
    : '';

  // Automatically fetch real-world scenic photos for the active or traced landmark
  // with per-place + policy-version LRU caching so A -> B -> A renders instantly.
  useEffect(() => {
    if (!photoTarget) return;
    let active = true;
    const key = `${photoTarget.ancientName}|${photoTarget.modernName}|${photoTarget.scenicQuery ?? ''}`;
    const cacheKey = `${key}|v=${PHOTO_POLICY_VERSION}`;
    setPhotoIndex(0);
    setFailedPhotos([]);

    const cached = readMapLru(mapPhotoListCache, cacheKey);
    if (cached !== undefined) {
      setRealPhotos(cached.length > 0 ? { placeKey: key, items: cached } : null);
      setPhotoLoading(false);
      return;
    }

    const controller = new AbortController();
    setPhotoLoading(true);
    const cleanPlaceName = photoTarget.ancientName.replace(/^\d+\.\s*/, '').trim();
    const params = new URLSearchParams({
      place: cleanPlaceName,
      modernName: photoTarget.modernName,
      ...(photoTarget.scenicQuery ? { scenicQuery: photoTarget.scenicQuery } : {}),
      v: PHOTO_POLICY_VERSION,
    });
    void fetch(`/api/poetry/geography/photo?${params}`, {
      cache: 'default',
      signal: controller.signal,
    })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{
              photos?: RealPhotoItem[];
            }>)
          : null,
      )
      .then((data) => {
        if (!active) return;
        const items = Array.isArray(data?.photos) ? data.photos : [];
        if (data !== null) {
          writeMapLru(mapPhotoListCache, cacheKey, items);
        }
        setRealPhotos(items.length > 0 ? { placeKey: key, items } : null);
      })
      .catch(() => {
        if (active) setRealPhotos(null);
      })
      .finally(() => {
        if (active) setPhotoLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [photoTarget]);

  // The dossier's place drives lookup; camera framing (verse/overview/place)
  // must not decide whether a classroom deep link can load related poems.
  const relatedPlaceName = (
    traceCard
      ? biographySource && biographyRelation === '生平事件' && traceCard.name === biographyPlaceName
        ? ''
        : traceCard.name
      : mapMode === 'poem'
        ? photoTarget?.ancientName ?? ''
        : ''
  ).replace(/^\d+\.\s*/, '').trim();
  const relatedKey = provinceOverview ? '' : relatedPlaceName.split(/[·\s]/)[0] || '';
  const relatedTitle = relatedPlaceName ? `${relatedPlaceName}相关诗词` : '此地相关诗词';
  const relatedPoems = relatedResult?.key === relatedKey ? relatedResult.poems : [];
  const relatedLoading = Boolean(relatedKey) &&
    (relatedResult?.key !== relatedKey || relatedResult.status === 'loading');
  const relatedError = relatedResult?.key === relatedKey && relatedResult.status === 'error';

  const relatedRetryKeyRef = useRef(0);
  useEffect(() => {
    if (!relatedKey) return;
    const isExplicitRetry = relatedRetry !== relatedRetryKeyRef.current;
    relatedRetryKeyRef.current = relatedRetry;

    if (!isExplicitRetry) {
      const cached = readMapLru(mapRelatedPoemsCache, relatedKey);
      if (cached !== undefined) {
        setRelatedResult({ key: relatedKey, status: 'ready', poems: cached });
        return;
      }
    }

    const controller = new AbortController();
    let active = true;
    setRelatedResult({ key: relatedKey, status: 'loading', poems: [] });
    void (async () => {
      try {
        const res = await fetch(`/api/poetry/geography?place=${encodeURIComponent(relatedKey)}`, {
          cache: 'default',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Related poem lookup failed');
        const data = (await res.json()) as { poems?: RelatedPoemSummary[] };
        if (!Array.isArray(data.poems)) throw new Error('Invalid related poem response');
        writeMapLru(mapRelatedPoemsCache, relatedKey, data.poems);
        if (active) setRelatedResult({ key: relatedKey, status: 'ready', poems: data.poems });
      } catch {
        if (active) setRelatedResult({ key: relatedKey, status: 'error', poems: [] });
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [relatedKey, relatedRetry]);

  const homonymousTitle =
    mapMode === 'poem' && !provinceOverview && !analyzing ? (analysis.poem.title ?? '').trim() : '';
  const homonymousAuthor = (analysis.poem.author ?? '').trim();
  const homonymousPreview = (analysis.poem.verses?.[0] ?? '').trim().slice(0, 28);
  const homonymousKey = homonymousTitle
    ? `${homonymousTitle}|${homonymousAuthor}|${homonymousPreview}`
    : '';
  const homonymousPoems = homonymousResult?.key === homonymousKey ? homonymousResult.poems : [];

  useEffect(() => {
    if (!homonymousKey || !homonymousTitle) return;
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const queryParams = new URLSearchParams({
          sameTitle: homonymousTitle,
          excludeAuthor: homonymousAuthor,
          excludePreview: homonymousPreview,
        });
        const res = await fetch(`/api/poetry/geography?${queryParams.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { poems?: RelatedPoemSummary[] };
        if (active && Array.isArray(data.poems)) {
          setHomonymousResult({ key: homonymousKey, poems: data.poems });
        }
      } catch {
        // Optional homonymous poem list fails silently.
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [homonymousKey, homonymousTitle, homonymousAuthor, homonymousPreview]);

  const relatedStatus = relatedLoading || relatedError || relatedPoems.length === 0 ? (
    <p className={styles.relatedEmpty} role={relatedError ? 'alert' : 'status'}>
      {relatedLoading
        ? `正在检索「${relatedPlaceName}」相关诗词…`
        : relatedError
          ? `未能加载「${relatedPlaceName}」的相关诗词。`
          : relatedPlaceName
            ? `暂未收录「${relatedPlaceName}」的相关诗词。`
            : '选择地点后可查看当地相关诗词。'}
      {relatedError && (
        <button type="button" onClick={() => setRelatedRetry((previous) => previous + 1)}>
          重试
        </button>
      )}
    </p>
  ) : null;

  const runAnalysis = useCallback(
    async (
      rawQuery: string,
      preferredPlaceId?: string,
      target?: {
        poemId?: string;
        verse: string;
        index?: number;
        source: 'poem' | 'lecture';
        excerpt: string;
        title?: string;
        author?: string;
      },
      optimistic?: {
        title?: string;
        author?: string;
        dynasty?: string;
        preview?: string;
        anchorPlace?: GeoPlaceResult | null;
      },
    ) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) {
        setError('请输入诗句或诗名。');
        return;
      }

      const requestId = ++analysisRequestIdRef.current;
      setActivePoemId(target?.poemId ?? null);
      const provinceContext = provinceContextRef.current;
      if (provinceContext.provinceMode) {
        if (provinceContext.provinceName && provinceContext.provinceOverview) {
          provinceScrollPositions.current.set(provinceContext.provinceName, inspectorRef.current?.scrollTop ?? 0);
        }
        setProvinceDetail(true);
      }
      inspectorRef.current?.scrollTo({ top: 0 });
      setSelectedRegionId(null);
      setError(null);

      // Instant 0ms switch if the target matches a curated featured poem
      const featuredMatch =
        !target?.poemId
          ? matchFeaturedPoem(
              trimmed,
              target?.title || optimistic?.title,
              target?.author || optimistic?.author,
            )
          : null;
      if (featuredMatch) {
        const supplement = target?.source === 'lecture' && preferredPlaceId
          ? addLecturePlace(featuredMatch, preferredPlaceId, target.excerpt) : null;
        const featuredAnalysis = supplement?.analysis ?? featuredMatch;
        const focusPlaceId = supplement ? supplement.placeId ?? undefined : preferredPlaceId;
        setTraceCard(null);
        setDrawerOpen(true);
        setMapMode('poem');
        setMapLayer((layer) => (layer === 'journey' ? 'regions' : layer));
        setActiveVerseIdx(-1);
        pendingOverviewFocusRef.current = !target && !preferredPlaceId;
        pendingMapTarget.current = target
          ? { ...target, placeId: focusPlaceId }
          : focusPlaceId
            ? { verse: '', placeId: focusPlaceId, source: 'poem', excerpt: '' }
            : null;
        setAnalysis({ ...featuredAnalysis });
        const matchedPreferred = focusPlaceId
          ? featuredAnalysis.places.find((p) => p.id === focusPlaceId)
          : undefined;
        setSelectedPlaceId(matchedPreferred?.id ?? featuredAnalysis.places[0]?.id ?? null);
        setAnalyzing(false);
        return;
      }

      // Immediately swap into an optimistic card for the target poem (never flash back to《枫桥夜泊》!)
      if (optimistic) {
        setMapMode('poem');
        setMapLayer((layer) => (layer === 'journey' ? 'regions' : layer));
        setActiveVerseIdx(-1);
        pendingOverviewFocusRef.current = Boolean(optimistic.anchorPlace);
        setAnalysis(
          buildPendingPoemAnalysis({
            query: trimmed,
            title: optimistic.title || target?.title,
            author: optimistic.author || target?.author,
            dynasty: optimistic.dynasty,
            preview: optimistic.preview,
            anchorPlace: optimistic.anchorPlace,
          }),
        );
        setSelectedPlaceId(optimistic.anchorPlace?.id ?? null);
        setTraceCard(null);
        setDrawerOpen(true);
      }

      setAnalyzing(true);
      try {
        const res = await fetch('/api/poetry/geography', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            query: trimmed,
            poemId: target?.poemId,
            title: target?.title || optimistic?.title,
            author: target?.author || optimistic?.author,
          }),
        });
        const payload = (await res.json().catch(() => null)) as {
          analysis?: PoetryGeographyAnalysis;
          error?: string;
        } | null;
        if (requestId !== analysisRequestIdRef.current) return;
        if (!res.ok || !payload?.analysis) {
          throw new Error(payload?.error || '未能解析该诗句的地理信息，请稍后重试。');
        }
        setTraceCard(null);
        setDrawerOpen(true);
        setMapMode('poem');
        setMapLayer((layer) => (layer === 'journey' ? 'regions' : layer));
        setActiveVerseIdx(-1);
        const supplement =
          target?.source === 'lecture' && preferredPlaceId
            ? addLecturePlace(payload.analysis, preferredPlaceId, target.excerpt)
            : null;
        const nextAnalysis = supplement?.analysis ?? payload.analysis;
        const targetPlaceId = supplement ? (supplement.placeId ?? undefined) : preferredPlaceId;
        pendingOverviewFocusRef.current = !target && !targetPlaceId;
        pendingMapTarget.current = target
          ? { ...target, placeId: targetPlaceId }
          : preferredPlaceId
            ? { verse: '', placeId: preferredPlaceId, source: 'poem', excerpt: '' }
            : null;
        setAnalysis(nextAnalysis);
        const matchedPreferred = preferredPlaceId
          ? nextAnalysis.places.find((p) => p.id === preferredPlaceId)
          : undefined;
        const firstMappable = nextAnalysis.places.find((p) => p.lng !== null && p.lat !== null);
        setSelectedPlaceId(
          matchedPreferred?.id ?? firstMappable?.id ?? nextAnalysis.places[0]?.id ?? null,
        );
      } catch (err) {
        if (requestId !== analysisRequestIdRef.current) return;
        const msg = err instanceof Error ? err.message : '解析失败，请稍后重试。';
        setError(msg);
        toast.error(msg);
      } finally {
        if (requestId === analysisRequestIdRef.current) {
          setAnalyzing(false);
        }
      }
    },
    [],
  );

  const pushCurrentPoemToHistory = useCallback(() => {
    if (mapMode !== 'poem' || provinceOverview || analyzing || !analysis.poem.title) return;
    const snapshot = {
      analysis,
      queryInput,
      selectedPlaceId,
      activeVerseIdx,
      mapVerseIdx,
    };
    setPoemHistory((prev) => {
      const top = prev[prev.length - 1];
      if (
        top &&
        top.analysis.poem.title === snapshot.analysis.poem.title &&
        top.analysis.poem.author === snapshot.analysis.poem.author &&
        (top.analysis.poem.verses?.[0] ?? '') === (snapshot.analysis.poem.verses?.[0] ?? '')
      ) {
        return prev;
      }
      return [...prev.slice(-9), snapshot];
    });
  }, [mapMode, provinceOverview, analyzing, analysis, queryInput, selectedPlaceId, activeVerseIdx, mapVerseIdx]);

  const returnToPreviousPoem = useCallback(() => {
    const last = poemHistory[poemHistory.length - 1];
    if (!last) return;
    setPoemHistory((prev) => prev.slice(0, -1));
    analysisRequestIdRef.current += 1;
    setAnalyzing(false);
    setError(null);
    setTraceCard(null);
    setSelectedRegionId(null);
    setMapMode('poem');
    setAnalysis(last.analysis);
    setQueryInput(last.queryInput);
    setSelectedPlaceId(last.selectedPlaceId);
    setActiveVerseIdx(last.activeVerseIdx);
    setMapVerseIdx(last.mapVerseIdx);
    setPoemFocus((current) => ({
      kind: last.activeVerseIdx >= 0 ? 'verse' : 'overview',
      request: current.request + 1,
    }));
    inspectorRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [poemHistory]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!provinceMode) pushCurrentPoemToHistory();
    setProvinceMode(false);
    setProvinceName(null);
    setProvinceDetail(false);
    void runAnalysis(queryInput);
  };

  const handleSelectFeatured = (item: PoetryGeographyAnalysis) => {
    if (!provinceMode) pushCurrentPoemToHistory();
    analysisRequestIdRef.current += 1;
    setAnalyzing(false);
    setTraceCard(null);
    setDrawerOpen(true);
    setActiveVerseIdx(-1);
    setMapMode('poem');
    setMapLayer((layer) => (layer === 'journey' ? 'regions' : layer));
    setError(null);
    setQueryInput('');
    setActivePoemId(null);
    setPoemFocus((previous) => ({ kind: 'overview', request: previous.request + 1 }));
    setAnalysis(item);
    setSelectedRegionId((previous) => regionDossierAfterPlaceSelection(previous, item.places[0]));
    setSelectedPlaceId(item.places[0]?.id ?? null);
  };

  const handleSelectItinerary = useCallback((itinerary: PoetItinerary, fullJourney = false) => {
    setProvinceMode(false);
    setProvinceName(null);
    setProvinceDetail(false);
    analysisRequestIdRef.current += 1;
    setAnalyzing(false);
    setTraceCard(null);
    setDrawerOpen(true);
    setShowFullJourney(fullJourney);
    setMapMode('poet');
    setMapLayer('journey');
    setSelectedRegionId(null);
    setError(null);
    setPoetSearchInput(itinerary.name);
    setActiveItinerary(itinerary);
    const nextAnalysis = itineraryToGeographyAnalysis(itinerary);
    setAnalysis(nextAnalysis);
    setSelectedPlaceId(firstMappablePlaceId(nextAnalysis));
  }, []);

  const loadPoetItinerary = useCallback(
    async (rawPoetName: string, fullJourney = false) => {
      const name = rawPoetName.trim();
      if (!name) return;
      setProvinceMode(false);
      setProvinceName(null);
      setProvinceDetail(false);
      const curated = findPoetItinerary(name);
      if (curated && (!biographyDynasty || sameBiographyDynasty(curated.dynasty, biographyDynasty))) {
        handleSelectItinerary(curated, fullJourney);
        return;
      }
      setTraceCard(null);
      setDrawerOpen(true);
      setShowFullJourney(fullJourney);
      setMapMode('poet');
      setMapLayer('journey');
      setSelectedRegionId(null);
      setPoetSearchInput(name);
      setError(null);
      setLoadingItinerary(true);
      try {
        const params = new URLSearchParams({ poet: name });
        if (biographyDynasty) params.set('dynasty', biographyDynasty);
        const res = await fetch(`/api/poetry/itinerary?${params}`, {
          cache: 'no-store',
        });
        const payload = (await res.json().catch(() => null)) as {
          itinerary?: PoetItinerary;
          analysis?: PoetryGeographyAnalysis;
          error?: string;
        } | null;
        if (!res.ok || !payload?.itinerary || !payload?.analysis) {
          throw new Error(payload?.error || `未能整理「${name}」的生平行迹，请稍后重试。`);
        }
        setActiveItinerary(payload.itinerary);
        setAnalysis(payload.analysis);
        setSelectedPlaceId(firstMappablePlaceId(payload.analysis));
      } catch (err) {
        const msg = err instanceof Error ? err.message : '未能整理该诗人的生平行迹。';
        setError(msg);
        toast.error(msg);
      } finally {
        setLoadingItinerary(false);
      }
    },
    [handleSelectItinerary, biographyDynasty],
  );

  const handlePoetSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadPoetItinerary(poetSearchInput);
  };

  const switchMapMode = useCallback(
    (nextMode: 'poem' | 'poet' | 'place') => {
      setProvinceMode(false);
      setProvinceName(null);
      setProvinceDetail(false);
      setPlaceDropdownOpen(false);
      if (provinceMode) { setTraceCard(null); setDrawerOpen(true); }
      if (nextMode === 'place') {
        analysisRequestIdRef.current += 1;
        setAnalyzing(false);
        setTraceCard(null);
        setDrawerOpen(true);
        setActiveVerseIdx(-1);
        setError(null);
        setSelectedRegionId(null);
        setSelectedPlaceId(null);
        setMapMode('place');
        setMapLayer('regions');
        setPlaceOverviewReq((n) => n + 1);
        inspectorRef.current?.scrollTo({ top: 0 });
        return;
      }
      if (nextMode === 'poem') {
        pendingMapTarget.current = null;
        setPoemFocus((previous) => ({ kind: 'country', request: previous.request + 1 }));
        if (mapMode === 'poem') {
          analysisRequestIdRef.current += 1;
          setAnalyzing(false);
          setTraceCard(null);
          setSelectedRegionId(null);
          setSelectedPlaceId(null);
          setActiveVerseIdx(-1);
          return;
        }
      } else if (nextMode === mapMode && !provinceMode) {
        return;
      }
      analysisRequestIdRef.current += 1;
      setAnalyzing(false);
      setTraceCard(null);
      setDrawerOpen(true);
      setActiveVerseIdx(-1);
      setError(null);
      setMapMode(nextMode);
      setMapLayer(nextMode === 'poet' ? 'journey' : 'regions');
      setSelectedRegionId(null);
      if (nextMode === 'poet') {
        setShowFullJourney(false);
        const nextAnalysis = itineraryToGeographyAnalysis(activeItinerary);
        setAnalysis(nextAnalysis);
        setSelectedPlaceId(firstMappablePlaceId(nextAnalysis));
      } else {
        setQueryInput('');
        setAnalysis(FEATURED_GEO_POEMS[0]);
        setSelectedPlaceId(null);
      }
    },
    [mapMode, activeItinerary, provinceMode],
  );

  const visibleVerses = analysis.poem.verses;
  const poemPlaceGlosses = useMemo(
    () => (mapMode === 'poem' ? buildPoemPlaceGlosses(analysis) : []),
    [analysis, mapMode],
  );
  const poemGlossKey = `${analysis.poem.title}:${analysis.poem.author}`;
  const isPoemGlossExpanded = expandedGlossPoemKey === poemGlossKey;
  const visiblePoemPlaceGlosses = useMemo(() => {
    if (poemPlaceGlosses.length <= 4 || isPoemGlossExpanded) return poemPlaceGlosses;
    const head = poemPlaceGlosses.slice(0, 4);
    if (selectedPlaceId && !head.some((item) => item.placeId === selectedPlaceId)) {
      const activeItem = poemPlaceGlosses.find((item) => item.placeId === selectedPlaceId);
      if (activeItem) return [...head.slice(0, 3), activeItem];
    }
    return head;
  }, [poemPlaceGlosses, isPoemGlossExpanded, selectedPlaceId]);

  const stopChronicles = useMemo(() => buildStopChronicles(activeItinerary), [activeItinerary]);

  const activeStopIndex = useMemo(() => {
    if (mapMode !== 'poet') return 0;
    const idx = activeItinerary.stops.findIndex((stop) => stop.id === selectedPlace?.id);
    return idx >= 0 ? idx : 0;
  }, [mapMode, activeItinerary.stops, selectedPlace]);

  const activeItineraryStop = useMemo(() => {
    if (mapMode !== 'poet') return null;
    return activeItinerary.stops[activeStopIndex] ?? activeItinerary.stops[0] ?? null;
  }, [mapMode, activeItinerary.stops, activeStopIndex]);

  const mapThemePalette = undefined;
  const paletteMode = 'plain';

  const journey = useMemo(() => {
    if (mapMode !== 'poet') return undefined;
    const value = buildMapJourney(activeItinerary, selectedPlaceId, showFullJourney);
    const bioHighlight =
      biographySource && activeItinerary.name === biographyAuthor
        ? { highlightedStopIds: biographyStops.split(',').filter(Boolean) }
        : {};
    if (showFullJourney) {
      return { ...value, showAll: true, ...bioHighlight };
    }
    return { ...value, singleSegment: true, ...bioHighlight };
  }, [
    mapMode,
    activeItinerary,
    selectedPlaceId,
    showFullJourney,
    biographySource,
    biographyAuthor,
    biographyStops,
  ]);
  const currentRoute =
    mapMode === 'poet'
      ? analysis.routes.find((route) => analysis.places[route.toIndex]?.id === selectedPlaceId)
      : poemFocus.kind === 'verse'
        ? (verseSelection.routes.find(
            (route) =>
              verseSelection.routeIsActive(route) &&
              verseSelection.placeIds.includes(analysis.places[route.fromIndex]?.id ?? '') &&
              verseSelection.placeIds.includes(analysis.places[route.toIndex]?.id ?? ''),
          ) ?? verseSelection.routes.find((route) => verseSelection.routeIsActive(route)))
        : poemFocus.kind === 'place' && selectedPlaceId
          ? (verseSelection.routes.find(
              (route) => analysis.places[route.fromIndex]?.id === selectedPlaceId,
            ) ??
              verseSelection.routes.find(
                (route) => analysis.places[route.toIndex]?.id === selectedPlaceId,
              ))
          : undefined;
  const routeCard = currentRoute && (
    <div
      className={`${styles.routeCard}${mapMode === 'poet' ? ` ${styles.journeyRouteCard}` : ''}`}
      aria-label={currentRoute.kind === 'imagined' ? '设想路线' : '行迹路线'}
    >
      <Sparkles size={14} aria-hidden="true" />
      <div>
        <strong>
          {currentRoute.kind === 'imagined' ? '设想路线' : '行迹路线'}：
          {currentRoute.label}
        </strong>
        {currentRoute.distanceNote && <span> · {currentRoute.distanceNote}</span>}
      </div>
    </div>
  );
  const visibleRegions = POETRY_REGIONS_3D;
  const locateRegion = regionForPlace3D;
  const selectedRegion = visibleRegions.find((region) => region.id === selectedRegionId);
  const regionLandmarks = selectedRegion
    ? allLandmarks.filter((place) => locateRegion(place)?.id === selectedRegion.id)
    : [];
  const regionPoems = selectedRegion
    ? FEATURED_GEO_POEMS.filter((item) =>
        item.places.some((place) => locateRegion(place)?.id === selectedRegion.id),
      )
    : [];
  useEffect(() => {
    if (mapLayer === 'regions' && selectedRegionId) {
      inspectorRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [mapLayer, selectedRegionId]);

  // Each visit owns its own photograph, event and works above the full timeline.
  useEffect(() => {
    if (!provinceMode && mapMode === 'poet' && !traceCard && drawerOpen && !showFullJourney)
      inspectorRef.current?.scrollTo({ top: 0 });
  }, [mapMode, activeItineraryStop, drawerOpen, traceCard, showFullJourney, provinceMode]);

  // Keyboard shortcuts: Left/Right arrows step poet stops.
  useEffect(() => {
    if (yunjianOpen || provinceMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.closest('input, textarea, button, a, summary, select, [role="button"]') ||
          target.isContentEditable)
      ) {
        return;
      }
      if (mapMode === 'poet' && activeItinerary.stops.length > 1) {
        if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
          setTraceCard(null);
          setDrawerOpen(true);
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setShowFullJourney(false);
          const next = Math.min(activeItinerary.stops.length - 1, activeStopIndex + 1);
          setSelectedPlaceId(activeItinerary.stops[next]?.id ?? null);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setShowFullJourney(false);
          const prev = Math.max(0, activeStopIndex - 1);
          setSelectedPlaceId(activeItinerary.stops[prev]?.id ?? null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mapMode, activeItinerary.stops, activeStopIndex, yunjianOpen, provinceMode]);

  // Non-destructive place trace drill-down (点地溯源) preserving current poem/poet context
  const openTraceSpot = useCallback(
    (spot: {
      id: string;
      name: string;
      modernName: string;
      province: string;
      region: string;
      lng: number | null;
      lat: number | null;
      category: GeoPlaceResult['category'];
      landform: string;
      climate: string;
      sceneryTheme: GeoPlaceResult['sceneryTheme'];
      scenicQuery?: string;
      historicalNote?: string;
      locationNote?: string;
      preferredArchetype?: GeoLandmarkEntry['preferredArchetype'];
    }) => {
      if (provinceMode) {
        if (provinceName && provinceOverview) provinceScrollPositions.current.set(provinceName, inspectorRef.current?.scrollTop ?? 0);
        setProvinceDetail(true);
      }
      setDrawerOpen(true);
      setTraceCard({
        ...spot,
        returnLabel:
          provinceMode && provinceName
            ? `返回${provinceName}`
            : mapMode === 'place'
              ? '返回寻地览胜'
              : mapMode === 'poet'
                ? `返回${activeItinerary.name}行迹`
                : `返回《${analysis.poem.title}》`,
      });
      setTraceFocusRequest(request => request + 1);
      inspectorRef.current?.scrollTo({ top: 0, behavior: provinceMode ? 'auto' : 'smooth' });
    },
    [
      mapMode,
      activeItinerary.name,
      analysis.poem.title,
      provinceMode, provinceName, provinceOverview,
    ],
  );

  const handleSelectStarLandmark = useCallback(
    (landmark: GeoLandmarkEntry) => {
      openTraceSpot({
        id: landmark.id,
        name: landmark.name,
        modernName: landmark.modernName,
        province: landmark.province,
        region: landmark.region,
        lng: landmark.lng,
        lat: landmark.lat,
        category: landmark.category,
        landform: landmark.landform,
        climate: landmark.climate,
        sceneryTheme: landmark.sceneryTheme,
        scenicQuery: landmark.scenicQuery,
        locationNote: landmark.locationNote,
        preferredArchetype: landmark.preferredArchetype,
      });
    },
    [openTraceSpot],
  );

  const handleSelectMountain = useCallback(
    (mt: MapMountainItem) => {
      openTraceSpot({
        id: mt.id,
        name: mt.name,
        modernName: mt.modernName,
        province: mt.province,
        region: mt.region,
        lng: mt.lng,
        lat: mt.lat,
        category: 'mountain',
        landform: mt.landform,
        climate: mt.climate,
        sceneryTheme: 'mountain',
        scenicQuery: mt.scenicQuery,
      });
    },
    [openTraceSpot],
  );

  const handleSelectProvinceTrace = useCallback(
    (prov: string) => {
      const name = canonicalProvinceName(prov);
      if (!name) return;
      analysisRequestIdRef.current += 1;
      setAnalyzing(false);
      setProvinceMode(true);
      setProvinceName(name);
      setProvinceDetail(false);
      setSelectedRegionId(null);
      setTraceCard(null);
      setDrawerOpen(true);
    },
    [],
  );

  const handleSelectPlaceSearchItem = useCallback(
    (item: PlaceSearchItem) => {
      window.clearTimeout(placeBlurTimerRef.current);
      setError(null);
      setPlaceDropdownOpen(false);
      setPlaceActiveIdx(0);
      setPlaceKeyboardPicked(false);
      setPlaceSearchInput(item.title);
      if (item.kind === 'region') {
        setProvinceMode(false);
        setProvinceName(null);
        setProvinceDetail(false);
        setTraceCard(null);
        setMapLayer('regions');
        setSelectedRegionId(item.regionId);
        setDrawerOpen(true);
        return;
      }
      setSelectedRegionId(null);
      if (item.kind === 'province') {
        handleSelectProvinceTrace(item.provinceName);
        return;
      }
      setProvinceMode(false);
      setProvinceName(null);
      setProvinceDetail(false);
      if (item.kind === 'landmark') {
        openTraceSpot({
          id: item.landmark.id,
          name: item.landmark.name,
          modernName: item.landmark.modernName,
          province: item.landmark.province,
          region: item.landmark.region,
          lng: item.landmark.lng,
          lat: item.landmark.lat,
          category: item.landmark.category,
          landform: item.landmark.landform,
          climate: item.landmark.climate,
          sceneryTheme: item.landmark.sceneryTheme,
          scenicQuery: item.landmark.scenicQuery,
          locationNote: item.landmark.locationNote,
        });
        return;
      }
      openTraceSpot({
        id: item.key,
        name: item.title,
        modernName: item.modernName,
        province: item.province,
        region: item.region,
        lng: item.lng,
        lat: item.lat,
        category: item.category,
        landform: '',
        climate: '',
        sceneryTheme: item.sceneryTheme,
        scenicQuery: item.title,
        historicalNote: item.historicalNote,
      });
    },
    [handleSelectProvinceTrace, openTraceSpot],
  );

  const resolvePlaceFallback = useCallback(
    async (trimmed: string) => {
      const seq = ++placeResolveSeqRef.current;
      setPlaceDropdownOpen(false);
      setPlaceKeyboardPicked(false);
      setError(null);
      setPlaceResolving(true);
      try {
        const res = await fetch('/api/poetry/geography/place', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ query: trimmed }),
        });
        if (seq !== placeResolveSeqRef.current) return;
        const body = (await res.json().catch(() => null)) as {
          found?: boolean;
          place?: {
            id: string;
            name: string;
            modernName: string;
            province: string;
            region: string;
            lng: number;
            lat: number;
            category: GeoLandmarkEntry['category'];
            landform: string;
            climate: string;
            sceneryTheme: GeoPlaceResult['sceneryTheme'];
            scenicQuery: string;
            historicalNote: string;
            locationNote?: string;
          } | null;
        } | null;
        if (res.ok && body?.found && body.place) {
          setPlaceSearchInput(body.place.name);
          openTraceSpot(body.place);
          return;
        }
        setError(
          `暂未收录「${trimmed}」，可尝试输入古称、诗词地域、名胜或省市（如：关中、金陵、冀州、岳阳楼）。`,
        );
      } catch {
        if (seq !== placeResolveSeqRef.current) return;
        setError(
          `暂未收录「${trimmed}」，可尝试输入古称、诗词地域、名胜或省市（如：关中、金陵、冀州、岳阳楼）。`,
        );
      } finally {
        if (seq === placeResolveSeqRef.current) {
          setPlaceResolving(false);
        }
      }
    },
    [openTraceSpot],
  );

  const handlePlaceSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    window.clearTimeout(placeBlurTimerRef.current);
    const trimmed = placeSearchInput.trim();
    if (!trimmed) {
      setError(null);
      setPlaceDropdownOpen(false);
      setPlaceKeyboardPicked(false);
      setTraceCard(null);
      setSelectedRegionId(null);
      setPoemHistory([]);
      setProvinceMode(false);
      setProvinceName(null);
      setProvinceDetail(false);
      setPlaceOverviewReq((n) => n + 1);
      return;
    }
    if (placeSearchResults.length > 0) {
      const first = placeSearchResults[0]!;
      if (placeKeyboardPicked) {
        const chosen = placeSearchResults[Math.min(placeActiveIdx, placeSearchResults.length - 1)]!;
        handleSelectPlaceSearchItem(chosen);
        return;
      }
      if (placeSearchResults.length === 1 || isExactPlaceSearchMatch(first, trimmed)) {
        handleSelectPlaceSearchItem(first);
        return;
      }
      setError(null);
      setPlaceDropdownOpen(true);
      return;
    }
    void resolvePlaceFallback(trimmed);
  };

  const returnToProvince = () => {
    analysisRequestIdRef.current += 1;
    setAnalyzing(false);
    setTraceCard(null);
    setProvinceDetail(false);
    setDrawerOpen(true);
  };

  const handleProvincePoem = (poem: ProvincePoem) => {
    const landmark = provinceName ? provinceLandmarks(provinceName).find((place) => place.id === poem.placeId) : undefined;
    const curated = matchFeaturedPoem(poem.title, poem.title, poem.author);
    const sameCuratedText = curated && normalizePoemKey(curated.poem.verses[0] ?? '').length >= 6 &&
      normalizePoemKey(poem.preview).includes(normalizePoemKey(curated.poem.verses[0]));
    void runAnalysis(poem.title, landmark?.id, sameCuratedText ? undefined : {
      poemId: poem.id, title: poem.title, author: poem.author, verse: '', source: 'poem', excerpt: '',
    }, {
      title: poem.title, author: poem.author, dynasty: poem.dynasty || poem.collection, preview: poem.preview,
      anchorPlace: landmark ? traceCardToAnchorPlace({ ...landmark, returnLabel: '' }) : null,
    });
  };

  useEffect(() => {
    if (biographyAppliedRef.current) return;
    if (!biographySource && !sharedMapSource) {
      if (
        biographyStopId &&
        initialPoetParam &&
        activeItinerary.name === initialPoetParam &&
        !loadingItinerary &&
        analysis.places.some((p) => p.id === biographyStopId)
      ) {
        biographyAppliedRef.current = true;
        setTraceCard(null);
        setDrawerOpen(true);
        setShowFullJourney(false);
        setSelectedPlaceId(biographyStopId);
      }
      return;
    }
    if (biographyPlaceName) {
      const place = biographyPlace(biographyPlaceName);
      biographyAppliedRef.current = true;
      if (place) {
        openTraceSpot({ ...place, historicalNote: biographyExcerpt });
      } else if (sharedMapSource) {
        openTraceSpot({ id: `shared-place-${biographyPlaceName}`, name: biographyPlaceName,
          modernName: biographyPlaceName, province: '', region: '', lng: null, lat: null, category: 'city',
          landform: '', climate: '', sceneryTheme: 'capital',
          locationNote: '此地的具体位置待核实，保留分享的地名供查阅。' });
      } else setBiographyNotice('此地暂未收录精确坐标，保留传记原句供阅览。');
      return;
    }
    if (!biographyStopId || activeItinerary.name !== biographyAuthor || loadingItinerary) return;
    if (!analysis.places.some((p) => p.id === biographyStopId)) {
      if (activeItinerary.stops.some((s) => s.id === biographyStopId)) return;
      biographyAppliedRef.current = true;
      setBiographyNotice('未找到对应生平事件，已展示该诗人的行迹总览。');
      return;
    }
    biographyAppliedRef.current = true;
    if (biographyDynasty && !sameBiographyDynasty(activeItinerary.dynasty, biographyDynasty)) {
      setBiographyNotice('同名诗人朝代不匹配，未定位到具体生平事件。');
      return;
    }
    setTraceCard(null);
    setDrawerOpen(true);
    setShowFullJourney(false);
    setSelectedPlaceId(biographyStopId);
  }, [
    biographySource,
    sharedMapSource,
    biographyPlaceName,
    biographyStopId,
    initialPoetParam,
    biographyAuthor,
    biographyDynasty,
    biographyExcerpt,
    activeItinerary,
    analysis.places,
    loadingItinerary,
    openTraceSpot,
  ]);

  // Honor deep links from Yunjian Companion / classroom / Poet Biography
  useEffect(() => {
    if (deepLinkAppliedRef.current) return;
    if (
      !initialPlaceParam &&
      !initialPoemId &&
      !initialQueryParam &&
      !initialPoetParam &&
      !initialVerseParam &&
      !initialTitleParam
    )
      return;
    deepLinkAppliedRef.current = true;

    if (initialModeParam === 'poet' || initialPoetParam) {
      if (initialPoetParam && !findPoetItinerary(initialPoetParam)) {
        void loadPoetItinerary(initialPoetParam, initialJourneyOverview);
      } else if (biographyStopId && activeItinerary.stops.some((stop) => stop.id === biographyStopId)) {
        setShowFullJourney(false);
        setSelectedPlaceId(biographyStopId);
      }
      return;
    }
    if (initialPoemId || initialQueryParam || initialTitleParam || initialVerseParam) {
      void runAnalysis(
        initialQueryParam || initialTitleParam || initialVerseParam || initialPoemId!,
        initialPlaceParam || undefined,
        {
          poemId: initialPoemId,
          verse: initialVerseParam,
          index: initialVerseIndex,
          source: initialSourceParam,
          excerpt: initialExcerptParam,
          title: initialTitleParam,
          author: initialAuthorParam,
        },
      );
      return;
    }
    if (initialPlaceParam) {
      const landmark = POETRY_GEO_LANDMARKS.find((l) => l.id === initialPlaceParam);
      if (landmark) {
        handleSelectStarLandmark(landmark);
      } else {
        const hit = searchMapPlaces(initialPlaceParam, 1, customLandmarks)[0];
        if (hit && isExactPlaceSearchMatch(hit, initialPlaceParam)) {
          handleSelectPlaceSearchItem(hit);
        }
      }
    }
  }, [
    initialModeParam,
    initialPoetParam,
    initialJourneyOverview,
    initialPoemId,
    initialPlaceParam,
    initialQueryParam,
    initialTitleParam,
    initialVerseParam,
    initialVerseIndex,
    initialSourceParam,
    initialExcerptParam,
    initialAuthorParam,
    biographyStopId,
    activeItinerary.stops,
    customLandmarks,
    handleSelectPlaceSearchItem,
    handleSelectStarLandmark,
    loadPoetItinerary,
    runAnalysis,
  ]);

  const activePhotos =
    realPhotos?.placeKey === activePlaceKey
      ? realPhotos.items.filter((p) => !failedPhotos.includes(p.url))
      : [];
  const activePhoto =
    activePhotos[Math.min(photoIndex, Math.max(0, activePhotos.length - 1))] ?? null;

  const activeDisplayTheme = traceCard
    ? SCENERY_THEME_META[traceCard.sceneryTheme]
    : selectedPlace
      ? SCENERY_THEME_META[selectedPlace.sceneryTheme]
      : SCENERY_THEME_META.jiangnan;
  const activeDisplayCat = traceCard
    ? GEO_CATEGORY_META[traceCard.category]
    : selectedPlace
      ? GEO_CATEGORY_META[selectedPlace.category]
      : null;

  // If deep-linked to an admin-created custom landmark (?place=custom-landmark-...), fly to it once loaded.
  const customDeepLinkAppliedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialPlaceParam || customLandmarks.length === 0) return;
    if (customDeepLinkAppliedRef.current === initialPlaceParam) return;
    const match = customLandmarks.find((l) => l.id === initialPlaceParam);
    if (match) {
      customDeepLinkAppliedRef.current = initialPlaceParam;
      handleSelectStarLandmark(match);
    }
  }, [initialPlaceParam, customLandmarks, handleSelectStarLandmark]);

  const traceTargetProp =
    traceCard && traceCard.lng !== null && traceCard.lat !== null
      ? {
          id: traceCard.id,
          name: traceCard.name,
          category: traceCard.category,
          lng: traceCard.lng,
          lat: traceCard.lat,
          preferredArchetype: traceCard.preferredArchetype,
        }
      : null;

  const drawerTabLabel = provinceOverview
    ? '省域'
    : traceCard
      ? '溯源'
      : mapMode === 'place'
        ? '寻地'
        : mapMode === 'poet'
          ? '行迹'
          : '诗志';
  const showSceneryCard = Boolean(
    activePhoto && (traceCard ||
      (selectedPlace &&
        selectedPlace.lng !== null &&
        selectedPlace.lat !== null &&
        (mapMode === 'poem' || (mapMode === 'poet' && !showFullJourney)))),
  );

  const drawerOnRightEdge = drawerOpen && drawerDrag.offset.x > -160;

  const isBiographyEvent = biographySource && biographyRelation === '生平事件';
  const { works: periodWorks, reload: reloadWorks } = usePeriodWorks(
    activeItinerary,
    showFullJourney ? undefined : activeItineraryStop?.id,
  );
  const periodCard = mapMode === 'poet' && activeItineraryStop && !showFullJourney && (
    <PeriodWorks
      works={periodWorks}
      reload={reloadWorks}
      poet={activeItinerary}
      stop={activeItineraryStop}
    />
  );
  const mapYunjianScopeKey = provinceOverview
    ? `map:province:${provinceName ?? 'country'}`
    : traceCard
      ? `map:trace:${traceCard.id}`
      : mapMode === 'place'
        ? 'map:place:directory'
        : mapMode === 'poet'
          ? `map:poet:${activeItinerary.name}`
          : `map:poem:${analysis.poem.title}`;

  const mapYunjianSubject = provinceOverview
    ? `${provinceName ?? '全国'} · 诗词与山水`
    : traceCard
      ? `点地溯源 · ${traceCard.name}`
      : mapMode === 'place'
        ? '寻地览胜 · 古今山河'
        : mapMode === 'poet'
          ? `${activeItinerary.name} · ${selectedPlace?.ancientName.replace(/^\d+\.\s*/, '') || '行迹'}`
          : `《${analysis.poem.title}》`;

  const mapYunjianContext = useMemo(() => {
    if (provinceOverview) {
      const places = provinceName ? provinceLandmarks(provinceName) : [];
      return [
        `当前场景：${provinceName ?? '全国，尚未选择省份'} · 诗词与山水`,
        '省域按现今行政区组织。诗中提及地名与实际创作地点应分别考据。',
        places.length ? `已收录地标：${places.map((place) => `${place.name}（${place.modernName}；古称：${place.ancientNames.join('、')}）`).join('；')}` : '',
      ].filter(Boolean).join('\n');
    }
    if (traceCard) {
      return [
        `当前场景：点地溯源 · ${traceCard.name}（今${traceCard.modernName}）`,
        traceCard.province ? `所属地区：${traceCard.province} · ${traceCard.region}` : '',
        traceCard.landform ? `地貌水系：${traceCard.landform}` : '',
        traceCard.climate ? `气候风物：${traceCard.climate}` : '',
        traceCard.historicalNote ? `历史与诗史背景：${traceCard.historicalNote}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }
    if (mapMode === 'place') {
      return '当前场景：寻地览胜 · 自由检索古今地名、名山大川、古城古渡与省域，随图赏读各地诗史与风物。';
    }
    if (mapMode === 'poet') {
      const stopName = selectedPlace?.ancientName.replace(/^\d+\.\s*/, '') ?? '';
      return [
        `当前场景：诗人行迹 · ${activeItinerary.dynasty} · ${activeItinerary.name}（${activeItinerary.lifespan}）`,
        `生平概览：${activeItinerary.summary}`,
        activeItineraryStop
          ? `当前停留时期：${activeItineraryStop.yearLabel} · ${stopName}（今${selectedPlace?.modernName ?? ''}）`
          : '',
        activeItineraryStop ? `阶段主题：${activeItineraryStop.stageNote}` : '',
        activeItineraryStop ? `生平事迹：${activeItineraryStop.event}` : '',
        periodWorks?.length
          ? `此期收录作品：${periodWorks.map((w) => `《${w.title}》（${compositionDate(w)}，${w.place}）${w.paragraphs[0]}`).join('；')}`
          : '当前未提供此期作品，勿将仅提及该地的诗作归入此期。',
        selectedPlace?.landform ? `地貌水系：${selectedPlace.landform}` : '',
        selectedPlace?.climateSeason ? `气候物候：${selectedPlace.climateSeason}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    }
    return [
      `当前场景：以诗寻地 · 《${analysis.poem.title}》（${analysis.poem.dynasty ? `${analysis.poem.dynasty} · ` : ''}${analysis.poem.author}）`,
      `原诗：\n${analysis.poem.verses.join('\n')}`,
      `全诗地理概览：${analysis.summary}`,
      selectedPlace
        ? `当前聚焦地点：${selectedPlace.ancientName}（今${selectedPlace.modernName}，${selectedPlace.landform}，${selectedPlace.climateSeason}）`
        : '',
      selectedPlace?.geoExplanation ? `地理赏析：${selectedPlace.geoExplanation}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }, [
    traceCard,
    mapMode,
    activeItinerary,
    activeItineraryStop,
    selectedPlace,
    analysis,
    periodWorks,
    provinceOverview, provinceName,
  ]);

  const mapYunjianQuickPrompts = useMemo(() => {
    if (provinceOverview) return provinceName ? [
      `${provinceName}有哪些值得结合诗词探访的地点？`,
      `介绍${provinceName}的古地名和现今地名对应关系`,
      `推荐描写${provinceName}山水风物的诗词，并说明关联地点`,
    ] : ['怎样从省份出发阅读山水诗？'];
    if (traceCard) {
      return [
        `历史上还有哪些大诗人来过${traceCard.name}？`,
        `${traceCard.name}最著名的山水风物与诗史典故是什么？`,
        `推荐两首描写${traceCard.name}不同朝代的名作对比`,
      ];
    }
    if (mapMode === 'place') {
      return [
        '唐宋诗词里最常出现的江南名楼与古渡有哪些？',
        '广陵、金陵、姑苏、浔阳分别对应今天哪里？',
        '推荐几个有代表性的边塞关隘地名与名作',
      ];
    }
    if (mapMode === 'poet') {
      const stopName = selectedPlace?.ancientName.replace(/^\d+\.\s*/, '') || '此地';
      return [
        `${activeItinerary.name}为什么会来到${stopName}这一站？`,
        `这一时期写出的诗体现了${activeItinerary.name}怎样的心境？`,
        `对比来${stopName}前后，${activeItinerary.name}的命运发生了什么变化？`,
      ];
    }
    return [
      `这处地形与气候是怎么塑造《${analysis.poem.title}》意境的？`,
      `诗中提到的古今地名有哪些历史沿革？`,
      `再推荐两首同地不同朝代的名作对比`,
    ];
  }, [traceCard, mapMode, activeItinerary.name, selectedPlace, analysis.poem.title, provinceOverview, provinceName]);

  const mapYunjianGreeting = provinceOverview
    ? `正在探索「${provinceName ?? '全国各省'}」的诗词与山水风物。可以问我省内地标、古今地名和关联名篇。`
    : traceCard
      ? `当前正在考据「${traceCard.name}（今${traceCard.modernName}）」。可以问我此地古今沿革、名家题咏与山水典故。`
      : mapMode === 'place'
        ? '当前处于「寻地览胜」模式。可在上方搜索任意古今地名、名山或省份，也可直接问我古地名考据与名胜诗词。'
        : mapMode === 'poet'
          ? `正在随图考据「${activeItinerary.name}」的生平行迹。可以问我当前这一时期的路线动因、时代背景或关联名篇。`
          : `正在随图赏读《${analysis.poem.title}》。可以问我诗中地名考据、山水气候意境，回复里的地名和名篇可直接联动 3D 地图。`;

  const currentMapPageHref = (() => {
    if (traceCard) {
      const landmarkMatch = POETRY_GEO_LANDMARKS.some((l) => l.id === traceCard.id);
      return buildPoetryMapHref({ placeId: landmarkMatch ? traceCard.id : traceCard.name });
    }
    if (provinceMode && provinceName) {
      return buildPoetryMapHref({ placeId: provinceName });
    }
    if (mapMode === 'poet') {
      const params = new URLSearchParams({ mode: 'poet', poet: activeItinerary.name });
      if (showFullJourney) {
        params.set('journey', 'overview');
      } else if (activeItineraryStop?.id) {
        params.set('stop', activeItineraryStop.id);
      }
      return `/map?${params.toString()}`;
    }
    if (mapMode === 'place' && selectedRegion) {
      return buildPoetryMapHref({ placeId: selectedRegion.name });
    }
    return buildPoetryMapHref({
      poemId: activePoemId || undefined,
      query: analysis.poem.title,
      title: analysis.poem.title,
      author: analysis.poem.author,
    });
  })();

  const mapNotebookSource: Omit<NotebookSource, 'id'> = {
    kind: 'appreciation', stageId: null, sceneId: null,
    poemKey: `map:${traceCard?.id ?? selectedPlace?.id ?? analysis.poem.title}`.slice(0, 300),
    poemTitle: (traceCard?.name ?? selectedPlace?.ancientName ?? analysis.poem.title).slice(0, 200),
    poemAuthor: (mapMode === 'poet' ? activeItinerary.name : analysis.poem.author).slice(0, 200),
    verseKey: null,
    text: [traceCard?.name ?? selectedPlace?.ancientName, traceCard?.modernName ?? selectedPlace?.modernName,
      !traceCard && selectedPlace?.geoExplanation, !traceCard && selectedPlace?.historicalNote,
      mapMode === 'poem' ? analysis.poem.verses.join('\n') : ''].filter(Boolean).join('\n') || '诗境舆图随笔',
    label: `诗境舆图 · ${traceCard?.name ?? selectedPlace?.ancientName ?? analysis.poem.title}`.slice(0, 300),
    pageHref: currentMapPageHref,
  };
  const mapPoemNoteKey =
    mapMode === 'poem' && !traceCard && analysis.poem.verses.length > 0
      ? canonicalPoemNoteKey({
          title: analysis.poem.title,
          author: analysis.poem.author,
          verses: analysis.poem.verses,
        })
      : `map:poem:${analysis.poem.title}:${analysis.poem.author}`.slice(0, 300);
  const quoteSource = mapMode === 'poem' && !traceCard
    ? { ...mapNotebookSource, poemKey: mapPoemNoteKey, poemTitle: analysis.poem.title.slice(0, 200) }
    : mapNotebookSource;
  const excerpt = (text: string, kind: ExcerptKind, label: string) => (
    <ReadingExcerpt source={quoteSource} text={text} kind={kind} label={`舆图 · ${label}`} heading={label} />
  );

  return (
    <div className={styles.page} lang="zh-CN">
      <main ref={stageViewportRef} className={styles.stageViewport}>
        {/* 100% Full-Bleed 3D China Terrain Stage */}
        <section className={styles.fullMapCanvas} aria-label="诗境中国舆图">
          <ChinaScrollMap3D
            fullBleed
            bottomInset={!provinceMode && mapMode === 'poet' ? 126 : 16}
            rightInset={drawerOnRightEdge ? 446 : 48}
            places={provinceOverview || mapMode === 'place' ? [] : analysis.places}
            routes={
              provinceOverview || mapMode === 'place'
                ? []
                : mapMode === 'poem'
                  ? verseSelection.routes
                  : analysis.routes
            }
            poemFocus={
              provinceOverview
                ? {
                    key: `province:${provinceName ?? 'country'}`,
                    mode: 'country',
                    fitPlaceIds: [],
                    highlightedPlaceIds: [],
                    activeRouteKeys: [],
                  }
                : mapMode === 'place'
                  ? {
                      key: `place:overview:${placeOverviewReq}`,
                      mode: 'country',
                      fitPlaceIds: [],
                      highlightedPlaceIds: [],
                      activeRouteKeys: [],
                    }
                  : poemMapFocus
            }
            selectedPlaceId={
              provinceOverview || mapMode === 'place' || poemMapFocus?.mode === 'country'
                ? null
                : (selectedPlace?.id ?? null)
            }
            preferProvinceSelection
            selectedProvince={provinceMode ? provinceName ?? undefined : undefined}
            onResetView={() => {
              if (provinceMode) {
                setProvinceName(null);
                setProvinceDetail(false);
                setTraceCard(null);
              } else if (mapMode === 'place') {
                setTraceCard(null);
                setPlaceOverviewReq((n) => n + 1);
              }
            }}
            provinceTints={undefined}
            mapLayer={mapLayer}
            selectedRegionId={selectedRegionId ?? undefined}
            onSelectRegion={(id) => {
              setProvinceMode(false);
              setProvinceName(null);
              setProvinceDetail(false);
              setTraceCard(null);
              setSelectedRegionId(id);
              setDrawerOpen(true);
            }}
            journey={provinceMode ? undefined : journey}
            extraLandmarks={customLandmarks}
            traceTarget={provinceOverview ? null : traceTargetProp}
            traceFocusRequest={traceFocusRequest}
            traceRegion={
              provinceOverview ? provinceName ?? undefined : biographySource && traceCard && traceCard.lng === null
                ? traceCard.province
                : undefined
            }
            themePalette={mapThemePalette}
            paletteMode={paletteMode}
            topRightControls={
              <>
                <button
                  type="button"
                  className={styles.mapInlineBtn}
                  data-active={mapLayer === 'regions' ? 'true' : 'false'}
                  aria-pressed={mapLayer === 'regions'}
                  onClick={() => setMapLayer(mapLayer === 'regions' ? 'plain' : 'regions')}
                  title={
                    mapLayer === 'regions'
                      ? '当前：诗词地域着色（点击切回素色地形）'
                      : '点击开启诗词地域着色'
                  }
                >
                  诗词地域
                </button>
                <details className={styles.mapLegendMenu}>
                  <summary className={styles.mapInlineBtn}>图例</summary>
                  <div className={styles.legendPopover}>
                    <strong>
                      {mapLayer === 'regions'
                        ? '诗词地域'
                        : mapLayer === 'journey'
                          ? '人生阶段'
                          : '素色地形'}
                    </strong>
                    {mapLayer === 'regions' ? (
                      <>
                        <p>点击地域色块即可探索当地经典诗词。</p>
                        {visibleRegions.map((region) => (
                          <button
                            type="button"
                            key={region.id}
                            aria-pressed={selectedRegionId === region.id}
                            onClick={() => {
                              setTraceCard(null);
                              setSelectedRegionId(
                                selectedRegionId === region.id ? null : region.id,
                              );
                              setDrawerOpen(true);
                            }}
                          >
                            <i style={{ background: region.color }} />
                            {region.name}
                          </button>
                        ))}
                      </>
                    ) : mapLayer === 'journey' ? (
                      <>
                        {POET_STAGE_ORDER.map((stage, i) => (
                          <span key={stage}>
                            <i style={{ background: POET_STAGE_META[stage].color }} />
                            {i + 1} · {POET_STAGE_META[stage].label}
                          </span>
                        ))}
                        <p>
                          编号代表站次；默认只展示当前时期单条路线，开启「人生总路线」可查看一生全部线路。
                        </p>
                      </>
                    ) : (
                      <p>保留山川与地点标记，关闭区域染色。</p>
                    )}
                    <div className={styles.legendSectionDivider} />
                    <strong>地标图例</strong>
                    {(
                      Object.entries(GEO_CATEGORY_META) as [
                        keyof typeof GEO_CATEGORY_META,
                        (typeof GEO_CATEGORY_META)[keyof typeof GEO_CATEGORY_META],
                      ][]
                    ).map(([key, meta]) => (
                      <span key={key}>
                        <i style={{ background: meta.color }} />
                        {meta.label}
                      </span>
                    ))}
                  </div>
                </details>
              </>
            }
            onSelectPlace={(id) => {
              selectPoemPlace(id);
            }}
            onSelectProvince={handleSelectProvinceTrace}
            onSelectStarLandmark={handleSelectStarLandmark}
            onSelectMountain={handleSelectMountain}
          />
        </section>

        {/* Top-right mode switch (search bar lives inside the floating drawer) */}
        <div className={styles.floatingModeBar}>
          {rawFromParam && (
            <Link href={backHref} className={styles.floatingBackPill}>
              <ArrowLeft size={14} />
              {backLabel}
            </Link>
          )}
          <div className={styles.floatingModeSwitch} role="tablist" aria-label="舆图模式切换">
            <button
              type="button"
              role="tab"
              aria-selected={mapMode === 'poem'}
              className={styles.modeBtn}
              data-active={mapMode === 'poem' ? 'true' : 'false'}
              onClick={() => switchMapMode('poem')}
            >
              <Compass size={13} />
              以诗寻地
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mapMode === 'poet'}
              className={styles.modeBtn}
              data-active={mapMode === 'poet' ? 'true' : 'false'}
              onClick={() => switchMapMode('poet')}
            >
              <Footprints size={13} />
              诗人行迹
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mapMode === 'place'}
              className={styles.modeBtn}
              data-active={mapMode === 'place' ? 'true' : 'false'}
              onClick={() => switchMapMode('place')}
            >
              <MapPin size={13} />
              寻地览胜
            </button>
          </div>
        </div>

        {error && (
          <div className={styles.floatingError} role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="关闭提示">
              <X size={13} />
            </button>
          </div>
        )}

        {/* Right Edge Collapsible Ear-Tab (when drawer is closed) */}
        {!drawerOpen && (
          <button
            type="button"
            className={styles.drawerEarTab}
            onClick={() => setDrawerOpen(true)}
            aria-label={`展开${drawerTabLabel}面板`}
            title={`展开${drawerTabLabel}卡片`}
          >
            <ChevronLeft size={14} />
            <span>{drawerTabLabel}</span>
          </button>
        )}

        {/* Right: Floating Translucent Rice-Paper Drawer (draggable by header, double-click to reset) */}
        <aside
          ref={drawerRef}
          className={styles.floatingDrawer}
          data-open={drawerOpen ? 'true' : 'false'}
          data-dragging={drawerDrag.dragging ? 'true' : 'false'}
          data-resizing={drawerResizing ? 'true' : 'false'}
          data-maximized={drawerMaximized ? 'true' : 'false'}
          data-custom-size={drawerFrame ? 'true' : 'false'}
          data-mode={mapMode}
          style={{
            ...(!drawerMaximized && drawerFrame ? { ...drawerFrame, right: 'auto', bottom: 'auto' } : {}),
            ...(!drawerMaximized && drawerOpen
              ? { transform: `translate3d(${drawerDrag.offset.x}px, ${drawerDrag.offset.y}px, 0)` }
              : {}),
          } as React.CSSProperties}
          aria-label="诗中地理详情与景色"
        >
          {/* Floating Drawer Top Chrome: Drag Handle + Return Breadcrumb OR Context Title + Collapse Button */}
          <div
            className={styles.drawerHeader}
            onPointerDown={drawerDrag.onPointerDown}
            onDoubleClick={drawerMaximized ? undefined : resetDrawerPosition}
            title={drawerMaximized ? undefined : '按住拖动卡片位置，双击复位'}
          >
            <div className={styles.drawerHeaderLead}>
              <GripVertical size={13} className={styles.dragGrip} aria-hidden="true" />
              {provinceMode && provinceDetail ? (
                <button type="button" className={styles.traceReturnBtn} onClick={returnToProvince}>
                  <ArrowLeft size={13} />返回{provinceName ?? '省份概览'}
                </button>
              ) : traceCard ? (
                <button
                  type="button"
                  className={styles.traceReturnBtn}
                  onClick={() => {
                    setTraceCard(null);
                    if (mapMode === 'place') setPlaceOverviewReq((n) => n + 1);
                  }}
                >
                  <ArrowLeft size={13} />
                  {traceCard.returnLabel}
                </button>
              ) : mapMode === 'poem' && !provinceOverview && poemHistory.length > 0 ? (
                (() => {
                  const prevPoem = poemHistory[poemHistory.length - 1].analysis.poem;
                  const sameTitle = prevPoem.title === analysis.poem.title;
                  const label =
                    sameTitle && prevPoem.author
                      ? `返回${prevPoem.author}《${prevPoem.title}》`
                      : `返回《${prevPoem.title}》`;
                  return (
                    <button
                      type="button"
                      className={styles.traceReturnBtn}
                      onClick={returnToPreviousPoem}
                      title={`返回上一首：${prevPoem.author ? `${prevPoem.author} ` : ''}《${prevPoem.title}》`}
                    >
                      <ArrowLeft size={13} />
                      {label}
                    </button>
                  );
                })()
              ) : (
                <span className={styles.drawerKicker}>
                  {provinceOverview
                    ? `${provinceName ?? '全国'} · 诗词与景点`
                    : mapMode === 'place'
                      ? '寻地览胜 · 古今山河'
                      : mapMode === 'poet'
                        ? `点人溯事 · ${activeItinerary.name}生平`
                        : `以诗寻地 · 《${analysis.poem.title}》`}
                </span>
              )}
            </div>
            <div className={styles.drawerHeaderRight}>
              <button
                type="button"
                className={styles.drawerCloseBtn}
                onClick={toggleDrawerMaximized}
                aria-label={drawerMaximized ? '还原详情卡' : '最大化详情卡'}
                title={drawerMaximized ? '还原原来的位置和尺寸' : '最大化到地图可用区域'}
              >
                {drawerMaximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              {!provinceMode && !traceCard && mapMode === 'poet' && (
                <button
                  type="button"
                  className={styles.fullJourneyToggle}
                  data-active={showFullJourney ? 'true' : 'false'}
                  aria-pressed={showFullJourney}
                  onClick={() => {
                    setShowFullJourney((prev) => !prev);
                  }}
                  title={
                    showFullJourney
                      ? '关闭人生总路线，只看当前时期单条路线'
                      : '开启人生总路线，展示诗人一生全部线路'
                  }
                >
                  <span className={styles.fullJourneySwitchTrack} aria-hidden="true">
                    <span className={styles.fullJourneySwitchThumb} />
                  </span>
                  人生总路线
                </button>
              )}
              <button
                type="button"
                className={styles.drawerCloseBtn}
                onClick={() => setDrawerOpen(false)}
                aria-label="收起侧栏全屏赏图"
                title="收起侧栏，全屏赏图"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Integrated Search Bar pinned at top of the floating drawer */}
          <div className={styles.drawerSearchBar}>
            {mapMode === 'place' ? (
              <div className={styles.placeSearchWrap}>
                <form className={styles.drawerSearchForm} onSubmit={handlePlaceSearchSubmit}>
                  <Search size={14} className={styles.searchIcon} aria-hidden="true" />
                  <input
                    type="text"
                    value={placeSearchInput}
                    onChange={(e) => {
                      setPlaceSearchInput(e.target.value);
                      setPlaceDropdownOpen(true);
                      setPlaceActiveIdx(0);
                      setPlaceKeyboardPicked(false);
                      setError(null);
                    }}
                    onFocus={() => {
                      window.clearTimeout(placeBlurTimerRef.current);
                      setPlaceDropdownOpen(true);
                    }}
                    onBlur={() => {
                      window.clearTimeout(placeBlurTimerRef.current);
                      placeBlurTimerRef.current = window.setTimeout(() => setPlaceDropdownOpen(false), 140);
                    }}
                    onKeyDown={(e) => {
                      if (!placeSearchResults.length) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setPlaceDropdownOpen(true);
                        setPlaceKeyboardPicked(true);
                        setPlaceActiveIdx((prev) => (prev + 1) % placeSearchResults.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setPlaceDropdownOpen(true);
                        setPlaceKeyboardPicked(true);
                        setPlaceActiveIdx(
                          (prev) => (prev - 1 + placeSearchResults.length) % placeSearchResults.length,
                        );
                      } else if (e.key === 'Escape') {
                        setPlaceDropdownOpen(false);
                        setPlaceKeyboardPicked(false);
                      }
                    }}
                    placeholder="搜古今地名、诗词地域、名山或省份，如：关中、金陵、岳阳楼"
                    aria-label="搜索古今地名、诗词地域、名山或省份"
                    autoComplete="off"
                  />
                  {placeSearchInput && (
                    <button
                      type="button"
                      className={styles.placeClearBtn}
                      onClick={() => {
                        setPlaceSearchInput('');
                        setPlaceDropdownOpen(false);
                        setPlaceActiveIdx(0);
                        setPlaceKeyboardPicked(false);
                        setError(null);
                      }}
                      aria-label="清空地名输入"
                    >
                      <X size={12} />
                    </button>
                  )}
                  <button type="submit" disabled={placeResolving}>
                    {placeResolving ? '考证中…' : '寻地'}
                  </button>
                </form>

                {placeDropdownOpen && placeSearchInput.trim().length > 0 && (
                  <div className={styles.placeSuggestList} role="listbox" aria-label="匹配地名">
                    {placeSearchResults.length > 0 ? (
                      placeSearchResults.map((item, idx) => (
                        <button
                          key={item.key}
                          type="button"
                          role="option"
                          aria-selected={idx === placeActiveIdx}
                          className={styles.placeSuggestItem}
                          data-active={idx === placeActiveIdx ? 'true' : 'false'}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectPlaceSearchItem(item);
                          }}
                          onMouseEnter={() => {
                            setPlaceActiveIdx(idx);
                            setPlaceKeyboardPicked(true);
                          }}
                        >
                          <div className={styles.placeSuggestMain}>
                            <span className={styles.placeSuggestTitle}>
                              {item.title}
                              {item.kind === 'landmark' && item.matchedAlias && (
                                <em className={styles.placeSuggestAlias}>{item.matchedRelation === 'nearby' ? '关联地点' : '别名'}「{item.matchedAlias}」</em>
                              )}
                              {item.kind === 'region' && item.matchedAlias && (
                                <em className={styles.placeSuggestAlias}>别称「{item.matchedAlias}」</em>
                              )}
                            </span>
                            <span className={styles.placeSuggestSub}>{item.subtitle}</span>
                          </div>
                          <span className={styles.placeSuggestBadge}>{item.badge}</span>
                        </button>
                      ))
                    ) : (
                      <button
                        type="button"
                        role="option"
                        aria-selected="false"
                        className={styles.placeSuggestItem}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          void resolvePlaceFallback(placeSearchInput.trim());
                        }}
                      >
                        <div className={styles.placeSuggestMain}>
                          <span className={styles.placeSuggestTitle}>
                            考证「{placeSearchInput.trim()}」古今坐标
                          </span>
                          <span className={styles.placeSuggestSub}>
                            按回车或点击，由古今地名库与 AI 考证落点
                          </span>
                        </div>
                        <span className={styles.placeSuggestBadge}>考证</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : mapMode === 'poem' ? (
              <form className={styles.drawerSearchForm} onSubmit={handleSubmit}>
                <Search size={14} className={styles.searchIcon} aria-hidden="true" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="搜诗句或诗名，如：枫桥夜泊"
                  aria-label="输入诗句或诗名查找地理"
                />
                <button type="submit" disabled={analyzing}>
                  {analyzing ? <LoaderCircle size={13} className={styles.spin} /> : '寻迹'}
                </button>
              </form>
            ) : (
              <form className={styles.drawerSearchForm} onSubmit={handlePoetSearchSubmit}>
                <Search size={14} className={styles.searchIcon} aria-hidden="true" />
                <input
                  type="text"
                  value={poetSearchInput}
                  onChange={(e) => setPoetSearchInput(e.target.value)}
                  placeholder="搜诗人姓名，如：李白、苏轼"
                  aria-label="输入诗人姓名查看一生行迹"
                />
                <button type="submit" disabled={loadingItinerary}>
                  {loadingItinerary ? <LoaderCircle size={13} className={styles.spin} /> : '查行迹'}
                </button>
              </form>
            )}
          </div>

          <div ref={inspectorRef} className={styles.drawerScrollBody}>
            {provinceMode && <div style={{ display: provinceOverview ? undefined : 'none' }}>
              <ProvinceExplorer province={provinceName} extraLandmarks={customLandmarks} onSelectProvince={handleSelectProvinceTrace}
                onSelectLandmark={handleSelectStarLandmark} onSelectPoem={handleProvincePoem} />
            </div>}
            {!provinceOverview && mapSourceNotice && (
              <section className={styles.classroomSourceCard} role="status" aria-label="课堂跳转来源">
                <div className={styles.classroomSourceHead}>
                  <strong>{mapSourceNotice.label}</strong>
                  <button
                    type="button"
                    className={styles.classroomSourceClose}
                    onClick={() => setMapSourceNotice(null)}
                    aria-label="关闭来源提示"
                  >
                    <X size={13} />
                  </button>
                </div>
                {mapSourceNotice.note && (
                  <p className={styles.classroomSourceNote}>{mapSourceNotice.note}</p>
                )}
                {mapSourceNotice.excerpt && (
                  <p className={styles.classroomSourceExcerpt}>{mapSourceNotice.excerpt}</p>
                )}
              </section>
            )}
            {!provinceOverview && biographySource &&
              (!biographyStopId || biographyNotice || selectedPlaceId === biographyStopId) && (
                <section className={styles.biographySource} aria-label="传记原句">
                  <strong>
                    来自《{biographyAuthor}传记》
                    {biographyRelation ? ` · ${biographyRelation}` : ''}
                  </strong>
                  <p>{biographyExcerpt}</p>
                  {biographyNotice && <p role="status">{biographyNotice}</p>}
                  <Link href={backHref}>返回传记原句 →</Link>
                </section>
              )}
            {provinceOverview ? null : traceCard ? (
              /* Non-destructive Place Trace View (点地溯源) */
              <div className={styles.traceDossierView}>
                <div className={styles.traceHeroHead}>
                  <span className={styles.traceBadge}>点地溯源 · 古今风物</span>
                  <h2>
                    {traceCard.name}
                    <small>今 {traceCard.modernName}</small>
                  </h2>
                  {traceCard.lng !== null && traceCard.lat !== null && (
                    <span className={styles.coords}>
                      {traceCard.lng.toFixed(2)}° E, {traceCard.lat.toFixed(2)}° N ·{' '}
                      {traceCard.region}
                    </span>
                  )}
                  {traceCard.locationNote && <p className={styles.histNote}>{excerpt(traceCard.locationNote, 'annotation', '位置考据')}</p>}
                </div>

                {/* Scenery Card for traced place */}
                {activePhoto && <div className={styles.sceneryBlock}>
                  <div className={styles.sceneryCard}>
                    {activePhoto ? (
                      <img
                        key={activePhoto.url}
                        src={activePhoto.url}
                        alt={`${traceCard.name}真实实景`}
                        className={styles.sceneryImg}
                        onError={() => {
                          setFailedPhotos((prev) => [...prev, activePhoto.url]);
                          setPhotoIndex(0);
                        }}
                      />
                    ) : (
                      <div
                        className={styles.sceneryFallback}
                        style={{ background: activeDisplayTheme.gradient }}
                      >
                        <div className={styles.sceneryFallbackInner}>
                          <span
                            className={styles.sceneryThemeTag}
                            style={{ color: activeDisplayTheme.accent }}
                          >
                            {activeDisplayTheme.title}
                          </span>
                          <strong className={styles.sceneryPlaceTitle}>{traceCard.name}</strong>
                          <p className={styles.sceneryThemeSub}>
                            {photoLoading ? '正在甄选此地实景…' : traceCard.modernName}
                          </p>
                        </div>
                      </div>
                    )}
                    {activePhoto && <div className={styles.sceneryVignette} aria-hidden="true" />}
                    <div className={styles.sceneryTopBar}>
                      {activeDisplayCat && (
                        <span
                          className={styles.catBadge}
                          style={{ background: activeDisplayCat.color }}
                        >
                          {activeDisplayCat.label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>}

                {(traceCard.landform || traceCard.climate) && (
                  <div className={styles.factsGrid}>
                    {traceCard.landform && (
                      <div className={styles.factItem}>
                        <GeographySectionHeading heading="地貌水系" />
                        <p>{excerpt(traceCard.landform, 'annotation', '地貌水系')}</p>
                      </div>
                    )}
                    {traceCard.climate && (
                      <div className={styles.factItem}>
                        <GeographySectionHeading heading="气候物候" />
                        <p>{excerpt(traceCard.climate, 'annotation', '气候物候')}</p>
                      </div>
                    )}
                  </div>
                )}

                {traceCard.historicalNote && (
                  <p className={styles.histNote}>
                    <strong>史地按语：</strong>
                    {excerpt(traceCard.historicalNote, 'annotation', '史地按语')}
                  </p>
                )}

                {isBiographyEvent && traceCard.name === biographyPlaceName ? (
                  <section className={styles.relatedBox} aria-label="此期创作">
                    <h3>{biographyAuthor} · 此期创作</h3>
                    <p className={styles.relatedEmpty}>这句传记尚未匹配到确切时期，作品待考。</p>
                  </section>
                ) : (
                  <div className={styles.relatedBox}>
                    <div className={styles.relatedHead}>
                      <h3>{relatedTitle || `${traceCard.name}相关诗词`}</h3>
                      <span className={styles.relatedHint}>点击可切入诗境赏读</span>
                    </div>
                    {relatedStatus || (
                      <ul className={styles.relatedList}>
                        {relatedPoems.map((rp) => {
                          const authorHref = poetBioHref(rp.author, rp.dynasty);
                          return (
                            <li key={rp.id} className={styles.relatedRow}>
                              <button
                                type="button"
                                className={styles.relatedBtn}
                                onClick={() => {
                                  void runAnalysis(
                                    `${rp.title} ${rp.preview.slice(0, 28)}`,
                                    traceCard.id,
                                    undefined,
                                    {
                                      title: rp.title,
                                      author: rp.author,
                                      dynasty: rp.dynasty || rp.collection,
                                      preview: rp.preview,
                                      anchorPlace: traceCardToAnchorPlace(traceCard),
                                    },
                                  );
                                }}
                              >
                                <span className={styles.relatedPoemTitle}>
                                  《{rp.title}》<em>{rp.author}</em>
                                </span>
                                <span className={styles.relatedPreview}>{rp.preview}</span>
                              </button>
                              {authorHref && (
                                <Link
                                  href={authorHref}
                                  className={styles.relatedAuthorLink}
                                  title={`查看 ${rp.author} 传记`}
                                >
                                  传记
                                </Link>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            ) : mapMode === 'place' ? (
              <div className={styles.placeDirectory}>
                {selectedRegion && (
                  <section
                    className={styles.regionDossier}
                    aria-label="地域诗词探索"
                    style={{ '--region-color': selectedRegion.color } as React.CSSProperties}
                  >
                    <div>
                      <strong>{selectedRegion.name} · 诗词地域</strong>
                      <button
                        type="button"
                        onClick={() => setSelectedRegionId(null)}
                        aria-label="关闭地域探索"
                      >
                        ×
                      </button>
                    </div>
                    <p>{selectedRegion.description}</p>
                    {regionPoems.length > 0 && (
                      <div className={styles.regionLinks}>
                        {regionPoems.map((item) => (
                          <button
                            key={item.poem.title}
                            type="button"
                            onClick={() => handleSelectFeatured(item)}
                          >
                            《{item.poem.title}》 · {item.poem.author}
                          </button>
                        ))}
                      </div>
                    )}
                    {regionLandmarks.length > 0 && (
                      <div className={styles.regionLinks}>
                        {regionLandmarks.slice(0, 16).map((place) => (
                          <button
                            key={place.id}
                            type="button"
                            onClick={() => {
                              handleSelectStarLandmark(place);
                            }}
                          >
                            {place.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                )}
                <p className={styles.placeDirIntro}>
                  支持古今地名互搜（如广陵、金陵、黄州）、诗词地域（如关中、江南、巴蜀）与省域览胜，选中后直飞 3D 实景并查阅历代题咏。
                </p>
                {CURATED_PLACE_GROUPS.map((group) => (
                  <section key={group.id} className={styles.placeDirGroup} aria-label={group.label}>
                    <h3 className={styles.placeDirLabel}>{group.label}</h3>
                    <div className={styles.placeDirGrid}>
                      {group.items.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          className={styles.placeDirChip}
                          onClick={() => handleSelectPlaceSearchItem(item)}
                        >
                          <span className={styles.placeDirChipTitle}>{item.title}</span>
                          <span className={styles.placeDirChipSub}>
                            {item.kind === 'region'
                              ? item.landmarkCount > 0
                                ? `${item.landmarkCount} 处名胜`
                                : '诗词地域'
                              : item.kind === 'province'
                                ? `${item.landmarkCount} 处地标`
                                : item.kind === 'landmark'
                                  ? item.landmark.province.replace(/(?:壮族|回族|维吾尔)?自治区$|特别行政区$|省$|市$/u, '')
                                  : item.province.replace(/(?:壮族|回族|维吾尔)?自治区$|特别行政区$|省$|市$/u, '')}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <>
                {mapLayer === 'regions' && selectedRegion && (
                  <section
                    className={styles.regionDossier}
                    aria-label="地域诗词探索"
                    style={{ '--region-color': selectedRegion.color } as React.CSSProperties}
                  >
                    <div>
                      <strong>{selectedRegion.name} · 诗词地域</strong>
                      <button
                        type="button"
                        onClick={() => setSelectedRegionId(null)}
                        aria-label="关闭地域探索"
                      >
                        ×
                      </button>
                    </div>
                    <p>{selectedRegion.description}</p>
                    <div className={styles.regionLinks}>
                      {regionPoems.map((item) => (
                        <button
                          key={item.poem.title}
                          type="button"
                          onClick={() => handleSelectFeatured(item)}
                        >
                          《{item.poem.title}》 · {item.poem.author}
                        </button>
                      ))}
                    </div>
                    <div className={styles.regionLinks}>
                      {regionLandmarks.slice(0, 12).map((place) => (
                        <button
                          key={place.id}
                          type="button"
                          onClick={() => {
                            handleSelectStarLandmark(place);
                          }}
                        >
                          {place.name}
                        </button>
                      ))}
                    </div>
                    {!regionLandmarks.length && <p>该地域的地点与作品待补充。</p>}
                  </section>
                )}

                {/* Place switcher tabs when poem mentions multiple mappable places */}
                {mapMode === 'poem' && mappablePlaces.length > 1 && (
                  <div className={styles.placeTabs} role="tablist" aria-label="诗中涉及地点">
                    {mappablePlaces.map((p, idx) => {
                      const active = p.id === selectedPlace?.id && poemFocus.kind === 'place';
                      return (
                        <button
                          key={`${p.id}-${idx}`}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          className={styles.placeTab}
                          data-active={active ? 'true' : 'false'}
                          onClick={() => {
                            selectPoemPlace(p.id);
                          }}
                        >
                          <MapPin size={13} />
                          {p.ancientName}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 16:9 Real-World Scenery Showcase Card */}
                {showSceneryCard && selectedPlace && (
                  <div className={styles.sceneryBlock}>
                    <div className={styles.sceneryCard}>
                      {activePhoto ? (
                        <img
                          key={activePhoto.url}
                          src={activePhoto.url}
                          alt={`${selectedPlace.ancientName || analysis.poem.title}真实实景`}
                          className={styles.sceneryImg}
                          onError={() => {
                            setFailedPhotos((prev) => [...prev, activePhoto.url]);
                            setPhotoIndex(0);
                          }}
                        />
                      ) : (
                        <div
                          className={styles.sceneryFallback}
                          style={{ background: activeDisplayTheme.gradient }}
                        >
                          <div className={styles.sceneryFallbackInner}>
                            <span
                              className={styles.sceneryThemeTag}
                              style={{ color: activeDisplayTheme.accent }}
                            >
                              {activeDisplayTheme.title}
                            </span>
                            <strong className={styles.sceneryPlaceTitle}>
                              {selectedPlace.ancientName || analysis.poem.title}
                            </strong>
                            <p className={styles.sceneryThemeSub}>
                              {photoLoading ? '正在甄选此地实景…' : '暂未找到合适的实景图片'}
                            </p>
                          </div>
                        </div>
                      )}

                      {activePhoto && <div className={styles.sceneryVignette} aria-hidden="true" />}

                      <div className={styles.sceneryTopBar}>
                        {activeDisplayCat && (
                          <span
                            className={styles.catBadge}
                            style={{ background: activeDisplayCat.color }}
                          >
                            {activeDisplayCat.label}
                          </span>
                        )}
                        {!activePhoto && photoLoading ? (
                          <span className={styles.photoSourceBadge}>
                            <LoaderCircle size={12} className={styles.spin} />
                            加载实景中…
                          </span>
                        ) : null}
                      </div>

                      {activePhoto && (
                        <div className={styles.sceneryCaptionBar}>
                          <div className={styles.sceneryCaptionText}>
                            <p className={styles.sceneryVerse}>
                              「{selectedPlace.matchedPhrase || analysis.poem.title}」
                            </p>
                            <p className={styles.scenerySubMeta}>
                              <span>{activePhoto.caption || selectedPlace.ancientName}</span>
                              {selectedPlace.lng !== null && selectedPlace.lat !== null && (
                                <span>
                                  {' '}
                                  · {selectedPlace.lng.toFixed(2)}°E, {selectedPlace.lat.toFixed(2)}
                                  °N
                                </span>
                              )}
                            </p>
                          </div>
                          {activePhotos.length > 1 && (
                            <div className={styles.photoPager}>
                              <button
                                type="button"
                                aria-label="上一张实景"
                                onClick={() =>
                                  setPhotoIndex(
                                    (prev) =>
                                      (prev - 1 + activePhotos.length) % activePhotos.length,
                                  )
                                }
                              >
                                <ChevronLeft size={13} />
                              </button>
                              <span>
                                {Math.min(photoIndex + 1, activePhotos.length)}/
                                {activePhotos.length}
                              </span>
                              <button
                                type="button"
                                aria-label="下一张实景"
                                onClick={() =>
                                  setPhotoIndex((prev) => (prev + 1) % activePhotos.length)
                                }
                              >
                                <ChevronRight size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {activePhotos.length > 1 && (
                      <div className={styles.thumbStrip} aria-label="切换实景视角">
                        {activePhotos.map((item, idx) => (
                          <button
                            key={item.url}
                            type="button"
                            className={styles.thumbBtn}
                            data-active={idx === photoIndex ? 'true' : 'false'}
                            onClick={() => setPhotoIndex(idx)}
                            title={`视角 ${idx + 1}：${item.caption}`}
                          >
                            <img
                              src={item.url}
                              alt=""
                              loading="lazy"
                              onError={() => {
                                setFailedPhotos((prev) => [...prev, item.url]);
                                setPhotoIndex(0);
                              }}
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {periodCard}
                {/* Synchronized Poet Chronicle Feed OR verse walkthrough */}
                {mapMode === 'poet' && activeItineraryStop ? (
                  <div className={styles.chronicleSection} aria-label="诗人一生编年诗史流">
                    <div className={styles.chronicleSectionHead}>
                      <div>
                        <span className={styles.chronicleTitle}>
                          {activeItinerary.name}（{activeItinerary.lifespan}）
                        </span>
                        <span className={styles.chronicleLife}>
                          {activeItinerary.dynasty} · 精选 {activeItinerary.stops.length} 处行迹 ·{' '}
                          {activeItinerary.epithet}
                        </span>
                      </div>
                      {(() => {
                        const bioHref = poetBioHref(activeItinerary.name, activeItinerary.dynasty);
                        return bioHref ? (
                          <Link href={bioHref} className={styles.bioLinkBtn}>
                            小传 →
                          </Link>
                        ) : null;
                      })()}
                    </div>

                    <div className={styles.chronicleFeed}>
                      {activeItinerary.stops.map((stop, idx) => {
                        const isActive = !showFullJourney && stop.id === activeItineraryStop.id;
                        const place = analysis.places.find((item) => item.id === stop.id);
                        const placeName =
                          place?.ancientName.replace(/^\d+\.\s*/, '') ?? stop.landmarkId ?? '';
                        const stageMeta = POET_STAGE_META[stop.stage];
                        const chron = stopChronicles[idx];

                        return (
                          <div
                            key={`chron-${stop.id}`}
                            className={styles.chronicleCard}
                            data-active={isActive ? 'true' : 'false'}
                            aria-current={isActive ? 'step' : undefined}
                            style={
                              {
                                '--stage-color': stageMeta.color,
                                '--stage-bg': stageMeta.bg,
                              } as React.CSSProperties
                            }
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              setShowFullJourney(false);
                              setSelectedPlaceId(stop.id);
                              if (!place || place.lng === null || place.lat === null) {
                                toast.info(`「${placeName || stop.placeName || '该站'}」暂缺精确单点坐标，保留史料记录`);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.target !== e.currentTarget) return;
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setShowFullJourney(false);
                                setSelectedPlaceId(stop.id);
                                if (!place || place.lng === null || place.lat === null) {
                                  toast.info(`「${placeName || stop.placeName || '该站'}」暂缺精确单点坐标，保留史料记录`);
                                }
                              }
                            }}
                          >
                            <div className={styles.chronicleMetaRow}>
                              <span className={styles.chronicleIndexDot}>{idx + 1}</span>
                              <span className={styles.chronicleYearBadge}>
                                {stop.yearLabel || (chron?.year ? `${chron.year}年` : '年代未详')}
                                {chron?.ageLabel && !stop.yearLabel.includes('岁')
                                  ? ` · ${chron.ageLabel}`
                                  : ''}
                              </span>
                              <span className={styles.chroniclePlacePill}>
                                <MapPin size={11} />
                                {placeName}
                              </span>
                              <span
                                className={styles.timelineStageTag}
                                style={{ color: stageMeta.color, background: stageMeta.bg }}
                              >
                                {stageMeta.label}
                              </span>
                              {place && (
                                <button
                                  type="button"
                                  className={styles.stopTraceBtn}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openTraceSpot({
                                      id: place.id,
                                      name: placeName,
                                      modernName: place.modernName,
                                      province: place.province,
                                      region: place.region,
                                      lng: place.lng,
                                      lat: place.lat,
                                      category: place.category,
                                      landform: place.landform,
                                      climate: place.climateSeason,
                                      sceneryTheme: place.sceneryTheme,
                                      scenicQuery: place.scenicQuery,
                                      historicalNote: place.historicalNote,
                                    });
                                  }}
                                  title={`查看「${placeName}」古今风物与当地诗词`}
                                >
                                  溯源 ›
                                </button>
                              )}
                            </div>
                            <strong className={styles.chronicleHeadline}>{stop.stageNote}</strong>
                            <p className={styles.chronicleSummary}>{stop.event}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className={styles.poemBox}>
                    <div className={styles.poemHeader}>
                      <div className={styles.poemHeaderTitle}>
                        <h2>《{analysis.poem.title}》</h2>
                        <span className={styles.poemMeta}>
                          {analysis.poem.dynasty ? `${analysis.poem.dynasty} · ` : ''}
                          {(() => {
                            const href = poetBioHref(analysis.poem.author, analysis.poem.dynasty);
                            return href ? (
                              <Link
                                href={href}
                                className={styles.authorBioLink}
                                title={`查看 ${analysis.poem.author} 的诗人传记`}
                              >
                                {analysis.poem.author}
                                <span className={styles.authorBioPill}>查看传记 →</span>
                              </Link>
                            ) : (
                              analysis.poem.author
                            );
                          })()}
                        </span>
                      </div>
                      <div className={styles.poemHeaderActions}>
                        <button type="button" className={styles.overviewResetBtn}
                          onClick={() => requestReadingNotebookExcerpt({ ...quoteSource, kind: 'poem',
                            text: analysis.poem.verses.join('\n'), label: '舆图 · 全诗' })}>
                          全诗收入札记
                        </button>
                        {poemFocus.kind !== 'overview' && (
                          <button
                            type="button"
                            className={styles.overviewResetBtn}
                            onClick={showPoemOverview}
                            title="退出单地聚焦，回到全诗全部地点视角"
                          >
                            全诗总览
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      className={styles.verses}
                      role="list"
                      aria-label="原诗全文，点击诗中地名可聚焦对应地点"
                    >
                      {visibleVerses.map((line, i) => {
                        const canFocusGeography = verseMapSelection(analysis, i).contextPlaceIds
                          .some((id) => mappablePlaceIds.has(id));
                        const mentions = (
                          analysis.verseGeography?.find((binding) => binding.verseIndex === i)
                            ?.mentions ?? []
                        ).filter((m) => mappablePlaceIds.has(m.placeId));
                        const spans = verseMentionSpans(line, mentions);
                        const parts: React.ReactNode[] = [];
                        let cursor = 0;
                        for (const span of spans) {
                          parts.push(line.slice(cursor, span.start));
                          parts.push(
                            <button
                              key={span.start}
                              type="button"
                              className={styles.versePlaceWord}
                              data-selected={
                                poemFocus.kind === 'place' && selectedPlaceId === span.placeId
                                  ? 'true'
                                  : 'false'
                              }
                              title={span.role}
                              aria-label={`聚焦地名：${span.phrase}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                setActiveVerseIdx(i);
                                setMapVerseIdx(i);
                                selectPoemPlace(span.placeId);
                              }}
                            >
                              {line.slice(span.start, span.end)}
                            </button>,
                          );
                          cursor = span.end;
                        }
                        parts.push(line.slice(cursor));
                        return (
                          <div
                            key={i}
                            role="listitem"
                            className={styles.verseRow}
                            data-verse-index={i}
                            data-selected={activeVerseIdx === i}
                          >
                            <ReadingExcerpt
                              source={quoteSource}
                              text={line}
                              kind="verse"
                              label="舆图 · 原诗"
                              onActivate={canFocusGeography ? () => selectPoemVerse(i) : undefined}
                            >
                              <button
                                type="button"
                                className={styles.verseSelectButton}
                                aria-label={`诗句操作：${line}`}
                                title={canFocusGeography ? '点击聚焦本句地理，并可摘录到札记' : '点击摘录到札记'}
                              />
                            </ReadingExcerpt>
                            <span className={styles.verseLineText}>{parts}</span>
                          </div>
                        );
                      })}
                    </div>
                    {analyzing ? (
                      <div className={styles.analyzingBanner} role="status" aria-live="polite">
                        <LoaderCircle size={13} className={styles.spin} />
                        <span>
                          {analysis.summary || '正在解析全诗涉及的地理坐标、山水意象与行程脉络…'}
                        </span>
                      </div>
                    ) : (
                      <p className={styles.summary}>
                        {excerpt(analysis.summary, 'appreciation', '全诗地理赏析')}
                      </p>
                    )}
                    {!analyzing && poemPlaceGlosses.length > 0 && (
                      <div className={styles.placeGlossSection} aria-label="诗中地名笺释">
                        <div className={styles.placeGlossHeader}>
                          <span>诗中地名笺释</span>
                          <em>共 {poemPlaceGlosses.length} 处 · 点击定位并可摘录</em>
                        </div>
                        <div className={styles.placeGlossList} role="list">
                          {visiblePoemPlaceGlosses.map((gloss) => {
                            const isActiveGloss = selectedPlaceId === gloss.placeId;
                            return (
                              <ReadingExcerpt
                                key={gloss.placeId}
                                source={quoteSource}
                                text={[gloss.phrase, gloss.modernLabel, gloss.note].filter(Boolean).join('\n')}
                                kind="annotation"
                                label="舆图 · 地名笺释"
                                heading="地名笺释"
                                onActivate={() => {
                                  if (gloss.firstVerseIndex !== null) {
                                    setActiveVerseIdx(gloss.firstVerseIndex);
                                    setMapVerseIdx(gloss.firstVerseIndex);
                                  }
                                  selectPoemPlace(gloss.placeId);
                                }}
                              >
                              <button
                                type="button"
                                role="listitem"
                                className={styles.placeGlossItem}
                                data-selected={isActiveGloss ? 'true' : 'false'}
                                title="点击聚焦此地，并可摘录到札记"
                              >
                                <span className={styles.placeGlossTop}>
                                  <span className={styles.placeGlossName}>{gloss.phrase}</span>
                                  {gloss.modernLabel && (
                                    <span className={styles.placeGlossModern}>{gloss.modernLabel}</span>
                                  )}
                                  {gloss.badge && (
                                    <span className={styles.placeGlossBadge}>{gloss.badge}</span>
                                  )}
                                </span>
                                {gloss.note && (
                                  <span className={styles.placeGlossNote}>{gloss.note}</span>
                                )}
                              </button>
                              </ReadingExcerpt>
                            );
                          })}
                        </div>
                        {poemPlaceGlosses.length > 4 && (
                          <button
                            type="button"
                            className={styles.placeGlossToggle}
                            onClick={() =>
                              setExpandedGlossPoemKey(isPoemGlossExpanded ? null : poemGlossKey)
                            }
                          >
                            {isPoemGlossExpanded
                              ? '收起部分地名'
                              : `展开其余 ${poemPlaceGlosses.length - visiblePoemPlaceGlosses.length} 处地名`}
                          </button>
                        )}
                      </div>
                    )}
                    {!analyzing && analysis.places.length === 0 && (
                      <p className={styles.histNote}>未确认可定位的地名，可继续阅读原诗与词语释义。</p>
                    )}
                    {!analyzing &&
                      analysis.expressionNotes &&
                      analysis.expressionNotes.length > 0 && (
                        <div className={styles.explanation} aria-label="词语释义">
                          <h3>词语释义</h3>
                          {analysis.expressionNotes.map((note) => (
                            <p key={note.phrase}>
                              <strong>{note.phrase}</strong>
                              {' · '}
                              {
                                {
                                  office: '官署与官职',
                                  generic: '地域泛称',
                                  natural: '自然描写',
                                  other: '词义说明',
                                }[note.kind]
                              }
                              {'　'}
                              {excerpt(note.explanation, 'annotation', `词语释义 · ${note.phrase}`)}
                            </p>
                          ))}
                        </div>
                      )}
                  </div>
                )}

                {/* Selected Place Geo Dossier */}
                {selectedPlace && (mapMode === 'poem' || !showFullJourney) && (
                  <div className={styles.dossier}>
                    <div className={styles.dossierHeader}>
                      <div className={styles.ancientModern}>
                        <span className={styles.ancientName}>{selectedPlace.ancientName}</span>
                        <span className={styles.arrow}>⇄</span>
                        <span className={styles.modernName}>{selectedPlace.modernName}</span>
                      </div>
                      {selectedPlace.lng !== null && selectedPlace.lat !== null && (
                        <span className={styles.coords}>
                          {selectedPlace.lng.toFixed(2)}°E, {selectedPlace.lat.toFixed(2)}°N
                        </span>
                      )}
                    </div>
                    {selectedPlace.locationNote && (
                      <p className={styles.histNote}>{excerpt(selectedPlace.locationNote, 'annotation', '位置考据')}</p>
                    )}

                    <div className={styles.factsGrid}>
                      {selectedPlace.landform && (
                        <div className={styles.factItem}>
                          <GeographySectionHeading heading="地貌水系" />
                          <p>{excerpt(selectedPlace.landform, 'annotation', '地貌水系')}</p>
                        </div>
                      )}
                      {selectedPlace.climateSeason && (
                        <div className={styles.factItem}>
                          <GeographySectionHeading heading="气候物候" />
                          <p>{excerpt(selectedPlace.climateSeason, 'annotation', '气候物候')}</p>
                        </div>
                      )}
                    </div>

                    {selectedPlace.sceneryTags.length > 0 && (
                      <div className={styles.tags}>
                        {selectedPlace.sceneryTags.map((tag) => (
                          <span key={tag} className={styles.tag}>
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {selectedPlace.geoExplanation && (
                      <div className={styles.explanation}>
                        <h3>诗句地理赏析</h3>
                        <p>{excerpt(selectedPlace.geoExplanation, 'appreciation', '诗句地理赏析')}</p>
                      </div>
                    )}

                    {selectedPlace.historicalNote && (
                      <p className={styles.histNote}>
                        <strong>历史沿革：</strong>
                        {excerpt(selectedPlace.historicalNote, 'annotation', '历史沿革')}
                      </p>
                    )}

                    {mapMode === 'poem' && routeCard}
                  </div>
                )}

                {/* Other homonymous poems sharing the same title (e.g. 蜀道难, 水调歌头, 满江红) */}
                {mapMode === 'poem' && homonymousPoems.length > 0 && (
                  <div className={styles.relatedBox} aria-label="同名诗词">
                    <div className={styles.relatedHead}>
                      <h3>同名诗词 · 《{analysis.poem.title}》</h3>
                      <span className={styles.relatedHint}>
                        另有 {homonymousPoems.length} 篇 · 点击切换寻迹
                      </span>
                    </div>
                    <ul className={styles.relatedList}>
                      {homonymousPoems.map((hp) => {
                        const authorHref = poetBioHref(hp.author, hp.dynasty);
                        return (
                          <li key={hp.id} className={styles.relatedRow}>
                            <button
                              type="button"
                              className={styles.relatedBtn}
                              onClick={() => {
                                pushCurrentPoemToHistory();
                                setQueryInput(hp.title);
                                inspectorRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                                void runAnalysis(
                                  `${hp.author} ${hp.title}`,
                                  undefined,
                                  {
                                    poemId: hp.id,
                                    verse: '',
                                    source: 'poem',
                                    excerpt: '',
                                    title: hp.title,
                                    author: hp.author,
                                  },
                                  {
                                    title: hp.title,
                                    author: hp.author,
                                    dynasty: hp.dynasty || hp.collection,
                                    preview: hp.preview,
                                  },
                                );
                              }}
                            >
                              <span className={styles.relatedPoemTitle}>
                                《{hp.title}》
                                <em>
                                  {[hp.dynasty, hp.author].filter(Boolean).join(' · ')}
                                </em>
                              </span>
                              <span className={styles.relatedPreview}>{hp.preview}</span>
                            </button>
                            {authorHref && (
                              <Link
                                href={authorHref}
                                className={styles.relatedAuthorLink}
                                title={`查看 ${hp.author} 传记`}
                              >
                                传记
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {/* Cross-author results belong to place exploration, never to a life event. */}
                {mapMode === 'poem' && photoTarget && (
                  <div className={styles.relatedBox}>
                    <div className={styles.relatedHead}>
                      <h3>{relatedTitle || '此地相关诗词'}</h3>
                      <span className={styles.relatedHint}>来自本地开源诗词库</span>
                    </div>
                    {relatedStatus || (
                      <ul className={styles.relatedList}>
                        {relatedPoems.map((rp) => {
                          const authorHref = poetBioHref(rp.author, rp.dynasty);
                          return (
                            <li key={rp.id} className={styles.relatedRow}>
                              <button
                                type="button"
                                className={styles.relatedBtn}
                                onClick={() => {
                                  pushCurrentPoemToHistory();
                                  void runAnalysis(
                                    `${rp.title} ${rp.preview.slice(0, 28)}`,
                                    selectedPlace?.id,
                                    undefined,
                                    {
                                      title: rp.title,
                                      author: rp.author,
                                      dynasty: rp.dynasty || rp.collection,
                                      preview: rp.preview,
                                      anchorPlace: selectedPlace,
                                    },
                                  );
                                }}
                              >
                                <span className={styles.relatedPoemTitle}>
                                  《{rp.title}》<em>{rp.author}</em>
                                </span>
                                <span className={styles.relatedPreview}>{rp.preview}</span>
                              </button>
                              {authorHref && (
                                <Link
                                  href={authorHref}
                                  className={styles.relatedAuthorLink}
                                  title={`查看 ${rp.author} 传记`}
                                >
                                  传记
                                </Link>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}

                <div className={styles.ctaBar}>
                  <Link href="/poems" className={styles.ctaPrimary}>
                    前往选诗阁创作视频课堂
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </>
            )}
          </div>
          <div data-drawer-resize className={styles.drawerResizeEdgeTop} onPointerDown={(event) => resizeDrawer('top', event)} />
          <div data-drawer-resize className={styles.drawerResizeEdgeBottom} onPointerDown={(event) => resizeDrawer('bottom', event)} />
          <div data-drawer-resize className={styles.drawerResizeEdgeLeft} onPointerDown={(event) => resizeDrawer('left', event)} />
          <div data-drawer-resize className={styles.drawerResizeEdgeRight} onPointerDown={(event) => resizeDrawer('right', event)} />
          <div data-drawer-resize className={styles.drawerResizeCornerNW} onPointerDown={(event) => resizeDrawer('nw', event)} />
          <div data-drawer-resize className={styles.drawerResizeCornerNE} onPointerDown={(event) => resizeDrawer('ne', event)} />
          <div data-drawer-resize className={styles.drawerResizeCornerSW} onPointerDown={(event) => resizeDrawer('sw', event)} />
          <div data-drawer-resize className={styles.drawerResizeCornerSE} onPointerDown={(event) => resizeDrawer('se', event)} />
        </aside>
        <ReadingNotesDock side="left" source={mapNotebookSource} />
      </main>

      <YunjianStudyAgent
        open={yunjianOpen}
        onOpen={() => setYunjianOpen(true)}
        onClose={() => setYunjianOpen(false)}
        scene="map"
        scopeKey={mapYunjianScopeKey}
        roleSubtitle="舆图考据"
        subjectLabel={mapYunjianSubject}
        contextText={mapYunjianContext}
        greeting={mapYunjianGreeting}
        quickPrompts={mapYunjianQuickPrompts}
        defaultAnchor="bottom-left"
        defaultBottomOffset={mapMode === 'poet' ? 154 : 78}
        renderReplyActions={(replyText) => {
          const landmarks = findGeoLandmarksInText(replyText, 2).filter(
            (lm) => lm.id !== traceCard?.id && lm.id !== selectedPlace?.id,
          );
          const poemMatches = [...replyText.matchAll(/《([^《》\n]{1,16})》/gu)]
            .map((m) => m[1]?.trim() ?? '')
            .filter(
              (title, idx, arr) =>
                Boolean(title) &&
                title !== analysis.poem.title &&
                !/传记|诗集|全集|文集|全唐诗|全宋词|新唐书|旧唐书|宋史/u.test(title) &&
                arr.indexOf(title) === idx,
            )
            .slice(0, 2);
          const mentionedPoet = POET_ITINERARIES.find(
            (poet) =>
              (mapMode !== 'poet' || poet.name !== activeItinerary.name) &&
              replyText.includes(poet.name),
          );
          if (landmarks.length === 0 && poemMatches.length === 0 && !mentionedPoet) return null;
          return (
            <>
              {landmarks.map((lm) => (
                <button
                  key={`fly-${lm.id}`}
                  type="button"
                  className={styles.mapAgentActionBtn}
                  onClick={() => handleSelectStarLandmark(lm)}
                >
                  <MapPin size={11} />
                  飞往 · {lm.name}
                </button>
              ))}
              {poemMatches.map((title) => {
                const work = !traceCard && periodWorks?.find((item) => item.title === title);
                return (
                  <button
                    key={`poem-${title}`}
                    type="button"
                    className={styles.mapAgentActionBtn}
                    onClick={() => {
                      pushCurrentPoemToHistory();
                      void runAnalysis(
                        title,
                        undefined,
                        work
                          ? {
                              poemId: work.poemId,
                              title,
                              author: activeItinerary.name,
                              verse: '',
                              source: 'poem',
                              excerpt: '',
                            }
                          : undefined,
                        {
                          title,
                          author: work ? activeItinerary.name : undefined,
                          anchorPlace: traceCard
                            ? traceCardToAnchorPlace(traceCard)
                            : selectedPlace,
                        },
                      );
                    }}
                  >
                    <Sparkles size={11} />
                    舆图赏读《{title}》
                  </button>
                );
              })}
              {mentionedPoet && (
                <button
                  key={`poet-${mentionedPoet.id}`}
                  type="button"
                  className={styles.mapAgentActionBtn}
                  onClick={() => handleSelectItinerary(mentionedPoet)}
                >
                  <Compass size={11} />
                  切看 {mentionedPoet.name} 行迹
                </button>
              )}
            </>
          );
        }}
      />
    </div>
  );
}
