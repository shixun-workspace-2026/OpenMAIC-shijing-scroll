import type { GeoRouteSegment, PoemVerseGeography, PoetryGeographyAnalysis } from './geo-gazetteer';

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
