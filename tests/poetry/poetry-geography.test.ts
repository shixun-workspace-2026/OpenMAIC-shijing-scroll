import { describe, expect, it } from 'vitest';
import {
  buildPoetryMapHref,
  FEATURED_GEO_POEMS,
  findGeoLandmarksInText,
  resolveGeoAnchor,
} from '@/lib/poetry/geo-gazetteer';
import { projectChina } from '@/components/poetry/china-scroll-map';

describe('poetry geography gazetteer and projection', () => {
  it('uses an explicitly labeled local reference and never mistakes faraway related places for aliases', () => {
    const nearby = resolveGeoAnchor({ ancientName: '醉翁亭' })!;
    expect(nearby.lng).not.toBeNull();
    expect(nearby.landmark?.name).toBe('醉翁亭');
    expect(nearby.landmark?.referenceLandmarkId).toBe('chuzhou-zuiweng');
    expect(nearby.locationNote).toContain('附近参考');
    expect(findGeoLandmarksInText('游醉翁亭。')[0].name).toBe('醉翁亭');
    expect(resolveGeoAnchor({ ancientName: '楼兰' })).toBeNull();
    expect(resolveGeoAnchor({ ancientName: '荆门' })).toBeNull();
    expect(resolveGeoAnchor({ ancientName: '衡阳' })?.lat).toBeCloseTo(26.89, 1);
    expect(resolveGeoAnchor({ ancientName: '敦煌' })?.lng).toBeCloseTo(94.66, 1);
    expect(resolveGeoAnchor({ ancientName: '杭州', province: '广东省' })).toBeNull();
  });
  it('resolves ancient poetry aliases accurately to authoritative WGS84 coordinates', () => {
    const hanshan = resolveGeoAnchor({ ancientName: '寒山寺', modernName: '江苏省苏州市' });
    expect(hanshan?.coordSource).toBe('gazetteer');
    expect(hanshan?.province).toBe('江苏省');
    expect(hanshan?.lng).toBeCloseTo(120.57, 1);
    expect(hanshan?.lat).toBeCloseTo(31.31, 1);

    const gusu = resolveGeoAnchor({ ancientName: '姑苏城' });
    expect(gusu?.coordSource).toBe('gazetteer');
    expect(gusu?.province).toBe('江苏省');

    const baidi = resolveGeoAnchor({ ancientName: '白帝城' });
    expect(baidi?.coordSource).toBe('gazetteer');
    expect(baidi?.province).toBe('重庆市');

    const yangguan = resolveGeoAnchor({ ancientName: '阳关' });
    expect(yangguan?.coordSource).toBe('gazetteer');
    expect(yangguan?.province).toBe('甘肃省');
  });

  it('falls back cleanly to China provincial/municipal coordinates for unlisted spots', () => {
    const fallback = resolveGeoAnchor({
      ancientName: '某古渡',
      modernName: '浙江省温州市某古村',
      province: '浙江省',
    });
    expect(fallback?.coordSource).toBe('admin-fallback');
    expect(fallback?.province).toBe('浙江省');
    expect(fallback?.lng).toBeGreaterThan(118);
    expect(fallback?.lat).toBeGreaterThan(26);
  });

  it('projects featured poem coordinates cleanly inside the SVG China viewport', () => {
    expect(FEATURED_GEO_POEMS.length).toBeGreaterThanOrEqual(6);
    for (const item of FEATURED_GEO_POEMS) {
      for (const place of item.places) {
        expect(place.lng).not.toBeNull();
        expect(place.lat).not.toBeNull();
        const [x, y] = projectChina(place.lng!, place.lat!);
        expect(x).toBeGreaterThan(40);
        expect(x).toBeLessThan(960);
        expect(y).toBeGreaterThan(30);
        expect(y).toBeLessThan(730);
      }
    }
  });

  it('detects classical geography terms inside teacher narration and builds deep-link hrefs', () => {
    const found = findGeoLandmarksInText(
      '张继夜泊姑苏城外的寒山寺，远听钟声；而李白则顺长江自白帝城东下江陵。',
      3,
    );
    expect(found.map((l) => l.id)).toEqual(['gusu-suzhou', 'hanshan-temple', 'baidi-city']);

    const inferredFromTitle = findGeoLandmarksInText('今天我们来赏读孟浩然的《春晓》。', 2);
    expect(inferredFromTitle[0]?.id).toBe('xiangyang-lumen');

    expect(
      buildPoetryMapHref({ placeId: 'hanshan-temple', from: '/classroom/stage-123' }),
    ).toBe('/map?place=hanshan-temple&from=%2Fclassroom%2Fstage-123');
  });
});
