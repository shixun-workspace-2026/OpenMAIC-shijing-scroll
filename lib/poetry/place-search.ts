import {
  CHINA_ADMIN_COORDS,
  GEO_CATEGORY_META,
  HISTORICAL_CITY_NAMES,
  POETRY_GEO_LANDMARKS,
  type GeoCategory,
  type GeoLandmarkEntry,
  type SceneryTheme,
} from './geo-gazetteer';
import {
  PROVINCE_NAMES,
  provinceLandmarks,
  shortProvinceName,
} from './province-exploration';

export interface PlaceSearchLandmarkItem {
  readonly kind: 'landmark';
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly matchedAlias?: string;
  readonly matchedRelation?: 'alias' | 'nearby';
  readonly landmark: GeoLandmarkEntry;
}

export interface PlaceSearchProvinceItem {
  readonly kind: 'province';
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly provinceName: string;
  readonly landmarkCount: number;
}

export interface PlaceSearchCityItem {
  readonly kind: 'city';
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly modernName: string;
  readonly province: string;
  readonly region: string;
  readonly lng: number;
  readonly lat: number;
  readonly sceneryTheme: SceneryTheme;
  readonly category: GeoCategory;
  readonly historicalNote?: string;
}

export type PlaceSearchItem =
  | PlaceSearchLandmarkItem
  | PlaceSearchProvinceItem
  | PlaceSearchCityItem;

export interface CuratedPlaceGroup {
  readonly id: string;
  readonly label: string;
  readonly items: readonly PlaceSearchItem[];
}

const PROVINCE_SHORT_SET = new Set(PROVINCE_NAMES.map((p) => shortProvinceName(p)));

function normalizePlaceQuery(raw: string): string {
  return raw
    .trim()
    .replace(/[\s，。、·\-—（）()《》「」『』]/gu, '')
    .toLowerCase();
}

function themeToCategory(theme: SceneryTheme, name: string): GeoCategory {
  if (/[关塞原漠城]$/.test(name) && theme === 'frontier') return 'frontier';
  if (theme === 'mountain') return 'mountain';
  if (theme === 'gorge' || theme === 'lake') return 'water';
  if (theme === 'frontier') return 'frontier';
  return 'city';
}

interface IndexedPlace {
  readonly item: PlaceSearchItem;
  readonly primaryNorm: string;
  readonly aliases: readonly { readonly raw: string; readonly norm: string }[];
  readonly relatedAliases: readonly { readonly raw: string; readonly norm: string }[];
  readonly secondaryHaystack: string;
  readonly priorityBoost: number;
}

function indexSingleLandmark(landmark: GeoLandmarkEntry): IndexedPlace {
  const isNearby = landmark.id.startsWith('nearby-');
  const nameNorm = normalizePlaceQuery(landmark.name);
  const aliases = Array.from(new Set(landmark.ancientNames))
    .filter((alias) => normalizePlaceQuery(alias) !== nameNorm)
    .map((raw) => ({ raw, norm: normalizePlaceQuery(raw) }))
    .filter((entry) => entry.norm.length > 0);
  const aliasNormSet = new Set(aliases.map((a) => a.norm));
  const relatedAliases = Array.from(new Set(landmark.relatedNames ?? []))
    .filter((alias) => {
      const norm = normalizePlaceQuery(alias);
      return norm.length > 0 && norm !== nameNorm && !aliasNormSet.has(norm);
    })
    .map((raw) => ({ raw, norm: normalizePlaceQuery(raw) }));

  const catLabel = GEO_CATEGORY_META[landmark.category]?.label ?? '名胜';
  return {
    item: {
      kind: 'landmark',
      key: `landmark:${landmark.id}`,
      title: landmark.name,
      subtitle: `今 ${landmark.modernName}`,
      badge: isNearby ? '古迹' : catLabel.slice(0, 2),
      landmark,
    },
    primaryNorm: nameNorm,
    aliases,
    relatedAliases,
    secondaryHaystack: normalizePlaceQuery(
      `${landmark.modernName} ${landmark.province} ${landmark.region}`,
    ),
    priorityBoost: isNearby ? 8 : 20,
  };
}

function buildPlaceSearchIndex(): readonly IndexedPlace[] {
  const entries: IndexedPlace[] = [];
  const primaryLandmarkNames = new Set<string>();

  // 1. Curated poetry landmarks & nearby poetic reference spots
  for (const landmark of POETRY_GEO_LANDMARKS) {
    const isNearby = landmark.id.startsWith('nearby-');
    const nameNorm = normalizePlaceQuery(landmark.name);
    if (!isNearby) {
      primaryLandmarkNames.add(nameNorm);
    }
    entries.push(indexSingleLandmark(landmark));
  }

  // 2. Provinces (for ProvinceExplorer drill-down)
  for (const provinceName of PROVINCE_NAMES) {
    const shortName = shortProvinceName(provinceName);
    const count = provinceLandmarks(provinceName).length;
    entries.push({
      item: {
        kind: 'province',
        key: `province:${provinceName}`,
        title: provinceName,
        subtitle: count > 0 ? `省域览胜 · 收录 ${count} 处诗词地标` : '省域览胜 · 探索当地诗词',
        badge: '省域',
        provinceName,
        landmarkCount: count,
      },
      primaryNorm: normalizePlaceQuery(shortName),
      aliases: [{ raw: provinceName, norm: normalizePlaceQuery(provinceName) }],
      relatedAliases: [],
      secondaryHaystack: normalizePlaceQuery(`${provinceName} ${shortName}`),
      priorityBoost: 15,
    });
  }

  // 3. Historical city aliases (e.g. 黄州 -> 黄冈, 宣州 -> 宣城, 密州 -> 诸城)
  const seenHistorical = new Set<string>();
  for (const [ancient, modernKey] of Object.entries(HISTORICAL_CITY_NAMES)) {
    const ancientNorm = normalizePlaceQuery(ancient);
    if (!ancientNorm || primaryLandmarkNames.has(ancientNorm)) continue;
    // Skip if already an exact alias of a primary landmark (e.g. 广陵 -> 广陵扬州, 钱塘 -> 杭州西湖)
    const alreadyInPrimaryLandmark = POETRY_GEO_LANDMARKS.some(
      (l) =>
        !l.id.startsWith('nearby-') &&
        (normalizePlaceQuery(l.name) === ancientNorm ||
          l.ancientNames.some((a) => normalizePlaceQuery(a) === ancientNorm)),
    );
    if (alreadyInPrimaryLandmark) continue;

    const coords = CHINA_ADMIN_COORDS[modernKey];
    if (!coords) continue;
    seenHistorical.add(ancientNorm);

    const modernLabel = `${coords.province}${modernKey}`;
    entries.push({
      item: {
        kind: 'city',
        key: `historical:${ancient}`,
        title: ancient,
        subtitle: `古地名 · 今 ${modernLabel}`,
        badge: '古郡',
        modernName: modernLabel,
        province: coords.province,
        region: coords.region,
        lng: coords.lng,
        lat: coords.lat,
        sceneryTheme: coords.theme,
        category: themeToCategory(coords.theme, ancient),
        historicalNote: `「${ancient}」为历史地名，约在今${modernLabel}（${coords.region}）。`,
      },
      primaryNorm: ancientNorm,
      aliases: [{ raw: modernKey, norm: normalizePlaceQuery(modernKey) }],
      relatedAliases: [],
      secondaryHaystack: normalizePlaceQuery(`${modernLabel} ${coords.region}`),
      priorityBoost: 12,
    });
  }

  // 4. General modern cities / passes from CHINA_ADMIN_COORDS
  for (const [cityName, coords] of Object.entries(CHINA_ADMIN_COORDS)) {
    const cityNorm = normalizePlaceQuery(cityName);
    if (!cityNorm || PROVINCE_SHORT_SET.has(cityName) || cityName === '中原') continue;
    if (primaryLandmarkNames.has(cityNorm) || seenHistorical.has(cityNorm)) continue;

    const coveredByLandmark = POETRY_GEO_LANDMARKS.some(
      (l) =>
        !l.id.startsWith('nearby-') &&
        (normalizePlaceQuery(l.name) === cityNorm ||
          l.ancientNames.some((a) => normalizePlaceQuery(a) === cityNorm)),
    );
    if (coveredByLandmark) continue;

    const modernLabel = coords.province.includes(cityName)
      ? coords.province
      : `${coords.province}${cityName}`;
    const cat = themeToCategory(coords.theme, cityName);
    const badge = cat === 'frontier' ? '关塞' : '市县';

    entries.push({
      item: {
        kind: 'city',
        key: `city:${cityName}`,
        title: cityName,
        subtitle: `${coords.province} · ${coords.region}`,
        badge,
        modernName: modernLabel,
        province: coords.province,
        region: coords.region,
        lng: coords.lng,
        lat: coords.lat,
        sceneryTheme: coords.theme,
        category: cat,
      },
      primaryNorm: cityNorm,
      aliases: [{ raw: `${cityName}市`, norm: normalizePlaceQuery(`${cityName}市`) }],
      relatedAliases: [],
      secondaryHaystack: normalizePlaceQuery(`${modernLabel} ${coords.region}`),
      priorityBoost: 6,
    });
  }

  return entries;
}

const PLACE_SEARCH_INDEX = buildPlaceSearchIndex();

/**
 * Zero-latency search across curated poetic landmarks, ancient aliases,
 * provinces, and China municipal/historical coordinates.
 */
export function searchMapPlaces(
  rawQuery: string,
  limit = 12,
  extraLandmarks: readonly GeoLandmarkEntry[] = [],
): PlaceSearchItem[] {
  const query = normalizePlaceQuery(rawQuery);
  if (!query) return [];

  const extraIndexed = extraLandmarks.map(indexSingleLandmark);
  const candidates =
    extraIndexed.length > 0 ? [...extraIndexed, ...PLACE_SEARCH_INDEX] : PLACE_SEARCH_INDEX;

  const scored: Array<{ score: number; item: PlaceSearchItem }> = [];

  for (const entry of candidates) {
    let baseScore = 0;
    let matchedAlias: string | undefined;
    let matchedRelation: 'alias' | 'nearby' = 'alias';

    if (entry.primaryNorm === query) {
      baseScore = 115;
    } else {
      const exactAlias = entry.aliases.find((a) => a.norm === query);
      if (exactAlias) {
        baseScore = 98;
        matchedAlias = exactAlias.raw;
      } else if (entry.primaryNorm.startsWith(query)) {
        baseScore = 84;
      } else {
        // A nearby place's exact name must not become an alias merely because
        // an old combined display name starts with it.
        const prefixAlias = entry.relatedAliases.some((a) => a.norm === query)
          ? undefined
          : entry.aliases.find((a) => a.norm.startsWith(query));
        if (prefixAlias) {
          baseScore = 76;
          matchedAlias = prefixAlias.raw;
        } else {
          const exactRelated = entry.relatedAliases.find((a) => a.norm === query);
          if (exactRelated) {
            baseScore = 72;
            matchedAlias = exactRelated.raw;
            matchedRelation = 'nearby';
          } else if (entry.primaryNorm.includes(query)) {
            baseScore = 68;
          } else {
            const partialAlias = entry.aliases.find((a) => a.norm.includes(query));
            if (partialAlias) {
              baseScore = 62;
              matchedAlias = partialAlias.raw;
            } else {
              const partialRelated = entry.relatedAliases.find((a) => a.norm.includes(query));
              if (partialRelated) {
                baseScore = 54;
                matchedAlias = partialRelated.raw;
                matchedRelation = 'nearby';
              } else if (query.length >= 2 && entry.secondaryHaystack.includes(query)) {
                baseScore = 45;
              }
            }
          }
        }
      }
    }

    if (baseScore <= 0) continue;

    let item = entry.item;
    if (
      matchedAlias &&
      item.kind === 'landmark' &&
      normalizePlaceQuery(matchedAlias) !== normalizePlaceQuery(item.title)
    ) {
      item = { ...item, matchedAlias, matchedRelation };
    }

    scored.push({
      score: baseScore + entry.priorityBoost,
      item,
    });
  }

  scored.sort((a, b) => b.score - a.score || a.item.title.length - b.item.title.length);

  const results: PlaceSearchItem[] = [];
  const seenKeys = new Set<string>();
  for (const row of scored) {
    if (seenKeys.has(row.item.key)) continue;
    seenKeys.add(row.item.key);
    results.push(row.item);
    if (results.length >= limit) break;
  }
  return results;
}

function findLandmarkItem(id: string): PlaceSearchItem | null {
  const found = PLACE_SEARCH_INDEX.find((e) => e.item.key === `landmark:${id}`);
  return found?.item ?? null;
}

function findProvinceItem(provinceName: string): PlaceSearchItem | null {
  const found = PLACE_SEARCH_INDEX.find((e) => e.item.key === `province:${provinceName}`);
  return found?.item ?? null;
}

function compactItems(items: Array<PlaceSearchItem | null>): PlaceSearchItem[] {
  return items.filter((item): item is PlaceSearchItem => item !== null);
}

/** Curated browsable place groups shown in the 寻地览胜 directory before typing. */
export const CURATED_PLACE_GROUPS: readonly CuratedPlaceGroup[] = [
  {
    id: 'towers',
    label: '名楼古刹',
    items: compactItems([
      findLandmarkItem('dongting-yueyang'),
      findLandmarkItem('tengwang-pavilion'),
      findLandmarkItem('guanqu-tower'),
      findLandmarkItem('hanshan-temple'),
      findLandmarkItem('baidi-city'),
      findLandmarkItem('xuancheng-jingting'),
    ]),
  },
  {
    id: 'capitals',
    label: '诗词古都',
    items: compactItems([
      findLandmarkItem('changan-xian'),
      findLandmarkItem('luoyang'),
      findLandmarkItem('jinling-nanjing'),
      findLandmarkItem('gusu-suzhou'),
      findLandmarkItem('guangling-yangzhou'),
      findLandmarkItem('chengdu-caotang'),
    ]),
  },
  {
    id: 'scenery',
    label: '山川渡口',
    items: compactItems([
      findLandmarkItem('taishan'),
      findLandmarkItem('lushan-jiujiang'),
      findLandmarkItem('hangzhou-xihu'),
      findLandmarkItem('jingkou-zhenjiang'),
      findLandmarkItem('fengqiao'),
      findLandmarkItem('yangguan'),
    ]),
  },
  {
    id: 'provinces',
    label: '省域览胜',
    items: compactItems([
      findProvinceItem('江苏省'),
      findProvinceItem('浙江省'),
      findProvinceItem('陕西省'),
      findProvinceItem('四川省'),
      findProvinceItem('湖北省'),
      findProvinceItem('湖南省'),
    ]),
  },
];
