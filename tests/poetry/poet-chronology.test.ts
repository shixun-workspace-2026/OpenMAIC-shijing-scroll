import { describe, expect, it } from 'vitest';
import { biographyGeography } from '@/lib/poetry/biography-geography';
import {
  chronologyStopKey,
  compositionDate,
  WEI_YINGWU_ID,
  WEI_YINGWU_NAME,
  worksForStop,
} from '@/lib/poetry/poet-chronology';
import { findPoetItinerary, type PoetItinerary } from '@/lib/poetry/poet-itineraries';
import { compositions } from '@/lib/server/poetry-chronology-data';

const works = compositions.map((c) => ({ ...c, paragraphs: ['测试原文'] }));
const stop = (text: string, name = '苏轼') => biographyGeography(text, name)[0].mentions[0].stopId;

const wei: PoetItinerary = {
  id: WEI_YINGWU_ID,
  name: WEI_YINGWU_NAME,
  dynasty: '\u5510',
  epithet: '',
  lifespan: '',
  summary: '',
  stops: [
    {
      id: 'generated-gusu',
      landmarkId: 'gusu-suzhou',
      stage: 'official',
      yearLabel: '788–791',
      stageNote: '',
      event: '\u4e3a\u82cf\u5dde\u523a\u53f2',
      poems: [],
    },
    {
      id: 'generated-youth',
      landmarkId: 'changan-xian',
      stage: 'youth',
      yearLabel: '737–755',
      stageNote: '',
      event: '',
      poems: [],
    },
    {
      id: 'generated-chuzhou',
      landmarkId: 'chuzhou-zuiweng',
      stage: 'official',
      yearLabel: '781–785',
      stageNote: '\u4e3a\u6ec1\u5dde\u523a\u53f2',
      event: '',
      poems: [],
    },
  ],
};

describe('poet chronology', () => {
  it('separates Su Shi’s two Hangzhou tenures and retains the 1090 composition', () => {
    const poet = findPoetItinerary('苏轼')!;
    const first = poet.stops.find(stop => stop.id === 'sushi-3-hangzhou')!;
    const returned = poet.stops.find(stop => stop.id === 'sushi-hangzhou-return')!;
    expect(first.yearLabel).toContain('1071—1074');
    expect(first.event).not.toContain('修筑苏堤');
    expect(returned.yearLabel).toContain('1089—1091');
    expect(returned.event).toContain('修筑苏堤');
    expect(stop('1089年，知杭州。')).toBe(returned.id);
    expect(stop('1091年，知杭州。')).toBe(returned.id);
    expect(worksForStop(works, poet.id, returned.id)[0].startYear).toBe(1090);
    const datedStarts = poet.stops.map(stop => Number(stop.yearLabel.match(/\d{4}/)?.[0])).filter(Number.isFinite);
    expect(datedStarts).toEqual([...datedStarts].sort((a,b) => a-b));
  });
  it('matches reviewed Wei Yingwu works to the unique relevant tenure, without using the stop order', () => {
    const [gusu, youth, chuzhou] = wei.stops;
    expect(chronologyStopKey(wei, gusu.id)).toBe(WEI_YINGWU_ID + '-suzhou');
    expect(chronologyStopKey(wei, chuzhou.id)).toBe(WEI_YINGWU_ID + '-chuzhou');
    expect(chronologyStopKey(wei, youth.id)).toBeUndefined();
    const duplicate = { ...wei, stops: [...wei.stops, { ...chuzhou, id: 'another-chuzhou' }] };
    expect(chronologyStopKey(duplicate, chuzhou.id)).toBeUndefined();
  });
  it('binds each edition once to a real event and includes evidence', () => {
    expect(new Set(works.map((w) => w.poemId)).size).toBe(works.length);
    for (const w of works) {
      const poet = w.poetId === WEI_YINGWU_ID ? wei : findPoetItinerary(w.poetId);
      const event = poet?.stops.find((stop) => chronologyStopKey(poet, stop.id) === w.stopId);
      expect(event).toBeDefined();
      const years = event!.yearLabel.match(/\d{3,4}/g)?.map(Number) ?? [];
      if (years.length) {
        expect(w.startYear).toBeGreaterThanOrEqual(years[0]);
        expect(w.endYear).toBeLessThanOrEqual(years.at(-1)!);
      }
      expect(w.poemId).toMatch(/^cp-[a-f0-9]{24}$/);
      expect(new URL(w.source).protocol).toBe('https:');
    }
  });
  it('identifies repeated visits by role or date, leaving ambiguous mentions unresolved', () => {
    expect(stop('四年，通判杭州。')).toBe('sushi-3-hangzhou');
    expect(stop('四年，知杭州。')).toBe('sushi-hangzhou-return');
    expect(stop('1090年，赴杭州。')).toBe('sushi-hangzhou-return');
    expect(stop('赴杭州。')).toBeUndefined();
    expect(stop('1072年，知杭州。')).toBeUndefined();
    expect(stop('再贬儋州。')).toBe('sushi-danzhou');
    expect(stop('严武镇成都，奏为参谋。', '杜甫')).toBe('dufu-chengdu-return');
    expect(stop('初居成都。', '杜甫')).toBe('dufu-3-chengdu');
  });
  it('selects Du Fu’s Chang’an works from his Jingzhao appointment', () => {
    const id = stop('授京兆府兵曹参军。', '杜甫');
    expect(worksForStop(works, 'dufu', id!).map((work) => work.title)).toEqual(
      expect.arrayContaining(['官定后戏赠', '自京赴奉先县咏怀五百字', '春望']),
    );
  });
  it('never falls back to other visits, other poets or place matches', () => {
    expect(worksForStop(works, 'sushi', 'sushi-hangzhou-return').map((w) => w.title)).toEqual([
      '赠刘景文',
    ]);
    expect(
      worksForStop(works, 'sushi', 'sushi-3-hangzhou').some((w) => w.title === '赠刘景文'),
    ).toBe(false);
    expect(worksForStop(works, 'libai', 'sushi-4-chibi')).toEqual([]);
    expect(worksForStop(works, 'sushi', 'sushi-2-bianliang')).toEqual([]);
    expect(worksForStop(works, 'dufu', 'dufu-zizhou')[0].title).toBe('闻官军收河南河北');
  });
  it('labels disputed dates and preserves year ranges', () => {
    expect(compositionDate(worksForStop(works, 'libai', 'libai-6-baidi')[0])).toContain('推定');
    expect(compositionDate(worksForStop(works, 'libai', 'libai-3-changan')[0])).toContain(
      '743—744',
    );
  });
});
