import { POETRY_GEO_LANDMARKS, type GeoCategory } from './geo-gazetteer';

export const PHOTO_POLICY_VERSION = 'atlas-reviewed-v1';
export interface GeoPhoto {
  readonly id: string;
  readonly imageUrl: string;
  readonly source: 'amap' | 'baike' | 'wikipedia' | 'upload' | 'news';
  readonly caption: string;
  readonly pageUrl: string;
  readonly poiName: string;
  readonly review: 'human' | 'vision';
}
export interface PhotoProfile {
  readonly key: string;
  readonly name: string;
  readonly modernName: string;
  readonly city: string;
  readonly province: string;
  readonly queries: readonly string[];
  readonly matchNames: readonly string[];
  readonly subject: string;
}
export interface PhotoReview {
  readonly id: string;
  readonly photograph: boolean;
  readonly subjectMatches: boolean;
  readonly excludedDominant: boolean;
  readonly quality: number;
}
const EXCLUDED =
  /停车|汽车|购物|商场|酒店|宾馆|民宿|餐厅|游客中心|售票|广告|二维码|导览图|门票|雕塑|纪念品|合影|游客照/;
const SUBJECTS: Record<GeoCategory, string> = {
  city: '古城整体风貌、传统街巷与建筑；避免现代商业街和单体雕塑',
  mountain: '山体、山脊、山林或云雾远景；山体应为画面主体，避免门牌与建筑特写',
  water: '江河湖海的开阔水面与两岸地貌；避免岸边设施特写',
  frontier: '对应地点的遗址、关隘、荒漠戈壁及周围地貌',
  landmark: '对应名胜本体及其整体环境，避免题字、招牌和纪念物特写',
};
const CUSTOM: Record<string, { queries: string[]; subject: string; matchNames?: string[] }> = {
  'gusu-suzhou': {
    queries: ['平江路历史街区', '山塘街', '苏州古城'],
    matchNames: ['平江路', '平江历史街区', '山塘街', '苏州古城'],
    subject: '苏州古城的水巷、古桥与沿河传统民居，水巷和古城环境为主体',
  },
  fengqiao: {
    queries: ['枫桥'],
    matchNames: ['枫桥'],
    subject: '苏州枫桥桥体与河道的整体景观，必须看见桥；避免雕塑、题字石碑与寺院代替桥',
  },
  'hanshan-temple': { queries: ['寒山寺'], subject: '寒山寺寺院、佛塔、钟楼或院落的整体景观' },
  'tianmu-mountain': {
    queries: ['天姥山', '天姥山风景名胜区'],
    subject: '天姥山山体、山脊或云雾山林远景，山体为主体；寺庙、楼阁、石碑和路牌不能作为主体',
  },
};
const clean = (s: string) =>
  s
    .replace(/[·\s/、]/g, '')
    .replace(/城外$/u, '城')
    .trim();
function cityOf(location: string): string {
  const municipality = location.match(/^(北京|天津|上海|重庆)(?:市)?/u)?.[1];
  if (municipality) return `${municipality}市`;
  return (
    location.replace(/^.*?(?:省|自治区|特别行政区)/u, '').match(/^([^省区/]{2,7}?市)/u)?.[1] ?? ''
  );
}
function compatibleLocation(expected: string, supplied: string): boolean {
  if (!supplied.trim()) return true;
  const province = (s: string) => s.match(/^(.+?(?:省|自治区|特别行政区))/u)?.[1];
  const a = province(expected),
    b = province(supplied);
  if (a && b && a !== b) return false;
  const cityA = cityOf(expected),
    cityB = cityOf(supplied);
  return !(cityA && cityB && cityA !== cityB);
}
export function resolvePhotoProfile(
  place: string,
  modernName = '',
  scenicQuery = '',
): PhotoProfile {
  const parts = place
    .split(/[·\s/、]+/u)
    .filter(Boolean)
    .reverse();
  // Xianglu peak is a specific target, never silently replace it with Sandiequan.
  if (
    place.includes('香炉峰') &&
    /庐山|江西|九江/.test(`${place}|${modernName}`) &&
    compatibleLocation('江西省九江市', modernName)
  )
    return {
      key: 'lushan-xianglu',
      name: '庐山香炉峰',
      modernName: '江西省九江市庐山香炉峰',
      city: '九江市',
      province: '江西省',
      queries: ['庐山香炉峰'],
      matchNames: ['香炉峰'],
      subject: SUBJECTS.mountain,
    };
  const matchedAnchor =
    POETRY_GEO_LANDMARKS.find((p) =>
      [p.name, ...p.ancientNames].some((n) => clean(n) === clean(place)),
    ) ??
    parts
      .map((part) =>
        POETRY_GEO_LANDMARKS.find((p) =>
          [p.name, ...p.ancientNames].some((n) => clean(n) === clean(part)),
        ),
      )
      .find(Boolean);
  const anchor =
    matchedAnchor && compatibleLocation(matchedAnchor.modernName, modernName)
      ? matchedAnchor
      : undefined;
  const leaf = parts[0] ?? place.trim();
  // Coordinate aliases can describe nearby sights; photo subjects stay exact.
  if (anchor && leaf !== anchor.name && /山|峰|湖|江|河|桥|寺|楼|塔|关|巷/.test(leaf)) {
    const category: GeoCategory = /山|峰/.test(leaf)
      ? 'mountain'
      : /江|河|湖|海/.test(leaf)
        ? 'water'
        : 'landmark';
    return {
      key: `${anchor.id}:${leaf}`,
      name: leaf,
      modernName: modernName || anchor.modernName,
      city: cityOf(anchor.modernName),
      province: anchor.province,
      queries: [leaf],
      matchNames: [leaf],
      subject: leaf.includes('桥') ? '对应古桥桥体与河道的整体景观' : SUBJECTS[category],
    };
  }
  const custom = anchor ? CUSTOM[anchor.id] : undefined;
  const name = anchor?.name ?? place.trim();
  const location = anchor?.modernName ?? modernName;
  const category =
    anchor?.category ??
    (/山|峰|岭/.test(name) ? 'mountain' : /江|河|湖|海/.test(name) ? 'water' : 'landmark');
  const queries = custom?.queries ?? [name];
  // A verse-generated hint is accepted only when it still names the exact target.
  if (
    !anchor &&
    scenicQuery &&
    name.length >= 2 &&
    scenicQuery.includes(name) &&
    !EXCLUDED.test(scenicQuery)
  )
    queries.push(scenicQuery);
  return {
    key: anchor?.id ?? `${name}|${modernName.trim()}`,
    name,
    modernName: location,
    city: cityOf(location),
    province: anchor?.province ?? location.match(/^(.+?(?:省|自治区))/u)?.[1] ?? '',
    queries: [...new Set(queries)].filter((q) => q.length >= 2).slice(0, 3),
    matchNames: custom?.matchNames ?? [name],
    subject: custom?.subject ?? SUBJECTS[category],
  };
}
export function matchesPhotoPoi(
  profile: PhotoProfile,
  poi: { name: string; city?: string; province?: string },
): boolean {
  if (EXCLUDED.test(poi.name)) return false;
  if (profile.city && poi.city && !poi.city.includes(profile.city)) return false;
  if (profile.province && poi.province && !poi.province.includes(profile.province)) return false;
  return profile.matchNames.some((n) => n.length >= 2 && clean(poi.name).includes(clean(n)));
}
export function selectReviewedPhotos(
  candidates: readonly GeoPhoto[],
  reviews: readonly PhotoReview[],
  blocked: readonly string[],
): GeoPhoto[] {
  const seen = new Set(blocked);
  const verdicts = new Map(reviews.map((r) => [r.id, r]));
  return [...candidates]
    .sort((a, b) => (verdicts.get(b.id)?.quality ?? 0) - (verdicts.get(a.id)?.quality ?? 0))
    .filter((p) => {
      const r = verdicts.get(p.id);
      if (
        seen.has(p.id) ||
        EXCLUDED.test(p.caption) ||
        !r?.photograph ||
        !r.subjectMatches ||
        r.excludedDominant ||
        r.quality < 0.7 ||
        r.quality > 1
      )
        return false;
      seen.add(p.id);
      return true;
    })
    .slice(0, 4)
    .map((p) => ({ ...p, review: 'vision' }));
}
