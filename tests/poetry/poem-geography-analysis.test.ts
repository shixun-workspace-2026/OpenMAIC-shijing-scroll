import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const fakes = vi.hoisted(() => ({ callLLM: vi.fn(), query: vi.fn() }));
vi.mock('@/lib/ai/llm', () => ({ callLLM: fakes.callLLM }));
vi.mock('@/lib/ai/providers', () => ({ isProviderKeyRequired: () => false }));
vi.mock('@/lib/server/resolve-model', () => ({
  resolveModelFromRequest: async () => ({ model: {}, serverManaged: true }),
}));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({ pool: { query: fakes.query } }),
}));
import { analyzePoetryGeography, geographyCacheKey } from '@/lib/server/poetry-geography';
import { WENGUANJUN_GEOGRAPHY } from '@/lib/poetry/poem-geography-curated';
import { POEM_GEOGRAPHY_VERSION } from '@/lib/poetry/poem-geography';
import { createHash } from 'node:crypto';

const request = () => new NextRequest('http://localhost/api/poetry/geography');
const payload = () => {
  const poem = WENGUANJUN_GEOGRAPHY;
  return {
    poem: { ...poem.poem, title: '多地点解析验证' },
    summary: poem.summary,
    places: poem.places.map((place) => ({ ...place, scenicQuery: '' })),
    verseGeography: poem.verseGeography!.map((binding) => ({
      ...binding,
      mentions: binding.mentions.map((mention) => ({
        ...mention,
        placeIndex: poem.places.findIndex((place) => place.id === mention.placeId),
      })),
    })),
    relations: poem.relations!.map((relation) => ({
      ...relation,
      placeIndices: relation.placeIds.map((id) =>
        poem.places.findIndex((place) => place.id === id),
      ),
    })),
    routes: [{ fromIndex: 0, toIndex: 1, label: '不应被采用的消息连线' }],
  };
};

const officePoem = () => ({
  poem: {
    title: '官定后戏赠',
    author: '杜甫',
    dynasty: '唐',
    verses: [
      '不作河西尉，',
      '凄凉为折腰。',
      '老夫怕趋走，',
      '率府且逍遥。',
      '耽酒须微禄，',
      '狂歌托圣朝。',
      '故山归兴尽，',
      '回首向风飙。',
    ],
  },
  summary: '杜甫以任官经历自嘲。',
  places: ['河西', '率府', '圣朝', '故山', '风飙'].map((ancientName) => ({
    ancientName,
    modernName: '陕西省西安市',
    province: '陕西省',
    category: 'landmark',
    confidence: 'explicit',
    matchedPhrase: ancientName,
  })),
  verseGeography: [0, 3, 5, 6, 7].map((verseIndex, placeIndex) => ({
    verseIndex,
    mentions: [
      { placeIndex, phrase: ['河西', '率府', '圣朝', '故山', '风飙'][placeIndex], role: '地点' },
    ],
  })),
  relations: [],
  routes: [],
});

function mockAnalysis(
  input: ReturnType<typeof payload> | ReturnType<typeof officePoem>,
  kinds?: string[],
) {
  fakes.callLLM.mockReset();
  fakes.callLLM.mockResolvedValueOnce({ text: JSON.stringify(input) });
  fakes.callLLM.mockResolvedValue({
    text: JSON.stringify({
      reviews: input.places.map((place, index) => ({
        placeIndex: index,
        kind: kinds?.[index] ?? 'place',
        evidence: place.matchedPhrase || place.ancientName,
        explanation:
          kinds?.[index] === 'office'
            ? '官署名称，具体位置待考。'
            : kinds?.[index] === 'generic'
              ? '故乡山林的泛称，所指待考。'
              : kinds?.[index] === 'natural'
                ? '疾风的描写。'
                : kinds?.[index] === 'other'
                  ? '对当朝朝廷的称呼。'
                  : '原诗中的地理名称。',
        locationCertain: true,
      })),
    }),
  });
}

describe('geography extraction grounding and relationship validation', () => {
  beforeEach(() => {
    fakes.callLLM.mockReset();
    fakes.query.mockReset().mockResolvedValue({ rows: [] });
  });

  it('bypasses old incomplete results for the approved six-place example', async () => {
    const analysis = await analyzePoetryGeography(request(), { query: '剑外忽传' });
    expect(analysis.places).toHaveLength(6);
    expect(analysis.geographyVersion).toBe(POEM_GEOGRAPHY_VERSION);
    expect(fakes.callLLM).not.toHaveBeenCalled();
    expect(geographyCacheKey('剑外忽传')).toBe(geographyCacheKey('剑外忽传，'));
  });

  it('keeps every extracted place and builds only travel/imagined edges from evidenced relations', async () => {
    const input = payload();
    mockAnalysis(input);
    const analysis = await analyzePoetryGeography(request(), { query: '多地点解析验证' });
    expect(analysis.places).toHaveLength(6);
    expect(analysis.verseGeography![0].mentions).toHaveLength(2);
    expect(analysis.routes).toHaveLength(3);
    expect(analysis.routes.every((route) => route.kind === 'imagined')).toBe(true);
    expect(analysis.routes.some((route) => route.fromIndex === 0 || route.toIndex === 1)).toBe(
      false,
    );
    expect(analysis.relations?.map((relation) => relation.kind)).toEqual(['message', 'imagined']);
  });

  it('rejects out-of-range references and unsupported evidence in relations', async () => {
    const input = payload();
    input.relations[1].evidence = '并不存在于诗中的行程';
    input.relations[0].placeIndices = [0, 99];
    input.routes = [];
    mockAnalysis(input);
    const analysis = await analyzePoetryGeography(request(), { query: '无效关系验证' });
    expect(analysis.relations).toEqual([]);
    expect(analysis.routes).toEqual([]);
  });

  it('auto-splits combined verse clauses cleanly instead of failing extraction', async () => {
    const input = payload();
    input.poem.verses = ['剑外忽传收蓟北，初闻涕泪满衣裳。'];
    fakes.callLLM.mockResolvedValue({ text: JSON.stringify(input) });
    const analysis = await analyzePoetryGeography(request(), { query: '自动分句验证' });
    expect(analysis.poem.verses).toEqual(['剑外忽传收蓟北，', '初闻涕泪满衣裳。']);
    expect(analysis.places.map((p) => p.ancientName)).toEqual(['剑外', '蓟北']);
  });

  it('separates offices and poetic expressions from actual locations in 官定后戏赠', async () => {
    mockAnalysis(officePoem(), ['place', 'office', 'other', 'generic', 'natural']);
    const analysis = await analyzePoetryGeography(request(), {
      query: '官定后戏赠',
      author: '杜甫',
    });
    expect(analysis.places.map((place) => place.ancientName)).toEqual(['河西']);
    // 河西 must not silently bind to the gazetteer's 甘肃/凉州 alias.
    expect(analysis.places[0].lng).toBeNull();
    expect(analysis.places[0].lat).toBeNull();
    expect(analysis.places[0].locationNote).toBeTruthy();
    expect(
      analysis.verseGeography!.flatMap((verse) => verse.mentions).map((mention) => mention.phrase),
    ).toEqual(['河西']);
    expect(analysis.expressionNotes?.map((note) => note.phrase)).toEqual([
      '率府',
      '圣朝',
      '故山',
      '风飙',
    ]);
  });

  it('accepts a poem with no geographic places without forcing a background location', async () => {
    const input = { ...officePoem(), places: [], verseGeography: [] };
    fakes.callLLM.mockResolvedValue({ text: JSON.stringify(input) });
    const analysis = await analyzePoetryGeography(request(), { query: '无地名诗验证' });
    expect(analysis.places).toEqual([]);
    expect(analysis.routes).toEqual([]);
    expect(fakes.callLLM).toHaveBeenCalledTimes(1);
  });

  it('rejects a hallucinated place that has no literal evidence in the poem', async () => {
    const input = officePoem();
    input.places = [{ ...input.places[0], ancientName: '长安', matchedPhrase: '长安' }];
    input.verseGeography = [
      { verseIndex: 0, mentions: [{ placeIndex: 0, phrase: '河西', role: '地点' }] },
    ];
    mockAnalysis(input);
    const analysis = await analyzePoetryGeography(request(), { query: '伪造地名验证' });
    expect(analysis.places).toEqual([]);
  });

  it('keeps original model indices when rejected candidates precede valid route endpoints', async () => {
    const input = payload();
    input.places.splice(0, 0, { ...input.places[0], ancientName: '风飙', matchedPhrase: '风飙' });
    input.verseGeography.forEach((binding) =>
      binding.mentions.forEach((mention) => mention.placeIndex++),
    );
    input.relations.forEach(
      (relation) => (relation.placeIndices = relation.placeIndices.map((index) => index + 1)),
    );
    mockAnalysis(input, ['natural', ...Array(6).fill('place')]);
    const analysis = await analyzePoetryGeography(request(), { query: '过滤索引验证' });
    expect(analysis.places).toHaveLength(6);
    expect(analysis.routes).toHaveLength(3);
    expect(
      analysis.routes.map((route) => [
        analysis.places[route.fromIndex].ancientName,
        analysis.places[route.toIndex].ancientName,
      ]),
    ).toEqual([
      ['巴峡', '巫峡'],
      ['巫峡', '襄阳'],
      ['襄阳', '洛阳'],
    ]);
  });

  it('completes extraction in a single LLM call without blocking second-pass review', async () => {
    mockAnalysis(officePoem());
    const analysis = await analyzePoetryGeography(request(), { query: '单轮解析验证' });
    expect(fakes.callLLM).toHaveBeenCalledTimes(1);
    expect(analysis.places.map((place) => place.ancientName)).toEqual(['河西']);
  });

  it('retains exact known landmarks with coordinates after semantic review', async () => {
    const input = officePoem();
    input.poem.verses = ['朝辞白帝城，'];
    input.places = [
      {
        ...input.places[0],
        ancientName: '白帝城',
        matchedPhrase: '白帝城',
        modernName: '重庆市奉节县白帝城',
        province: '重庆市',
      },
    ];
    input.verseGeography = [
      { verseIndex: 0, mentions: [{ placeIndex: 0, phrase: '白帝城', role: '出发地' }] },
    ];
    mockAnalysis(input);
    const analysis = await analyzePoetryGeography(request(), { query: '已收录地点验证' });
    expect(analysis.places[0].id).toBe('baidi-city');
    expect(analysis.places[0].coordSource).toBe('gazetteer');
    expect(analysis.places[0].lng).not.toBeNull();
  });

  it('retains expressions as notes even when the reviewer incorrectly approves them as places', async () => {
    mockAnalysis(officePoem());
    const analysis = await analyzePoetryGeography(request(), { query: '词义规则验证' });
    expect(analysis.places.map((place) => place.ancientName)).toEqual(['河西']);
    expect(analysis.expressionNotes).toHaveLength(4);
    expect(analysis.expressionNotes!.find((note) => note.phrase === '风飙')?.explanation).toContain(
      '自然景象',
    );
  });

  it('leaves mythical places unlocated while preserving their poetic text', async () => {
    const input = officePoem();
    input.poem.verses = ['忽闻海上有仙山，', '山在虚无缥缈间，', '蓬莱宫中日月长。'];
    input.places = [
      {
        ...input.places[0],
        ancientName: '蓬莱',
        matchedPhrase: '蓬莱',
        confidence: 'mythical' as unknown as 'explicit',
      },
    ];
    input.verseGeography = [];
    mockAnalysis(input);
    const analysis = await analyzePoetryGeography(request(), { query: '神话地点验证' });
    expect(analysis.places[0].coordSource).toBe('none');
    expect(analysis.places[0].lng).toBeNull();
    expect(analysis.routes).toEqual([]);
  });

  it('shows directly extracted expression notes when there are no place candidates', async () => {
    const input = {
      ...officePoem(),
      places: [],
      verseGeography: [],
      expressionNotes: [
        { phrase: '故山', kind: 'generic', explanation: '故乡山林的泛称。' },
        { phrase: '不存在的词', kind: 'other', explanation: '缺乏原文依据。' },
      ],
    };
    fakes.callLLM.mockResolvedValue({ text: JSON.stringify(input) });
    const analysis = await analyzePoetryGeography(request(), { query: '无地点释义验证' });
    expect(analysis.expressionNotes?.map((note) => note.phrase)).toEqual(['故山']);
  });

  it('uses a new cache namespace for the semantic review version', () => {
    const oldKey = createHash('sha256').update('verse-geography-v2:官定后戏赠').digest('hex');
    expect(geographyCacheKey('官定后戏赠')).not.toBe(oldKey);
  });

  it('preserves explicit LLM routes for travel poems', async () => {
    const input = {
      poem: {
        title: '宿建德江',
        author: '孟浩然',
        dynasty: '唐',
        verses: ['移舟泊烟渚，', '日暮客愁新。', '野旷天低树，', '江清月近人。'],
      },
      summary: '行舟停泊建德江。',
      places: [
        {
          ancientName: '杭州',
          modernName: '浙江省杭州市',
          province: '浙江省',
          category: 'city',
          confidence: 'inferred',
          matchedPhrase: '',
        },
        {
          ancientName: '扬州',
          modernName: '江苏省扬州市',
          province: '江苏省',
          category: 'city',
          confidence: 'inferred',
          matchedPhrase: '',
        },
      ],
      verseGeography: [],
      relations: [],
      routes: [{ fromIndex: 0, toIndex: 1, label: '杭州 → 扬州', distanceNote: '运河水路' }],
    };
    mockAnalysis(input as unknown as ReturnType<typeof officePoem>);
    const analysis = await analyzePoetryGeography(request(), { query: '路线保留验证' });
    expect(analysis.routes).toHaveLength(1);
    expect(analysis.routes[0].label).toBe('杭州 → 扬州');
  });

  it('keeps a city at city scale instead of replacing it with a scenic-site alias', async () => {
    const input = officePoem();
    input.poem.verses = ['客居杭州，'];
    input.places = [
      {
        ...input.places[0],
        ancientName: '杭州',
        matchedPhrase: '杭州',
        modernName: '浙江省杭州市',
        province: '浙江省',
      },
    ];
    input.verseGeography = [];
    mockAnalysis(input);
    const analysis = await analyzePoetryGeography(request(), { query: '城市尺度验证' });
    expect(analysis.places[0].coordSource).toBe('admin-fallback');
    expect(analysis.places[0].lng).toBe(120.15);
    expect(analysis.places[0].sceneryImageUrl).toBeNull();
  });

  it('does not bind a real place to a different word through an invented matchedPhrase', async () => {
    const input = officePoem();
    input.places = [{ ...input.places[0], matchedPhrase: '圣朝' }];
    input.verseGeography = [
      { verseIndex: 5, mentions: [{ placeIndex: 0, phrase: '圣朝', role: '地点' }] },
    ];
    mockAnalysis(input);
    // The independent review cites the actual toponym rather than the bad extraction phrase.
    fakes.callLLM.mockResolvedValue({
      text: JSON.stringify({
        reviews: [
          {
            placeIndex: 0,
            kind: 'place',
            evidence: '河西',
            locationCertain: false,
            explanation: '历史地名待考。',
          },
        ],
      }),
    });
    const analysis = await analyzePoetryGeography(request(), { query: '错误原文绑定验证' });
    expect(analysis.verseGeography!.find((binding) => binding.verseIndex === 5)?.mentions).toEqual(
      [],
    );
    expect(
      analysis.verseGeography!.find((binding) => binding.verseIndex === 0)?.mentions[0]?.phrase,
    ).toBe('河西');
  });

  it('grounds 瓜洲渡 and 大散关 even when LLM omits 省 suffix, and prefers city over province', async () => {
    const input = {
      poem: {
        title: '书愤',
        author: '陆游',
        dynasty: '宋',
        verses: ['楼船夜雪瓜洲渡，', '铁马秋风大散关。'],
      },
      summary: '追忆抗金前线。',
      places: [
        {
          ancientName: '瓜洲渡',
          modernName: '位于江苏扬州市邗江区瓜洲镇',
          province: '江苏',
          category: 'water',
          confidence: 'explicit',
          matchedPhrase: '瓜洲渡',
        },
        {
          ancientName: '大散关',
          modernName: '陕西宝鸡市渭滨区大散关',
          province: '陕西',
          category: 'frontier',
          confidence: 'explicit',
          matchedPhrase: '大散关',
        },
        {
          ancientName: '竹西亭',
          modernName: '今江苏省扬州市蜀冈东峰',
          province: '江苏',
          category: 'landmark',
          confidence: 'explicit',
          matchedPhrase: '竹西亭',
        },
      ],
      verseGeography: [
        { verseIndex: 0, mentions: [{ placeIndex: 0, phrase: '瓜洲渡', role: '戍守渡口' }] },
        { verseIndex: 1, mentions: [{ placeIndex: 1, phrase: '大散关', role: '抗金关隘' }] },
      ],
      relations: [],
      routes: [],
    };
    input.poem.verses.push('竹西亭下水如天。');
    mockAnalysis(input as unknown as ReturnType<typeof officePoem>);
    const analysis = await analyzePoetryGeography(request(), { query: '楼船夜雪瓜洲渡' });
    const guazhou = analysis.places.find((p) => p.ancientName === '瓜洲渡');
    const dasan = analysis.places.find((p) => p.ancientName === '大散关');
    const zhuxi = analysis.places.find((p) => p.ancientName === '竹西亭');
    expect(guazhou?.lng).toBeCloseTo(119.376, 2);
    expect(guazhou?.lat).toBeCloseTo(32.253, 2);
    expect(dasan?.lng).toBeCloseTo(107.018, 2);
    expect(dasan?.lat).toBeCloseTo(34.267, 2);
    // Unlisted landmark in 江苏省扬州市 must fall back to Yangzhou (119.41), not Nanjing (118.80).
    expect(zhuxi?.lng).toBeCloseTo(119.41, 2);
    expect(zhuxi?.lat).toBeCloseTo(32.39, 2);
  });

  it('supports 1-character poem title lookup such as 潮', async () => {
    fakes.query
      .mockResolvedValueOnce({ rows: [] }) // schema ensure
      .mockResolvedValueOnce({ rows: [] }) // cache miss
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'cp-000000000000000000000001',
            title: '潮',
            author: '徐凝',
            dynasty: '唐',
            collection: '唐诗',
            paragraphs: ['八月涛声吼地来，头高数丈触山回。', '须臾却入海门去，卷起沙堆似雪堆。'],
          },
        ],
      });
    const input = {
      poem: {
        title: '潮',
        author: '徐凝',
        dynasty: '唐',
        verses: ['八月涛声吼地来，', '头高数丈触山回。', '须臾却入海门去，', '卷起沙堆似雪堆。'],
      },
      summary: '描绘钱塘江大潮之奇观。',
      places: [
        {
          ancientName: '杭州',
          modernName: '浙江省杭州市钱塘江',
          province: '浙江省',
          category: 'water',
          confidence: 'inferred',
          matchedPhrase: '',
        },
      ],
      verseGeography: [],
      relations: [],
      routes: [],
    };
    mockAnalysis(input as unknown as ReturnType<typeof officePoem>);
    const analysis = await analyzePoetryGeography(request(), { query: '潮' });
    expect(analysis.poem.title).toBe('潮');
    expect(analysis.places[0].lng).toBeCloseTo(120.15, 2);
  });
});
