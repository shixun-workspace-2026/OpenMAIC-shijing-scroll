import { describe, expect, it } from 'vitest';
import { CURATED_PLACE_GROUPS, searchMapPlaces } from '@/lib/poetry/place-search';

describe('searchMapPlaces (寻地览胜)', () => {
  it('finds curated poetic landmarks directly by name', () => {
    const yueyang = searchMapPlaces('岳阳楼');
    expect(yueyang.length).toBeGreaterThan(0);
    expect(yueyang[0]).toMatchObject({
      kind: 'landmark',
      landmark: { id: 'dongting-yueyang' },
    });

    const tengwang = searchMapPlaces('滕王阁');
    expect(tengwang[0]).toMatchObject({
      kind: 'landmark',
      landmark: { id: 'tengwang-pavilion' },
    });
  });

  it('supports ancient-to-modern alias search with matchedAlias highlight', () => {
    const baixia = searchMapPlaces('白下');
    expect(baixia[0]).toMatchObject({
      kind: 'landmark',
      landmark: { id: 'jinling-nanjing' },
      matchedAlias: '白下',
    });

    const guangling = searchMapPlaces('广陵');
    expect(guangling[0]).toMatchObject({
      kind: 'landmark',
      landmark: { id: 'guangling-yangzhou' },
    });

    const gusu = searchMapPlaces('姑苏');
    expect(gusu[0]).toMatchObject({
      kind: 'landmark',
      landmark: { id: 'gusu-suzhou' },
    });
  });

  it('matches provinces and returns province explorer items', () => {
    const jiangsu = searchMapPlaces('江苏');
    const provItem = jiangsu.find((item) => item.kind === 'province');
    expect(provItem).toBeDefined();
    expect(provItem).toMatchObject({
      kind: 'province',
      provinceName: '江苏省',
    });
    if (provItem?.kind === 'province') {
      expect(provItem.landmarkCount).toBeGreaterThan(0);
    }

    const sichuan = searchMapPlaces('四川省');
    expect(sichuan[0]).toMatchObject({
      kind: 'province',
      provinceName: '四川省',
    });
  });

  it('resolves historical prefectures and municipal fallback coordinates', () => {
    const huangzhou = searchMapPlaces('黄州');
    expect(huangzhou[0]).toMatchObject({
      title: '黄州',
    });

    const mizhou = searchMapPlaces('密州');
    expect(mizhou[0]).toMatchObject({
      kind: 'city',
      title: '密州',
      province: '山东省',
    });

    const huizhou = searchMapPlaces('惠州');
    expect(huizhou[0]).toMatchObject({
      title: '惠州',
    });

    const hanzhong = searchMapPlaces('汉中');
    expect(hanzhong[0]).toMatchObject({
      kind: 'city',
      title: '汉中',
      province: '陕西省',
    });

    const dasanguan = searchMapPlaces('大散关');
    expect(dasanguan[0]).toMatchObject({
      kind: 'city',
      title: '大散关',
      province: '陕西省',
    });
  });

  it('finds nearby poetic sites such as 杜甫草堂 and 曲江', () => {
    const caotang = searchMapPlaces('杜甫草堂');
    expect(caotang[0]).toMatchObject({
      kind: 'landmark',
      title: '杜甫草堂',
    });

    const qujiang = searchMapPlaces('曲江');
    expect(qujiang[0]).toMatchObject({
      kind: 'landmark',
      title: '曲江',
    });
  });

  it('returns empty array for empty or unmatched queries', () => {
    expect(searchMapPlaces('')).toEqual([]);
    expect(searchMapPlaces('   ')).toEqual([]);
    expect(searchMapPlaces('火星基地不存在')).toEqual([]);
  });

  it('populates all curated place directory groups with valid entries', () => {
    expect(CURATED_PLACE_GROUPS.length).toBe(4);
    for (const group of CURATED_PLACE_GROUPS) {
      expect(group.items.length).toBeGreaterThanOrEqual(6);
      for (const item of group.items) {
        if (item.kind === 'landmark') {
          expect(Number.isFinite(item.landmark.lng)).toBe(true);
          expect(Number.isFinite(item.landmark.lat)).toBe(true);
        } else if (item.kind === 'city') {
          expect(Number.isFinite(item.lng)).toBe(true);
          expect(Number.isFinite(item.lat)).toBe(true);
        } else {
          expect(item.provinceName.length).toBeGreaterThan(0);
        }
      }
    }
  });
});
