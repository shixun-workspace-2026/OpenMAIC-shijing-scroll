import type {
  GeoPlaceResult,
  GeoRouteSegment,
  PoemVerseGeography,
  PoetryGeographyAnalysis,
} from './geo-gazetteer';
import { regionForPlace3D } from './poetry-regions-3d';

export const POEM_GEOGRAPHY_VERSION = 7;

export interface PoemMapFocus {
  readonly key: string;
  readonly mode: 'country' | 'overview' | 'verse' | 'place';
  readonly fitPlaceIds: readonly string[];
  readonly highlightedPlaceIds: readonly string[];
  readonly activeRouteKeys: readonly string[];
}

export function poemRouteKey(route: GeoRouteSegment): string {
  return `${route.relationId ?? ''}:${route.fromIndex}:${route.toIndex}`;
}

export function verseMentionSpans(verse: string, mentions: PoemVerseGeography['mentions']) {
  const candidates = mentions
    .flatMap((mention) => {
      const spans: Array<typeof mention & { start: number; end: number }> = [];
      if (!mention.phrase) return spans;
      let start = verse.indexOf(mention.phrase);
      while (start >= 0) {
        spans.push({ ...mention, start, end: start + mention.phrase.length });
        start = verse.indexOf(mention.phrase, start + mention.phrase.length);
      }
      return spans;
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let end = 0;
  return candidates.filter((span) => {
    if (span.start < end) return false;
    end = span.end;
    return true;
  });
}

/** One clause is one selectable verse, regardless of corpus paragraph grouping. */
export function splitPoemVerses(verses: readonly string[]): string[] {
  return verses
    .flatMap((verse) => verse.match(/[^，。！？；\n]+[，。！？；]?/gu) ?? [])
    .map((verse) => verse.trim())
    .filter(Boolean);
}

/** Conservative compatibility for curated/legacy entries; never assigns unrelated lines. */
export function bindPoemVerses(analysis: PoetryGeographyAnalysis): PoemVerseGeography[] {
  return analysis.poem.verses.map((verse, verseIndex) => {
    const explicit = analysis.verseGeography?.find((binding) => binding.verseIndex === verseIndex);
    const mentions = (explicit?.mentions ?? []).filter(
      (mention) =>
        verse.includes(mention.phrase) &&
        analysis.places.some(
          (place) => place.id === mention.placeId && place.confidence !== 'inferred',
        ),
    );
    for (const place of analysis.places) {
      if (place.confidence === 'inferred') continue;
      if (mentions.some((mention) => mention.placeId === place.id)) continue;
      const name = place.ancientName.replace(/^\d+\.\s*/, '').trim();
      const phrase = name && verse.includes(name) ? name : place.matchedPhrase?.trim();
      if (phrase && verse.includes(phrase)) {
        mentions.push({ placeId: place.id, phrase, role: '诗中地点' });
      }
    }
    return { verseIndex, mentions };
  });
}

export function preparePoemGeography(analysis: PoetryGeographyAnalysis): PoetryGeographyAnalysis {
  const verses = splitPoemVerses(analysis.poem.verses);
  const unchanged =
    verses.length === analysis.poem.verses.length &&
    verses.every((verse, index) => verse === analysis.poem.verses[index]);
  const normalized = {
    ...analysis,
    poem: { ...analysis.poem, verses },
    // Existing explicit indices are valid only if clause grouping is unchanged.
    verseGeography: unchanged ? analysis.verseGeography : undefined,
    relations: unchanged ? analysis.relations : undefined,
  };
  const verseGeography = bindPoemVerses(normalized);
  // Existing editorial routes are retained as approved relations, including
  // routes whose endpoints occur in different clauses (e.g. 白帝 / 江陵).
  const relations = [...(normalized.relations ?? [])];
  const routes = normalized.routes.map((route, index) => {
    if (route.relationId || !analysis.cached) return route;
    const from = analysis.places[route.fromIndex];
    const to = analysis.places[route.toIndex];
    if (!from || !to) return route;
    const verseIndices = verseGeography
      .filter((binding) =>
        binding.mentions.some(
          (mention) => mention.placeId === from.id || mention.placeId === to.id,
        ),
      )
      .map((binding) => binding.verseIndex);
    if (!verseIndices.length) return route;
    const id = `editorial-route-${index}`;
    relations.push({
      id,
      kind: route.kind ?? 'journey',
      placeIds: [from.id, to.id],
      verseIndices,
      label: route.label,
      evidence: verseIndices.map((i) => verses[i]).join(''),
    });
    return { ...route, relationId: id, verseIndices };
  });
  return { ...normalized, verseGeography, relations, routes };
}

export function verseMapSelection(analysis: PoetryGeographyAnalysis, verseIndex: number | null) {
  const bindings = analysis.verseGeography ?? bindPoemVerses(analysis);
  const placeIds =
    verseIndex === null
      ? analysis.places.filter((place) => place.origin !== 'lecture').map((place) => place.id)
      : (bindings.find((binding) => binding.verseIndex === verseIndex)?.mentions ?? []).map(
          (mention) => mention.placeId,
        );
  const relations = (analysis.relations ?? []).filter(
    (relation) => verseIndex === null || relation.verseIndices.includes(verseIndex),
  );
  // Keep poem order so the same group gives identical framing from either verse.
  const relatedIds = new Set([...placeIds, ...relations.flatMap((r) => r.placeIds)]);
  const contextPlaceIds = analysis.places
    .filter((place) => relatedIds.has(place.id))
    .map((place) => place.id);
  const routeIsActive = (route: GeoRouteSegment) => {
    if (verseIndex === null) return true;
    if (route.verseIndices) return route.verseIndices.includes(verseIndex);
    return (
      placeIds.includes(analysis.places[route.fromIndex]?.id) &&
      placeIds.includes(analysis.places[route.toIndex]?.id)
    );
  };
  const routes = analysis.routes.filter((route) => {
    if (verseIndex === null) return true;
    return routeIsActive(route) || relations.some((r) => r.id === route.relationId);
  });
  return { placeIds, contextPlaceIds, routes, relations, routeIsActive };
}

export type VerseGeographyAction =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'route';
      readonly label: '查看本句行旅';
      readonly placeIds: readonly string[];
      readonly routeKeys: readonly string[];
    }
  | {
      readonly kind: 'place';
      readonly label: '查看本句地理';
      readonly placeIds: readonly string[];
    }
  | {
      readonly kind: 'region';
      readonly label: '查看相关区域';
      readonly regionId: string;
      readonly regionName: string;
      readonly placeIds: readonly string[];
    };

function isDisplayableVersePlace(place: GeoPlaceResult | undefined): place is GeoPlaceResult {
  if (!place) return false;
  if (place.origin === 'lecture') return false;
  // Background-inferred, mythical, or allusion places must never masquerade as concrete verse pins.
  if (place.confidence !== 'explicit') return false;
  if (place.coordSource === 'none') return false;
  return (
    typeof place.lng === 'number' &&
    typeof place.lat === 'number' &&
    Number.isFinite(place.lng) &&
    Number.isFinite(place.lat)
  );
}

function isBroadRegionAnchor(place: GeoPlaceResult): boolean {
  if (place.coordSource === 'gazetteer') return false;
  const note = `${place.locationNote ?? ''} ${place.modernName ?? ''}`;
  return (
    place.id.endsWith('-region') ||
    /(?:泛指|一带|历史地域|大区|区域示意|流域一带)/u.test(note)
  );
}

/**
 * Single source of truth shared by Classroom and Map to decide whether a specific
 * verse has an actionable geographic entry (route, concrete place, or broad region),
 * or should show no location button (allusion, imagery, unlocated, background-only,
 * lecture supplement, or pending analysis).
 */
export function resolveVerseGeographyAction(
  analysis: PoetryGeographyAnalysis | null | undefined,
  verseIndex: number | null,
): VerseGeographyAction {
  if (!analysis || verseIndex === null || verseIndex < 0 || verseIndex >= analysis.poem.verses.length) {
    return { kind: 'none' };
  }

  const selection = verseMapSelection(analysis, verseIndex);
  const displayableById = new Map(
    analysis.places.filter(isDisplayableVersePlace).map((place) => [place.id, place]),
  );

  const directPlaceIds = selection.placeIds.filter((id) => displayableById.has(id));
  const activeMappableRoutes = selection.routes.filter((route) => {
    if (!selection.routeIsActive(route)) return false;
    const from = analysis.places[route.fromIndex];
    const to = analysis.places[route.toIndex];
    return isDisplayableVersePlace(from) && isDisplayableVersePlace(to);
  });

  if (activeMappableRoutes.length > 0) {
    const routePlaceIds = Array.from(
      new Set([
        ...directPlaceIds,
        ...activeMappableRoutes.flatMap((route) => {
          const from = analysis.places[route.fromIndex];
          const to = analysis.places[route.toIndex];
          return [from?.id, to?.id].filter((id): id is string => Boolean(id && displayableById.has(id)));
        }),
      ]),
    );
    return {
      kind: 'route',
      label: '查看本句行旅',
      placeIds: routePlaceIds,
      routeKeys: activeMappableRoutes.map(poemRouteKey),
    };
  }

  if (directPlaceIds.length === 0) {
    return { kind: 'none' };
  }

  const directPlaces = directPlaceIds
    .map((id) => displayableById.get(id))
    .filter((place): place is GeoPlaceResult => Boolean(place));

  if (directPlaces.length > 0 && directPlaces.every(isBroadRegionAnchor)) {
    const matchedRegions = directPlaces
      .map((place) => regionForPlace3D(place))
      .filter((region): region is NonNullable<typeof region> => Boolean(region));
    const uniqueRegionIds = new Set(matchedRegions.map((region) => region.id));
    if (uniqueRegionIds.size === 1 && matchedRegions[0]) {
      return {
        kind: 'region',
        label: '查看相关区域',
        regionId: matchedRegions[0].id,
        regionName: matchedRegions[0].name,
        placeIds: directPlaceIds,
      };
    }
  }

  return {
    kind: 'place',
    label: '查看本句地理',
    placeIds: directPlaceIds,
  };
}

export interface PoemPlaceGloss {
  readonly placeId: string;
  readonly phrase: string;
  readonly modernLabel: string;
  readonly note: string;
  readonly firstVerseIndex: number | null;
  readonly badge?: string;
}

function conciseGlossSentence(raw: string | undefined, maxLen = 46): string {
  const cleaned = (raw ?? '').replace(/\s+/gu, ' ').trim();
  if (!cleaned || cleaned.includes('正在结合全诗解析地理赏析')) return '';
  const firstClause = cleaned.split(/[。！？]/u)[0]?.trim() ?? cleaned;
  const candidate = firstClause.length >= 6 ? firstClause : cleaned;
  if (candidate.length <= maxLen) {
    return /[。！？…]$/u.test(candidate) ? candidate : `${candidate}。`;
  }
  return `${candidate.slice(0, maxLen - 1).replace(/[，、；：]$/u, '')}…`;
}

/**
 * Build concise, poem-ordered Song-style place glosses for the poem card.
 * Mentions in the verses appear first in reading order, followed by title/background places.
 */
export function buildPoemPlaceGlosses(analysis: PoetryGeographyAnalysis): PoemPlaceGloss[] {
  const mappable = analysis.places.filter((p) => p.lng !== null && p.lat !== null);
  if (mappable.length === 0) return [];

  const placeById = new Map(mappable.map((p) => [p.id, p]));
  const bindings = analysis.verseGeography ?? bindPoemVerses(analysis);
  const firstMentionById = new Map<
    string,
    { phrase: string; verseIndex: number; start: number; role?: string }
  >();

  for (const binding of bindings) {
    const verse = analysis.poem.verses[binding.verseIndex] ?? '';
    const spans = verseMentionSpans(verse, binding.mentions);
    for (const span of spans) {
      if (!placeById.has(span.placeId) || firstMentionById.has(span.placeId)) continue;
      firstMentionById.set(span.placeId, {
        phrase: span.phrase,
        verseIndex: binding.verseIndex,
        start: span.start,
        role: span.role,
      });
    }
  }

  const orderedIds: string[] = [];
  const mentionEntries = [...firstMentionById.entries()].sort(
    (a, b) => a[1].verseIndex - b[1].verseIndex || a[1].start - b[1].start,
  );
  for (const [id] of mentionEntries) orderedIds.push(id);
  for (const place of mappable) {
    if (!firstMentionById.has(place.id)) orderedIds.push(place.id);
  }

  const glosses: PoemPlaceGloss[] = [];
  for (const id of orderedIds) {
    const place = placeById.get(id);
    if (!place) continue;
    const mention = firstMentionById.get(id);
    const cleanAncient = place.ancientName.replace(/^\d+\.\s*/u, '').trim();
    const phrase = mention?.phrase?.trim() || cleanAncient;
    const rawModern = (place.modernName || place.province || '').trim();
    const modernLabel = rawModern
      ? rawModern.startsWith('今')
        ? rawModern
        : `今${rawModern}`
      : '';
    const note =
      conciseGlossSentence(place.locationNote) ||
      conciseGlossSentence(place.geoExplanation) ||
      conciseGlossSentence(place.historicalNote) ||
      conciseGlossSentence(place.landform) ||
      (mention?.role && mention.role !== '诗中地点' ? `${mention.role}。` : '');

    const badge =
      place.confidence === 'inferred'
        ? place.origin === 'lecture'
          ? '讲解补充'
          : '背景推断'
        : place.confidence === 'mythical'
          ? '神话意象'
          : undefined;

    glosses.push({
      placeId: place.id,
      phrase,
      modernLabel,
      note,
      firstVerseIndex: mention ? mention.verseIndex : null,
      badge,
    });
  }
  return glosses;
}
