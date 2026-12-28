import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractOralPoetryQuery,
  isExplicitGenreThemeQuery,
  looksLikeThemeOrQuestion,
  shouldPreferSemanticSearch,
} from '@/lib/poetry/query-denoise';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  callLLM: vi.fn(),
  resolveModelFromRequest: vi.fn(),
}));

vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({ pool: { query: mocks.query } }),
}));
vi.mock('@/lib/ai/llm', () => ({
  callLLM: mocks.callLLM,
}));
vi.mock('@/lib/server/resolve-model', () => ({
  resolveModelFromRequest: mocks.resolveModelFromRequest,
}));
vi.mock('@/lib/ai/providers', () => ({
  isProviderKeyRequired: () => false,
}));

import {
  clearSemanticSearchCache,
  extractFollowupConstraints,
  groundSemanticPlanInLibrary,
  planSemanticPoetrySearch,
} from '@/lib/server/poetry-semantic-search';
import {
  invalidatePoetryLibraryCaches,
  resolvePoetryQuery,
  searchPoetryLibrary,
} from '@/lib/server/poetry-library';

const fakeReq = {
  signal: new AbortController().signal,
  headers: new Headers(),
} as unknown as NextRequest;

describe('oral poetry query denoising', () => {
  it('extracts poem titles and author+title from conversational requests', () => {
    expect(extractOralPoetryQuery('我想看一个水调歌头的可视版')).toEqual({
      cleaned: '水调歌头',
      changed: true,
      isThematic: false,
    });
    expect(extractOralPoetryQuery('帮我找一下苏轼写的水调歌头视频课')).toEqual({
      cleaned: '苏轼 水调歌头',
      changed: true,
      isThematic: false,
    });
    expect(extractOralPoetryQuery('有没有《枫桥夜泊》的讲解')).toEqual({
      cleaned: '枫桥夜泊',
      changed: true,
      isThematic: false,
    });
    expect(extractOralPoetryQuery('李白写的《静夜思》视频')).toEqual({
      cleaned: '李白 静夜思',
      changed: true,
      isThematic: false,
    });
  });

  it('keeps thematic, mood, and question queries intact for AI semantic search', () => {
    expect(looksLikeThemeOrQuestion('描写送别、很悲伤的唐诗')).toBe(true);
    expect(extractOralPoetryQuery('描写送别、很悲伤的唐诗')).toEqual({
      cleaned: '描写送别、很悲伤的唐诗',
      changed: false,
      isThematic: true,
    });
    expect(extractOralPoetryQuery('为什么古人送别总要折柳？')).toEqual({
      cleaned: '为什么古人送别总要折柳？',
      changed: false,
      isThematic: true,
    });
  });

  it('routes explicit genre/theme queries like 边塞诗 to semantic search even with stray footnote hits while keeping real poem titles literal', () => {
    expect(isExplicitGenreThemeQuery('边塞诗')).toBe(true);
    expect(isExplicitGenreThemeQuery('山水田园诗')).toBe(true);
    expect(isExplicitGenreThemeQuery('豪放词')).toBe(true);
    expect(isExplicitGenreThemeQuery('写月亮的诗')).toBe(true);
    expect(isExplicitGenreThemeQuery('闺怨')).toBe(false);
    expect(isExplicitGenreThemeQuery('送别')).toBe(false);
    expect(isExplicitGenreThemeQuery('赤壁怀古')).toBe(false);
    expect(isExplicitGenreThemeQuery('蜀道难')).toBe(false);
    expect(isExplicitGenreThemeQuery('李白写庐山瀑布的诗')).toBe(false);

    expect(
      shouldPreferSemanticSearch('边塞诗', {
        total: 1,
        poems: [{ title: '闺情 二', author: '佚名' }],
      }),
    ).toBe(true);
    expect(
      shouldPreferSemanticSearch('闺怨', {
        total: 8,
        poems: [{ title: '闺怨', author: '王昌龄' }],
      }),
    ).toBe(false);
    expect(
      shouldPreferSemanticSearch('赤壁怀古', {
        total: 3,
        poems: [{ title: '念奴娇·赤壁怀古', author: '苏轼' }],
      }),
    ).toBe(false);
  });
});

describe('semantic poetry search & routing', () => {
  beforeEach(() => {
    mocks.query.mockReset();
    mocks.callLLM.mockReset();
    mocks.resolveModelFromRequest.mockReset().mockResolvedValue({
      model: 'mock-model',
      providerId: 'mock',
      apiKey: 'mock-key',
      thinkingConfig: undefined,
      serverManaged: true,
    });
    clearSemanticSearchCache();
    invalidatePoetryLibraryCaches();
  });

  it('automatically denoises spoken poem queries in Layer 2 without calling LLM', async () => {
    mocks.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM poetry_authors')) return { rows: [] };
      if (sql.includes('GROUP BY collection')) {
        return { rows: [{ name: '宋词', count: 21050 }] };
      }
      if (Array.isArray(params) && params[2] === '水调歌头') {
        return {
          rows: [
            {
              id: 'cp-111111111111111111111111',
              title: '水调歌头',
              author: '苏轼',
              dynasty: '宋',
              genre: '词',
              collection: '宋词',
              matchedLine: '明月几时有？把酒问青天。',
              preview: '明月几时有？把酒问青天。',
              total: 2,
            },
          ],
        };
      }
      return { rows: [] };
    });

    const result = await searchPoetryLibrary('我想看一个水调歌头的可视版', '', 1);
    expect(mocks.callLLM).not.toHaveBeenCalled();
    expect(result.total).toBe(2);
    expect(result.poems[0]?.title).toBe('水调歌头');
    expect(result.semantic?.mode).toBe('denoised');
    expect(result.semantic?.extractedQuery).toBe('水调歌头');
  });

  it('caches semantic plans and grounds only real library poems with reasons', async () => {
    mocks.callLLM.mockResolvedValue({
      text: JSON.stringify({
        intent: 'theme',
        summary: '唐代悲伤送别主题诗词',
        answer: '',
        poetName: '',
        dynasty: '唐',
        genre: '诗',
        candidates: [
          {
            title: '送元二使安西',
            author: '王维',
            verseHint: '劝君更尽一杯酒',
            reason: '渭城朝雨送别友人，含蓄深沉的离愁名篇',
          },
          {
            title: '不存在的杜撰诗',
            author: '佚名',
            verseHint: '随便编的',
            reason: '应被诗库过滤掉',
          },
        ],
        fallbackKeywords: [],
        suggestedFollowups: ['带雨雪意象', '更小众些', '换成宋词'],
      }),
    });

    const plan1 = await planSemanticPoetrySearch({
      req: fakeReq,
      query: '描写送别、很悲伤的唐诗',
      followups: [],
    });
    const plan2 = await planSemanticPoetrySearch({
      req: fakeReq,
      query: '描写送别、很悲伤的唐诗',
      followups: [],
    });
    expect(plan1).toBeTruthy();
    expect(plan2).toEqual(plan1);
    expect(mocks.callLLM).toHaveBeenCalledTimes(1);

    mocks.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'cp-222222222222222222222222',
            title: '送元二使安西',
            author: '王维',
            dynasty: '唐',
            genre: '诗',
            collection: '唐诗',
            matchedLine: '劝君更尽一杯酒，西出阳关无故人。',
            preview: '渭城朝雨浥轻尘，客舍青青柳色新。',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    const grounded = await groundSemanticPlanInLibrary(plan1!, {
      collections: [{ name: '唐诗', count: 57603 }],
    });
    expect(grounded.poems).toHaveLength(1);
    expect(grounded.poems[0]).toMatchObject({
      title: '送元二使安西',
      author: '王维',
      semanticReason: '渭城朝雨送别友人，含蓄深沉的离愁名篇',
    });
    expect(grounded.semantic?.suggestedFollowups).toEqual(['带雨雪意象', '更小众些', '换成宋词']);
  });

  it('never jumps to a single poem page for theme intent even if only 1 poem grounded', async () => {
    mocks.callLLM.mockResolvedValue({
      text: JSON.stringify({
        intent: 'theme',
        summary: '唐代悲伤送别主题诗词',
        answer: '',
        poetName: '',
        dynasty: '唐',
        genre: '诗',
        candidates: [
          {
            title: '送元二使安西',
            author: '王维',
            verseHint: '劝君更尽一杯酒',
            reason: '雨中送别友人的离愁名篇',
          },
        ],
        fallbackKeywords: [],
        suggestedFollowups: ['带雨雪意象', '换成宋词'],
      }),
    });

    mocks.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes('GROUP BY collection')) {
        return { rows: [{ name: '唐诗', count: 57603 }] };
      }
      if (Array.isArray(params) && params[0] === '送元二使安西') {
        return {
          rows: [
            {
              id: 'cp-222222222222222222222222',
              title: '送元二使安西',
              author: '王维',
              dynasty: '唐',
              genre: '诗',
              collection: '唐诗',
              matchedLine: '劝君更尽一杯酒，西出阳关无故人。',
              preview: '渭城朝雨浥轻尘，客舍青青柳色新。',
            },
          ],
        };
      }
      return { rows: [] };
    });

    const href = await resolvePoetryQuery('描写送别、很悲伤的唐诗', true, {
      req: fakeReq,
      allowSemantic: true,
    });
    expect(href).toBe('/poems?q=' + encodeURIComponent('描写送别、很悲伤的唐诗'));
  });

  it('jumps directly to poem page for specific single-poem semantic match', async () => {
    mocks.callLLM.mockResolvedValue({
      text: JSON.stringify({
        intent: 'specific',
        summary: '李白描写庐山瀑布的名篇',
        answer: '',
        poetName: '',
        dynasty: '唐',
        genre: '诗',
        candidates: [
          {
            title: '望庐山瀑布',
            author: '李白',
            verseHint: '飞流直下三千尺',
            reason: '浪漫雄奇的庐山瀑布名作',
          },
        ],
        fallbackKeywords: [],
        suggestedFollowups: ['李白其他山水诗'],
      }),
    });

    mocks.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ name: '唐诗', count: 57603 }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'cp-333333333333333333333333',
            title: '望庐山瀑布',
            author: '李白',
            dynasty: '唐',
            genre: '诗',
            collection: '唐诗',
            matchedLine: '飞流直下三千尺，疑是银河落九天。',
            preview: '日照香炉生紫烟，遥看瀑布挂前川。',
          },
        ],
      });

    const href = await resolvePoetryQuery('李白写庐山瀑布的诗', true, {
      req: fakeReq,
      allowSemantic: true,
    });
    expect(href).toContain('/poems/cp-333333333333333333333333');
  });

  it('strictly enforces dynasty and genre overrides from follow-up turns like 换成宋词', async () => {
    expect(extractFollowupConstraints(['换成宋词'])).toEqual({ dynasty: '宋', genre: '词' });
    expect(extractFollowupConstraints(['换成唐诗', '换成宋词'])).toEqual({
      dynasty: '宋',
      genre: '词',
    });

    mocks.query.mockResolvedValue({ rows: [] });
    await groundSemanticPlanInLibrary(
      {
        intent: 'theme',
        summary: '宋代离别词',
        answer: '',
        poetName: '',
        dynasty: '宋',
        genre: '词',
        candidates: [
          {
            title: '雨霖铃',
            author: '柳永',
            verseHint: '寒蝉凄切',
            reason: '宋代离别词代表作',
          },
        ],
        fallbackKeywords: [],
        suggestedFollowups: ['更豪放些'],
      },
      {
        followups: ['换成宋词'],
        collections: [{ name: '宋词', count: 21050 }],
      },
    );

    expect(mocks.query.mock.calls[0]?.[1]?.[4]).toBe('宋');
    expect(mocks.query.mock.calls[0]?.[1]?.[5]).toBe('词');
  });

  it('never redirects explicit genre queries like 边塞诗 to a stray footnote match in resolvePoetryQuery', async () => {
    mocks.query.mockResolvedValue({ rows: [] });
    const href = await resolvePoetryQuery('边塞诗', true, {
      req: fakeReq,
      allowSemantic: true,
    });
    expect(href).toBe('/poems?q=' + encodeURIComponent('边塞诗'));
  });
});
