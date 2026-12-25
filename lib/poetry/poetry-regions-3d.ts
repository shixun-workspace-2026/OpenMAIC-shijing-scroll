import type { GeoPlaceResult } from './geo-gazetteer';
import { containsRegion, type PoetryRegion } from './map-exploration';

// Original schematic exploration regions partition the enclosing [70, 140] ×
// [0, 56] rectangle. Shared edges match exactly; the existing country mask clips
// the excess at render time, including islands. These are not historical borders.
export const POETRY_REGIONS_3D: readonly PoetryRegion[] = [
  {
    id: 'frontier',
    name: '西北边塞',
    color: '#a4824c',
    description: '河西、西域与塞外诗歌的探索入口。',
    outline: [
      [70, 36],
      [90, 36],
      [98, 38],
      [103, 38],
      [103, 35],
      [108, 38],
      [112, 39],
      [116, 41],
      [121, 45],
      [121, 56],
      [70, 56],
    ],
  },
  {
    id: 'bashu',
    name: '巴蜀',
    color: '#56876b',
    description: '以蜀地、成都与三峡上游为线索，赏读山川行旅。',
    outline: [
      [96, 27],
      [104, 26],
      [109.5, 29],
      [109.5, 32.7],
      [104, 34.5],
      [99, 34],
      [96, 32],
    ],
  },
  {
    id: 'guanzhong',
    name: '关中河洛',
    color: '#b39244',
    description: '围绕长安、洛阳与关中河洛的都城、怀古和宦游诗。',
    outline: [
      [103, 35],
      [104, 34.5],
      [109.5, 32.7],
      [114.5, 32.7],
      [115, 36.5],
      [112, 39],
      [108, 38],
    ],
  },
  {
    id: 'yanzhao',
    name: '燕赵齐鲁',
    color: '#b36f58',
    description: '燕赵齐鲁的登临、边塞、怀古与交游诗。',
    outline: [
      [112, 39],
      [115, 36.5],
      [114.5, 32.7],
      [119.5, 34.5],
      [123, 40],
      [121, 45],
      [116, 41],
    ],
  },
  {
    id: 'jingchu',
    name: '荆楚',
    color: '#548b9b',
    description: '以江汉、洞庭和潇湘为线索，探索江湖与贬谪诗。',
    outline: [
      [109.5, 32.7],
      [114.5, 32.7],
      [116, 30],
      [115, 25],
      [109, 25],
      [108, 28],
      [109.5, 29],
    ],
  },
  {
    id: 'jiangnan',
    name: '江南吴越',
    color: '#559c98',
    description: '金陵、姑苏、杭州与吴越山水中的诗词。',
    outline: [
      [114.5, 32.7],
      [119.5, 34.5],
      [140, 34.5],
      [140, 32],
      [124, 32],
      [120, 29],
      [117, 26],
      [115, 25],
      [116, 30],
    ],
  },
  {
    id: 'lingnan',
    name: '岭南',
    color: '#8e7c9f',
    description: '围绕岭南与海南的山海、风物和南行诗词。',
    outline: [
      [105, 0],
      [105, 22],
      [109, 25],
      [115, 25],
      [119, 24],
      [119, 0],
    ],
  },
  {
    id: 'qingzang',
    name: '青藏高原',
    color: '#788f9b',
    description: '青藏高原的雪山、河源与高地风物。',
    outline: [
      [70, 36],
      [90, 36],
      [98, 38],
      [103, 38],
      [103, 35],
      [104, 34.5],
      [99, 34],
      [96, 32],
      [96, 27],
      [98, 26],
      [98, 0],
      [70, 0],
    ],
  },
  {
    id: 'yungui',
    name: '云贵山地',
    color: '#9a8065',
    description: '云贵山地的峰岭、古道与西南行旅。',
    outline: [
      [96, 27],
      [104, 26],
      [109.5, 29],
      [108, 28],
      [109, 25],
      [105, 22],
      [105, 0],
      [98, 0],
      [98, 26],
    ],
  },
  {
    id: 'dongbei',
    name: '东北辽海',
    color: '#827a9b',
    description: '辽东、松花江与东北山海的风物和行旅诗。',
    outline: [
      [121, 56],
      [140, 56],
      [140, 34.5],
      [119.5, 34.5],
      [123, 40],
      [121, 45],
    ],
  },
  {
    id: 'mintai',
    name: '闽台山海',
    color: '#b08370',
    description: '闽台及东南沿海的山海、港湾与岛屿诗词。',
    outline: [
      [124, 32],
      [120, 29],
      [117, 26],
      [115, 25],
      [119, 24],
      [119, 0],
      [140, 0],
      [140, 32],
    ],
  },
];

export function regionForPlace3D(place: Pick<GeoPlaceResult, 'lng' | 'lat'>) {
  if (place.lng === null || place.lat === null) return undefined;
  return POETRY_REGIONS_3D.find((region) => containsRegion(region, place.lng!, place.lat!));
}

export function regionDossierAfterPlaceSelection(
  openRegionId: string | null,
  place: Pick<GeoPlaceResult, 'lng' | 'lat'> | null | undefined,
): string | null {
  // Follow the selected place without reopening a dismissed dossier.
  return openRegionId && place ? (regionForPlace3D(place)?.id ?? null) : null;
}
