import { describe, expect, it } from 'vitest';
import { FEATURED_GEO_POEMS } from '@/lib/poetry/geo-gazetteer';
import {
  WENGUANJUN_GEOGRAPHY,
  matchCuratedPoemGeography,
} from '@/lib/poetry/poem-geography-curated';
import {
  buildPoemPlaceGlosses,
  preparePoemGeography,
  verseMapSelection,
  verseMentionSpans,
} from '@/lib/poetry/poem-geography';

describe('verse-level poetry geography', () => {
  const poem = preparePoemGeography(WENGUANJUN_GEOGRAPHY);
  const names = (ids: readonly string[]) =>
    ids.map((id) => poem.places.find((place) => place.id === id)?.ancientName);

  it('retains all eight verses and six places, with no travel route to the news region', () => {
    expect(poem.poem.verses).toHaveLength(8);
    expect(names(verseMapSelection(poem, null).placeIds)).toEqual([
      '剑外',
      '蓟北',
      '巴峡',
      '巫峡',
      '襄阳',
      '洛阳',
    ]);
    const first = verseMapSelection(poem, 0);
    expect(names(first.placeIds)).toEqual(['剑外', '蓟北']);
    expect(first.routes).toEqual([]);
    expect(first.relations.map((r) => r.kind)).toEqual(['message']);
  });

  it('highlights each return clause while retaining the entire imagined route as context', () => {
    const earlier = verseMapSelection(poem, 6);
    const later = verseMapSelection(poem, 7);
    expect(names(earlier.placeIds)).toEqual(['巴峡', '巫峡']);
    expect(names(later.placeIds)).toEqual(['襄阳', '洛阳']);
    expect(names(earlier.contextPlaceIds)).toEqual(['巴峡', '巫峡', '襄阳', '洛阳']);
    expect(earlier.routes).toHaveLength(3);
    expect(earlier.routes.every((r) => r.kind === 'imagined')).toBe(true);
    expect(earlier.routes.filter(earlier.routeIsActive).map((r) => r.toIndex)).toEqual([3, 4]);
    expect(later.routes.filter(later.routeIsActive).map((r) => r.toIndex)).toEqual([4, 5]);
  });

  it('does not force unrelated verses onto a background place', () => {
    const selection = verseMapSelection(poem, 1);
    expect(selection.placeIds).toEqual([]);
    expect(selection.contextPlaceIds).toEqual([]);
    expect(selection.routes).toEqual([]);
    const spring = preparePoemGeography(FEATURED_GEO_POEMS.find((p) => p.poem.title === '春晓')!);
    expect(verseMapSelection(spring, 0).placeIds).toEqual([]);
  });

  it('exposes two separate clickable place spans in one verse', () => {
    const mentions = poem.verseGeography!.find((binding) => binding.verseIndex === 0)!.mentions;
    expect(verseMentionSpans(poem.poem.verses[0], mentions).map((span) => span.phrase)).toEqual([
      '剑外',
      '蓟北',
    ]);
    expect(verseMentionSpans('剑外又念剑外', mentions).map((span) => span.start)).toEqual([0, 4]);
  });

  it('preserves approved cross-verse journeys when upgrading existing featured poems', () => {
    const original = FEATURED_GEO_POEMS.find((p) => p.poem.title === '早发白帝城')!;
    const prepared = preparePoemGeography(original);
    expect(verseMapSelection(prepared, 0).routes).toHaveLength(1);
    expect(verseMapSelection(prepared, 1).contextPlaceIds).toContain(original.places[0].id);
    expect(preparePoemGeography(prepared)).toEqual(prepared);
  });

  it('resolves the complete example from title or verse without matching unrelated text', () => {
    expect(matchCuratedPoemGeography('闻官军收河南河北')?.places).toHaveLength(6);
    expect(matchCuratedPoemGeography('剑外忽传')?.poem.verses).toHaveLength(8);
    expect(matchCuratedPoemGeography('洛阳')).toBeNull();
    expect(matchCuratedPoemGeography('夜泊寒山寺')).toBeNull();
  });

  it('keeps background associations out of clickable poem mentions', () => {
    const background = { ...poem.places[0], confidence: 'inferred' as const };
    const prepared = preparePoemGeography({
      ...poem,
      places: [background],
      verseGeography: [
        { verseIndex: 0, mentions: [{ placeId: background.id, phrase: '剑外', role: '背景关联' }] },
      ],
      routes: [],
      relations: [],
    });
    expect(verseMapSelection(prepared, 0).placeIds).toEqual([]);
    expect(verseMapSelection(prepared, null).placeIds).toEqual([background.id]);
  });

  it('preserves the full poem and empty selection when no locations are confirmed', () => {
    const prepared = preparePoemGeography({
      ...poem,
      places: [],
      routes: [],
      relations: [],
      verseGeography: [],
    });
    expect(prepared.poem.verses).toEqual(poem.poem.verses);
    expect(verseMapSelection(prepared, null).contextPlaceIds).toEqual([]);
    expect(verseMapSelection(prepared, 0).placeIds).toEqual([]);
  });

  it('builds concise poem-ordered place glosses for verses and title places', () => {
    const fengqiao = preparePoemGeography(
      FEATURED_GEO_POEMS.find((item) => item.poem.title === '枫桥夜泊')!,
    );
    const glosses = buildPoemPlaceGlosses(fengqiao);
    expect(glosses.length).toBeGreaterThanOrEqual(2);
    expect(glosses.some((item) => item.phrase.includes('姑苏'))).toBe(true);
    expect(glosses.some((item) => item.phrase.includes('寒山寺'))).toBe(true);
    for (const item of glosses) {
      expect(item.modernLabel.startsWith('今')).toBe(true);
      expect(item.note.length).toBeGreaterThan(4);
      expect(item.note.length).toBeLessThanOrEqual(48);
    }

    const wgjGlosses = buildPoemPlaceGlosses(poem);
    expect(wgjGlosses.map((g) => g.phrase)).toEqual(['剑外', '蓟北', '巴峡', '巫峡', '襄阳', '洛阳']);
    expect(wgjGlosses[0].firstVerseIndex).toBe(0);
    expect(wgjGlosses[2].firstVerseIndex).toBe(6);
  });
});
