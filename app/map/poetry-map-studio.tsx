'use client';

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
  LoaderCircle,
  MapPin,
  Mountain,
  Pause,
  Play,
  Search,
  Sparkles,
  Wind,
} from 'lucide-react';
import { toast } from 'sonner';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { ChinaScrollMap, type MapMountainItem } from '@/components/poetry/china-scroll-map';
import { poetBioHref } from '@/lib/poetry/author-types';
import {
  FEATURED_GEO_POEMS,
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
import type { RelatedPoemSummary } from '@/lib/server/poetry-geography';
import { PHOTO_POLICY_VERSION } from '@/lib/poetry/geo-photo-policy';
import styles from './poetry-map.module.css';

function renderHighlightedVerse(verse: string, phrase: string) {
  const clean = phrase.trim();
  if (!clean || !verse.includes(clean)) return verse;
  const idx = verse.indexOf(clean);
  return (
    <>
      {verse.slice(0, idx)}
      <mark className={styles.verseMark}>{clean}</mark>
      {verse.slice(idx + clean.length)}
    </>
  );
}

export function PoetryMapStudio() {
  const searchParams = useSearchParams();
  const initialPlaceParam = searchParams.get('place')?.trim() || '';
  const initialQueryParam = searchParams.get('q')?.trim() || '';
  const initialModeParam = searchParams.get('mode')?.trim() || '';
  const initialPoetParam = searchParams.get('poet')?.trim() || '';
  const rawFromParam = searchParams.get('from')?.trim() || '';
  // URLSearchParams decodes literal Chinese names as well as nested encoded paths.
  const validFrom =
    /^\/(?:reading|classroom|poets|poems)(?:\/(?:[\p{L}\p{N}_·（）-]|%[a-f\d]{2})+)*(?:\?[^#\\\r\n]*)?$/iu.test(
      rawFromParam,
    );
  const backHref = validFrom ? rawFromParam : '/';
  const backLabel =
    validFrom && rawFromParam.startsWith('/classroom/')
      ? '返回课堂'
      : validFrom && rawFromParam.startsWith('/poets')
        ? '返回诗人列传'
        : validFrom && rawFromParam.startsWith('/reading')
          ? '返回导读'
          : validFrom && rawFromParam.startsWith('/poems')
            ? '返回诗库'
            : '返回诗境';
  const initialFeatured = FEATURED_GEO_POEMS.find((item) => item.query === initialQueryParam);

  const [mapMode, setMapMode] = useState<'poem' | 'poet'>(
    initialModeParam === 'poet' || Boolean(initialPoetParam) ? 'poet' : 'poem',
  );
  const [activeItinerary, setActiveItinerary] = useState<PoetItinerary>(
    () => findPoetItinerary(initialPoetParam) ?? POET_ITINERARIES[0],
  );
  const [poetSearchInput, setPoetSearchInput] = useState(initialPoetParam);
  const [loadingItinerary, setLoadingItinerary] = useState(false);
  const [tourPlaying, setTourPlaying] = useState(false);

  const [queryInput, setQueryInput] = useState(initialQueryParam || FEATURED_GEO_POEMS[0].query);
  const [analysis, setAnalysis] = useState<PoetryGeographyAnalysis>(() => {
    if (initialModeParam === 'poet' || initialPoetParam) {
      const target = findPoetItinerary(initialPoetParam) ?? POET_ITINERARIES[0];
      return itineraryToGeographyAnalysis(target);
    }
    return initialFeatured ?? FEATURED_GEO_POEMS[0];
  });
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(() => {
    if (initialModeParam === 'poet' || initialPoetParam) {
      const target = findPoetItinerary(initialPoetParam) ?? POET_ITINERARIES[0];
      return target.stops[0]?.id ?? null;
    }
    return (initialFeatured ?? FEATURED_GEO_POEMS[0]).places[0]?.id ?? null;
  });
  const [analyzing, setAnalyzing] = useState(false);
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
  const [relatedTitle, setRelatedTitle] = useState<string>('');
  const [relatedPoems, setRelatedPoems] = useState<RelatedPoemSummary[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const analysisRequest = useRef<AbortController | null>(null);
  const relatedRequest = useRef<AbortController | null>(null);
  const resetAnalysisRequest = useCallback(() => {
    analysisRequest.current?.abort();
    analysisRequest.current = null;
    setAnalyzing(false);
    setLoadingItinerary(false);
  }, []);
  useEffect(
    () => () => {
      analysisRequest.current?.abort();
      relatedRequest.current?.abort();
    },
    [],
  );

  const selectedPlace = useMemo(() => {
    if (!analysis.places.length) return null;
    return analysis.places.find((p) => p.id === selectedPlaceId) ?? analysis.places[0];
  }, [analysis.places, selectedPlaceId]);

  const activePlaceKey = selectedPlace
    ? `${selectedPlace.ancientName}|${selectedPlace.modernName}|${selectedPlace.scenicQuery ?? ''}`
    : '';

  // Automatically fetch real-world scenic photos for the selected landmark
  useEffect(() => {
    if (!selectedPlace) return;
    let active = true;
    const key = `${selectedPlace.ancientName}|${selectedPlace.modernName}|${selectedPlace.scenicQuery ?? ''}`;
    const controller = new AbortController();
    setPhotoLoading(true);
    setPhotoIndex(0);
    setFailedPhotos([]);
    const cleanPlaceName = selectedPlace.ancientName.replace(/^\d+\.\s*/, '').trim();
    const params = new URLSearchParams({
      place: cleanPlaceName,
      modernName: selectedPlace.modernName,
      ...(selectedPlace.scenicQuery ? { scenicQuery: selectedPlace.scenicQuery } : {}),
      v: PHOTO_POLICY_VERSION,
    });
    void fetch(`/api/poetry/geography/photo?${params}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{
              photos?: Array<{
                url: string;
                sourceLabel: string;
                caption: string;
                pageUrl: string;
              }>;
            }>)
          : null,
      )
      .then((data) => {
        if (!active) return;
        if (data?.photos && data.photos.length > 0) {
          setRealPhotos({ placeKey: key, items: data.photos });
        } else {
          setRealPhotos(null);
        }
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
  }, [selectedPlace]);

  const fetchRelatedForPlace = useCallback(async (keyword: string, label?: string) => {
    const clean = keyword.trim();
    if (!clean) return;
    relatedRequest.current?.abort();
    const request = new AbortController();
    relatedRequest.current = request;
    setRelatedPoems([]);
    setRelatedTitle(label || clean);
    setRelatedLoading(true);
    try {
      const res = await fetch(`/api/poetry/geography?place=${encodeURIComponent(clean)}`, {
        cache: 'no-store',
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      if (!res.ok) {
        setRelatedPoems([]);
        return;
      }
      const data = (await res.json()) as { poems?: RelatedPoemSummary[] };
      if (!request.signal.aborted) setRelatedPoems(data.poems ?? []);
    } catch {
      if (!request.signal.aborted) setRelatedPoems([]);
    } finally {
      if (!request.signal.aborted) setRelatedLoading(false);
    }
  }, []);

  // Load reverse-lookup poems whenever the active place changes
  useEffect(() => {
    if (!selectedPlace) return;
    const stripped = selectedPlace.ancientName.replace(/^\d+\.\s*/, '').trim();
    const lookupKey = stripped.split(/[·\s]/)[0] || selectedPlace.province;
    if (lookupKey) {
      void fetchRelatedForPlace(lookupKey, `${stripped}相关诗词`);
    }
  }, [selectedPlace, fetchRelatedForPlace]);

  const runAnalysis = useCallback(
    async (rawQuery: string, preferredPlaceId?: string) => {
      const trimmed = rawQuery.trim();
      if (trimmed.length < 2) {
        setError('请输入至少 2 个字的诗句或诗名。');
        return;
      }
      resetAnalysisRequest();
      const request = new AbortController();
      analysisRequest.current = request;
      setQueryInput(trimmed);
      setError(null);
      setAnalyzing(true);
      try {
        const res = await fetch('/api/poetry/geography', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ query: trimmed }),
          signal: request.signal,
        });
        const payload = (await res.json().catch(() => null)) as {
          analysis?: PoetryGeographyAnalysis;
          error?: string;
        } | null;
        if (request.signal.aborted) return;
        if (!res.ok || !payload?.analysis) {
          throw new Error(payload?.error || '未能解析该诗句的地理信息，请稍后重试。');
        }
        setAnalysis(payload.analysis);
        const matchedPreferred = preferredPlaceId
          ? payload.analysis.places.find((p) => p.id === preferredPlaceId)
          : undefined;
        setSelectedPlaceId(matchedPreferred?.id ?? payload.analysis.places[0]?.id ?? null);
      } catch (err) {
        if (request.signal.aborted) return;
        const msg = err instanceof Error ? err.message : '解析失败，请稍后重试。';
        setError(msg);
        toast.error(msg);
      } finally {
        if (!request.signal.aborted) setAnalyzing(false);
      }
    },
    [resetAnalysisRequest],
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runAnalysis(queryInput);
  };

  const handleSelectFeatured = (item: PoetryGeographyAnalysis) => {
    resetAnalysisRequest();
    setTourPlaying(false);
    setMapMode('poem');
    setError(null);
    setQueryInput(item.query);
    setAnalysis(item);
    setSelectedPlaceId(item.places[0]?.id ?? null);
  };

  const handleSelectItinerary = useCallback(
    (itinerary: PoetItinerary) => {
      resetAnalysisRequest();
      setTourPlaying(false);
      setMapMode('poet');
      setError(null);
      setPoetSearchInput(itinerary.name);
      setActiveItinerary(itinerary);
      const nextAnalysis = itineraryToGeographyAnalysis(itinerary);
      setAnalysis(nextAnalysis);
      setSelectedPlaceId(nextAnalysis.places[0]?.id ?? null);
    },
    [resetAnalysisRequest],
  );

  const loadPoetItinerary = useCallback(
    async (rawPoetName: string) => {
      const name = rawPoetName.trim();
      if (!name) return;
      const curated = findPoetItinerary(name);
      if (curated) {
        handleSelectItinerary(curated);
        return;
      }
      resetAnalysisRequest();
      const request = new AbortController();
      analysisRequest.current = request;
      setTourPlaying(false);
      setMapMode('poet');
      setPoetSearchInput(name);
      setError(null);
      setLoadingItinerary(true);
      try {
        const res = await fetch(`/api/poetry/itinerary?poet=${encodeURIComponent(name)}`, {
          cache: 'no-store',
          signal: request.signal,
        });
        const payload = (await res.json().catch(() => null)) as {
          itinerary?: PoetItinerary;
          analysis?: PoetryGeographyAnalysis;
          error?: string;
        } | null;
        if (request.signal.aborted) return;
        if (!res.ok || !payload?.itinerary || !payload?.analysis) {
          throw new Error(payload?.error || `未能整理「${name}」的生平行迹，请稍后重试。`);
        }
        setActiveItinerary(payload.itinerary);
        setAnalysis(payload.analysis);
        setSelectedPlaceId(payload.analysis.places[0]?.id ?? null);
      } catch (err) {
        if (request.signal.aborted) return;
        const msg = err instanceof Error ? err.message : '未能整理该诗人的生平行迹。';
        setError(msg);
        toast.error(msg);
      } finally {
        if (!request.signal.aborted) setLoadingItinerary(false);
      }
    },
    [handleSelectItinerary, resetAnalysisRequest],
  );

  const handlePoetSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadPoetItinerary(poetSearchInput);
  };

  const switchMapMode = useCallback(
    (nextMode: 'poem' | 'poet') => {
      if (nextMode === mapMode) return;
      resetAnalysisRequest();
      setTourPlaying(false);
      setError(null);
      setMapMode(nextMode);
      if (nextMode === 'poet') {
        const nextAnalysis = itineraryToGeographyAnalysis(activeItinerary);
        setAnalysis(nextAnalysis);
        setSelectedPlaceId(nextAnalysis.places[0]?.id ?? null);
      } else {
        setQueryInput(FEATURED_GEO_POEMS[0].query);
        setAnalysis(FEATURED_GEO_POEMS[0]);
        setSelectedPlaceId(FEATURED_GEO_POEMS[0].places[0]?.id ?? null);
      }
    },
    [mapMode, activeItinerary, resetAnalysisRequest],
  );

  // Auto-play life journey tour across stops
  useEffect(() => {
    if (!tourPlaying || mapMode !== 'poet' || analysis.places.length <= 1) return;
    const timer = window.setInterval(() => {
      setSelectedPlaceId((currentId) => {
        const idx = analysis.places.findIndex((p) => p.id === currentId);
        const nextIdx = idx < 0 || idx >= analysis.places.length - 1 ? 0 : idx + 1;
        return analysis.places[nextIdx]?.id ?? null;
      });
    }, 3500);
    return () => window.clearInterval(timer);
  }, [tourPlaying, mapMode, analysis.places]);

  const activeItineraryStop = useMemo(() => {
    if (mapMode !== 'poet') return null;
    return (
      activeItinerary.stops.find((stop) => stop.id === selectedPlace?.id) ??
      activeItinerary.stops[0] ??
      null
    );
  }, [mapMode, activeItinerary, selectedPlace]);

  const jumpToMapSpot = useCallback(
    async (spot: {
      id: string;
      name: string;
      modernName: string;
      province: string;
      region: string;
      lng: number;
      lat: number;
      category: GeoPlaceResult['category'];
      landform: string;
      climate: string;
      sceneryTheme: GeoPlaceResult['sceneryTheme'];
      scenicQuery?: string;
    }) => {
      resetAnalysisRequest();
      const request = new AbortController();
      analysisRequest.current = request;
      setTourPlaying(false);
      setMapMode('poem');
      setError(null);
      // If this spot is already covered by a curated featured poem, switch directly
      const featuredHit = FEATURED_GEO_POEMS.find((item) =>
        item.places.some((p) => p.id === spot.id),
      );
      if (featuredHit) {
        setQueryInput(featuredHit.query);
        setAnalysis(featuredHit);
        setSelectedPlaceId(spot.id);
        return;
      }

      const spotPlace: GeoPlaceResult = {
        id: spot.id,
        ancientName: spot.name,
        modernName: spot.modernName,
        province: spot.province,
        region: spot.region,
        category: spot.category,
        matchedPhrase: spot.name,
        confidence: 'explicit',
        lng: spot.lng,
        lat: spot.lat,
        coordSource: 'gazetteer',
        landform: spot.landform,
        climateSeason: spot.climate,
        sceneryTags: [spot.name, spot.region].filter(Boolean),
        geoExplanation: `${spot.name}位于今${spot.modernName}（${spot.region}）。${spot.landform}，${spot.climate}。`,
        historicalNote: `点击下方任意一首相关诗词，可继续查看完整诗句的深度地理赏析。`,
        scenicQuery: spot.scenicQuery || spot.name,
        sceneryPrompt: '',
        sceneryTheme: spot.sceneryTheme,
      };

      // Immediately fly map & load real scenic photos for the clicked spot
      setQueryInput(spot.name);
      setAnalysis({
        query: spot.name,
        poem: {
          title: `${spot.name} · 诗境寻踪`,
          author: spot.region,
          dynasty: '',
          verses: [`从地标出发，可在下方查阅写到「${spot.name}」的诗词。`],
        },
        summary: `已定位至${spot.name}（今${spot.modernName}），下方展示本地诗词库中提及此地的经典诗篇。`,
        places: [spotPlace],
        routes: [],
        cached: true,
      });
      setSelectedPlaceId(spot.id);

      // Fetch real poems mentioning this landmark/mountain from local PostgreSQL poetry_library
      try {
        const res = await fetch(`/api/poetry/geography?place=${encodeURIComponent(spot.name)}`, {
          cache: 'no-store',
          signal: request.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { poems?: RelatedPoemSummary[] };
        if (request.signal.aborted) return;
        const poems = data.poems ?? [];
        if (poems.length > 0) {
          const top = poems[0];
          const verseLines = top.preview
            .split(/(?<=[，。！？；])/u)
            .map((s) => s.trim())
            .filter(Boolean);
          setAnalysis((prev) =>
            prev.places[0]?.id !== spot.id
              ? prev
              : {
                  ...prev,
                  poem: {
                    id: top.id,
                    title: top.title,
                    author: top.author,
                    dynasty: top.dynasty || top.collection,
                    verses: verseLines.length > 0 ? verseLines : [top.preview],
                  },
                },
          );
        } else {
          setAnalysis((prev) =>
            prev.places[0]?.id !== spot.id
              ? prev
              : {
                  ...prev,
                  poem: {
                    title: `${spot.name}风物志`,
                    author: spot.region,
                    dynasty: '',
                    verses: [`可在顶部搜索框输入包含「${spot.name}」的任意诗句进行深度解析。`],
                  },
                },
          );
        }
      } catch {
        // Keep the grounded geographic dossier visible
      }
    },
    [resetAnalysisRequest],
  );

  const handleSelectStarLandmark = useCallback(
    (landmark: GeoLandmarkEntry) => {
      void jumpToMapSpot({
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
      });
    },
    [jumpToMapSpot],
  );

  const handleSelectMountain = useCallback(
    (mt: MapMountainItem) => {
      void jumpToMapSpot({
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
    [jumpToMapSpot],
  );

  // React may mount, clean up, and mount effects again. Delay until the current
  // mount survives, rather than suppressing the second attempt after an abort.
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      resetAnalysisRequest();
      setTourPlaying(false);
      setError(null);
      if (initialModeParam === 'poet' || initialPoetParam) {
        if (initialPoetParam) void loadPoetItinerary(initialPoetParam);
        else handleSelectItinerary(POET_ITINERARIES[0]);
        return;
      }
      setMapMode('poem');
      if (initialQueryParam && !initialFeatured) {
        void runAnalysis(initialQueryParam, initialPlaceParam || undefined);
        return;
      }
      if (!initialQueryParam && initialPlaceParam) {
        const spot = POETRY_GEO_LANDMARKS.find((place) => place.id === initialPlaceParam);
        if (spot) {
          handleSelectStarLandmark(spot);
          return;
        }
      }
      const curated = initialFeatured ?? FEATURED_GEO_POEMS[0];
      setQueryInput(curated.query);
      setAnalysis(curated);
      setSelectedPlaceId(
        curated.places.find((place) => place.id === initialPlaceParam)?.id ??
          curated.places[0]?.id ??
          null,
      );
    });
    return () => {
      active = false;
    };
  }, [
    initialModeParam,
    initialPoetParam,
    initialPlaceParam,
    initialQueryParam,
    initialFeatured,
    handleSelectStarLandmark,
    handleSelectItinerary,
    loadPoetItinerary,
    resetAnalysisRequest,
    runAnalysis,
  ]);

  const activePhotos =
    realPhotos?.placeKey === activePlaceKey
      ? realPhotos.items.filter((p) => !failedPhotos.includes(p.url))
      : [];
  const activePhoto =
    activePhotos[Math.min(photoIndex, Math.max(0, activePhotos.length - 1))] ?? null;

  const themeMeta = selectedPlace
    ? SCENERY_THEME_META[selectedPlace.sceneryTheme]
    : SCENERY_THEME_META.jiangnan;
  const catMeta = selectedPlace ? GEO_CATEGORY_META[selectedPlace.category] : null;

  return (
    <div className={styles.page} lang="zh-CN">
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <ShijingLink href={backHref} className={styles.backLink}>
            <ArrowLeft size={16} aria-hidden="true" />
            {backLabel}
          </ShijingLink>
          <div className={styles.brand}>
            <span className={styles.seal}>舆</span>
            <div>
              <h1>诗境舆图</h1>
              <p>{mapMode === 'poet' ? '诗人行迹 · 漫游一生' : '以诗寻地 · 赏景读史'}</p>
            </div>
          </div>
          <div className={styles.modeSwitch} role="tablist" aria-label="舆图模式切换">
            <button
              type="button"
              role="tab"
              aria-selected={mapMode === 'poem'}
              className={styles.modeBtn}
              data-active={mapMode === 'poem' ? 'true' : 'false'}
              onClick={() => switchMapMode('poem')}
            >
              <Compass size={14} />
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
              <Footprints size={14} />
              诗人行迹
            </button>
          </div>
        </div>

        {mapMode === 'poem' ? (
          <form className={styles.searchForm} onSubmit={handleSubmit}>
            <Search size={16} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="输入任意一句古诗或诗名，如：孤帆远影碧空尽 / 登鹳雀楼…"
              aria-label="输入诗句或诗名查找地理"
            />
            <button type="submit" disabled={analyzing}>
              {analyzing ? (
                <>
                  <LoaderCircle size={15} className={styles.spin} />
                  寻迹中…
                </>
              ) : (
                <>
                  <Compass size={15} />
                  寻迹定位
                </>
              )}
            </button>
          </form>
        ) : (
          <div className={styles.poetHeaderBar}>
            <form className={styles.poetSearchForm} onSubmit={handlePoetSearchSubmit}>
              <Search size={14} className={styles.searchIcon} aria-hidden="true" />
              <input
                type="text"
                value={poetSearchInput}
                onChange={(e) => setPoetSearchInput(e.target.value)}
                placeholder="输入任意诗人姓名，如：韦应物、刘禹锡…"
                aria-label="输入诗人姓名查看一生行迹"
              />
              <button type="submit" disabled={loadingItinerary}>
                {loadingItinerary ? (
                  <>
                    <LoaderCircle size={13} className={styles.spin} />
                    梳理中…
                  </>
                ) : (
                  '查行迹'
                )}
              </button>
            </form>
            <button
              type="button"
              className={styles.tourPlayBtn}
              disabled={loadingItinerary}
              data-playing={tourPlaying ? 'true' : 'false'}
              onClick={() => setTourPlaying((prev) => !prev)}
            >
              {tourPlaying ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
              {tourPlaying ? '暂停漫游' : '漫游一生'}
            </button>
          </div>
        )}
      </header>

      {error && (
        <div className={styles.errorBanner} role="alert">
          {error}
        </div>
      )}

      <main className={styles.workspace}>
        {/* Left: Guofeng Rice-Paper Vector Map + Quick-Pick Pills */}
        <section className={styles.mapStage} aria-label="诗境中国舆图">
          <ChinaScrollMap
            places={analysis.places}
            routes={analysis.routes}
            selectedPlaceId={selectedPlace?.id ?? null}
            onSelectPlace={(id) => setSelectedPlaceId(id)}
            onSelectProvince={(prov) => {
              const shortProv = prov.replace(/(?:省|市|自治区|特别行政区|回族|维吾尔|壮族)/gu, '');
              void fetchRelatedForPlace(shortProv, `${prov}相关诗词`);
            }}
            onSelectStarLandmark={handleSelectStarLandmark}
            onSelectMountain={handleSelectMountain}
          />

          {mapMode === 'poem' ? (
            <div className={styles.quickPickBar} aria-label="名句快选">
              <span className={styles.quickLabel}>名句快览</span>
              <div className={styles.quickPills}>
                {FEATURED_GEO_POEMS.map((item) => {
                  const active = item.poem.title === analysis.poem.title;
                  return (
                    <button
                      key={item.poem.title}
                      type="button"
                      className={styles.quickPill}
                      data-active={active ? 'true' : 'false'}
                      onClick={() => handleSelectFeatured(item)}
                    >
                      《{item.poem.title}》
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className={styles.itineraryDock} aria-label="诗人行迹选择与生平时间轴">
              <div className={styles.poetStrip}>
                <span className={styles.quickLabel}>选择诗人</span>
                <div className={styles.quickPills}>
                  {POET_ITINERARIES.map((item) => {
                    const active = item.id === activeItinerary.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={styles.quickPill}
                        data-active={active ? 'true' : 'false'}
                        onClick={() => handleSelectItinerary(item)}
                      >
                        {item.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className={styles.timelineTrack} role="tablist" aria-label="生平行迹时间轴">
                {activeItinerary.stops.map((stop, idx) => {
                  const place = analysis.places[idx];
                  const active = stop.id === selectedPlace?.id;
                  const stageMeta = POET_STAGE_META[stop.stage];
                  return (
                    <button
                      key={stop.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={styles.timelineNode}
                      data-active={active ? 'true' : 'false'}
                      onClick={() => {
                        setTourPlaying(false);
                        setSelectedPlaceId(stop.id);
                      }}
                    >
                      <span className={styles.timelineStep}>
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className={styles.timelineBody}>
                        <span className={styles.timelinePlace}>
                          {place?.ancientName.replace(/^\d+\.\s*/, '') ?? stop.landmarkId}
                        </span>
                        <span className={styles.timelineYear}>{stop.yearLabel}</span>
                      </span>
                      <span
                        className={styles.timelineStageTag}
                        style={{ color: stageMeta.color, background: stageMeta.bg }}
                      >
                        {stageMeta.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Right: Scenery Painting + Geo Dossier + Verse Explanation */}
        <aside className={styles.inspector} aria-label="诗中地理详情与景色">
          {/* Place switcher tabs when poem mentions multiple places */}
          {analysis.places.length > 1 && (
            <div className={styles.placeTabs} role="tablist" aria-label="诗中涉及地点">
              {analysis.places.map((p, idx) => {
                const active = p.id === selectedPlace?.id;
                return (
                  <button
                    key={`${p.id}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={styles.placeTab}
                    data-active={active ? 'true' : 'false'}
                    onClick={() => setSelectedPlaceId(p.id)}
                  >
                    <MapPin size={13} />
                    {p.ancientName}
                  </button>
                );
              })}
            </div>
          )}

          {/* 16:9 Real-World Scenery Showcase Card (National Geographic Guofeng Editorial Style) */}
          <div className={styles.sceneryBlock}>
            <div className={styles.sceneryCard}>
              {activePhoto ? (
                <img
                  key={activePhoto.url}
                  src={activePhoto.url}
                  alt={`${selectedPlace?.ancientName || analysis.poem.title}真实实景`}
                  className={styles.sceneryImg}
                  onError={() => {
                    setFailedPhotos((prev) => [...prev, activePhoto.url]);
                    setPhotoIndex(0);
                  }}
                />
              ) : (
                <div className={styles.sceneryFallback} style={{ background: themeMeta.gradient }}>
                  <div className={styles.sceneryFallbackInner}>
                    <span className={styles.sceneryThemeTag} style={{ color: themeMeta.accent }}>
                      {themeMeta.title}
                    </span>
                    <strong className={styles.sceneryPlaceTitle}>
                      {selectedPlace?.ancientName || analysis.poem.title}
                    </strong>
                    <p className={styles.sceneryThemeSub}>
                      {photoLoading ? '正在甄选此地实景…' : '暂未找到合适的实景图片'}
                    </p>
                  </div>
                </div>
              )}

              {/* Subtle bottom ink vignette for editorial contrast */}
              {activePhoto && <div className={styles.sceneryVignette} aria-hidden="true" />}

              {/* Top-left category badge */}
              <div className={styles.sceneryTopBar}>
                {catMeta && (
                  <span className={styles.catBadge} style={{ background: catMeta.color }}>
                    {catMeta.label}
                  </span>
                )}
                {!activePhoto && photoLoading ? (
                  <span className={styles.photoSourceBadge}>
                    <LoaderCircle size={12} className={styles.spin} />
                    加载实景中…
                  </span>
                ) : null}
              </div>

              {/* Bottom editorial nameplate: verse + real landmark + pager */}
              {activePhoto && selectedPlace && (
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
                          · {selectedPlace.lng.toFixed(2)}°E, {selectedPlace.lat.toFixed(2)}°N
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
                            (prev) => (prev - 1 + activePhotos.length) % activePhotos.length,
                          )
                        }
                      >
                        <ChevronLeft size={13} />
                      </button>
                      <span>
                        {Math.min(photoIndex + 1, activePhotos.length)}/{activePhotos.length}
                      </span>
                      <button
                        type="button"
                        aria-label="下一张实景"
                        onClick={() => setPhotoIndex((prev) => (prev + 1) % activePhotos.length)}
                      >
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Thumbnail strip to visually pick the most iconic real angle at a glance */}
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

          {/* Poet Journey Stop Dossier OR Poem Header + Highlighted Verses */}
          {mapMode === 'poet' && activeItineraryStop ? (
            <div className={styles.stopDossierCard}>
              <div className={styles.stopDossierHead}>
                <div>
                  <div className={styles.stopDossierTags}>
                    <span
                      className={styles.timelineStageTag}
                      style={{
                        color: POET_STAGE_META[activeItineraryStop.stage].color,
                        background: POET_STAGE_META[activeItineraryStop.stage].bg,
                      }}
                    >
                      {POET_STAGE_META[activeItineraryStop.stage].label}
                    </span>
                    <span className={styles.stopYear}>{activeItineraryStop.yearLabel}</span>
                  </div>
                  <h2>{activeItineraryStop.stageNote}</h2>
                </div>
                {(() => {
                  const bioHref = poetBioHref(activeItinerary.name, activeItinerary.dynasty);
                  return bioHref ? (
                    <Link href={bioHref} className={styles.bioLinkBtn}>
                      查看传记 →
                    </Link>
                  ) : null;
                })()}
              </div>
              <p className={styles.stopEventText}>{activeItineraryStop.event}</p>
              {activeItineraryStop.poems.length > 0 && (
                <div className={styles.stopPoemsBlock}>
                  <span className={styles.stopPoemsLabel}>此时此地代表作</span>
                  <div className={styles.stopPoemsList}>
                    {activeItineraryStop.poems.map((poem) => (
                      <div key={poem.title} className={styles.stopPoemItem}>
                        <div>
                          <strong>《{poem.title}》</strong>
                          <p>{poem.verse}</p>
                        </div>
                        <Link
                          href={`/poems?q=${encodeURIComponent(`${activeItinerary.name} ${poem.title}`)}`}
                          className={styles.stopPoemCta}
                        >
                          生成课堂
                          <ArrowRight size={12} />
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className={styles.poemBox}>
              <div className={styles.poemHeader}>
                <div>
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
                {selectedPlace?.confidence === 'inferred' && (
                  <span className={styles.inferredTag} title="原诗未明写地名，结合诗人创作背景推断">
                    背景推断
                  </span>
                )}
                {selectedPlace?.confidence === 'mythical' && (
                  <span className={styles.inferredTag}>神话意象</span>
                )}
              </div>

              <div className={styles.verses}>
                {analysis.poem.verses.slice(0, 8).map((line, i) => (
                  <p key={i}>
                    {selectedPlace
                      ? renderHighlightedVerse(line, selectedPlace.matchedPhrase)
                      : line}
                  </p>
                ))}
              </div>
              <p className={styles.summary}>{analysis.summary}</p>
            </div>
          )}

          {/* Selected Place Geo Dossier */}
          {selectedPlace && (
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

              <div className={styles.factsGrid}>
                {selectedPlace.landform && (
                  <div className={styles.factItem}>
                    <span className={styles.factLabel}>
                      <Mountain size={13} /> 地貌水系
                    </span>
                    <p>{selectedPlace.landform}</p>
                  </div>
                )}
                {selectedPlace.climateSeason && (
                  <div className={styles.factItem}>
                    <span className={styles.factLabel}>
                      <Wind size={13} /> 气候物候
                    </span>
                    <p>{selectedPlace.climateSeason}</p>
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
                  <p>{selectedPlace.geoExplanation}</p>
                </div>
              )}

              {selectedPlace.historicalNote && (
                <p className={styles.histNote}>
                  <strong>历史沿革：</strong>
                  {selectedPlace.historicalNote}
                </p>
              )}

              {analysis.routes.length > 0 && (
                <div className={styles.routeCard}>
                  <Sparkles size={14} />
                  <div>
                    <strong>诗人行迹：{analysis.routes[0].label}</strong>
                    {analysis.routes[0].distanceNote && (
                      <span> · {analysis.routes[0].distanceNote}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Reverse Lookup: Related Poems at This Place */}
          <div className={styles.relatedBox}>
            <div className={styles.relatedHead}>
              <h3>{relatedTitle || '此地相关诗词'}</h3>
              <span className={styles.relatedHint}>来自本地开源诗词库</span>
            </div>
            {relatedLoading ? (
              <p className={styles.relatedEmpty}>正在检索此地诗词…</p>
            ) : relatedPoems.length === 0 ? (
              <p className={styles.relatedEmpty}>
                点击地图任意省份或地标，可探索写到当地的经典诗词。
              </p>
            ) : (
              <ul className={styles.relatedList}>
                {relatedPoems.map((rp) => {
                  const authorHref = poetBioHref(rp.author, rp.dynasty);
                  return (
                    <li key={rp.id} className={styles.relatedRow}>
                      <button
                        type="button"
                        className={styles.relatedBtn}
                        onClick={() => void runAnalysis(`${rp.title} ${rp.preview.slice(0, 28)}`)}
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

          <div className={styles.ctaBar}>
            <Link href="/poems" className={styles.ctaPrimary}>
              前往选诗阁创作视频课堂
              <ArrowRight size={15} />
            </Link>
          </div>
        </aside>
      </main>
    </div>
  );
}
