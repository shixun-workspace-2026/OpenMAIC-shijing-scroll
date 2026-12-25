import { describe, expect, it } from 'vitest';
import {
  resolvePhotoProfile,
  matchesPhotoPoi,
  selectReviewedPhotos,
  type GeoPhoto,
} from '@/lib/poetry/geo-photo-policy';

const photo = (id: string, caption = '天姥山山景'): GeoPhoto => ({
  id,
  imageUrl: `https://example.com/${id}.jpg`,
  source: 'amap',
  caption,
  pageUrl: 'https://example.com/place',
  poiName: '天姥山',
  review: 'vision',
});
describe('atlas photo place and subject policy', () => {
  it('keeps Tianmu mountain separate from its temple and parking facilities', () => {
    const p = resolvePhotoProfile('天姥山', '浙江省绍兴市新昌县天姥山', '天姥寺');
    expect(p.subject).toContain('山体');
    expect(p.queries).not.toContain('天姥寺');
    expect(matchesPhotoPoi(p, { name: '天姥寺', city: '绍兴市' })).toBe(false);
    expect(matchesPhotoPoi(p, { name: '天姥山', city: '绍兴市' })).toBe(true);
    expect(matchesPhotoPoi(p, { name: '天姥山停车场', city: '绍兴市' })).toBe(false);
  });
  it('separates Gusu city, Fengqiao bridge and Hanshan temple profiles', () => {
    const gusu = resolvePhotoProfile('姑苏城', '江苏省苏州市', '枫桥景区');
    const bridge = resolvePhotoProfile('枫桥', '江苏省苏州市');
    const temple = resolvePhotoProfile('寒山寺', '江苏省苏州市');
    expect(new Set([gusu.key, bridge.key, temple.key]).size).toBe(3);
    expect(gusu.subject).toContain('水巷');
    expect(gusu.queries).not.toContain('枫桥景区');
    expect(bridge.subject).toContain('桥');
    expect(temple.subject).toContain('寺');
    expect(matchesPhotoPoi(bridge, { name: '枫桥景区', city: '另一个市' })).toBe(false);
  });
  it('does not substitute Sand Lake for Juyan or Sandiequan for Xianglu peak', () => {
    expect(
      resolvePhotoProfile('居延 · 塞上长河', '', '沙坡头旅游景区黄河区').queries,
    ).not.toContain('沙坡头旅游景区黄河区');
    expect(resolvePhotoProfile('庐山 · 香炉峰', '', '三叠泉瀑布').queries).not.toContain(
      '三叠泉瀑布',
    );
    expect(resolvePhotoProfile('幽州', '北京市', '天坛公园').queries).not.toContain('天坛公园');
  });
  it('does not turn coordinate aliases for sub-landmarks into their parent city', () => {
    const lumen = resolvePhotoProfile('襄阳 · 鹿门山', '湖北省襄阳市鹿门山');
    expect(['lumen-mountain', 'xiangyang-lumen:鹿门山']).toContain(lumen.key);
    expect(lumen.queries).toEqual(['鹿门山']);
    expect(lumen.subject).toContain('山体');
    expect(resolvePhotoProfile('乌衣巷', '江苏省南京市').queries).toEqual(['乌衣巷']);
  });
  it('keeps namesakes in different provinces and cities out of curated galleries', () => {
    const beijing = resolvePhotoProfile('香炉峰', '北京市海淀区香山公园');
    expect(beijing.key).not.toBe('lushan-xianglu');
    expect(beijing.city).toBe('北京市');
    expect(beijing.queries).not.toContain('庐山香炉峰');
    const zhuji = resolvePhotoProfile('枫桥', '浙江省绍兴市诸暨市枫桥镇');
    expect(zhuji.key).not.toBe('fengqiao');
    expect(zhuji.city).toBe('绍兴市');
    expect(resolvePhotoProfile('香炉峰', '江西省九江市庐山').key).toBe('lushan-xianglu');
  });
  it('rejects unreviewed, nonphotographic, low quality and dominant irrelevant subjects', () => {
    const candidates = [
      photo('car'),
      photo('sculpture'),
      photo('good'),
      photo('drawing'),
      photo('low'),
      photo('unknown'),
    ];
    const base = { photograph: true, subjectMatches: true, excludedDominant: false, quality: 0.85 };
    const reviews = [
      { id: 'car', ...base, excludedDominant: true },
      { id: 'sculpture', ...base, subjectMatches: false },
      { id: 'good', ...base },
      { id: 'drawing', ...base, photograph: false },
      { id: 'low', ...base, quality: 0.3 },
    ];
    expect(selectReviewedPhotos(candidates, reviews, []).map((p) => p.id)).toEqual(['good']);
    expect(selectReviewedPhotos(candidates, [], [])).toEqual([]);
    expect(selectReviewedPhotos(candidates, reviews, ['good'])).toEqual([]);
  });
  it('rejects misleading captions and duplicates even after visual approval', () => {
    const candidates = [photo('a', '天姥山停车场'), photo('b'), photo('b')];
    const reviews = ['a', 'b'].map((id) => ({
      id,
      photograph: true,
      subjectMatches: true,
      excludedDominant: false,
      quality: 0.9,
    }));
    expect(selectReviewedPhotos(candidates, reviews, []).map((p) => p.id)).toEqual(['b']);
  });
});
