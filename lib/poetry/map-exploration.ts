import { POET_STAGE_META, type PoetItinerary, type PoetLifeStage } from './poet-itineraries';
import type { GeoPlaceResult } from './geo-gazetteer';

export type PoetryMapLayer = 'regions' | 'journey' | 'plain';
export interface PoetryRegion {
  id: string;
  name: string;
  color: string;
  description: string;
  outline: readonly (readonly [number, number])[];
}

// Original schematic polygons for the existing 2D exploration layer.
export const POETRY_REGIONS: readonly PoetryRegion[] = [
  {
    id: 'frontier',
    name: '西北边塞',
    color: '#a4824c',
    description: '河西、西域与塞外诗歌的探索入口。',
    outline: [
      [73, 36],
      [90, 36],
      [99, 34],
      [103, 35],
      [108, 38],
      [116, 41],
      [121, 45],
      [115, 50],
      [98, 50],
      [73, 48],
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
      [131, 47],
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
      [124, 32],
      [123, 25],
      [119, 24],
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
      [105, 20],
      [109, 25],
      [115, 25],
      [119, 24],
      [119, 18],
      [111, 17],
      [105, 20],
    ],
  },
];

export function containsRegion(region: PoetryRegion, lng: number, lat: number): boolean {
  let inside = false;
  const points = region.outline;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i],
      [xj, yj] = points[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function regionForPlace(place: Pick<GeoPlaceResult, 'lng' | 'lat'>) {
  if (place.lng === null || place.lat === null) return undefined;
  return POETRY_REGIONS.find((region) => containsRegion(region, place.lng!, place.lat!));
}

export interface MapJourney {
  showAll?: boolean;
  singleSegment?: boolean;
  highlightedStopIds?: readonly string[];
  activeIndex: number;
  overview?: boolean;
  stops: Readonly<Record<string, { index: number; color: string; label: string }>>;
}

export function activeJourneyRoute<T extends { readonly fromIndex: number; readonly toIndex: number }>(
  routes: readonly T[],
  activeIndex: number,
): T | undefined {
  // The first stop is the journey's departure point. There is no completed
  // segment to show until the user advances to a later stop.
  if (activeIndex <= 0) return undefined;
  return (
    routes.find((route) => route.toIndex === activeIndex) ??
    routes.find((route) => route.fromIndex === activeIndex)
  );
}

export function buildMapJourney(
  itinerary: PoetItinerary,
  activeStopId: string | null,
  overview = false,
): MapJourney {
  const foundIdx = itinerary.stops.findIndex((stop) => stop.id === activeStopId);
  return {
    activeIndex: overview ? Math.max(0, itinerary.stops.length - 1) : Math.max(0, foundIdx),
    overview,
    stops: Object.fromEntries(
      itinerary.stops.map((stop, index) => [
        stop.id,
        {
          index,
          color: POET_STAGE_META[stop.stage].color,
          label: POET_STAGE_META[stop.stage].label,
        },
      ]),
    ),
  };
}

export function routeProgress(journey: MapJourney | undefined, destinationId: string) {
  if (!journey) return 'current';
  if (journey.overview) return 'past';
  const index = journey.stops[destinationId]?.index;
  if (journey.singleSegment && !journey.showAll) {
    if (index === journey.activeIndex) return 'current';
    return 'future';
  }
  if (journey.highlightedStopIds?.includes(destinationId)) return 'current';
  if (journey.showAll && index !== undefined && index > journey.activeIndex) return 'past';
  if (index === undefined || index > journey.activeIndex) return 'future';
  return index === journey.activeIndex ? 'current' : 'past';
}

/** Preserve source date ranges and never manufacture years for undated stops. */
export function buildStopChronicles(itinerary: PoetItinerary) {
  const birth = Number(itinerary.lifespan.match(/\d{3,4}/)?.[0]) || null;
  return itinerary.stops.map((stop, stopIndex) => {
    const years = stop.yearLabel.match(/(?<!\d)\d{3,4}(?!\d)/gu) ?? [];
    const match = stop.yearLabel.match(/(?<!\d)(\d{3,4})\s*年/u);
    const year =
      match && years.length === 1 && !/约|前后|左右|[—–~～至]|\d\s*-\s*\d/u.test(stop.yearLabel)
        ? Number(match[1])
        : null;
    const age = year && birth ? year - birth + 1 : null;
    return {
      stopIndex,
      year,
      ageLabel: age && age > 0 && age < 110 ? `约${age}岁` : '',
      dateLabel: stop.yearLabel || '年代未详',
    };
  });
}

export const POET_STAGE_ORDER: readonly PoetLifeStage[] = [
  'youth',
  'travel',
  'official',
  'exile',
  'recluse',
];

export type RouteTravelMode = 'walker' | 'boat';

const WATERWAY_ROUTE_CUE_RE = /(?:舟|船|泛|渡|顺流|东下|下江陵|运河|扁舟|轻舟|江行)/u;
const OVERLAND_PLACE_RE =
  /(?:长安|洛阳|咸阳|渭城|阳关|玉门|凉州|敦煌|居延|天山|祁连|天姥|剑阁|泰山|太行|嵩山|华山|衡山|恒山|终南|中条|潼关|函谷|武威|酒泉|张掖|陇|朔方|榆林|幽州|燕山|咸宁|凤翔|密州|徐州|定州|惠州|儋州)/u;
const WATERWAY_CORRIDOR_RE =
  /(?:白帝|奉节|三峡|巫峡|巴峡|夔州|江陵|荆州|荆门|黄鹤楼|武昌|汉阳|江夏|赤壁|黄州|岳阳|洞庭|浔阳|九江|采石|当涂|金陵|南京|扬州|广陵|镇江|京口|润州|瓜洲|姑苏|寒山寺|苏州|太湖|杭州|西湖|钱塘|越州|绍兴|会稽|漓江|桂林|峨眉|乐山|岷江|宜宾|渝州|重庆|潇湘|永州|潭州|长沙|鄱阳|滕王阁|南昌|洪州|富春|桐庐|严陵|松江|嘉兴|湖州|秋浦|池州)/u;

/** Classify a poem or poet route leg as overland scholar walk vs. river/lake skiff. */
export function classifyRouteTravelMode(
  route: { readonly label?: string; readonly distanceNote?: string },
  from: Pick<GeoPlaceResult, 'ancientName' | 'modernName' | 'category'>,
  to: Pick<GeoPlaceResult, 'ancientName' | 'modernName' | 'category'>,
): RouteTravelMode {
  const routeText = `${route.label ?? ''} ${route.distanceNote ?? ''}`;
  if (WATERWAY_ROUTE_CUE_RE.test(routeText)) return 'boat';

  const fromText = `${from.ancientName} ${from.modernName}`;
  const toText = `${to.ancientName} ${to.modernName}`;
  if (
    from.category === 'frontier' ||
    to.category === 'frontier' ||
    OVERLAND_PLACE_RE.test(fromText) ||
    OVERLAND_PLACE_RE.test(toText)
  ) {
    return 'walker';
  }

  if (
    from.category === 'water' ||
    to.category === 'water' ||
    (WATERWAY_CORRIDOR_RE.test(fromText) && WATERWAY_CORRIDOR_RE.test(toText))
  ) {
    return 'boat';
  }

  return 'walker';
}
