import { describe, expect, it } from 'vitest';
import {
  buildPoetryMapHref,
  FEATURED_GEO_POEMS,
  findGeoLandmarksInText,
  resolveGeoAnchor,
} from '@/lib/poetry/geo-gazetteer';
import { isExactPlaceSearchMatch, searchMapPlaces } from '@/lib/poetry/place-search';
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

  it('resolves multi-province / macro-region stops and distinct historic prefectures/counties', () => {
    // 韦庄：江南（润州、越州一带） with multi-province or macro-region province label
    const jiangnanMulti = resolveGeoAnchor({
      ancientName: '江南（润州、越州一带）',
      modernName: '江苏省镇江市、浙江省绍兴市一带',
      province: '江苏、浙江',
    });
    expect(jiangnanMulti).not.toBeNull();
    expect(['江苏省', '浙江省']).toContain(jiangnanMulti?.province);

    const jiangnanMacro = resolveGeoAnchor({
      ancientName: '江南（润州、越州一带）',
      modernName: '江南一带',
      province: '江南',
    });
    expect(jiangnanMacro).not.toBeNull();
    expect(['江苏省', '浙江省']).toContain(jiangnanMacro?.province);

    // 曹植：临淄 vs 鄄城 must resolve to distinct coordinates (not collapsed to Jinan)
    const linzi = resolveGeoAnchor({
      ancientName: '临淄',
      modernName: '山东省淄博市临淄区',
      province: '山东省',
    });
    const juancheng = resolveGeoAnchor({
      ancientName: '鄄城',
      modernName: '山东省菏泽市鄄城县',
      province: '山东省',
    });
    expect(linzi?.province).toBe('山东省');
    expect(juancheng?.province).toBe('山东省');
    expect(Math.hypot((linzi!.lng - juancheng!.lng), (linzi!.lat - juancheng!.lat))).toBeGreaterThan(2);

    // 高频历史名城/古县映射：邺城、许都、谯郡、东阿、陈郡、临川、吉州、青州
    expect(resolveGeoAnchor({ ancientName: '邺城', province: '河北省' })?.lng).toBeCloseTo(114.61, 1);
    expect(resolveGeoAnchor({ ancientName: '许都', province: '河南省' })?.lng).toBeCloseTo(113.83, 1);
    expect(resolveGeoAnchor({ ancientName: '谯郡', province: '安徽省' })?.lng).toBeCloseTo(115.78, 1);
    expect(resolveGeoAnchor({ ancientName: '东阿', province: '山东省' })?.lng).toBeCloseTo(116.25, 1);
    expect(resolveGeoAnchor({ ancientName: '陈郡', province: '河南省' })?.lng).toBeCloseTo(114.87, 1);
    expect(resolveGeoAnchor({ ancientName: '临川', province: '江西省' })?.lng).toBeCloseTo(116.36, 1);
    expect(resolveGeoAnchor({ ancientName: '吉州', province: '江西省' })?.lng).toBeCloseTo(114.99, 1);
    expect(resolveGeoAnchor({ ancientName: '青州', province: '山东省' })?.lng).toBeCloseTo(118.48, 1);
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

  it('indexes poetry macro-regions in place search and distinguishes exact vs fuzzy matches', () => {
    const guanzhong = searchMapPlaces('关中');
    expect(guanzhong[0]?.kind).toBe('region');
    expect(guanzhong[0]?.title).toBe('关中河洛');
    expect(isExactPlaceSearchMatch(guanzhong[0]!, '关中')).toBe(true);

    const jiangnan = searchMapPlaces('江南');
    expect(jiangnan[0]?.kind).toBe('region');
    expect(jiangnan[0]?.title).toBe('江南吴越');
    expect(isExactPlaceSearchMatch(jiangnan[0]!, '江南')).toBe(true);

    const fuzzy = searchMapPlaces('山');
    expect(fuzzy.length).toBeGreaterThan(1);
    expect(isExactPlaceSearchMatch(fuzzy[0]!, '山')).toBe(false);
  });
});
