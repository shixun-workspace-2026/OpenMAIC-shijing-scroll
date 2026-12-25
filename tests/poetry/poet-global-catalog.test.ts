import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import PoetsPage from '@/app/poets/page';
import { searchPoetryAuthors } from '@/lib/server/poetry-authors';

vi.mock('@/components/poetry/shijing-link', () => ({
  ShijingLink: ({ children, ...props }: ComponentProps<'a'>) => createElement('a', props, children),
}));
vi.mock('next/link', () => ({ useLinkStatus: () => ({ pending: false }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), redirect: vi.fn() }));
vi.mock('@/lib/server/poetry-authors', () => ({ searchPoetryAuthors: vi.fn() }));

beforeEach(() => {
  vi.mocked(searchPoetryAuthors).mockReset().mockResolvedValue({
    authors: [{ id: 'libai', name: '李白', dynasty: '唐', shortBio: '字太白', poemCount: 100, sources: [] }],
    total: 80, authorTotal: 80, page: 2, pageSize: 18,
    dynasties: [{ name: '唐', count: 40 }, { name: '宋', count: 40 }],
  });
});

it('opens the original poet cards and retains search/page state in biography return links', async () => {
  const html = renderToStaticMarkup(await PoetsPage({ searchParams: Promise.resolve({ mode: 'people', q: '太白', page: '2' }) }));
  expect(searchPoetryAuthors).toHaveBeenCalledWith('太白', '', 2, 18);
  expect(html).toContain('姓名、字号或籍贯');
  expect(html).toContain('李白');
  expect(html).toContain('下一页');
  expect(html).toContain('page=3#matches');
  expect(html).toContain('catalog=%2Fpoets%3Fmode%3Dpeople');
  expect(html).toContain('page%3D2');
  expect(html).not.toContain('历代诗人名录');
});

it('keeps dynasty filters and pagination in the original all-poets catalog', async () => {
  const html = renderToStaticMarkup(await PoetsPage({ searchParams: Promise.resolve({ mode: 'people', dynasty: '宋', page: '2' }) }));
  expect(searchPoetryAuthors).toHaveBeenCalledWith('', '宋', 2, 18);
  expect(html).toContain('dynasty=%E5%AE%8B');
  expect(html).toContain('移除朝代：宋');
  expect(html).toContain('飞天总卷');
});
