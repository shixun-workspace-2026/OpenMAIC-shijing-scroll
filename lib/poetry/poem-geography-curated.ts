import type { GeoPlaceResult, PoetryGeographyAnalysis } from './geo-gazetteer';
import { POEM_GEOGRAPHY_VERSION } from './poem-geography';

const places = [
  {
    id: 'jianwai-region',
    ancientName: '剑外',
    modernName: '四川盆地，剑门关以南蜀地',
    province: '四川省',
    region: '巴蜀',
    lng: 105.09,
    lat: 31.1,
    sceneryTheme: 'mountain',
    category: 'landmark',
    locationNote: '指剑门关以南的蜀地，诗作系于梓州（今四川三台）一带。',
    geoExplanation: '杜甫客居梓州时忽闻官军收复捷报。「剑外」即剑门关以南的巴蜀之地。',
  },
  {
    id: 'jibei-region',
    ancientName: '蓟北',
    modernName: '今河北北部一带的历史地域',
    province: '河北省',
    region: '燕赵',
    lng: 117.0,
    lat: 40.5,
    sceneryTheme: 'frontier',
    category: 'landmark',
    locationNote: '泛指今河北北部燕蓟一带，官军收复之地。',
    geoExplanation:
      '「收蓟北」写安史叛军盘踞的燕蓟重镇得以收复，捷报传来令诗人喜极而泣。',
  },
  {
    id: 'baxia-region',
    ancientName: '巴峡',
    modernName: '今重庆长江沿线巴地峡谷',
    province: '重庆市',
    region: '巴蜀',
    lng: 107.4,
    lat: 29.9,
    sceneryTheme: 'gorge',
    category: 'water',
    locationNote: '巴地长江沿线峡谷（今重庆境内），顺江出蜀之始。',
    geoExplanation:
      '诗人畅想自巴地沿长江东下出蜀，由峡江水路开启归乡之途。',
  },
  {
    id: 'wuxia-gorge',
    ancientName: '巫峡',
    modernName: '重庆巫山至湖北巴东的长江峡谷',
    province: '重庆市',
    region: '三峡',
    lng: 109.9,
    lat: 31.04,
    sceneryTheme: 'gorge',
    category: 'water',
    locationNote: '长江三峡中段，横跨重庆巫山至湖北巴东。',
    geoExplanation: '巫峡两岸奇峰夹江，是诗中顺流东出蜀地必经的山水通道。',
  },
  {
    id: 'xiangyang-return',
    ancientName: '襄阳',
    modernName: '湖北省襄阳市',
    province: '湖北省',
    region: '荆楚',
    lng: 112.14,
    lat: 32.04,
    sceneryTheme: 'capital',
    category: 'city',
    locationNote: '今湖北省襄阳市，出峡北上途经的汉水重镇。',
    geoExplanation: '襄阳扼汉水要津，诗句轻快跳跃，写尽出蜀北归的急切欢欣。',
  },
  {
    id: 'luoyang-return',
    ancientName: '洛阳',
    modernName: '河南省洛阳市',
    province: '河南省',
    region: '河洛',
    lng: 112.45,
    lat: 34.62,
    sceneryTheme: 'capital',
    category: 'city',
    locationNote: '今河南省洛阳市，诗人心系北归的故土。',
    geoExplanation: '洛阳为末句归途所指，承载着诗人历经漂泊后重返故园的深切向往。',
  },
] satisfies ReadonlyArray<Partial<GeoPlaceResult>>;

export const WENGUANJUN_GEOGRAPHY: PoetryGeographyAnalysis = {
  query: '剑外忽传收蓟北',
  geographyVersion: POEM_GEOGRAPHY_VERSION,
  poem: {
    title: '闻官军收河南河北',
    author: '杜甫',
    dynasty: '唐',
    verses: [
      '剑外忽传收蓟北，',
      '初闻涕泪满衣裳。',
      '却看妻子愁何在，',
      '漫卷诗书喜欲狂。',
      '白日放歌须纵酒，',
      '青春作伴好还乡。',
      '即从巴峡穿巫峡，',
      '便下襄阳向洛阳。',
    ],
  },
  summary:
    '诗人在蜀地忽闻官军收复蓟北，喜极而泣，畅想顺江东出巴峡、巫峡，经襄阳北归洛阳的归乡之途。',
  places: places.map(
    (place): GeoPlaceResult => ({
      ...place,
      matchedPhrase: place.ancientName,
      confidence: 'explicit',
      coordSource: place.category === 'city' ? 'gazetteer' : 'admin-fallback',
      landform: '',
      climateSeason: '',
      sceneryTags: [],
      historicalNote: '',
      sceneryPrompt: '',
      sceneryImageUrl: null,
    }),
  ),
  verseGeography: [
    {
      verseIndex: 0,
      mentions: [
        { placeId: places[0].id, phrase: '剑外', role: '听闻消息的地域' },
        { placeId: places[1].id, phrase: '蓟北', role: '收复消息涉及地域' },
      ],
    },
    {
      verseIndex: 6,
      mentions: [
        { placeId: places[2].id, phrase: '巴峡', role: '拟归途经' },
        { placeId: places[3].id, phrase: '巫峡', role: '拟归途经' },
      ],
    },
    {
      verseIndex: 7,
      mentions: [
        { placeId: places[4].id, phrase: '襄阳', role: '拟归途经' },
        { placeId: places[5].id, phrase: '洛阳', role: '拟归目的地' },
      ],
    },
  ],
  relations: [
    {
      id: 'recovery-news',
      kind: 'message',
      placeIds: [places[0].id, places[1].id],
      verseIndices: [0],
      label: '剑外闻讯 · 收复蓟北',
      evidence: '剑外忽传收蓟北',
    },
    {
      id: 'imagined-return',
      kind: 'imagined',
      placeIds: places.slice(2).map((place) => place.id),
      verseIndices: [6, 7],
      label: '诗中设想的归乡路线',
      evidence: '即从巴峡穿巫峡，便下襄阳向洛阳',
    },
  ],
  routes: [
    {
      fromIndex: 2,
      toIndex: 3,
      kind: 'imagined',
      verseIndices: [6],
      relationId: 'imagined-return',
      label: '巴峡 → 巫峡',
      distanceNote: '顺江东出三峡',
    },
    {
      fromIndex: 3,
      toIndex: 4,
      kind: 'imagined',
      verseIndices: [6, 7],
      relationId: 'imagined-return',
      label: '巫峡 → 襄阳',
      distanceNote: '出峡北上汉水',
    },
    {
      fromIndex: 4,
      toIndex: 5,
      kind: 'imagined',
      verseIndices: [7],
      relationId: 'imagined-return',
      label: '襄阳 → 洛阳',
      distanceNote: '直指河洛故土',
    },
  ],
};

export function matchCuratedPoemGeography(query: string): PoetryGeographyAnalysis | null {
  const normalize = (text: string) => text.replace(/[\s\p{P}\p{S}]/gu, '');
  const key = normalize(query);
  const item = WENGUANJUN_GEOGRAPHY;
  return key === normalize(item.poem.title) ||
    (key.length >= 4 && normalize(item.poem.verses.join('')).includes(key))
    ? { ...item, query }
    : null;
}
