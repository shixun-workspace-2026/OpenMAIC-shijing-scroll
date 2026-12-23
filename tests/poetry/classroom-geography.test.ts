import { describe, expect, it } from 'vitest';
import {
  addLecturePlace,
  currentClassroomVerses,
  explicitLectureLandmarks,
  hasGeographyKnowledge,
  lectureExcerpt,
  resolveMapVerse,
} from '@/lib/poetry/classroom-geography';
import { buildPoetryMapHref, POETRY_GEO_LANDMARKS } from '@/lib/poetry/geo-gazetteer';
import { WENGUANJUN_GEOGRAPHY } from '@/lib/poetry/poem-geography-curated';
import { preparePoemGeography, verseMapSelection } from '@/lib/poetry/poem-geography';

describe('classroom to verse geography links', () => {
  const verses = WENGUANJUN_GEOGRAPHY.poem.verses;
  it('keeps exact verse text, author, source and return path in an encoded link', () => {
    const url = new URL(
      buildPoetryMapHref({
        query: '闻官军收河南河北',
        title: '闻官军收河南河北',
        author: '杜甫',
        verse: verses[6],
        source: 'poem',
        from: '/classroom/test',
      }),
      'http://localhost',
    );
    expect(url.searchParams.get('verse')).toBe(verses[6]);
    expect(url.searchParams.get('author')).toBe('杜甫');
    expect(url.searchParams.get('source')).toBe('poem');
    expect(url.searchParams.get('from')).toBe('/classroom/test');
    expect(resolveMapVerse(verses, url.searchParams.get('verse')!, 0)).toBe(6);
  });
  it('uses original text rather than mismatched indices and refuses ambiguous guesses', () => {
    expect(resolveMapVerse(verses, ' 即从巴峡穿巫峡。 ', 0)).toBe(6);
    expect(resolveMapVerse(verses, '不存在的诗句', 6)).toBeNull();
    expect(resolveMapVerse(['相思。', '相思。'], '相思')).toBeNull();
    expect(resolveMapVerse(['相思。', '相思。'], '相思', 1)).toBe(1);
    expect(resolveMapVerse(verses, verses[6] + verses[7])).toBeNull();
  });
  it('prefers the current speech over an entire slide and leaves multiple matches selectable', () => {
    expect(
      currentClassroomVerses(
        verses,
        '我们来读「即从巴峡穿巫峡」，这里有两处地名。',
        verses.join(''),
      ),
    ).toEqual([verses[6]]);
    expect(currentClassroomVerses(verses, '接着讲归乡方向', verses[6] + verses[7])).toEqual([
      verses[6],
      verses[7],
    ]);
    expect(currentClassroomVerses(verses, '普通讲解', '')).toEqual([]);
  });
  it('does not infer lecture landmarks merely from a poem title', () => {
    expect(explicitLectureLandmarks('今天学习《春晓》')).toEqual([]);
    expect(hasGeographyKnowledge('此处是山地垂直气候，降水充沛')).toBe(true);
    expect(hasGeographyKnowledge('这句表达了喜悦心情')).toBe(false);
  });
  it('adds a grounded lecture supplement without claiming it appears in the verse', () => {
    const landmark = POETRY_GEO_LANDMARKS.find((entry) => entry.ancientNames.includes('剑门关'))!;
    const excerpt = '剑外指剑门关以南的蜀地。';
    const result = addLecturePlace(WENGUANJUN_GEOGRAPHY, landmark.id, excerpt);
    expect(result.analysis.places).toHaveLength(7);
    const extra = result.analysis.places.at(-1)!;
    expect(extra.confidence).toBe('inferred');
    expect(extra.geoExplanation).toContain(excerpt);
    const prepared = preparePoemGeography(result.analysis);
    expect(verseMapSelection(prepared, null).placeIds).toHaveLength(6);
    expect(verseMapSelection(prepared, null).placeIds).not.toContain(extra.id);
    expect(
      prepared.verseGeography
        ?.flatMap((entry) => entry.mentions)
        .some((mention) => mention.placeId === extra.id),
    ).toBe(false);
    expect(
      addLecturePlace(WENGUANJUN_GEOGRAPHY, landmark.id, '讲解中没有对应名称').placeId,
    ).toBeNull();
    expect(WENGUANJUN_GEOGRAPHY.places).toHaveLength(6);
  });
  it('retains the chosen place even when it appears late in a long lecture', () => {
    const landmark = POETRY_GEO_LANDMARKS.find((entry) => entry.name === '泰山')!;
    const excerpt = lectureExcerpt('前文'.repeat(400) + '泰山位于山东，山地地形显著。', landmark);
    expect(excerpt.length).toBeLessThanOrEqual(360);
    expect(excerpt).toContain('泰山');
  });
});
