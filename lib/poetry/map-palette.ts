import type {
  GeoPlaceResult,
  PoetryGeographyAnalysis,
  SceneryTheme,
} from '@/lib/poetry/geo-gazetteer';
import type { PoetItinerary, PoetLifeStage } from '@/lib/poetry/poet-itineraries';

export type MapPaletteId =
  | 'tang-ochre'
  | 'song-celadon'
  | 'cold-indigo'
  | 'bamboo-ink'
  | 'antique-sandal';

export interface MapThemePalette {
  readonly id: MapPaletteId;
  readonly name: string;
  readonly subtitle: string;
  /** Subtle ambient wash across the whole map so the entire scroll shifts mood */
  readonly ambientTint: string;
  /** Cultural region wash (neighboring provinces of the same poetic region) */
  readonly regionTint: string;
  /** Visited / related provinces mineral pigment */
  readonly visitedTint: string;
  /** Rich, unmistakable mineral pigment for the active focused province */
  readonly focusTint: string;
  /** 3D side-wall tint multiplier */
  readonly sideTint: string;
  /** Focused province border accent */
  readonly borderAccent: string;
  /** Swatch hex for UI badge */
  readonly swatch: string;
}

export const MAP_THEME_PALETTES: Record<MapPaletteId, MapThemePalette> = {
  'tang-ochre': {
    id: 'tang-ochre',
    name: '盛唐赭红',
    subtitle: '雄浑壮游 · 边塞江河',
    ambientTint: '#f7ece2',
    regionTint: '#ecc8b3',
    visitedTint: '#e3ac8e',
    focusTint: '#d68964',
    sideTint: '#e8c4b4',
    borderAccent: '#8f3322',
    swatch: '#c45b3e',
  },
  'song-celadon': {
    id: 'song-celadon',
    name: '宋瓷天青',
    subtitle: '烟雨江南 · 澄澈清润',
    ambientTint: '#eef5f1',
    regionTint: '#c9e4d7',
    visitedTint: '#a7d4c0',
    focusTint: '#7ec0a5',
    sideTint: '#d0ece0',
    borderAccent: '#235c47',
    swatch: '#3e8a6e',
  },
  'cold-indigo': {
    id: 'cold-indigo',
    name: '寒江远黛',
    subtitle: '清冷孤绝 · 贬谪秋思',
    ambientTint: '#edf1f6',
    regionTint: '#c8d6e6',
    visitedTint: '#a6bdd6',
    focusTint: '#80a1c4',
    sideTint: '#cbd9e8',
    borderAccent: '#2f4b69',
    swatch: '#4c6f94',
  },
  'bamboo-ink': {
    id: 'bamboo-ink',
    name: '松烟竹青',
    subtitle: '空山幽林 · 田园归隐',
    ambientTint: '#f1f5ec',
    regionTint: '#d2e3c7',
    visitedTint: '#b4d1a3',
    focusTint: '#8fb97a',
    sideTint: '#d8e8ce',
    borderAccent: '#3d5e37',
    swatch: '#5a874f',
  },
  'antique-sandal': {
    id: 'antique-sandal',
    name: '古籍檀金',
    subtitle: '帝都怀古 · 沧桑青史',
    ambientTint: '#f7f1e3',
    regionTint: '#ead6b3',
    visitedTint: '#dfc08d',
    focusTint: '#cfa260',
    sideTint: '#eddcb8',
    borderAccent: '#7d5724',
    swatch: '#b8863d',
  },
};

export const MAP_PALETTE_ORDER: readonly MapPaletteId[] = [
  'tang-ochre',
  'song-celadon',
  'cold-indigo',
  'bamboo-ink',
  'antique-sandal',
];

export interface ProvinceTintSpec {
  readonly fill: string;
  readonly sideTint: string;
  readonly borderAccent: string;
  readonly isFocus: boolean;
}

/** Macro cultural regions so a poem softly tints its surrounding cultural sphere */
const CULTURAL_REGIONS: readonly (readonly string[])[] = [
  ['江苏省', '浙江省', '安徽省', '上海市', '江西省'], // 江南吴越
  ['陕西省', '山西省', '河南省', '甘肃省', '宁夏回族自治区'], // 关中河洛
  ['四川省', '重庆市', '湖北省', '湖南省'], // 巴蜀荆楚
  ['新疆维吾尔自治区', '青海省', '甘肃省', '内蒙古自治区'], // 西域边塞
  ['山东省', '河北省', '北京市', '天津市'], // 燕赵齐鲁
  ['广东省', '广西壮族自治区', '福建省', '海南省'], // 岭南闽粤
];

function getCulturalNeighbors(province: string): readonly string[] {
  const found = CULTURAL_REGIONS.find((group) => group.includes(province));
  return found ?? [];
}

const STAGE_TO_PALETTE: Record<PoetLifeStage, MapPaletteId> = {
  youth: 'bamboo-ink',
  travel: 'tang-ochre',
  official: 'antique-sandal',
  exile: 'cold-indigo',
  recluse: 'song-celadon',
};

const THEME_TO_PALETTE: Record<SceneryTheme, MapPaletteId> = {
  jiangnan: 'song-celadon',
  frontier: 'tang-ochre',
  mountain: 'bamboo-ink',
  gorge: 'tang-ochre',
  capital: 'antique-sandal',
  lake: 'song-celadon',
};

export function resolvePoemPalette(
  analysis: PoetryGeographyAnalysis,
  selectedPlace: GeoPlaceResult | null,
): MapThemePalette {
  const combined = `${analysis.poem.title} ${analysis.poem.verses.join(' ')} ${analysis.summary}`;
  if (/江雪|登高|枫桥|秋思|夜泊/u.test(analysis.poem.title)) {
    return MAP_THEME_PALETTES['cold-indigo'];
  }
  if (/雪|寒|孤|愁|贬|谪|凄/u.test(combined) && selectedPlace?.sceneryTheme !== 'jiangnan') {
    return MAP_THEME_PALETTES['cold-indigo'];
  }
  if (selectedPlace?.sceneryTheme && THEME_TO_PALETTE[selectedPlace.sceneryTheme]) {
    const key = THEME_TO_PALETTE[selectedPlace.sceneryTheme];
    if (
      key === 'tang-ochre' &&
      /宋/u.test(analysis.poem.dynasty) &&
      selectedPlace.sceneryTheme === 'gorge'
    ) {
      return MAP_THEME_PALETTES['song-celadon'];
    }
    return MAP_THEME_PALETTES[key];
  }
  return /宋/u.test(analysis.poem.dynasty)
    ? MAP_THEME_PALETTES['song-celadon']
    : MAP_THEME_PALETTES['tang-ochre'];
}

export function resolvePoetStagePalette(stage: PoetLifeStage): MapThemePalette {
  return MAP_THEME_PALETTES[STAGE_TO_PALETTE[stage]];
}

export function buildProvinceTintMap(params: {
  readonly mapMode: 'poem' | 'poet';
  readonly analysis: PoetryGeographyAnalysis;
  readonly selectedPlace: GeoPlaceResult | null;
  readonly activeItinerary: PoetItinerary;
  readonly activeStopIndex: number;
  readonly overridePaletteId?: MapPaletteId | null;
}): {
  readonly palette: MapThemePalette;
  readonly provinceTints: Readonly<Record<string, ProvinceTintSpec>>;
} {
  const { mapMode, analysis, selectedPlace, activeItinerary, activeStopIndex, overridePaletteId } =
    params;
  const tints: Record<string, ProvinceTintSpec> = {};

  if (mapMode === 'poet') {
    const currentStop = activeItinerary.stops[activeStopIndex] ?? activeItinerary.stops[0];
    const currentPalette = overridePaletteId
      ? MAP_THEME_PALETTES[overridePaletteId]
      : currentStop
        ? resolvePoetStagePalette(currentStop.stage)
        : MAP_THEME_PALETTES['tang-ochre'];

    // Softly halo the current stop's surrounding cultural region
    const currentPlace = analysis.places[activeStopIndex];
    if (currentPlace?.province) {
      for (const neighbor of getCulturalNeighbors(currentPlace.province)) {
        tints[neighbor] = {
          fill: currentPalette.regionTint,
          sideTint: currentPalette.sideTint,
          borderAccent: currentPalette.borderAccent,
          isFocus: false,
        };
      }
    }

    // Progressively paint every province the poet has reached up to activeStopIndex
    for (let i = 0; i <= activeStopIndex && i < analysis.places.length; i++) {
      const place = analysis.places[i];
      const stop = activeItinerary.stops[i];
      if (!place?.province || !stop) continue;
      const p = overridePaletteId
        ? MAP_THEME_PALETTES[overridePaletteId]
        : resolvePoetStagePalette(stop.stage);
      const isFocus = i === activeStopIndex;
      tints[place.province] = {
        fill: isFocus ? p.focusTint : p.visitedTint,
        sideTint: p.sideTint,
        borderAccent: p.borderAccent,
        isFocus,
      };
    }

    return { palette: currentPalette, provinceTints: tints };
  }

  // Poem mode: tint surrounding cultural region softly + mentioned provinces richly
  const palette = overridePaletteId
    ? MAP_THEME_PALETTES[overridePaletteId]
    : resolvePoemPalette(analysis, selectedPlace);

  if (selectedPlace?.province) {
    for (const neighbor of getCulturalNeighbors(selectedPlace.province)) {
      tints[neighbor] = {
        fill: palette.regionTint,
        sideTint: palette.sideTint,
        borderAccent: palette.borderAccent,
        isFocus: false,
      };
    }
  }

  for (const place of analysis.places) {
    if (!place.province) continue;
    const isFocus = place.id === selectedPlace?.id;
    tints[place.province] = {
      fill: isFocus ? palette.focusTint : palette.visitedTint,
      sideTint: palette.sideTint,
      borderAccent: palette.borderAccent,
      isFocus,
    };
  }
  return { palette, provinceTints: tints };
}
