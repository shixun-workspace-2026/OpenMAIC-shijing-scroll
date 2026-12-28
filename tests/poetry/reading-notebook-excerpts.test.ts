// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
vi.mock('@/components/poetry/auth-menu', () => ({ ShijingAuthMenu: () => null }));
vi.mock('next/dynamic', async () => {
  const { NotebookWorkspace } = await import('@/components/poetry/study-notes/notebook-workspace');
  return { default: () => NotebookWorkspace };
});
import { ReadingNotesDock } from '@/components/poetry/study-notes/reading-notes-dock';
import { ReadingExcerpt } from '@/components/poetry/study-notes/reading-excerpt';
import { readingExcerptEvent, requestReadingNotebookExcerpt } from '@/lib/poetry/notebook-client';
import type { NotebookSource } from '@/lib/poetry/notebook-types';
import { useShijingAuth } from '@/lib/store/shijing-auth';

const source: Omit<NotebookSource, 'id'> = {
  pageHref: '/map', stageId: null, sceneId: null, verseKey: null,
  poemKey: 'map:poem:枫桥夜泊:张继', poemTitle: '枫桥夜泊', poemAuthor: '张继',
  kind: 'verse', text: '月落乌啼霜满天，', label: '舆图 · 原诗',
};
let root: Root, host: HTMLDivElement;
const click = async (text: string) => {
  const button = Array.from(document.querySelectorAll('button')).find(b => b.textContent === text);
  expect(button).toBeTruthy();
  await act(async () => button!.click());
};
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ notebooks: [], total: 0, page: 1, pageSize: 12 })));
  sessionStorage.clear();
  localStorage.clear();
  useShijingAuth.setState({ loaded: true, mode: 'user', ownerId: 'user:test', authVersion: 1 });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(createElement(ReadingNotesDock, { source, side: 'left' })));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
describe('map reading excerpts', () => {
  it.each(['江南深秋寒夜。', '气候物候\n江南深秋寒夜。'])('renders the shared title and icon for existing snapshots: %s', async text => {
    await act(async () => requestReadingNotebookExcerpt({ ...source, kind: 'annotation', label: '舆图 · 气候物候', text }));
    await click('新建札记');
    const quote = host.querySelector('blockquote')!;
    expect(quote.querySelector('[data-geography-heading="气候物候"]')?.textContent).toBe('气候物候');
    expect(quote.querySelectorAll('svg path')).toHaveLength(3);
    expect(quote.querySelector('[data-excerpt-body]')?.textContent).toBe('江南深秋寒夜。');
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label^="编辑引用"]')!.click());
    expect(host.querySelector<HTMLTextAreaElement>('[aria-label="编辑引用内容"]')?.value).toBe(text);
  });
  it('opens the notebook, queues until a book is chosen and inserts subsequent quotes into that same book', async () => {
    await act(async () => requestReadingNotebookExcerpt(source));
    expect(host.querySelector('section')?.hasAttribute('inert')).toBe(false);
    expect(host.textContent).toContain('请打开一本札记');
    await click('新建札记');
    expect(host.querySelectorAll('figure[data-notebook-excerpt]')).toHaveLength(1);
    await click('收起');
    await act(async () => requestReadingNotebookExcerpt({ ...source, kind: 'annotation', text: '寒山寺位于苏州。', label: '舆图 · 地名笺释' }));
    expect(host.querySelectorAll('figure[data-notebook-excerpt]')).toHaveLength(2);
    expect(host.querySelector('[role="textbox"]')?.textContent).toContain('寒山寺位于苏州。');
    expect(host.querySelectorAll('figure[data-notebook-excerpt]')[0]?.textContent).toContain('月落乌啼霜满天');
  });
  it('ignores events for a different page or account and deduplicates the same request', async () => {
    await act(async () => {
      requestReadingNotebookExcerpt({ ...source, pageHref: '/poets/张继' });
      window.dispatchEvent(new CustomEvent(readingExcerptEvent, { detail: { source, identity: '0:user:other', requestId: 'foreign' } }));
    });
    expect(host.querySelector('section')?.hasAttribute('inert')).toBe(true);
    const detail = { source, identity: '1:user:test', requestId: crypto.randomUUID() };
    await act(async () => {
      window.dispatchEvent(new CustomEvent(readingExcerptEvent, { detail }));
      window.dispatchEvent(new CustomEvent(readingExcerptEvent, { detail }));
    });
    expect(host.textContent).toContain('1 段待收入');
    await act(async () => useShijingAuth.setState({ ownerId: 'user:other', authVersion: 2 }));
    expect(host.querySelector('section')?.hasAttribute('inert')).toBe(true);
    expect(host.textContent).not.toContain('1 段待收入');
  });
  it('uses the poem-scroll menu and keeps map navigation as a separate action', async () => {
    const jump = vi.fn();
    await act(async () => root.render(createElement(ReadingExcerpt, {
      source, text: source.text, kind: 'verse', label: source.label,
      jump: { label: '聚焦本句地理', onSelect: jump },
    })));
    await act(async () => host.querySelector<HTMLElement>('[role="button"]')!.click());
    expect(jump).not.toHaveBeenCalled();
    const received = vi.fn();
    window.addEventListener(readingExcerptEvent, received);
    try {
      await click('摘录到札记');
      expect(received).toHaveBeenCalledTimes(1);
      expect((received.mock.calls[0][0] as CustomEvent).detail.source).toMatchObject(source);
    } finally { window.removeEventListener(readingExcerptEvent, received); }
  });
  it('immediately triggers onActivate on single click while still revealing the excerpt action', async () => {
    const focusVerse = vi.fn();
    await act(async () => root.render(createElement(ReadingExcerpt, {
      source, text: source.text, kind: 'verse', label: source.label,
      onActivate: focusVerse,
    })));
    await act(async () => host.querySelector<HTMLElement>('[role="button"]')!.click());
    expect(focusVerse).toHaveBeenCalledTimes(1);
    const received = vi.fn();
    window.addEventListener(readingExcerptEvent, received);
    try {
      await click('摘录到札记');
      expect(received).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener(readingExcerptEvent, received); }
  });
});
