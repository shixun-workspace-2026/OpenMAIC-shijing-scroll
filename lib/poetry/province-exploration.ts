import { POETRY_GEO_LANDMARKS, type GeoLandmarkEntry } from './geo-gazetteer';

export const PROVINCE_NAMES = [
  '北京市',
  '天津市',
  '河北省',
  '山西省',
  '内蒙古自治区',
  '辽宁省',
  '吉林省',
  '黑龙江省',
  '上海市',
  '江苏省',
  '浙江省',
  '安徽省',
  '福建省',
  '江西省',
  '山东省',
  '河南省',
  '湖北省',
  '湖南省',
  '广东省',
  '广西壮族自治区',
  '海南省',
  '重庆市',
  '四川省',
  '贵州省',
  '云南省',
  '西藏自治区',
  '陕西省',
  '甘肃省',
  '青海省',
  '宁夏回族自治区',
  '新疆维吾尔自治区',
  '台湾省',
  '香港特别行政区',
  '澳门特别行政区',
] as const;

export function shortProvinceName(value: string): string {
  return value.trim().replace(/(?:壮族|回族|维吾尔)?自治区$|特别行政区$|省$|市$/u, '');
}

export function canonicalProvinceName(value: string): string | null {
  const key = shortProvinceName(value);
  return PROVINCE_NAMES.find((name) => shortProvinceName(name) === key) ?? null;
}

export function provinceLandmarks(
  province: string,
  extraLandmarks: readonly GeoLandmarkEntry[] = [],
): GeoLandmarkEntry[] {
  const name = canonicalProvinceName(province);
  if (!name) return [];
  const all = extraLandmarks.length > 0 ? [...extraLandmarks, ...POETRY_GEO_LANDMARKS] : POETRY_GEO_LANDMARKS;
  const seen = new Set<string>();
  return all.filter((place) => {
    if (canonicalProvinceName(place.province) !== name) return false;
    if (seen.has(place.id)) return false;
    seen.add(place.id);
    return true;
  });
}

export interface ProvinceSearchTerm {
  term: string;
  placeId: string;
  placeName: string;
}

// These names occur in many regions; they cannot establish province membership on their own.
const AMBIGUOUS_PLACE_TERMS = new Set([
  '凤凰台',
  '金山',
  '金山寺',
  '东山',
  '西山',
  '南山',
  '北山',
  '青山',
  '西湖',
  '长江',
  '黄河',
  '淮河',
  '运河',
  '江南',
  '江北',
  '关山',
]);

/** Nearby sites and broad regions are discovery hints, not exact provincial aliases. */
export function provinceSearchTerms(province: string): ProvinceSearchTerm[] {
  const owners = new Map<string, Set<string>>();
  for (const place of POETRY_GEO_LANDMARKS) {
    const owner = canonicalProvinceName(place.province);
    if (!owner) continue;
    for (const term of [place.name, ...place.ancientNames]) {
      if (!owners.has(term)) owners.set(term, new Set());
      owners.get(term)!.add(owner);
    }
  }
  const terms = new Map<string, ProvinceSearchTerm>();
  for (const place of provinceLandmarks(province)) {
    for (const term of [place.name, ...place.ancientNames]) {
      if (
        term.length < 2 ||
        AMBIGUOUS_PLACE_TERMS.has(term) ||
        (owners.get(term)?.size ?? 0) > 1 ||
        terms.has(term)
      )
        continue;
      terms.set(term, { term, placeId: place.id, placeName: place.name });
    }
  }
  return [...terms.values()].sort((a, b) => b.term.length - a.term.length).slice(0, 120);
}

export interface ProvincePoem {
  id: string;
  title: string;
  author: string;
  dynasty: string;
  collection: string;
  preview: string;
  placeId: string;
  placeName: string;
  matchedPhrase: string;
}

export interface ProvinceExplorationResult {
  province: string;
  poems: ProvincePoem[];
  nextOffset: number | null;
  photos: Record<string, { url: string; caption: string }>;
}
