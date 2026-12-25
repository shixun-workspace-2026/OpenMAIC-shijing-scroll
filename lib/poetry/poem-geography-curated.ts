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
    locationNote: '剑外为地域泛称；以写作地梓州（今四川三台）附近作示意锚点，不表示精确边界。',
    geoExplanation: '杜甫在蜀地听闻收复消息。「剑外」指剑门关以南的蜀地，诗作通常系于梓州时期。',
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
    locationNote: '蓟北为历史地域泛称，坐标仅作河北北部一带的示意锚点，不对应单一景点。',
    geoExplanation:
      '「收蓟北」是诗人听闻的收复消息，蓟北是消息涉及的地域，不是诗人此时的行程目的地。',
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
    locationNote: '巴峡的具体所指有不同解释，此处以巴地长江沿线作示意锚点，不认定为唯一峡口。',
    geoExplanation:
      '诗人设想由巴地沿长江出蜀。「巴峡」在此承接蜀地归乡的想象，其确切所指存在不同解释。',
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
    locationNote: '坐标为峡谷沿线示意，非精确行船轨迹。',
    geoExplanation: '巫峡位于长江三峡，是诗中设想东出蜀地时经过的山水通道。',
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
    locationNote: '以今襄阳城区作古今地名对照，路线仅表现诗中方向关系。',
    geoExplanation: '襄阳是诗中设想归乡途经的城邑，诗句跳跃呈现出蜀、北归的急切心情。',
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
    locationNote: '以今洛阳城区作古今地名对照。',
    geoExplanation: '洛阳是末句中的归乡方向与目的地，表达诗人对重返故土的向往。',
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
    '诗人在蜀地听闻收复蓟北的消息，继而设想经巴峡、巫峡、襄阳归向洛阳。末两句是喜悦中展开的归乡设想，不能据此认定为已经走过的路线。',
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
      distanceNote: '诗中方向示意，非实际行船轨迹',
    },
    {
      fromIndex: 3,
      toIndex: 4,
      kind: 'imagined',
      verseIndices: [6, 7],
      relationId: 'imagined-return',
      label: '巫峡 → 襄阳',
      distanceNote: '跨句衔接的归乡设想',
    },
    {
      fromIndex: 4,
      toIndex: 5,
      kind: 'imagined',
      verseIndices: [7],
      relationId: 'imagined-return',
      label: '襄阳 → 洛阳',
      distanceNote: '诗中方向示意',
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
