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
  LoaderCircle,
  MapPin,
  Mountain,
  Search,
  Sparkles,
  Wind,
} from 'lucide-react';
import { toast } from 'sonner';
import { ChinaScrollMap, type MapMountainItem } from '@/components/poetry/china-scroll-map';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ShijingBgmControl } from '@/components/poetry/shijing-bgm-control';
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
  const rawFromParam = searchParams.get('from')?.trim() || '';
  const backHref = rawFromParam.startsWith('/') ? rawFromParam : '/';
  const backLabel = rawFromParam.startsWith('/classroom/') ? '返回课堂' : '返回诗境';
  const deepLinkAppliedRef = useRef(false);

  const [queryInput, setQueryInput] = useState(initialQueryParam || FEATURED_GEO_POEMS[0].query);
  const [analysis, setAnalysis] = useState<PoetryGeographyAnalysis>(FEATURED_GEO_POEMS[0]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(
    FEATURED_GEO_POEMS[0].places[0]?.id ?? null,
  );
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
    const params = new URLSearchParams({
      place: selectedPlace.ancientName,
      modernName: selectedPlace.modernName,
      ...(selectedPlace.scenicQuery ? { scenicQuery: selectedPlace.scenicQuery } : {}),
      v: PHOTO_POLICY_VERSION,
    });
    void fetch(`/api/poetry/geography/photo?${params}`, { cache: 'no-store', signal: controller.signal })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{
              photos?: Array<{ url: string; sourceLabel: string; caption: string; pageUrl: string }>;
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
    setRelatedTitle(label || clean);
    setRelatedLoading(true);
    try {
      const res = await fetch(`/api/poetry/geography?place=${encodeURIComponent(clean)}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        setRelatedPoems([]);
        return;
      }
      const data = (await res.json()) as { poems?: RelatedPoemSummary[] };
      setRelatedPoems(data.poems ?? []);
    } catch {
      setRelatedPoems([]);
    } finally {
      setRelatedLoading(false);
    }
  }, []);

  // Load reverse-lookup poems whenever the active place changes
  useEffect(() => {
    if (!selectedPlace) return;
    const lookupKey = selectedPlace.ancientName.split(/[·\s]/)[0] || selectedPlace.province;
    if (lookupKey) {
      void fetchRelatedForPlace(lookupKey, `${selectedPlace.ancientName}相关诗词`);
    }
  }, [selectedPlace, fetchRelatedForPlace]);

  const runAnalysis = useCallback(async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (trimmed.length < 2) {
      setError('请输入至少 2 个字的诗句或诗名。');
      return;
    }
    setQueryInput(trimmed);
    setError(null);
    setAnalyzing(true);
    try {
      const res = await fetch('/api/poetry/geography', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
      });
      const payload = (await res.json().catch(() => null)) as {
        analysis?: PoetryGeographyAnalysis;
        error?: string;
      } | null;
      if (!res.ok || !payload?.analysis) {
        throw new Error(payload?.error || '未能解析该诗句的地理信息，请稍后重试。');
      }
      setAnalysis(payload.analysis);
      setSelectedPlaceId(payload.analysis.places[0]?.id ?? null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '解析失败，请稍后重试。';
      setError(msg);
      toast.error(msg);
    } finally {
      setAnalyzing(false);
    }
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runAnalysis(queryInput);
  };

  const handleSelectFeatured = (item: PoetryGeographyAnalysis) => {
    setError(null);
    setQueryInput(item.query);
    setAnalysis(item);
    setSelectedPlaceId(item.places[0]?.id ?? null);
  };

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
          author: '正在从诗词库检索代表名篇…',
          dynasty: '',
          verses: [`正在检索写到「${spot.name}」的经典诗词…`],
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
        });
        if (!res.ok) return;
        const data = (await res.json()) as { poems?: RelatedPoemSummary[] };
        const poems = data.poems ?? [];
        setRelatedTitle(`${spot.name}（今${spot.modernName}）相关诗词`);
        setRelatedPoems(poems);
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
    [],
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

  // Honor deep links from Yunjian Companion / classroom (e.g. /map?place=hanshan-temple or /map?q=...)
  useEffect(() => {
    if (deepLinkAppliedRef.current) return;
    if (!initialPlaceParam && !initialQueryParam) return;
    deepLinkAppliedRef.current = true;

    if (initialPlaceParam) {
      const landmark = POETRY_GEO_LANDMARKS.find((l) => l.id === initialPlaceParam);
      if (landmark) {
        handleSelectStarLandmark(landmark);
        return;
      }
    }
    if (initialQueryParam) {
      void runAnalysis(initialQueryParam);
    }
  }, [initialPlaceParam, initialQueryParam, handleSelectStarLandmark, runAnalysis]);

  const activePhotos = realPhotos?.placeKey === activePlaceKey ? realPhotos.items.filter(p => !failedPhotos.includes(p.url)) : [];
  const activePhoto = activePhotos[Math.min(photoIndex, Math.max(0, activePhotos.length - 1))] ?? null;

  const themeMeta = selectedPlace
    ? SCENERY_THEME_META[selectedPlace.sceneryTheme]
    : SCENERY_THEME_META.jiangnan;
  const catMeta = selectedPlace ? GEO_CATEGORY_META[selectedPlace.category] : null;

  return (
    <div className={styles.page} lang="zh-CN">
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <Link href={backHref} className={styles.backLink}>
            <ArrowLeft size={16} />
            {backLabel}
          </Link>
          <div className={styles.brand}>
            <span className={styles.seal}>舆</span>
            <div>
              <h1>诗境舆图</h1>
              <p>以诗寻地 · 赏景读史</p>
            </div>
          </div>
        </div>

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

        <div className={styles.headerRight}>
          <Link href="/poets" className={styles.navLink}>
            诗人列传
          </Link>
          <Link href="/poems" className={styles.navLink}>
            选诗创作
          </Link>
          <ShijingBgmControl compact />
          <ShijingAuthMenu compact />
        </div>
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
        </section>

        {/* Right: Scenery Painting + Geo Dossier + Verse Explanation */}
        <aside className={styles.inspector} aria-label="诗中地理详情与景色">
          {/* Place switcher tabs when poem mentions multiple places */}
          {analysis.places.length > 1 && (
            <div className={styles.placeTabs} role="tablist" aria-label="诗中涉及地点">
              {analysis.places.map((p) => {
                const active = p.id === selectedPlace?.id;
                return (
                  <button
                    key={p.id}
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
                  onError={() => { setFailedPhotos(prev => [...prev, activePhoto.url]); setPhotoIndex(0); }}
                />
              ) : (
                <div
                  className={styles.sceneryFallback}
                  style={{ background: themeMeta.gradient }}
                >
                  <div className={styles.sceneryFallbackInner}>
                    <span className={styles.sceneryThemeTag} style={{ color: themeMeta.accent }}>
                      {themeMeta.title}
                    </span>
                    <strong className={styles.sceneryPlaceTitle}>
                      {selectedPlace?.ancientName || analysis.poem.title}
                    </strong>
                    <p className={styles.sceneryThemeSub}>
                      {photoLoading ? '正在甄选此地实景…' : '此地合适的实景图片待补充'}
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
                    <img src={item.url} alt="" loading="lazy" onError={() => { setFailedPhotos(prev => [...prev, item.url]); setPhotoIndex(0); }} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Poem Header + Highlighted Verses */}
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
              <p className={styles.relatedEmpty}>点击地图任意省份或地标，可探索写到当地的经典诗词。</p>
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
