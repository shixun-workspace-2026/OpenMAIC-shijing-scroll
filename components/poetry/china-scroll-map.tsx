'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import {
  GEO_CATEGORY_META,
  POETRY_GEO_LANDMARKS,
  type GeoLandmarkEntry,
  type GeoPlaceResult,
  type GeoRouteSegment,
} from '@/lib/poetry/geo-gazetteer';
import styles from './china-scroll-map.module.css';

interface GeoFeature {
  readonly properties: {
    readonly name?: string;
    readonly adcode?: number | string;
    readonly center?: readonly [number, number] | null;
  };
  readonly geometry: {
    readonly type: 'Polygon' | 'MultiPolygon';
    readonly coordinates: number[][][] | number[][][][];
  };
}

interface ChinaGeoJson {
  readonly features: readonly GeoFeature[];
}

interface WaterFeature {
  readonly name: string;
  readonly type: 'LineString' | 'MultiLineString' | 'Polygon' | 'MultiPolygon';
  readonly coordinates: number[][] | number[][][] | number[][][][];
}

interface ChinaWaterJson {
  readonly rivers: readonly WaterFeature[];
  readonly lakes: readonly WaterFeature[];
}

const VIEW_W = 1000;
const VIEW_H = 760;
const MIN_LNG = 72.5;
const MAX_LNG = 136.0;
const MIN_LAT = 17.2;
const MAX_LAT = 54.0;

function mercatorY(lat: number): number {
  const rad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

const MIN_MY = mercatorY(MIN_LAT);
const MAX_MY = mercatorY(MAX_LAT);

export function projectChina(lng: number, lat: number): [number, number] {
  const padX = 42;
  const padY = 34;
  const x = padX + ((lng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * (VIEW_W - padX * 2);
  const my = mercatorY(lat);
  const y = padY + ((MAX_MY - my) / (MAX_MY - MIN_MY)) * (VIEW_H - padY * 2);
  // Round to 2 decimal places so Node SSR and browser V8 produce identical SVG attributes.
  return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
}

function ringToPath(ring: readonly number[][]): string {
  if (ring.length === 0) return '';
  let d = '';
  for (let i = 0; i < ring.length; i++) {
    const [x, y] = projectChina(ring[i][0], ring[i][1]);
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

function lineCoordsToPath(coords: readonly number[][]): string {
  if (coords.length < 2) return '';
  let d = '';
  for (let i = 0; i < coords.length; i++) {
    const [x, y] = projectChina(coords[i][0], coords[i][1]);
    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return d;
}

function featureToPath(feature: GeoFeature): string {
  const { type, coordinates } = feature.geometry;
  if (type === 'Polygon') {
    return (coordinates as number[][][]).map(ringToPath).join(' ');
  }
  return (coordinates as number[][][][])
    .flatMap((poly) => poly.map(ringToPath))
    .join(' ');
}

function waterLineToPath(feature: WaterFeature): string {
  if (feature.type === 'LineString') {
    return lineCoordsToPath(feature.coordinates as number[][]);
  }
  if (feature.type === 'MultiLineString') {
    return (feature.coordinates as number[][][]).map(lineCoordsToPath).join(' ');
  }
  return '';
}

function waterPolyToPath(feature: WaterFeature): string {
  if (feature.type === 'Polygon') {
    return (feature.coordinates as number[][][]).map(ringToPath).join(' ');
  }
  if (feature.type === 'MultiPolygon') {
    return (feature.coordinates as number[][][][])
      .flatMap((poly) => poly.map(ringToPath))
      .join(' ');
  }
  return '';
}

export interface MapMountainItem {
  readonly id: string;
  readonly name: string;
  readonly lng: number;
  readonly lat: number;
  readonly province: string;
  readonly modernName: string;
  readonly region: string;
  readonly landform: string;
  readonly climate: string;
  readonly scenicQuery: string;
}

// 5 iconic, well-spaced mountain ranges (clickable to fly & inspect local poems)
export const POETRY_MOUNTAINS: readonly MapMountainItem[] = [
  {
    id: 'mt-tianshan',
    name: '天山',
    lng: 84.5,
    lat: 43.2,
    province: '新疆维吾尔自治区',
    modernName: '新疆维吾尔自治区天山山脉',
    region: '西域边塞',
    landform: '横贯新疆中部的雄伟褶皱雪山',
    climate: '高寒多雪，明月出天山、苍茫云海间',
    scenicQuery: '天山天池风景区',
  },
  {
    id: 'mt-qilian',
    name: '祁连山',
    lng: 98.6,
    lat: 38.1,
    province: '甘肃省',
    modernName: '甘肃/青海交界祁连山脉',
    region: '河西走廊南缘',
    landform: '绵延千里的雪峰冰川与草原牧场',
    climate: '山巅终年积雪，融水滋养河西绿洲',
    scenicQuery: '祁连山草原景区',
  },
  {
    id: 'mt-qinling',
    name: '秦岭',
    lng: 108.1,
    lat: 33.7,
    province: '陕西省',
    modernName: '陕西省秦岭终南山',
    region: '中国南北地理分界线',
    landform: '雄浑东西走向山脉，峰峦叠嶂、松泉幽谷',
    climate: '阻挡南北气流，云横秦岭、秋月松风',
    scenicQuery: '秦岭终南山世界地质公园',
  },
  {
    id: 'mt-taihang',
    name: '太行山',
    lng: 113.8,
    lat: 37.5,
    province: '山西省',
    modernName: '山西/河北/河南交界太行山脉',
    region: '华北与黄土高原分界',
    landform: '陡峭断崖峡谷与雄险古陉关隘',
    climate: '山高路险、冬雪苍茫，欲渡黄河冰塞川，将登太行雪满山',
    scenicQuery: '太行山大峡谷景区',
  },
  {
    id: 'mt-taishan',
    name: '泰山',
    lng: 117.1,
    lat: 36.26,
    province: '山东省',
    modernName: '山东省泰安市泰山风景名胜区',
    region: '齐鲁大地',
    landform: '五岳独尊断块名山，拔地通天',
    climate: '云海日出壮阔，会当凌绝顶、一览众山小',
    scenicQuery: '泰山风景名胜区',
  },
];

const WATER_LABELS: readonly { readonly name: string; readonly lng: number; readonly lat: number }[] = [
  { name: '黄河', lng: 108.8, lat: 40.75 },
  { name: '长江', lng: 116.4, lat: 30.65 },
];

function shortProvinceName(name: string): string {
  return name
    .replace(/(?:壮族|回族|维吾尔)?自治区$/u, '')
    .replace(/(?:特别行政区|省|市)$/u, '');
}

function shortStarName(name: string): string {
  return name.length <= 3 ? name : name.slice(0, 2);
}

export interface ChinaScrollMapProps {
  readonly places: readonly GeoPlaceResult[];
  readonly routes: readonly GeoRouteSegment[];
  readonly selectedPlaceId: string | null;
  readonly onSelectPlace: (placeId: string) => void;
  readonly onSelectProvince?: (provinceName: string) => void;
  readonly onSelectStarLandmark?: (landmark: GeoLandmarkEntry) => void;
  readonly onSelectMountain?: (mountain: MapMountainItem) => void;
}

let cachedChinaGeo: ChinaGeoJson | null = null;
let cachedChinaWater: ChinaWaterJson | null = null;

export function ChinaScrollMap({
  places,
  routes,
  selectedPlaceId,
  onSelectPlace,
  onSelectProvince,
  onSelectStarLandmark,
  onSelectMountain,
}: ChinaScrollMapProps) {
  const [geo, setGeo] = useState<ChinaGeoJson | null>(cachedChinaGeo);
  const [water, setWater] = useState<ChinaWaterJson | null>(cachedChinaWater);
  const [hoveredProvince, setHoveredProvince] = useState<string | null>(null);
  const [hoveredStar, setHoveredStar] = useState<GeoLandmarkEntry | null>(null);
  const [hoveredMarkerId, setHoveredMarkerId] = useState<string | null>(null);
  const [showNature, setShowNature] = useState(true);
  const [showProvinces, setShowProvinces] = useState(false);
  const [showStars, setShowStars] = useState(true);

  const [manualTransform, setManualTransform] = useState<{
    key: string;
    value: { scale: number; x: number; y: number };
  } | null>(null);

  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  useEffect(() => {
    let active = true;
    if (!cachedChinaGeo) {
      void fetch('/poetry/geo/china.json')
        .then((res) => res.json() as Promise<ChinaGeoJson>)
        .then((data) => {
          cachedChinaGeo = data;
          if (active) setGeo(data);
        })
        .catch(() => {});
    }
    if (!cachedChinaWater) {
      void fetch('/poetry/geo/china-water.json?v=4')
        .then((res) => (res.ok ? (res.json() as Promise<ChinaWaterJson>) : null))
        .then((data) => {
          if (data) {
            cachedChinaWater = data;
            if (active) setWater(data);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  const provincePaths = useMemo(() => {
    if (!geo) return [];
    return geo.features
      .filter((f) => Boolean(f.properties?.name))
      .map((f) => {
        const name = f.properties.name ?? '';
        const center = f.properties.center;
        const centerPt = center ? projectChina(center[0], center[1]) : null;
        return {
          name,
          shortName: shortProvinceName(name),
          adcode: String(f.properties.adcode ?? name),
          d: featureToPath(f),
          centerPt,
        };
      });
  }, [geo]);

  const riverPaths = useMemo(() => {
    if (!water?.rivers) return [];
    return water.rivers
      .map((r, i) => ({
        id: `riv-${i}`,
        name: r.name,
        isMain:
          r.name === 'Chang Jiang' ||
          r.name === 'Yangtze' ||
          r.name === 'Jinsha' ||
          r.name === 'Huang',
        isYellow: r.name === 'Huang',
        d: waterLineToPath(r),
      }))
      .filter((r) => Boolean(r.d));
  }, [water]);

  const lakePaths = useMemo(() => {
    if (!water?.lakes) return [];
    return water.lakes
      .map((l, i) => ({ id: `lake-${i}`, name: l.name, d: waterPolyToPath(l) }))
      .filter((l) => Boolean(l.d));
  }, [water]);

  const mappedPlaces = useMemo(
    () =>
      places
        .map((place, index) => {
          if (place.lng === null || place.lat === null) return null;
          const [x, y] = projectChina(place.lng, place.lat);
          return { place, index, x, y };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
    [places],
  );

  const isNearActivePlace = (x: number, y: number, radius = 58) =>
    mappedPlaces.some((p) => Math.hypot(p.x - x, p.y - y) < radius);

  const activePlaceIds = useMemo(() => new Set(places.map((p) => p.id)), [places]);

  const starMarkers = useMemo(
    () =>
      POETRY_GEO_LANDMARKS.filter((entry) => !activePlaceIds.has(entry.id)).map((entry) => {
        const [x, y] = projectChina(entry.lng, entry.lat);
        return { entry, x, y };
      }),
    [activePlaceIds],
  );

  const placesKey = useMemo(
    () => mappedPlaces.map((p) => `${p.place.id}:${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('|'),
    [mappedPlaces],
  );

  const autoTransform = useMemo(() => {
    if (mappedPlaces.length === 0) return { scale: 1, x: 0, y: 0 };
    const xs = mappedPlaces.map((p) => p.x);
    const ys = mappedPlaces.map((p) => p.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const targetScale = mappedPlaces.length === 1 ? 1.85 : span > 260 ? 1.25 : 1.55;
    return {
      scale: targetScale,
      x: VIEW_W / 2 - cx * targetScale,
      y: VIEW_H / 2 - cy * targetScale,
    };
  }, [mappedPlaces]);

  const transform = manualTransform?.key === placesKey ? manualTransform.value : autoTransform;
  const invScale = 1 / Math.sqrt(transform.scale);

  const updateTransform = (
    updater: (prev: { scale: number; x: number; y: number }) => { scale: number; x: number; y: number },
  ) => {
    setManualTransform((prev) => {
      const base = prev?.key === placesKey ? prev.value : autoTransform;
      return { key: placesKey, value: updater(base) };
    });
  };

  const clampTransform = (scale: number, x: number, y: number) => {
    const s = Math.max(0.95, Math.min(4.2, scale));
    const maxOffsetX = VIEW_W * (s - 0.5);
    const maxOffsetY = VIEW_H * (s - 0.5);
    return {
      scale: s,
      x: Math.max(-maxOffsetX, Math.min(VIEW_W * 0.5, x)),
      y: Math.max(-maxOffsetY, Math.min(VIEW_H * 0.5, y)),
    };
  };

  const handleWheel = (e: WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    updateTransform((prev) => {
      const nextScale = Math.max(0.95, Math.min(4.2, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      const cx = VIEW_W / 2;
      const cy = VIEW_H / 2;
      return clampTransform(
        nextScale,
        cx - (cx - prev.x) * ratio,
        cy - (cy - prev.y) * ratio,
      );
    });
  };

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[data-geo-marker="true"]')) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: transform.x,
      origY: transform.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - dragRef.current.startX) / Math.max(rect.width, 1)) * VIEW_W;
    const dy = ((e.clientY - dragRef.current.startY) / Math.max(rect.height, 1)) * VIEW_H;
    updateTransform((prev) => clampTransform(prev.scale, dragRef.current.origX + dx, dragRef.current.origY + dy));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const zoomBy = (factor: number) => {
    updateTransform((prev) => {
      const nextScale = Math.max(0.95, Math.min(4.2, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return clampTransform(
        nextScale,
        VIEW_W / 2 - (VIEW_W / 2 - prev.x) * ratio,
        VIEW_H / 2 - (VIEW_H / 2 - prev.y) * ratio,
      );
    });
  };

  const resetView = () => setManualTransform({ key: placesKey, value: { scale: 1, x: 0, y: 0 } });

  const activeProvinceSet = useMemo(
    () => new Set(places.map((p) => p.province).filter(Boolean)),
    [places],
  );

  return (
    <div className={styles.wrap}>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className={styles.svg}
        role="img"
        aria-label="诗境中国古今地理舆图"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <defs>
          <clipPath id="chinaLandClip">
            {provincePaths.map((prov) => (
              <path key={`clip-${prov.adcode}`} d={prov.d} />
            ))}
          </clipPath>
        </defs>

        <g
          className={styles.camera}
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          }}
        >
          {/* Layer 0: China provinces */}
          <g className={styles.provinces}>
            {provincePaths.map((prov) => {
              const isHighlighted = activeProvinceSet.has(prov.name);
              const isHovered = hoveredProvince === prov.name;
              return (
                <path
                  key={prov.adcode}
                  d={prov.d}
                  className={styles.province}
                  data-highlighted={isHighlighted ? 'true' : 'false'}
                  data-hovered={isHovered ? 'true' : 'false'}
                  onMouseEnter={() => setHoveredProvince(prov.name)}
                  onMouseLeave={() => setHoveredProvince((prev) => (prev === prov.name ? null : prev))}
                  onClick={() => {
                    if (onSelectProvince && prov.name) onSelectProvince(prov.name);
                  }}
                >
                  <title>{`${prov.name}（点击查看当地诗词）`}</title>
                </path>
              );
            })}
          </g>

          {/* Layer 1: Natural Earth China rivers & lakes (clipped cleanly inside China border) */}
          {showNature && (
            <g className={styles.natureLayer} pointerEvents="none">
              <g clipPath={provincePaths.length > 0 ? 'url(#chinaLandClip)' : undefined}>
                {lakePaths.map((lake) => (
                  <path key={lake.id} d={lake.d} className={styles.lakePoly} />
                ))}
                {riverPaths.map((riv) => (
                  <path
                    key={riv.id}
                    d={riv.d}
                    className={
                      riv.isYellow
                        ? styles.yellowRiver
                        : riv.isMain
                          ? styles.yangtzeRiver
                          : styles.tributaryRiver
                    }
                  />
                ))}
              </g>

              {/* Minimal iconic mountain ranges (clickable to jump & inspect local poems) */}
              {POETRY_MOUNTAINS.map((mt) => {
                const [mx, my] = projectChina(mt.lng, mt.lat);
                if (isNearActivePlace(mx, my, 52)) return null;
                return (
                  <g
                    key={mt.id}
                    data-geo-marker="true"
                    className={styles.mountainGroup}
                    transform={`translate(${mx.toFixed(1)}, ${my.toFixed(1)}) scale(${invScale.toFixed(3)})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onSelectMountain) onSelectMountain(mt);
                    }}
                  >
                    <rect x="-18" y="-8" width="36" height="24" fill="transparent" />
                    <path
                      d="M -6.5 2.5 L -2 -3.5 L 1 1 L 3.5 -2.5 L 7 2.5"
                      className={styles.mountainGlyph}
                    />
                    <text x="0" y="11.5" textAnchor="middle" className={styles.mountainLabel}>
                      {mt.name}
                    </text>
                    <title>{`${mt.name}（点击飞往并赏读相关诗词）`}</title>
                  </g>
                );
              })}

              {/* Only 2 delicate river labels (Yellow & Yangtze), hidden if near active markers */}
              {WATER_LABELS.map((w) => {
                const [wx, wy] = projectChina(w.lng, w.lat);
                if (isNearActivePlace(wx, wy, 56)) return null;
                return (
                  <text
                    key={w.name}
                    x={wx}
                    y={wy}
                    textAnchor="middle"
                    className={styles.waterLabel}
                    style={{ fontSize: `${(9 * invScale).toFixed(1)}px` }}
                  >
                    {w.name}
                  </text>
                );
              })}
            </g>
          )}

          {/* Layer 2: Optional province name labels (off by default to keep map serene) */}
          {showProvinces && (
            <g className={styles.provinceLabels} pointerEvents="none">
              {provincePaths.map((prov) =>
                prov.centerPt && !isNearActivePlace(prov.centerPt[0], prov.centerPt[1], 44) ? (
                  <text
                    key={`pl-${prov.adcode}`}
                    x={prov.centerPt[0]}
                    y={prov.centerPt[1]}
                    textAnchor="middle"
                    className={styles.provinceLabel}
                    style={{ fontSize: `${(9 * invScale).toFixed(1)}px` }}
                  >
                    {prov.shortName}
                  </text>
                ) : null,
              )}
            </g>
          )}

          {/* Layer 3: Serene ambient poetry landmark dots (labels appear on hover or deep zoom) */}
          {showStars && (
            <g className={styles.starLayer}>
              {starMarkers.map(({ entry, x, y }) => {
                if (isNearActivePlace(x, y, 22)) return null;
                const isStarHovered = hoveredStar?.id === entry.id;
                const showLabel = isStarHovered || (transform.scale >= 2.15 && !isNearActivePlace(x, y, 56));
                return (
                  <g
                    key={`star-${entry.id}`}
                    data-geo-marker="true"
                    className={styles.starGroup}
                    transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${invScale.toFixed(3)})`}
                    onMouseEnter={() => setHoveredStar(entry)}
                    onMouseLeave={() => setHoveredStar((prev) => (prev?.id === entry.id ? null : prev))}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onSelectStarLandmark) onSelectStarLandmark(entry);
                    }}
                  >
                    <circle
                      r={isStarHovered ? 4.8 : 2.5}
                      className={styles.starDot}
                      data-hovered={isStarHovered ? 'true' : 'false'}
                    />
                    {showLabel && (
                      <text
                        x="6.5"
                        y="3.5"
                        className={styles.starLabel}
                        data-hovered={isStarHovered ? 'true' : 'false'}
                      >
                        {isStarHovered ? entry.name : shortStarName(entry.name)}
                      </text>
                    )}
                    <title>{`${entry.name}（今${entry.modernName}）· 点击查看当地诗词`}</title>
                  </g>
                );
              })}
            </g>
          )}

          {/* Layer 4: Animated poetic travel routes */}
          <g className={styles.routes} pointerEvents="none">
            {(() => {
              const isMultiStop = routes.length >= 2;
              const selectedIdx =
                mappedPlaces.find((p) => p.place.id === selectedPlaceId)?.index ?? 0;

              const builtRoutes = routes
                .map((route, idx) => {
                  const from = mappedPlaces.find((p) => p.index === route.fromIndex);
                  const to = mappedPlaces.find((p) => p.index === route.toIndex);
                  if (!from || !to) return null;
                  const dist = Math.hypot(to.x - from.x, to.y - from.y);
                  const arcLift = Math.max(30, Math.min(72, dist * 0.32));
                  const bendsDown = isMultiStop && to.x < from.x;
                  const mx = (from.x + to.x) / 2;
                  const my = bendsDown
                    ? (from.y + to.y) / 2 + arcLift * 0.72
                    : (from.y + to.y) / 2 - arcLift * 0.85;
                  const d = `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
                  const apexY = (from.y + to.y) / 4 + my / 2;
                  const labelY = bendsDown ? apexY + 13 * invScale : apexY - 9 * invScale;
                  const isActive =
                    !isMultiStop ||
                    route.toIndex === selectedIdx ||
                    (selectedIdx === 0 && route.fromIndex === 0);
                  return { idx, route, d, mx, labelY, isActive };
                })
                .filter((item): item is NonNullable<typeof item> => item !== null);

              const orderedRoutes = [
                ...builtRoutes.filter((r) => !r.isActive),
                ...builtRoutes.filter((r) => r.isActive),
              ];

              return orderedRoutes.map(({ idx, route, d, mx, labelY, isActive }) => (
                <g key={`route-${idx}`}>
                  {isActive ? (
                    <>
                      <path d={d} className={styles.routeUnder} />
                      <path d={d} className={styles.routeFlow} />
                      {route.label && (
                        <text
                          x={mx.toFixed(1)}
                          y={labelY.toFixed(1)}
                          textAnchor="middle"
                          className={styles.routeLabel}
                          style={{ fontSize: `${Math.max(8.5, 10.5 * invScale).toFixed(1)}px` }}
                        >
                          {route.label}
                        </text>
                      )}
                    </>
                  ) : (
                    <path d={d} className={styles.routeMuted} />
                  )}
                </g>
              ));
            })()}
          </g>

          {/* Layer 5: Active poem primary place markers */}
          <g className={styles.markers}>
            {(() => {
              const isCompactJourney = mappedPlaces.length >= 4;
              const orderedMarkers = [...mappedPlaces].sort((a, b) => {
                const rank = (id: string) =>
                  id === selectedPlaceId ? 2 : id === hoveredMarkerId ? 1 : 0;
                return rank(a.place.id) - rank(b.place.id);
              });

              return orderedMarkers.map(({ place, x, y, index }) => {
                const meta = GEO_CATEGORY_META[place.category];
                const isSelected = place.id === selectedPlaceId;
                const isHovered = place.id === hoveredMarkerId;
                const isProminent = !isCompactJourney || isSelected || isHovered;
                const hasClosePrev = mappedPlaces
                  .slice(0, index)
                  .some((other) => Math.hypot(other.x - x, other.y - y) < 32);
                const labelOffsetY = hasClosePrev ? 16 : -9;
                const compactName = place.ancientName.replace(/^\d+\.\s*/, '');

                return (
                  <g
                    key={`${place.id}-${index}`}
                    data-geo-marker="true"
                    className={styles.markerGroup}
                    transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${invScale.toFixed(3)})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectPlace(place.id);
                    }}
                    onMouseEnter={() => setHoveredMarkerId(place.id)}
                    onMouseLeave={() =>
                      setHoveredMarkerId((prev) => (prev === place.id ? null : prev))
                    }
                  >
                    {isSelected && <circle r={isCompactJourney ? 13 : 11} fill={meta.ring} />}
                    <circle
                      r={isCompactJourney ? (isSelected ? 9 : 7.5) : isSelected ? 7.5 : 5.5}
                      fill={meta.color}
                      stroke="#fdfbf5"
                      strokeWidth={isSelected ? '2.2' : '1.8'}
                    />
                    {isCompactJourney && (
                      <text
                        x="0"
                        y="3.2"
                        textAnchor="middle"
                        className={styles.markerStepNum}
                      >
                        {index + 1}
                      </text>
                    )}

                    {isProminent ? (
                      <g transform={`translate(${isCompactJourney ? 13 : 11}, ${labelOffsetY})`}>
                        <rect
                          x="-4"
                          y="-11"
                          rx="5"
                          width={Math.max(52, place.ancientName.length * 13 + 16)}
                          height="21"
                          fill={isSelected ? '#23322c' : 'rgba(253, 250, 243, 0.96)'}
                          stroke={isSelected ? '#23322c' : 'rgba(62, 54, 42, 0.28)'}
                          strokeWidth="0.9"
                        />
                        <text
                          x="4"
                          y="3"
                          className={styles.markerText}
                          fill={isSelected ? '#fbf8f0' : '#2c2620'}
                        >
                          {place.ancientName}
                        </text>
                      </g>
                    ) : (
                      <text
                        x="11"
                        y={hasClosePrev ? 13 : 3.5}
                        className={styles.markerTextCompact}
                      >
                        {compactName}
                      </text>
                    )}
                    <title>{place.ancientName}</title>
                  </g>
                );
              });
            })()}
          </g>
        </g>
      </svg>

      {/* Top-left status + minimalist layer toggles */}
      <div className={styles.topOverlays}>
        <div className={styles.statusOverlay}>
          <span className={styles.sealBadge}>舆图</span>
          <span className={styles.statusText}>
            {hoveredStar
              ? `${hoveredStar.name}（今${hoveredStar.modernName}）· 点击探索当地诗词`
              : hoveredProvince
                ? `${hoveredProvince} · 点击可反查当地诗词`
                : '滚轮缩放 · 拖拽漫游 · 悬停星点探索名城'}
          </span>
        </div>

        <div className={styles.layerToggles} role="group" aria-label="舆图图层开关">
          <button
            type="button"
            className={styles.layerBtn}
            data-active={showNature ? 'true' : 'false'}
            onClick={() => setShowNature((v) => !v)}
          >
            山川水系
          </button>
          <button
            type="button"
            className={styles.layerBtn}
            data-active={showProvinces ? 'true' : 'false'}
            onClick={() => setShowProvinces((v) => !v)}
          >
            省名
          </button>
          <button
            type="button"
            className={styles.layerBtn}
            data-active={showStars ? 'true' : 'false'}
            onClick={() => setShowStars((v) => !v)}
          >
            诗词星图
          </button>
        </div>
      </div>

      {/* Bottom-right map controls + legend */}
      <div className={styles.controls}>
        <div className={styles.legend}>
          {(
            Object.entries(GEO_CATEGORY_META) as [
              keyof typeof GEO_CATEGORY_META,
              (typeof GEO_CATEGORY_META)[keyof typeof GEO_CATEGORY_META],
            ][]
          ).map(([key, meta]) => (
            <span key={key} className={styles.legendItem}>
              <i className={styles.legendDot} style={{ background: meta.color }} />
              {meta.label}
            </span>
          ))}
        </div>
        <div className={styles.zoomBtns}>
          <button type="button" onClick={() => zoomBy(1.25)} aria-label="放大地图" title="放大">
            <Plus size={15} />
          </button>
          <button type="button" onClick={() => zoomBy(0.8)} aria-label="缩小地图" title="缩小">
            <Minus size={15} />
          </button>
          <button type="button" onClick={resetView} aria-label="复位全图" title="复位全图">
            <LocateFixed size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
