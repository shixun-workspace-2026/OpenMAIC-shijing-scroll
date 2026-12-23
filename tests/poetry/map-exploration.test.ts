import {
  POETRY_REGIONS_3D as POETRY_REGIONS,
  regionDossierAfterPlaceSelection,
  regionForPlace3D as regionForPlace,
} from '@/lib/poetry/poetry-regions-3d';
import { describe, expect, it } from 'vitest';
import {
  activeJourneyRoute,
  buildMapJourney,
  buildStopChronicles,
  classifyRouteTravelMode,
  routeProgress,
  containsRegion,
} from '@/lib/poetry/map-exploration';
import {
  itineraryToGeographyAnalysis,
  POET_ITINERARIES,
  type PoetItinerary,
} from '@/lib/poetry/poet-itineraries';

describe('poetry region dossier selection', () => {
  const xiangyang = { lng: 112.12, lat: 32.01 };

  it('follows a selected place across a region boundary', () => {
    expect(regionDossierAfterPlaceSelection('guanzhong', xiangyang)).toBe('jingchu');
    expect(regionDossierAfterPlaceSelection('jingchu', { lng: 108.94, lat: 34.34 })).toBe(
      'guanzhong',
    );
  });

  it('does not reopen a dismissed dossier or keep a region for an unlocated place', () => {
    expect(regionDossierAfterPlaceSelection(null, xiangyang)).toBeNull();
    expect(regionDossierAfterPlaceSelection('guanzhong', { lng: null, lat: null })).toBeNull();
  });
});

const source = POET_ITINERARIES[0];
const itineraryWithDates = (...dates: string[]): PoetItinerary => ({
  ...source,
  stops: dates.map((yearLabel, i) => ({ ...source.stops[0], id: `stop-${i}`, yearLabel })),
});

describe('poetry atlas source dates', () => {
  it('uses explicit single years and preserves source labels', () => {
    const result = buildStopChronicles(itineraryWithDates('开元十二年 · 724年'))[0];
    expect(result).toMatchObject({
      year: 724,
      dateLabel: '开元十二年 · 724年',
      ageLabel: '约24岁',
    });
  });

  it.each([
    '开元十五—十八年',
    '元和十—十三年 · 815—818年',
    '815年至818年',
    '815年、818年',
    '约724年',
    '724年前后',
    '724年左右',
    '早年及晚年归隐',
    '',
  ])('keeps %s without inventing an exact year or age', (label) => {
    const item = buildStopChronicles(itineraryWithDates(label))[0];
    expect(item.year).toBeNull();
    expect(item.ageLabel).toBe('');
    expect(item.dateLabel).toBe(label || '年代未详');
  });
});

describe('poetry atlas journey progress', () => {
  const itinerary: PoetItinerary = {
    ...source,
    stops: [
      {
        ...source.stops[0],
        id: 'first',
        landmarkId: undefined,
        placeName: '甲',
        lng: 104,
        lat: 30,
      },
      { ...source.stops[0], id: 'unknown', landmarkId: undefined, placeName: '待考地点' },
      {
        ...source.stops[0],
        id: 'third',
        landmarkId: undefined,
        placeName: '乙',
        lng: 120,
        lat: 31,
      },
      {
        ...source.stops[0],
        id: 'fourth',
        landmarkId: undefined,
        placeName: '丙',
        lng: 121,
        lat: 32,
      },
    ],
  };

  it('keeps unresolved stops and never bridges a missing location', () => {
    const analysis = itineraryToGeographyAnalysis(itinerary);
    expect(analysis.places.map((place) => place.id)).toEqual([
      'first',
      'unknown',
      'third',
      'fourth',
    ]);
    expect(analysis.places[1]).toMatchObject({ lng: null, lat: null, coordSource: 'none' });
    expect(analysis.routes).toHaveLength(1);
    expect(analysis.routes[0]).toMatchObject({ fromIndex: 2, toIndex: 3 });
  });

  it('uses full stop order for past, current and future', () => {
    const journey = buildMapJourney(itinerary, 'third');
    expect(journey.activeIndex).toBe(2);
    expect(routeProgress(journey, 'unknown')).toBe('past');
    expect(routeProgress(journey, 'third')).toBe('current');
    expect(routeProgress(journey, 'fourth')).toBe('future');
    expect(routeProgress(journey, 'nonexistent')).toBe('future');
  });

  it('reveals every stop and route gently when poet overview mode is active', () => {
    const journey = buildMapJourney(itinerary, 'first', true);
    expect(journey.overview).toBe(true);
    expect(journey.activeIndex).toBe(itinerary.stops.length - 1);
    expect(routeProgress(journey, 'first')).toBe('past');
    expect(routeProgress(journey, 'third')).toBe('past');
    expect(routeProgress(journey, 'fourth')).toBe('past');
  });

  it('isolates only the active period single route when singleSegment is enabled', () => {
    const journey = { ...buildMapJourney(itinerary, 'fourth', false), singleSegment: true };
    expect(routeProgress(journey, 'first')).toBe('future');
    expect(routeProgress(journey, 'third')).toBe('future');
    expect(routeProgress(journey, 'fourth')).toBe('current');

    const analysis = itineraryToGeographyAnalysis(itinerary);
    expect(activeJourneyRoute(analysis.routes, 3)).toMatchObject({ fromIndex: 2, toIndex: 3 });
    expect(activeJourneyRoute(analysis.routes, 2)).toMatchObject({ fromIndex: 2, toIndex: 3 });
    expect(activeJourneyRoute(analysis.routes, 0)).toBeUndefined();
    expect(activeJourneyRoute([{ fromIndex: 0, toIndex: 1 }], 0)).toBeUndefined();
  });
});

describe('schematic poetry regions', () => {
  it.each([
    [104.07, 30.67, 'bashu'],
    [120.58, 31.3, 'jiangnan'],
    [108.94, 34.34, 'guanzhong'],
    [112.2, 30.35, 'jingchu'],
    [113.26, 23.13, 'lingnan'],
    [94.66, 40.14, 'frontier'],
    [117, 36.65, 'yanzhao'],
    [85, 28, 'qingzang'],
    [101.78, 36.62, 'qingzang'],
    [102.83, 24.88, 'yungui'],
    [106.63, 26.65, 'yungui'],
    [126.64, 45.76, 'dongbei'],
    [123.43, 41.8, 'dongbei'],
    [119.3, 26.08, 'mintai'],
    [121.56, 25.04, 'mintai'],
    [110.35, 20.02, 'lingnan'],
    [112.3, 16.8, 'lingnan'],
    [115, 9, 'lingnan'],
  ])('locates %s,%s in %s', (lng, lat, region) => {
    expect(regionForPlace({ lng, lat })?.id).toBe(region);
  });

  it('leaves unresolved locations unassigned', () => {
    expect(regionForPlace({ lng: null, lat: null })).toBeUndefined();
  });

  it('covers the enclosing country rectangle without holes or overlaps', () => {
    for (let lng = 70.11; lng < 140; lng += 0.29) {
      for (let lat = 0.13; lat < 56; lat += 0.31) {
        const regions = POETRY_REGIONS.filter((region) => containsRegion(region, lng, lat));
        expect(
          regions.map((region) => region.id),
          `coverage at ${lng},${lat}`,
        ).toHaveLength(1);
      }
    }
  });

  it('pairs every internal edge and closes the enclosing perimeter', () => {
    const edges = new Map<string, number>();
    for (const region of POETRY_REGIONS) {
      region.outline.forEach((point, index) => {
        const next = region.outline[(index + 1) % region.outline.length];
        const key = [point.join(','), next.join(',')].sort().join('|');
        edges.set(key, (edges.get(key) ?? 0) + 1);
      });
    }
    for (const [key, count] of edges) {
      const [[x1, y1], [x2, y2]] = key.split('|').map((point) => point.split(',').map(Number));
      const outer = (x1 === x2 && [70, 140].includes(x1)) || (y1 === y2 && [0, 56].includes(y1));
      expect(count, key).toBe(outer ? 1 : 2);
    }
  });
});

describe('route travel mode classification', () => {
  const place = (
    ancientName: string,
    modernName: string,
    category: 'city' | 'mountain' | 'water' | 'frontier' | 'landmark' = 'city',
  ) => ({ ancientName, modernName, category });

  it('chooses boat for classic river and lake passages', () => {
    expect(
      classifyRouteTravelMode(
        { label: '朝辞白帝' },
        place('白帝城', '重庆奉节', 'landmark'),
        place('江陵', '湖北荆州', 'city'),
      ),
    ).toBe('boat');
    expect(
      classifyRouteTravelMode(
        { label: '仗剑去国' },
        place('峨眉山', '四川峨眉山', 'mountain'),
        place('黄鹤楼', '湖北武汉', 'landmark'),
      ),
    ).toBe('boat');
    expect(
      classifyRouteTravelMode(
        { label: '泛舟西湖' },
        place('杭州', '浙江杭州', 'city'),
        place('长安', '陕西西安', 'city'),
      ),
    ).toBe('boat');
  });

  it('chooses walker for overland, frontier, and mountain passages', () => {
    expect(
      classifyRouteTravelMode(
        { label: '入京待诏' },
        place('黄鹤楼', '湖北武汉', 'landmark'),
        place('长安', '陕西西安', 'city'),
      ),
    ).toBe('walker');
    expect(
      classifyRouteTravelMode(
        { label: '出塞送别' },
        place('渭城', '陕西咸阳', 'city'),
        place('阳关', '甘肃敦煌', 'frontier'),
      ),
    ).toBe('walker');
    expect(
      classifyRouteTravelMode(
        { label: '梦游天姥' },
        place('长安', '陕西西安', 'city'),
        place('天姥山', '浙江新昌', 'mountain'),
      ),
    ).toBe('walker');
  });
});
