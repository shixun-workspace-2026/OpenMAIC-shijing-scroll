import type { PoetItinerary } from './poet-itineraries';

export const WEI_YINGWU_NAME = '\u97e6\u5e94\u7269';
export const WEI_YINGWU_ID = 'dyn-' + WEI_YINGWU_NAME;
export const WEI_PERIODS = [
  {
    landmark: 'chuzhou-zuiweng',
    places: ['滁州', '琅琊山', '滁州琅琊山'],
    start: 781, end: 785,
    key: WEI_YINGWU_ID + '-chuzhou',
    office: '\u6ec1\u5dde\u523a\u53f2',
  },
  { landmark: 'gusu-suzhou', places: ['苏州', '姑苏', '吴郡'], start: 788, end: 791,
    key: WEI_YINGWU_ID + '-suzhou', office: '\u82cf\u5dde\u523a\u53f2' },
] as const;

/** Reviewed periods are independent of generated itinerary ordering and cache availability. */
export function chronologyStopKey(poet: PoetItinerary, stopId: string): string | undefined {
  if (poet.id !== WEI_YINGWU_ID) return poet.stops.some(stop => stop.id === stopId) ? stopId : undefined;
  if (poet.name !== WEI_YINGWU_NAME || poet.dynasty !== '\u5510') return undefined;
  for (const period of WEI_PERIODS) {
    const matches = poet.stops.filter(
      (stop) => {
        const years = stop.yearLabel.match(/\d{3,4}/g)?.map(Number) ?? [];
        return (stop.landmarkId === period.landmark || period.places.some(place => place === stop.placeName)) &&
          (stop.event.includes(period.office) || stop.stageNote.includes(period.office)) &&
          (!years.length || (years[0] <= period.end && years.at(-1)! >= period.start));
      },
    );
    if (matches.length === 1 && matches[0].id === stopId) return period.key;
  }
  return undefined;
}

export interface Composition {
  poetId: string;
  stopId: string;
  poemId: string;
  title: string;
  startYear: number;
  endYear: number;
  place: string;
  background: string;
  confidence: 'documented' | 'estimated';
  source: string;
}

export interface PeriodWork extends Composition {
  paragraphs: string[];
}

export function compositionDate(work: Composition) {
  const range =
    work.startYear === work.endYear ? work.startYear : `${work.startYear}—${work.endYear}`;
  return `${work.confidence === 'estimated' ? '推定 · 约' : ''}${range}年`;
}

export function worksForStop(works: readonly PeriodWork[], poetId: string, stopId: string) {
  return works.filter((work) => work.poetId === poetId && work.stopId === stopId);
}
