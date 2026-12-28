// @vitest-environment jsdom
import { act, createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
vi.mock('@/components/poetry/auth-menu', () => ({ ShijingAuthMenu: () => null }));
vi.mock('next/dynamic', async () => {
  const { NotebookWorkspace } = await import('@/components/poetry/study-notes/notebook-workspace');
  return { default: () => NotebookWorkspace };
});
import { PoemReadingNotes, PoemReadingVerses, PoemReadingExcerptButton, PoemReadingCompanion } from '@/components/poetry/study-notes/poem-reading-notes';
import { readingExcerptEvent } from '@/lib/poetry/notebook-client';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { NotebookSource } from '@/lib/poetry/notebook-types';
const poem = { id: 'cp-' + 'a'.repeat(24), title: '山行', author: '杜牧',
  paragraphs: ['远上寒山石径斜，白云生处有人家。', '停车坐爱枫林晚，霜叶红于二月花。'] };
let host: HTMLDivElement, root: Root, sources: NotebookSource[];
const receive = (event: Event) => sources.push((event as CustomEvent).detail.source);
const click = async (text: string) => {
  const button = Array.from(document.querySelectorAll('button')).find(b => b.textContent === text);
  expect(button).toBeTruthy(); await act(async () => button!.click());
};
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  sessionStorage.clear(); localStorage.clear(); sources = [];
  useShijingAuth.setState({ loaded: true, mode: 'user', ownerId: 'user:test', authVersion: 1 });
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => init?.method
    ? Response.json({ notebook: { ...JSON.parse(init.body as string), revision: 1, availableSourceIds: [] } })
    : Response.json({ notebooks: [], total: 0, page: 1, pageSize: 12 })));
  window.addEventListener(readingExcerptEvent, receive);
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
  await act(async () => root.render(createElement(PoemReadingNotes, { poem }, createElement(Fragment, null,
    createElement(PoemReadingVerses, { paragraphs: poem.paragraphs }),
    createElement(PoemReadingExcerptButton),
    createElement(PoemReadingCompanion, { title: poem.title, author: poem.author, variant: 'reading', data: {
      foundAnnotation: true, title: poem.title, author: poem.author, dynasty: '唐', tags: [], source: '古籍',
      notes: [{ term: '山行', explanation: '在山中行走。' }], translation: ['登上远处的山坡。'],
      appreciation: ['借深秋枫林抒写喜爱之情。'], poet: { name: '杜牧', dynasty: '唐', shortBio: '唐代诗人。', bio: '杜牧，字牧之。', poemCount: 10 },
    } }),
  ) )));
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  window.removeEventListener(readingExcerptEvent, receive); vi.unstubAllGlobals();
});
it('opens the shared notebook for a poem excerpt and preserves the reading-page return link', async () => {
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label^="诗句操作"]')!.click());
  await click('摘录到札记');
  expect(sources[0]).toMatchObject({ kind: 'verse', poemTitle: '山行', poemAuthor: '杜牧', text: poem.paragraphs[0], pageHref: '/poems/' + poem.id });
  await click('新建札记');
  expect(host.querySelector('figure[data-excerpt-kind="verse"]')?.textContent).toContain(poem.paragraphs[0]);
});
it('collects all verses rather than a preview when selecting the whole poem', async () => {
  await click('全诗收入札记');
  expect(sources[0]).toMatchObject({ kind: 'poem', text: poem.paragraphs.join('\n'), poemTitle: poem.title });
});
it('puts annotation, translation, appreciation and poet biography into the same current notebook', async () => {
  await act(async () => host.querySelector<HTMLElement>('[aria-label="注释操作：山行：在山中行走。"]')!.click());
  await click('摘录到札记'); await click('新建札记');
  for (const [tab, label, kind] of [['译文', '译文操作：登上远处的山坡。', 'translation'],
    ['赏析', '赏析操作：借深秋枫林抒写喜爱之情。', 'appreciation'], ['诗人', '诗人资料操作：杜牧，字牧之。', 'poet']] as const) {
    await click(tab);
    await act(async () => host.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click());
    await click('摘录到札记');
    expect(sources.at(-1)?.kind).toBe(kind);
  }
  expect(host.querySelectorAll('figure[data-notebook-excerpt]')).toHaveLength(4);
});
