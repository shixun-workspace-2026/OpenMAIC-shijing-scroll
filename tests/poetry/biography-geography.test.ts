import { describe, expect, it } from 'vitest';
import {
  biographyGeography,
  biographyMapHref,
  biographyPeriodFromPlace,
  biographyPlace,
  biographyPoemLinks,
  resolveBiographyStop,
} from '@/lib/poetry/biography-geography';
import { findPoetItinerary } from '@/lib/poetry/poet-itineraries';
import { buildMapJourney, routeProgress } from '@/lib/poetry/map-exploration';

describe('biography geography', () => {
  it('keeps a nearby reference usable without replacing the original place name', () => {
    const place = biographyPlace('醉翁亭')!;
    expect(place.name).toBe('醉翁亭');
    expect(place.lng).not.toBeNull();
    expect(place.locationNote).toContain('附近参考');
    expect(place.locationNote).toContain('滁州琅琊山');
    const sentence = biographyGeography('游醉翁亭。', '欧阳修', '宋')[0];
    expect(new URL(biographyMapHref({ poet: '欧阳修', sentenceId: sentence.id,
      excerpt: sentence.text, mention: sentence.mentions[0] }), 'http://localhost').searchParams.get('bioPlace')).toBe('醉翁亭');
  });
  it('links the poet’s anaphoric visit while keeping the host’s office separate', () => {
    const sentence = biographyGeography('族人阳冰为当涂令，白往依之。', '李白', '唐')[0];
    expect(sentence.eventStopIds).toEqual(['libai-7-caishi']);
    expect(sentence.mentions.find(m => m.text === '当涂')?.stopId).toBeUndefined();
    for (const text of ['族人阳冰为当涂令。', '族人阳冰为当涂令，白未往依之。',
      '族人阳冰为当涂令，友人往依之。', '族人阳冰为当涂令，杜甫往依之。']) {
      expect(biographyGeography(text, '李白', '唐')[0].eventStopIds).toEqual([]);
    }
  });
  it('checks other subjects and negation before binding a life event', () => {
    for (const text of ['友人至长安。', '未至长安。']) {
      expect(biographyGeography(text, '李白', '唐')[0].mentions.every(m => !m.stopId)).toBe(true);
    }
    for (const text of ['苏洵通判杭州。', '苏辙贬儋州。', '未贬儋州。']) {
      expect(biographyGeography(text, '苏轼', '宋')[0].mentions.every(m => !m.stopId)).toBe(true);
    }
    expect(biographyGeography('主要作品有京口北固亭怀古。', '辛弃疾', '宋')[0].mentions).toEqual([]);
    expect(biographyGeography('长流夜郎。', '李白', '唐')[0].mentions.some(m => m.stopId)).toBe(false);
  });
  it('distinguishes historical city anchors from nearby scenic sites', () => {
    expect(biographyPlace('惠州')?.lng).toBeCloseTo(114.42, 1);
    expect(biographyPlace('浔阳')?.lng).toBeCloseTo(116.0, 1);
    expect(biographyPlace('江夏')?.lng).toBeCloseTo(114.3, 1);
    expect(biographyPlace('钱塘')?.lng).toBeCloseTo(120.15, 1);
    expect(biographyPlace('当涂')?.lng).toBeCloseTo(118.49, 1);
    expect(biographyPlace('荆门')).toMatchObject({ lng: null, lat: null });
  });
  it('understands classical appointments and dynasty-bound capital mentions', () => {
    expect(biographyGeography('元和十年，移柳州刺史。', '柳宗元', '唐')[0].mentions[0].stopId).toBe('liu-3-liuzhou');
    const capital = biographyGeography('少隐鹿门山，年四十，乃游京师。', '孟浩然', '唐')[0];
    expect(capital.mentions.find(m => m.text === '京师')?.stopId).toBe('meng-2-changan');
    expect(biographyGeography('历黄、池、睦三州刺史。', '杜牧', '唐')[0].mentions.map(m => m.place.name))
      .toEqual(['黄州', '池州', '睦州']);
    expect(biographyGeography('集三十卷。宋黄州刊本，杭州印行。', '苏轼', '宋').flatMap(s => s.mentions)).toEqual([]);
    const dumu = findPoetItinerary('杜牧')!;
    expect(biographyGeography('复为宣州团练判官。', '杜牧', '唐')[0].mentions[0].stopId).toBe('dumu-3-xuancheng');
    const offices = biographyGeography('历黄、池、睦三州刺史。', '杜牧', '唐')[0].mentions;
    expect(offices.every(mention => dumu.stops.some(stop => stop.id === mention.stopId && stop.placeName === mention.place.name))).toBe(true);
    expect(biographyGeography('复乞为湖州刺史。', '杜牧', '唐')[0].mentions[0].stopId).toBe('dumu-prefecture-4');
  });
  it('separates the poet’s Yongwang appointment from the prince’s Jiangling jurisdiction', () => {
    const sentence = biographyGeography('永王璘都督江陵，辟为僚佐。', '李白', '唐')[0];
    expect(sentence.eventStopIds).toEqual(['libai-yongwang']);
    const jiangling = sentence.mentions.find((mention) => mention.place.name === '江陵')!;
    expect(jiangling).toBeDefined();
    expect(jiangling.stopId).toBeUndefined();
    expect(jiangling.relation).toBe('地理提及');
    const context = { poet: '李白', dynasty: '唐', sentenceId: sentence.id, excerpt: sentence.text };
    const event = new URL(biographyMapHref({ ...context, stopIds: sentence.eventStopIds }), 'http://localhost');
    expect(event.searchParams.get('stop')).toBe('libai-yongwang');
    expect(event.searchParams.get('poet')).toBe('李白');
    expect(event.searchParams.get('relation')).toBe('生平事件');
    expect(event.searchParams.has('bioPlace')).toBe(false);
    const place = new URL(biographyMapHref({ ...context, mention: jiangling }), 'http://localhost');
    expect(place.searchParams.get('bioPlace')).toBe('江陵');
    expect(place.searchParams.has('poet')).toBe(false);
    const itinerary = findPoetItinerary('李白')!;
    const period = itinerary.stops.find((stop) => stop.id === 'libai-yongwang')!;
    expect(period.placeName).toBe('浔阳');
    expect(period.yearLabel).toContain('756—757');
    expect(itinerary.stops.findIndex((stop) => stop.id === period.id)).toBeLessThan(
      itinerary.stops.findIndex((stop) => stop.id === 'libai-6-baidi'),
    );
  });
  it.each([
    ['永王璘都督江陵。', '李白', '唐'],
    ['永王璘都督江陵，未辟为僚佐。', '李白', '唐'],
    ['永王璘辟杜甫为僚佐。', '李白', '唐'],
    ['永王璘都督江陵，辟为僚佐。', '杜甫', '唐'],
    ['永王璘都督江陵，辟为僚佐。', '李白', '宋'],
    ['《永王璘辟为僚佐》一篇。', '李白', '唐'],
  ])('does not fabricate an appointment from %s (%s, %s)', (text, poet, dynasty) => {
    expect(biographyGeography(text, poet, dynasty)[0].eventStopIds).toEqual([]);
  });
  it('supports the traditional appointment and preserves the existing Chang’an period', () => {
    expect(biographyGeography('永王璘都督江陵，辟為僚佐。', '李白', '唐')[0].eventStopIds)
      .toEqual(['libai-yongwang']);
    const sentence = biographyGeography('天宝初，至长安，往见贺知章。', '李白', '唐')[0];
    expect(sentence.mentions.find((mention) => mention.place.name === '长安')?.stopId)
      .toBe('libai-3-changan');
  });
  it('preserves original sentences and matches traditional place names', () => {
    const text = '蘇軾，四川人。後貶黃州。';
    const sentences = biographyGeography(text, '苏轼', '宋');
    expect(sentences.map((s) => s.text).join('')).toBe(text);
    expect(sentences[0].mentions[0].relation).toBe('籍贯与出生地');
    expect(sentences[1].mentions[0].text).toBe('黃州');
    expect(sentences[1].mentions[0].stopId).toBe('sushi-4-chibi');
  });
  it('keeps coordinates for cities, provinces and classical landmark aliases', () => {
    expect(biographyGeography('自号东坡居士。', '苏轼', '宋')[0].mentions).toEqual([]);
    expect(biographyPlace('杭州')?.name).toBe('杭州');
    expect(biographyPlace('杭州')?.lng).toBeCloseTo(120.15, 2);
    expect(biographyPlace('四川')?.lng).toBeCloseTo(104.07, 2);
    expect(biographyPlace('黄州')?.lng).not.toBeNull();
    expect(biographyPlace('不存在的地方')).toBeNull();
  });
  it('does not turn origins, other people journeys, dream places or titles into visits', () => {
    expect(
      biographyGeography('长安人。送孟浩然赴黄鹤楼。著《梦游天姥吟留别》。', '李白', '唐')
        .flatMap((s) => s.mentions)
        .map((m) => m.stopId),
    ).toEqual([undefined, undefined]);
    expect(
      biographyGeography('唐人李白入长安。', '李白', '宋')[0].mentions[0].stopId,
    ).toBeUndefined();
    expect(biographyGeography('李白入长安供奉翰林。', '李白', '唐')[0].mentions[0].stopId).toBe(
      'libai-3-changan',
    );
  });
  it('requires a unique event when the same city occurs repeatedly', () => {
    const source = findPoetItinerary('李白')!;
    const first = source.stops[2];
    const itinerary = {
      ...source,
      stops: [
        { ...first, id: 'first', yearLabel: '742年' },
        { ...first, id: 'second', yearLabel: '744年' },
      ],
    };
    expect(resolveBiographyStop(itinerary, biographyPlace('长安')!, '入长安')).toBeUndefined();
    expect(resolveBiographyStop(itinerary, biographyPlace('长安')!, '744年入长安')).toBe('second');
  });
  it('opens the Chang’an period for the Jingzhao appointment, including older place links', () => {
    const excerpt = '后献三大礼赋，明皇奇之，召试文章，授京兆府兵曹参军。';
    const sentence = biographyGeography(excerpt, '杜甫', '唐')[0];
    const href = biographyMapHref({
      poet: '杜甫',
      dynasty: '唐',
      sentenceId: sentence.id,
      excerpt,
      mention: sentence.mentions[0],
    });
    const params = new URL(href, 'http://localhost').searchParams;
    expect(params.get('mode')).toBe('poet');
    expect(params.get('stop')).toBe('dufu-2-changan');
    expect(params.has('bioPlace')).toBe(false);
    expect(biographyPeriodFromPlace('杜甫', '唐', excerpt, '京兆')).toBe('dufu-2-changan');
    expect(biographyPeriodFromPlace('杜甫', '宋', excerpt, '京兆')).toBeUndefined();
    expect(biographyPeriodFromPlace('杜甫', '唐', '京兆人。', '京兆')).toBeUndefined();
    expect(biographyPeriodFromPlace('杜甫', '唐', '登大雁塔。', '大雁塔')).toBeUndefined();
    expect(biographyPeriodFromPlace('杜甫', '唐', '初居成都，重返成都。', '成都')).toBeUndefined();
  });
  it('encodes exact sentence return anchors and distinct event/place contracts', () => {
    const event = biographyGeography('贬黄州。', '苏轼', '宋')[0];
    const url = new URL(
      biographyMapHref({
        poet: '苏轼',
        dynasty: '宋',
        sentenceId: event.id,
        excerpt: event.text,
        mention: event.mentions[0],
      }),
      'http://localhost',
    );
    expect(url.searchParams.get('mode')).toBe('poet');
    expect(url.searchParams.get('stop')).toBe('sushi-4-chibi');
    expect(url.searchParams.get('from')).toContain('#bio-sentence-0');
    const origin = biographyGeography('四川人。', '苏轼', '宋')[0];
    const place = new URL(
      biographyMapHref({
        poet: '苏轼',
        sentenceId: origin.id,
        excerpt: origin.text,
        mention: origin.mentions[0],
      }),
      'http://localhost',
    );
    expect(place.searchParams.has('poet')).toBe(false);
    expect(place.searchParams.get('bioPlace')).toBe('四川');
  });
  it('links verified poem quotations to the specific verse', () => {
    const links = biographyPoemLinks(
      '诗云：“天门中断楚江开，碧水东流至此回。”',
      '李白',
      '/poets/李白#bio-sentence-0',
    );
    expect(links.length).toBeGreaterThan(0);
    expect(new URL(links[0].href, 'http://localhost').searchParams.get('verse')).toBe(
      '天门中断楚江开，',
    );
  });
  it('retains the full life route while highlighting the selected stop', () => {
    const itinerary = findPoetItinerary('李白')!;
    const journey = { ...buildMapJourney(itinerary, itinerary.stops[2].id), showAll: true };
    expect(routeProgress(journey, itinerary.stops[2].id)).toBe('current');
    expect(routeProgress(journey, itinerary.stops[6].id)).toBe('past');
  });
});
