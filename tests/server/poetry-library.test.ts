import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({ pool: { query: mocks.query } }),
}));
import {
  normalizePoetryQuery,
  readLibraryPoem,
  searchPoetryLibrary,
} from '@/lib/server/poetry-library';

describe('poetry library search', () => {
  beforeEach(() => {
    mocks.query.mockReset();
  });
  it('normalizes punctuation and whitespace without changing the source text', () => {
    expect(normalizePoetryQuery(' 《水调歌头》 ')).toBe('水调歌头');
    expect(normalizePoetryQuery('月落，乌啼。')).toBe('月落乌啼');
  });
  it('parameterizes terms, collection and page while keeping full corpus counts', async () => {
    mocks.query
      .mockResolvedValueOnce({
        rows: [{ id: 'cp-1', title: '水调歌头', author: '苏轼', total: 8 }],
      })
      .mockResolvedValueOnce({
        rows: [
          { name: '宋词', count: 21050 },
          { name: '唐诗', count: 57603 },
        ],
      });
    const result = await searchPoetryLibrary('苏轼 明月', '宋词', 2);
    expect(mocks.query.mock.calls[0][1]).toEqual([
      ['苏轼', '明月'], '宋词', '苏轼明月', 12, 12, '', '', 'all', '', false,
    ]);
    expect(result).toMatchObject({
      total: 8,
      libraryTotal: 78653,
      page: 2,
      collections: [
        { name: '宋词', count: 21050 },
        { name: '唐诗', count: 57603 },
      ],
    });
    expect(result.poems[0]).not.toHaveProperty('total');
  });
  it('returns a source link and original text for a selected work', async () => {
    const original = { title: '關雎', author: '佚名', paragraphs: ['關關雎鳩'] };
    mocks.query.mockResolvedValue({
      rows: [
        {
          id: 'cp-111111111111111111111111',
          title: '关雎',
          author: '佚名',
          paragraphs: ['关关雎鸠'],
          original,
          source_path: '诗经/shijing.json',
          source_commit: 'snapshot',
        },
      ],
    });
    const poem = await readLibraryPoem('cp-111111111111111111111111');
    expect(poem?.sourceUrl).toContain('/snapshot/%E8%AF%97%E7%BB%8F/shijing.json');
    expect(poem?.original).toEqual(original);
  });
  it('rejects malformed IDs without querying the database', async () => {
    expect(await readLibraryPoem('../secrets')).toBeNull();
    expect(mocks.query).not.toHaveBeenCalled();
  });
});
