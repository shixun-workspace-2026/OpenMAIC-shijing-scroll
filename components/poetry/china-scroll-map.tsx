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
import { clusterStarMarkers, type StarCluster } from '@/lib/poetry/china-terrain-relief';
import type { MapThemePalette, ProvinceTintSpec } from '@/lib/poetry/map-palette';
import {
  POETRY_REGIONS,
  routeProgress,
  type MapJourney,
  type PoetryMapLayer,
} from '@/lib/poetry/map-exploration';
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
  return (coordinates as number[][][][]).flatMap((poly) => poly.map(ringToPath)).join(' ');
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

// Secondary poetic mountains revealed on mid/deep zoom (LOD level 2+)
const SECONDARY_MOUNTAINS: readonly MapMountainItem[] = [
  {
    id: 'mt-huashan',
    name: '华山',
    lng: 110.09,
    lat: 34.48,
    province: '陕西省',
    modernName: '陕西省渭南市华山景区',
    region: '关中东险',
    landform: '西岳奇险花岗岩峭壁',
    climate: '山高风冽，只有天在上、更无山与齐',
    scenicQuery: '华山风景名胜区',
  },
  {
    id: 'mt-lushan',
    name: '庐山',
    lng: 115.99,
    lat: 29.56,
    province: '江西省',
    modernName: '江西省九江市庐山风景名胜区',
    region: '鄱阳湖西岸',
    landform: '云海飞瀑叠嶂名山',
    climate: '云雾缭绕，飞流直下三千尺',
    scenicQuery: '庐山风景名胜区',
  },
  {
    id: 'mt-huangshan',
    name: '黄山',
    lng: 118.17,
    lat: 30.13,
    province: '安徽省',
    modernName: '安徽省黄山市黄山风景区',
    region: '皖南山水',
    landform: '奇松怪石云海断块山岳',
    climate: '烟云幻化，五岳归来不看山',
    scenicQuery: '黄山风景区',
  },
  {
    id: 'mt-hengshan',
    name: '衡山',
    lng: 112.69,
    lat: 27.29,
    province: '湖南省',
    modernName: '湖南省衡阳市南岳衡山',
    region: '潇湘南岳',
    landform: '七十二峰苍翠秀岳',
    climate: '湿润多云，回雁峰前烟雨微茫',
    scenicQuery: '南岳衡山风景区',
  },
  {
    id: 'mt-emei',
    name: '峨眉山',
    lng: 103.33,
    lat: 29.52,
    province: '四川省',
    modernName: '四川省乐山市峨眉山',
    region: '巴蜀西缘',
    landform: '峨眉山月半轮秋，层峦叠翠',
    climate: '高崖云海、清秋明月',
    scenicQuery: '峨眉山风景名胜区',
  },
  {
    id: 'mt-wuyi',
    name: '武夷山',
    lng: 117.95,
    lat: 27.64,
    province: '福建省',
    modernName: '福建省南平市武夷山风景名胜区',
    region: '闽北丹霞',
    landform: '九曲溪碧水丹山',
    climate: '清润温婉，曲水绕丹崖',
    scenicQuery: '武夷山风景名胜区',
  },
];

function renderCategoryMicroGlyph(category: GeoLandmarkEntry['category'], isHovered: boolean) {
  const stroke = isHovered ? '#fdfaf2' : '#7b392b';
  switch (category) {
    case 'mountain':
      return (
        <path
          d="M -3.4 2.1 L -0.9 -2.3 L 0.8 0.4 L 2.2 -1.4 L 3.7 2.1"
          fill="none"
          stroke={stroke}
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'water':
      return (
        <path
          d="M -3.5 0.6 Q -1.8 -1.2 0 0.6 T 3.5 0.6"
          fill="none"
          stroke={stroke}
          strokeWidth="1.15"
          strokeLinecap="round"
        />
      );
    case 'landmark':
      return (
        <path
          d="M -3.4 -0.4 L 0 -2.8 L 3.4 -0.4 M -2.2 -0.4 L -2.2 2.4 M 2.2 -0.4 L 2.2 2.4 M -3.1 2.4 L 3.1 2.4"
          fill="none"
          stroke={stroke}
          strokeWidth="1.05"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'frontier':
      return (
        <path
          d="M -3 2.4 L -3 -1.8 L -1.2 -1.8 L -1.2 -0.4 L 1.2 -0.4 L 1.2 -1.8 L 3 -1.8 L 3 2.4"
          fill="none"
          stroke={stroke}
          strokeWidth="1.05"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    default:
      return (
        <rect
          x="-2.4"
          y="-2.4"
          width="4.8"
          height="4.8"
          rx="1"
          fill="none"
          stroke={stroke}
          strokeWidth="1.15"
        />
      );
  }
}

const WATER_LABELS: readonly {
  readonly name: string;
  readonly lng: number;
  readonly lat: number;
}[] = [
  { name: '黄河', lng: 108.8, lat: 40.75 },
  { name: '长江', lng: 116.4, lat: 30.65 },
];

function shortProvinceName(name: string): string {
  return name.replace(/(?:壮族|回族|维吾尔)?自治区$/u, '').replace(/(?:特别行政区|省|市)$/u, '');
}

function shortStarName(name: string): string {
  return name.length <= 3 ? name : name.slice(0, 2);
}

export interface ChinaScrollMapProps {
  readonly places: readonly GeoPlaceResult[];
  readonly routes: readonly GeoRouteSegment[];
  readonly selectedPlaceId: string | null;
  readonly mapLayer?: PoetryMapLayer;
  readonly selectedRegionId?: string | null;
  readonly onSelectRegion?: (id: string) => void;
  readonly journey?: MapJourney;
  readonly onManualInteraction?: () => void;
  readonly onResetView?: () => void;
  readonly provinceTints?: Readonly<Record<string, ProvinceTintSpec>>;
  readonly themePalette?: MapThemePalette;
  readonly paletteMode?: string;
  readonly onCyclePalette?: () => void;
  readonly onSelectPlace: (placeId: string) => void;
  readonly onSelectProvince?: (provinceName: string) => void;
  readonly onSelectStarLandmark?: (landmark: GeoLandmarkEntry) => void;
  readonly onSelectMountain?: (mountain: MapMountainItem) => void;
  readonly onSwitchTo3D?: () => void;
}

let cachedChinaGeo: ChinaGeoJson | null = null;
let cachedChinaWater: ChinaWaterJson | null = null;

export function ChinaScrollMap({
  places,
  routes,
  selectedPlaceId,
  provinceTints,
  mapLayer,
  selectedRegionId,
  onSelectRegion,
  journey,
  onManualInteraction,
  onResetView,
  themePalette,
  paletteMode = 'auto',
  onCyclePalette,
  onSelectPlace,
  onSelectProvince,
  onSelectStarLandmark,
  onSelectMountain,
  onSwitchTo3D,
}: ChinaScrollMapProps) {
  const [geo, setGeo] = useState<ChinaGeoJson | null>(cachedChinaGeo);
  const [water, setWater] = useState<ChinaWaterJson | null>(cachedChinaWater);
  const [hoveredProvince, setHoveredProvince] = useState<string | null>(null);
  const [hoveredStar, setHoveredStar] = useState<GeoLandmarkEntry | null>(null);
  const [hoveredCluster, setHoveredCluster] = useState<StarCluster | null>(null);
  const [hoveredMarkerId, setHoveredMarkerId] = useState<string | null>(null);
  const [showRelief, setShowRelief] = useState(true);
  const [showNature, setShowNature] = useState(true);
  const [showProvinces, setShowProvinces] = useState(false);
  const [showStars, setShowStars] = useState(true);

  const [manualTransform, setManualTransform] = useState<{
    key: string;
    value: { scale: number; x: number; y: number };
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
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
  const lastSelectedId = useRef(selectedPlaceId);
  useEffect(() => {
    if (lastSelectedId.current === selectedPlaceId) return;
    lastSelectedId.current = selectedPlaceId;
    const focus = mappedPlaces.find(({ place }) => place.id === selectedPlaceId);
    if (!focus) return;
    const scale = Math.max(1.85, autoTransform.scale);
    setManualTransform({
      key: placesKey,
      value: {
        scale,
        x: VIEW_W / 2 - focus.x * scale,
        y: VIEW_H / 2 - focus.y * scale,
      },
    });
  }, [selectedPlaceId, mappedPlaces, placesKey, autoTransform]);

  const updateTransform = (
    updater: (prev: { scale: number; x: number; y: number }) => {
      scale: number;
      x: number;
      y: number;
    },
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
    onManualInteraction?.();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    updateTransform((prev) => {
      const nextScale = Math.max(0.95, Math.min(4.2, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      const cx = VIEW_W / 2;
      const cy = VIEW_H / 2;
      return clampTransform(nextScale, cx - (cx - prev.x) * ratio, cy - (cy - prev.y) * ratio);
    });
  };

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[data-geo-marker="true"]')) return;
    onManualInteraction?.();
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
    updateTransform((prev) =>
      clampTransform(prev.scale, dragRef.current.origX + dx, dragRef.current.origY + dy),
    );
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const zoomBy = (factor: number) => {
    onManualInteraction?.();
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

  const zoomToPoint = (mapX: number, mapY: number, targetScale: number) => {
    const nextScale = Math.max(0.95, Math.min(4.2, targetScale));
    updateTransform(() =>
      clampTransform(nextScale, VIEW_W / 2 - mapX * nextScale, VIEW_H / 2 - mapY * nextScale),
    );
  };

  const resetView = () => {
    onResetView?.();
    setManualTransform({ key: placesKey, value: autoTransform });
  };

  const visibleStarMarkers = useMemo(
    () => starMarkers.filter(({ x, y }) => !isNearActivePlace(x, y, 22)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [starMarkers, mappedPlaces],
  );

  const starClusters = useMemo(
    () => clusterStarMarkers(visibleStarMarkers, transform.scale, 28),
    [visibleStarMarkers, transform.scale],
  );

  const visibleMountains = useMemo(
    () =>
      transform.scale >= 1.45 ? [...POETRY_MOUNTAINS, ...SECONDARY_MOUNTAINS] : POETRY_MOUNTAINS,
    [transform.scale],
  );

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
          <filter id="landBasRelief" x="-5%" y="-5%" width="110%" height="110%">
            <feDropShadow
              dx="1.2"
              dy="2.4"
              stdDeviation="2.2"
              floodColor="#5b4d38"
              floodOpacity="0.14"
            />
          </filter>
        </defs>

        <g
          className={styles.camera}
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          }}
        >
          {/* Layer 0: China provinces */}
          <g className={styles.provinces} filter="url(#landBasRelief)">
            {provincePaths.map((prov) => {
              const isHighlighted = !mapLayer && activeProvinceSet.has(prov.name);
              const isHovered = hoveredProvince === prov.name;
              const isPlain = paletteMode === 'plain';
              const tint = !isPlain ? provinceTints?.[prov.name] : undefined;
              return (
                <path
                  key={prov.adcode}
                  d={prov.d}
                  className={styles.province}
                  data-highlighted={isHighlighted ? 'true' : 'false'}
                  data-hovered={isHovered ? 'true' : 'false'}
                  style={
                    !isHovered
                      ? tint
                        ? {
                            fill: tint.fill,
                            stroke: tint.isFocus ? tint.borderAccent : undefined,
                          }
                        : !isPlain && themePalette
                          ? { fill: themePalette.ambientTint }
                          : undefined
                      : undefined
                  }
                  onMouseEnter={() => setHoveredProvince(prov.name)}
                  onMouseLeave={() =>
                    setHoveredProvince((prev) => (prev === prov.name ? null : prev))
                  }
                  onClick={() => {
                    if (onSelectProvince && prov.name) onSelectProvince(prov.name);
                  }}
                >
                  <title>{`${prov.name}（点击查看当地诗词）`}</title>
                </path>
              );
            })}
          </g>

          {/* Layer 0.5: Real SRTM/ETOPO1 Mercator shaded-relief terrain clipped inside China border */}
          {showRelief && provincePaths.length > 0 && (
            <g clipPath="url(#chinaLandClip)" pointerEvents="none">
              <image
                href="/poetry/geo/china-relief-xuan.jpg"
                x="42"
                y="34"
                width="916"
                height="692"
                preserveAspectRatio="none"
                className={styles.demReliefImage}
              />
            </g>
          )}

          {mapLayer === 'regions' && (
            <g
              clipPath="url(#chinaLandClip)"
              style={{ mixBlendMode: 'multiply' }}
              aria-label="诗词地域示意"
            >
              {POETRY_REGIONS.map((region) => (
                <path
                  key={region.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${region.name} · 诗词地域示意`}
                  d={ringToPath(region.outline.map((p) => [...p]))}
                  fill={region.color}
                  fillOpacity={
                    !selectedRegionId ? 0.28 : selectedRegionId === region.id ? 0.38 : 0.1
                  }
                  stroke={selectedRegionId === region.id ? region.color : 'none'}
                  strokeWidth=".7"
                  onClick={() => onSelectRegion?.(region.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      onSelectRegion?.(region.id);
                    }
                  }}
                >
                  <title>{region.name} · 地域示意</title>
                </path>
              ))}
            </g>
          )}
          {/* Layer 1: Natural Earth China rivers & lakes (clipped cleanly inside China border) */}
          {showNature && (
            <g className={styles.natureLayer} pointerEvents="none">
              <g clipPath={provincePaths.length > 0 ? 'url(#chinaLandClip)' : undefined}>
                {lakePaths.map((lake) => (
                  <path key={lake.id} d={lake.d} className={styles.lakePoly} />
                ))}
                {/* Soft ink-wash river aura for main rivers */}
                {riverPaths
                  .filter((riv) => riv.isMain)
                  .map((riv) => (
                    <path
                      key={`glow-${riv.id}`}
                      d={riv.d}
                      className={riv.isYellow ? styles.yellowRiverGlow : styles.yangtzeRiverGlow}
                    />
                  ))}
                {riverPaths.map((riv) => (
                  <path
                    key={riv.id}
                    d={riv.d}
                    data-zoomed={transform.scale >= 1.45 ? 'true' : 'false'}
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

              {/* Layered Song blue-green mountain ranges (LOD reveals secondary mountains on zoom) */}
              {visibleMountains.map((mt) => {
                const [mx, my] = projectChina(mt.lng, mt.lat);
                if (isNearActivePlace(mx, my, 48)) return null;
                const isPrimary = POETRY_MOUNTAINS.some((p) => p.id === mt.id);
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
                    <rect x="-18" y="-10" width="36" height="26" fill="transparent" />
                    <path
                      d="M -9 3 L -3.6 -3.8 L 0.5 1.4 L 4.4 -2.8 L 9.2 3 Z"
                      className={styles.mountainPeakBack}
                    />
                    <path
                      d="M -6.8 3.2 L -1.8 -4.4 L 1.6 1.2 L 4.4 -2.2 L 7.6 3.2"
                      className={styles.mountainGlyph}
                    />
                    <text
                      x="0"
                      y="12"
                      textAnchor="middle"
                      className={isPrimary ? styles.mountainLabel : styles.mountainLabelSecondary}
                    >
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

          {/* Layer 3: LOD-aware ambient poetry landmarks with automatic screen-space clustering */}
          {showStars && (
            <g className={styles.starLayer}>
              {starClusters.map((cluster) => {
                if (cluster.items.length >= 2) {
                  const isClusterHovered = hoveredCluster?.id === cluster.id;
                  const sampleNames = cluster.items
                    .slice(0, 4)
                    .map((it) => it.entry.name)
                    .join('、');
                  const extra = cluster.items.length > 4 ? `等 ${cluster.items.length} 处` : '';
                  const radius = cluster.items.length >= 6 ? 10.5 : 8.8;
                  return (
                    <g
                      key={cluster.id}
                      data-geo-marker="true"
                      className={styles.clusterGroup}
                      transform={`translate(${cluster.x.toFixed(1)}, ${cluster.y.toFixed(1)}) scale(${invScale.toFixed(3)})`}
                      onMouseEnter={() => setHoveredCluster(cluster)}
                      onMouseLeave={() =>
                        setHoveredCluster((prev) => (prev?.id === cluster.id ? null : prev))
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        setHoveredCluster(null);
                        zoomToPoint(
                          cluster.x,
                          cluster.y,
                          Math.min(3.1, Math.max(transform.scale * 1.65, 2.35)),
                        );
                      }}
                    >
                      <circle
                        r={radius + (isClusterHovered ? 4 : 2.5)}
                        className={styles.clusterHalo}
                        data-hovered={isClusterHovered ? 'true' : 'false'}
                      />
                      <circle
                        r={radius}
                        className={styles.clusterCircle}
                        data-hovered={isClusterHovered ? 'true' : 'false'}
                      />
                      <text x="0" y="3.3" textAnchor="middle" className={styles.clusterCount}>
                        {cluster.items.length}
                      </text>
                      <title>{`${sampleNames}${extra} · 点击放大展开`}</title>
                    </g>
                  );
                }

                const { entry, x, y } = cluster.items[0];
                const isStarHovered = hoveredStar?.id === entry.id;
                const isDeepZoom = transform.scale >= 2.15;
                const showLabel = isStarHovered || (isDeepZoom && !isNearActivePlace(x, y, 56));
                return (
                  <g
                    key={`star-${entry.id}`}
                    data-geo-marker="true"
                    className={styles.starGroup}
                    transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${invScale.toFixed(3)})`}
                    onMouseEnter={() => setHoveredStar(entry)}
                    onMouseLeave={() =>
                      setHoveredStar((prev) => (prev?.id === entry.id ? null : prev))
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onSelectStarLandmark) onSelectStarLandmark(entry);
                    }}
                  >
                    {/* Ancient woodblock cartographic glyph by category (回/◇/△/◎/●) */}
                    {isDeepZoom ? (
                      <>
                        <circle
                          r={isStarHovered ? 6.4 : 5.2}
                          className={styles.starBadge}
                          data-hovered={isStarHovered ? 'true' : 'false'}
                        />
                        {renderCategoryMicroGlyph(entry.category, isStarHovered)}
                      </>
                    ) : entry.category === 'city' ? (
                      <g>
                        <rect
                          x={isStarHovered ? -4.2 : -3.2}
                          y={isStarHovered ? -4.2 : -3.2}
                          width={isStarHovered ? 8.4 : 6.4}
                          height={isStarHovered ? 8.4 : 6.4}
                          rx="0.8"
                          fill="#fbf7ec"
                          stroke={isStarHovered ? '#9c3426' : '#96372a'}
                          strokeWidth="1.25"
                        />
                        <rect
                          x="-1.3"
                          y="-1.3"
                          width="2.6"
                          height="2.6"
                          fill={isStarHovered ? '#9c3426' : '#96372a'}
                        />
                      </g>
                    ) : entry.category === 'frontier' ? (
                      <rect
                        x={isStarHovered ? -3.4 : -2.6}
                        y={isStarHovered ? -3.4 : -2.6}
                        width={isStarHovered ? 6.8 : 5.2}
                        height={isStarHovered ? 6.8 : 5.2}
                        transform="rotate(45)"
                        fill="#fbf7ec"
                        stroke={isStarHovered ? '#9c3426' : '#875e34'}
                        strokeWidth="1.3"
                      />
                    ) : entry.category === 'mountain' ? (
                      <polygon
                        points={
                          isStarHovered ? '0,-4.4 4.2,3.2 -4.2,3.2' : '0,-3.4 3.2,2.4 -3.2,2.4'
                        }
                        fill={isStarHovered ? '#9c3426' : '#355c4b'}
                        stroke="#fbf7ec"
                        strokeWidth="1.1"
                      />
                    ) : entry.category === 'water' ? (
                      <g>
                        <circle
                          r={isStarHovered ? 4.4 : 3.2}
                          fill="#fbf7ec"
                          stroke={isStarHovered ? '#9c3426' : '#346278'}
                          strokeWidth="1.2"
                        />
                        <circle r="1.2" fill={isStarHovered ? '#9c3426' : '#346278'} />
                      </g>
                    ) : (
                      <circle
                        r={isStarHovered ? 4.2 : 2.6}
                        className={styles.starDot}
                        data-hovered={isStarHovered ? 'true' : 'false'}
                      />
                    )}
                    {showLabel && (
                      <text
                        x={isDeepZoom ? 8.5 : 6.5}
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
                  if (!from || !to || routeProgress(journey, to.place.id) === 'future') return null;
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
                  const isActive = journey
                    ? routeProgress(journey, to.place.id) === 'current'
                    : !isMultiStop ||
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
                <g
                  key={`route-${idx}`}
                  style={
                    {
                      '--route-color':
                        journey?.stops[places[route.toIndex]?.id]?.color ?? '#9c3426',
                    } as React.CSSProperties
                  }
                >
                  {isActive ? (
                    <>
                      <path d={d} className={styles.routeUnder} />
                      <path
                        d={d}
                        className={styles.routeFlow}
                        style={{ stroke: 'var(--route-color)' }}
                      />
                      {route.label && (
                        <text
                          x={mx.toFixed(1)}
                          y={labelY.toFixed(1)}
                          textAnchor="middle"
                          className={styles.routeLabel}
                          style={{
                            fill: 'var(--route-color)',
                            fontSize: `${Math.max(8.5, 10.5 * invScale).toFixed(1)}px`,
                          }}
                        >
                          {route.label} · 示意连线
                        </text>
                      )}
                    </>
                  ) : (
                    <path
                      d={d}
                      className={styles.routeMuted}
                      style={{ stroke: 'var(--route-color)' }}
                    />
                  )}
                </g>
              ));
            })()}
          </g>

          {/* Layer 5: Active poem primary place markers */}
          <g className={styles.markers}>
            {(() => {
              const isCompactJourney = mappedPlaces.length >= 4;
              const orderedMarkers = mappedPlaces
                .filter(
                  ({ place }) =>
                    !journey || (journey.stops[place.id]?.index ?? Infinity) <= journey.activeIndex,
                )
                .sort((a, b) => {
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
                    role="button"
                    tabIndex={0}
                    aria-label={`${place.ancientName} ${journey?.stops[place.id]?.label ?? ''}`}
                    aria-current={isSelected ? 'step' : undefined}
                    className={styles.markerGroup}
                    transform={`translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${invScale.toFixed(3)})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectPlace(place.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        onSelectPlace(place.id);
                      }
                    }}
                    onMouseEnter={() => setHoveredMarkerId(place.id)}
                    onMouseLeave={() =>
                      setHoveredMarkerId((prev) => (prev === place.id ? null : prev))
                    }
                  >
                    {isSelected && <circle r={isCompactJourney ? 11.5 : 10} fill={meta.ring} />}
                    <circle
                      r={isCompactJourney ? (isSelected ? 7.8 : 6.4) : isSelected ? 5.6 : 4.2}
                      fill={
                        journey?.stops[place.id]?.color ?? (isSelected ? '#9c3426' : meta.color)
                      }
                      stroke="#fbf7ec"
                      strokeWidth={isSelected ? '2' : '1.6'}
                    />
                    {isCompactJourney && (
                      <text x="0" y="3" textAnchor="middle" className={styles.markerStepNum}>
                        {index + 1}
                      </text>
                    )}

                    {/* Borderless Song editorial label with crisp parchment halo (no heavy pills) */}
                    {isProminent ? (
                      <g transform={`translate(${isCompactJourney ? 12 : 9}, ${labelOffsetY + 3})`}>
                        <text
                          x="0"
                          y="0"
                          className={isSelected ? styles.markerTextSelected : styles.markerText}
                        >
                          {place.ancientName}
                        </text>
                        {isSelected && (
                          <line
                            x1="0"
                            y1="4.5"
                            x2={Math.max(36, place.ancientName.length * 12.5)}
                            y2="4.5"
                            stroke="#9c3426"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                          />
                        )}
                      </g>
                    ) : (
                      <text x="10" y={hasClosePrev ? 13 : 3.5} className={styles.markerTextCompact}>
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
            {hoveredCluster
              ? `${hoveredCluster.items
                  .slice(0, 4)
                  .map((it) => it.entry.name)
                  .join(
                    '、',
                  )}${hoveredCluster.items.length > 4 ? `等 ${hoveredCluster.items.length} 处` : ''} · 点击放大展开`
              : hoveredStar
                ? `${hoveredStar.name}（今${hoveredStar.modernName}）· 点击探索当地诗词`
                : hoveredProvince
                  ? `${hoveredProvince} · 点击可反查当地诗词`
                  : '滚轮缩放 · 拖拽漫游 · 点击数字簇展开名城'}
          </span>
        </div>

        <div className={styles.layerToggles} role="group" aria-label="舆图图层开关">
          {themePalette && onCyclePalette && (
            <button
              type="button"
              className={styles.layerBtn}
              data-active={paletteMode !== 'plain' ? 'true' : 'false'}
              onClick={onCyclePalette}
              title={
                paletteMode === 'plain'
                  ? '点击开启随诗智能设色（可循环切换 5 套古籍矿物色板）'
                  : `当前设色：${themePalette.name}（${themePalette.subtitle}）· 点击切换下一套设色`
              }
            >
              {paletteMode === 'plain'
                ? '素宣原色'
                : paletteMode === 'auto'
                  ? `随诗·${themePalette.name}`
                  : themePalette.name}
            </button>
          )}
          {onSwitchTo3D && (
            <button
              type="button"
              className={styles.layerBtn}
              data-active="false"
              onClick={onSwitchTo3D}
            >
              3D 沙盘
            </button>
          )}
          <button
            type="button"
            className={styles.layerBtn}
            data-active={showRelief ? 'true' : 'false'}
            onClick={() => setShowRelief((v) => !v)}
          >
            高程地形
          </button>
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
