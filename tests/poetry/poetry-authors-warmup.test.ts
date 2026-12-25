import { expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({ pool: { query } }),
}));

it('warms the dynasty-specific biography linked by the directory across server bundles', async () => {
  const row = {
    id: 'libai',
    name: '李白',
    dynasty: '唐',
    poem_count: 1,
    sources: [],
    total: 1,
  };
  query
    .mockResolvedValueOnce({ rows: [row] })
    .mockResolvedValueOnce({ rows: [{ name: '唐', count: 1 }] })
    .mockResolvedValueOnce({ rows: [row] })
    .mockResolvedValueOnce({ rows: [] });
  const startup = await import('@/lib/server/poetry-authors');
  await startup.warmPoetryAuthorsCache();
  expect(query).toHaveBeenCalledTimes(4);
  expect(query.mock.calls[2][1]).toEqual(['李白', '唐']);

  vi.resetModules();
  const page = await import('@/lib/server/poetry-authors');
  const list = await page.searchPoetryAuthors('', '', 1, 18);
  const card = list.authors[0];
  const detail = await page.readPoetryAuthorDetail(card.name, { dynasty: card.dynasty });
  expect(detail?.author.id).toBe(row.id);
  expect(query).toHaveBeenCalledTimes(4);

  query.mockResolvedValueOnce({ rows: [{ ...row, dynasty: '宋', id: 'other' }] });
  query.mockResolvedValueOnce({ rows: [] });
  const other = await page.readPoetryAuthorDetail(card.name, { dynasty: '宋' });
  expect(other?.author.id).toBe('other');
});
