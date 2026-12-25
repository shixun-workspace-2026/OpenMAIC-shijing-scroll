import {
  findGeoLandmarksInText,
  buildPoetryMapHref,
  type GeoLandmarkEntry,
  type PoetryGeographyAnalysis,
} from './geo-gazetteer';
import { splitPoemVerses } from './poem-geography';
import { WENGUANJUN_GEOGRAPHY } from './poem-geography-curated';

export const normalizeVerse = (text: string) => text.replace(/[\s\p{P}\p{S}]/gu, '');

/** Text wins over indices; an index only disambiguates identical original lines. */
export function resolveMapVerse(
  verses: readonly string[],
  target: string,
  indexHint?: number,
): number | null {
  const key = normalizeVerse(target);
  if (!key) return null;
  const exact = verses.flatMap((verse, index) => (normalizeVerse(verse) === key ? [index] : []));
  if (indexHint !== undefined && exact.includes(indexHint)) return indexHint;
  if (exact.length === 1) return exact[0];
  if (exact.length) return null;
  const contained = verses.flatMap((verse, index) => {
    const candidate = normalizeVerse(verse);
    return candidate.length >= 4 && key.includes(candidate) ? [index] : [];
  });
  return contained.length === 1 ? contained[0] : null;
}

export function currentClassroomVerses(
  verses: readonly string[],
  speech: string,
  slideText = '',
): string[] {
  const original = splitPoemVerses(verses);
  const match = (text: string) => {
    const normalized = normalizeVerse(text);
    return original.filter((verse) => {
      const key = normalizeVerse(verse);
      return key.length >= 4 && normalized.includes(key);
    });
  };
  const spoken = match(speech);
  return spoken.length ? spoken : match(slideText);
}

/** No title-based inference here: a supplement must actually occur in the lecture. */
export function explicitLectureLandmarks(text: string): GeoLandmarkEntry[] {
  return findGeoLandmarksInText(text, 48).filter((landmark) =>
    [landmark.name, ...landmark.ancientNames].some(
      (alias) => alias.length >= 2 && text.includes(alias),
    ),
  );
}

export function lectureExcerpt(text: string, place?: GeoLandmarkEntry): string {
  const hits = place
    ? [place.name, ...place.ancientNames]
        .map((alias) => text.indexOf(alias))
        .filter((index) => index >= 0)
    : [];
  const offset = hits.length ? Math.max(0, Math.min(...hits) - 100) : 0;
  return text.slice(offset, offset + 360);
}

export function hasGeographyKnowledge(text: string): boolean {
  return (
    explicitLectureLandmarks(text).length > 0 ||
    /地形|地貌|气候|季风|水系|流域|海拔|山脉|高原|盆地|冲积|河流|地理|古今地名/u.test(text)
  );
}

export function buildLectureMapHref(input: {
  landmark: GeoLandmarkEntry; text: string; query?: string; from: string;
}) {
  return buildPoetryMapHref({
    placeId: input.landmark.id, query: input.query, from: input.from,
    source: 'lecture', excerpt: lectureExcerpt(input.text, input.landmark),
  });
}

export function verseHasGeography(verse: string): boolean {
  return (
    explicitLectureLandmarks(verse).length > 0 ||
    WENGUANJUN_GEOGRAPHY.places.some((place) => verse.includes(place.ancientName)) ||
    /(?:山|江|河|湖|海|峡|岭|关|塞|渡|洲|川|沙漠|气候|季风|地形|水系|瀑布)/u.test(verse)
  );
}

export function classroomPoemTitle(raw: string): string {
  return (raw.match(/《([^》]+)》/)?.[1] ?? raw)
    .replace(/（节选）|\(节选\)/gu, '')
    .replace(/(?:完整朗诵|声画成片|互动课堂|精讲|古诗词|课堂).*$/u, '')
    .trim();
}

export function addLecturePlace(
  analysis: PoetryGeographyAnalysis,
  placeId: string,
  excerpt: string,
) {
  const landmark = explicitLectureLandmarks(excerpt).find((entry) => entry.id === placeId);
  if (!landmark) return { analysis, placeId: null };
  const existing = analysis.places.find(
    (place) =>
      place.id === placeId || [landmark.name, ...landmark.ancientNames].includes(place.ancientName),
  );
  if (existing) return { analysis, placeId: existing.id };
  const id = `lecture-${landmark.id}`;
  return {
    analysis: {
      ...analysis,
      places: [
        ...analysis.places,
        {
          id,
          ancientName: landmark.name,
          modernName: landmark.modernName,
          province: landmark.province,
          region: landmark.region,
          category: landmark.category,
          matchedPhrase: '',
          confidence: 'inferred' as const,
          origin: 'lecture' as const,
          lng: landmark.lng,
          lat: landmark.lat,
          coordSource: 'gazetteer' as const,
          landform: landmark.landform,
          climateSeason: landmark.climate,
          sceneryTags: [],
          geoExplanation: `讲解补充：${excerpt}`,
          historicalNote: '',
          locationNote: [landmark.locationNote, '此地来自课堂讲解补充，不表示原诗明写该地名。'].filter(Boolean).join(' '),
          scenicQuery: landmark.scenicQuery,
          sceneryPrompt: '',
          sceneryTheme: landmark.sceneryTheme,
          sceneryImageUrl: landmark.defaultImage ?? null,
        },
      ],
    },
    placeId: id,
  };
}
