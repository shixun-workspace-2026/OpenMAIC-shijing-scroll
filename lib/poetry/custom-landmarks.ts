import {
  CHINA_ADMIN_COORDS,
  GEO_CATEGORY_META,
  resolveGeoAnchor,
  type GeoCategory,
  type GeoLandmarkEntry,
  type SceneryTheme,
} from './geo-gazetteer';
import { canonicalProvinceName } from './province-exploration';
import type { LandmarkArchetypeId } from './landmark-archetypes';

export type CustomLandmarkArchetype = LandmarkArchetypeId | 'auto' | 'none';

export interface CustomLandmarkRecord extends GeoLandmarkEntry {
  readonly archetype: CustomLandmarkArchetype;
  readonly photoSubject?: string;
  readonly isCustom: true;
  readonly createdAt?: string;
  readonly updatedAt?: string;
}

export interface CustomLandmarkInput {
  readonly name: string;
  readonly ancientNames?: readonly string[];
  readonly modernName: string;
  readonly province?: string;
  readonly region?: string;
  readonly lng: number;
  readonly lat: number;
  readonly category: GeoCategory;
  readonly archetype?: CustomLandmarkArchetype;
  readonly landform?: string;
  readonly climate?: string;
  readonly sceneryTheme?: SceneryTheme;
  readonly photoSubject?: string;
}

export const CUSTOM_ARCHETYPE_OPTIONS: readonly {
  readonly value: CustomLandmarkArchetype;
  readonly label: string;
  readonly hint: string;
}[] = [
  { value: 'auto', label: '自动匹配 3D 模型', hint: '按名称与分类自动配楼阁/名山/湖潭/城楼' },
  { value: 'pavilion-tower', label: '楼阁 / 台阁', hint: '滕王阁、岳阳楼、望江亭台类' },
  { value: 'city-gate', label: '古城城门楼', hint: '名城、古都、郡县类' },
  { value: 'temple-bell', label: '寺院殿堂与钟架', hint: '古刹、道观、祠庙、庵堂类' },
  { value: 'ferry-pier', label: '临水石埠渡亭', hint: '古渡、码头、水榭类' },
  { value: 'stone-bridge', label: '青石拱桥', hint: '古桥、水乡石桥类' },
  { value: 'frontier-pass', label: '边塞关隘与烽燧', hint: '雄关、塞堡、边城类' },
  { value: 'mountain-peak', label: '宋画青绿名山', hint: '名山、奇峰、崖岭类' },
  { value: 'lake-pond', label: '动态活水湖潭', hint: '湖泊、潭池、江水胜境类' },
  { value: 'none', label: '仅星点标记（不放 3D 模型）', hint: '轻量标注在地形上' },
];

export const CUSTOM_CATEGORY_OPTIONS: readonly {
  readonly value: GeoCategory;
  readonly label: string;
}[] = [
  { value: 'landmark', label: GEO_CATEGORY_META.landmark.label },
  { value: 'city', label: GEO_CATEGORY_META.city.label },
  { value: 'mountain', label: GEO_CATEGORY_META.mountain.label },
  { value: 'water', label: GEO_CATEGORY_META.water.label },
  { value: 'frontier', label: GEO_CATEGORY_META.frontier.label },
];

export const SCENERY_THEME_OPTIONS: readonly {
  readonly value: SceneryTheme;
  readonly label: string;
}[] = [
  { value: 'jiangnan', label: '江南水乡' },
  { value: 'mountain', label: '名山云壑' },
  { value: 'lake', label: '湖光水色' },
  { value: 'capital', label: '古都风华' },
  { value: 'frontier', label: '大漠边关' },
  { value: 'gorge', label: '峡江险峰' },
];

export const CHINA_PICKER_BOUNDS = {
  minLng: 73,
  maxLng: 136,
  minLat: 17.5,
  maxLat: 54.5,
} as const;

export function lngLatToPickerXY(
  lng: number,
  lat: number,
  width: number,
  height: number,
): { readonly x: number; readonly y: number } {
  const x =
    ((lng - CHINA_PICKER_BOUNDS.minLng) /
      (CHINA_PICKER_BOUNDS.maxLng - CHINA_PICKER_BOUNDS.minLng)) *
    width;
  const y =
    ((CHINA_PICKER_BOUNDS.maxLat - lat) /
      (CHINA_PICKER_BOUNDS.maxLat - CHINA_PICKER_BOUNDS.minLat)) *
    height;
  return { x, y };
}

export function pickerXYToLngLat(
  x: number,
  y: number,
  width: number,
  height: number,
): { readonly lng: number; readonly lat: number } {
  const rawLng =
    CHINA_PICKER_BOUNDS.minLng +
    (x / Math.max(1, width)) * (CHINA_PICKER_BOUNDS.maxLng - CHINA_PICKER_BOUNDS.minLng);
  const rawLat =
    CHINA_PICKER_BOUNDS.maxLat -
    (y / Math.max(1, height)) * (CHINA_PICKER_BOUNDS.maxLat - CHINA_PICKER_BOUNDS.minLat);
  const lng = Number(
    Math.min(CHINA_PICKER_BOUNDS.maxLng, Math.max(CHINA_PICKER_BOUNDS.minLng, rawLng)).toFixed(4),
  );
  const lat = Number(
    Math.min(CHINA_PICKER_BOUNDS.maxLat, Math.max(CHINA_PICKER_BOUNDS.minLat, rawLat)).toFixed(4),
  );
  return { lng, lat };
}

export function defaultThemeForCategory(category: GeoCategory): SceneryTheme {
  switch (category) {
    case 'mountain':
      return 'mountain';
    case 'water':
      return 'lake';
    case 'frontier':
      return 'frontier';
    case 'city':
      return 'capital';
    default:
      return 'jiangnan';
  }
}

export interface SuggestedLandmarkPosition {
  readonly lng: number;
  readonly lat: number;
  readonly province: string;
  readonly region: string;
  readonly sceneryTheme: SceneryTheme;
  readonly matchedLabel: string;
}

/**
 * Resolve approximate WGS84 coordinates, province, and region from a place name /
 * modern location string using the built-in China gazetteer & municipal coordinate table.
 */
export function suggestLandmarkPosition(params: {
  readonly name: string;
  readonly modernName?: string;
  readonly province?: string;
  readonly category?: GeoCategory;
}): SuggestedLandmarkPosition | null {
  const name = params.name.trim();
  const modernName = (params.modernName ?? '').trim();
  const province = canonicalProvinceName(params.province ?? '') ?? (params.province ?? '').trim();

  // 1. Direct gazetteer / administrative coordinate match
  const anchor = resolveGeoAnchor({
    ancientName: name,
    modernName,
    province,
    category: params.category ?? 'landmark',
  });
  if (anchor) {
    return {
      lng: Number(anchor.lng.toFixed(4)),
      lat: Number(anchor.lat.toFixed(4)),
      province: canonicalProvinceName(anchor.province) ?? anchor.province,
      region: anchor.region,
      sceneryTheme: anchor.sceneryTheme,
      matchedLabel: anchor.landmark?.name || modernName || name,
    };
  }

  // 2. Scan modernName + name against CHINA_ADMIN_COORDS longest-key-first
  const combined = `${modernName} ${name} ${province}`;
  const candidates = Object.entries(CHINA_ADMIN_COORDS)
    .filter(([key]) => key.length >= 2 && key !== '中原' && combined.includes(key))
    .sort((a, b) => b[0].length - a[0].length);
  const best = candidates[0];
  if (best) {
    const [matchedKey, coords] = best;
    return {
      lng: Number(coords.lng.toFixed(4)),
      lat: Number(coords.lat.toFixed(4)),
      province: canonicalProvinceName(coords.province) ?? coords.province,
      region: coords.region,
      sceneryTheme: coords.theme,
      matchedLabel: matchedKey,
    };
  }

  return null;
}

export function parseAncientNamesText(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[，,、；;\s]+/u)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}
