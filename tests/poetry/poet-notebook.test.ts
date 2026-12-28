// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
import { PoetBiography } from '@/app/poets/[name]/poet-biography';
import { poemNotebookSources } from '@/components/poetry/study-notes/poem-notebook-button';
import { readingExcerptEvent } from '@/lib/poetry/notebook-client';
import type { PoetAuthorDetailResult } from '@/lib/poetry/author-types';
import type { LibraryPoem } from '@/lib/poetry/library-types';
import type { NotebookSource } from '@/lib/poetry/notebook-types';
import { useShijingAuth } from '@/lib/store/shijing-auth';

const poem: LibraryPoem = {
  id: 'cp-' + 'a'.repeat(24), title: '测试全诗', author: '测试诗人', dynasty: '唐', genre: '诗', collection: '唐诗',
  preview: '这里只是预览', paragraphs: ['这是完整第一段。', '这是预览中没有的第二段。'],
  original: { title: '测试全诗', author: '测试诗人', paragraphs: ['这是完整第一段。', '这是预览中没有的第二段。'] }, sourceUrl: '',
};
const data: PoetAuthorDetailResult = {
  author: { id: 'poet-test', name: '测试诗人', nameOriginal: '测试诗人', dynasty: '唐',
    shortBio: '简传', bio: '自幼好学，勤于著述。', bioOriginal: '自幼好學，勤於著述。', hasBio: true, poemCount: 1, sources: [] },
  alternates: [], poems: [{ id: poem.id, title: poem.title, author: poem.author, dynasty: poem.dynasty,
    genre: poem.genre, collection: poem.collection, preview: poem.preview }],
  totalPoems: 1, page: 1, pageSize: 12, query: '',
};
let root: Root, host: HTMLDivElement;
let excerpts: NotebookSource[];
const receive = (event: Event) => excerpts.push((event as CustomEvent).detail.source);
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  useShijingAuth.setState({ loaded: true, ownerId: 'user:test', authVersion: 1, mode: 'user' });
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ poem })));
  excerpts = [];
  window.addEventListener(readingExcerptEvent, receive);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(createElement(PoetBiography, { initialData: data })));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  window.removeEventListener(readingExcerptEvent, receive);
  vi.unstubAllGlobals();
});
const clickPoem = async () => act(async () => host.querySelector<HTMLButtonElement>('[aria-label="全诗收入札记：《测试全诗》"]')!.click());
describe('poet biography notebook excerpts', () => {
  it('excerpts a sentence even without geography and also offers the complete biography', async () => {
    await act(async () => host.querySelector<HTMLElement>('[aria-label^="传记句子操作"]')!.click());
    const button = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.startsWith('摘录到札记'))!;
    await act(async () => button.click());
    expect(excerpts[0]).toMatchObject({ kind: 'poet', text: data.author.bio, poemTitle: '测试诗人传' });
    expect(excerpts[0].pageHref).toContain('/poets/');
    await act(async () => Array.from(host.querySelectorAll('button')).find(b => b.textContent === '整篇收入札记')!.click());
    expect(excerpts[1].text).toBe(data.author.bio);
  });
  it('reads and excerpts the complete poem, preserving its own title and author rather than its preview', async () => {
    await clickPoem();
    expect(fetch).toHaveBeenCalledWith('/api/poetry?id=' + poem.id, expect.anything());
    expect(excerpts[0]).toMatchObject({ kind: 'poem', poemTitle: poem.title, poemAuthor: poem.author,
      text: poem.paragraphs.join('\n'), poemKey: 'library:' + poem.id });
    expect(excerpts[0].text).not.toContain(poem.preview);
  });
  it('retains retry after a failed full-text request and ignores a response after account switching', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({}, { status: 503 }));
    await clickPoem();
    expect(host.textContent).toContain('读取诗词正文失败');
    expect(excerpts).toHaveLength(0);
    let resolve!: (value: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(r => { resolve = r; }));
    await clickPoem();
    await act(async () => {
      useShijingAuth.setState({ ownerId: 'user:other', authVersion: 2 });
      resolve(Response.json({ poem }));
    });
    expect(excerpts).toHaveLength(0);
  });
  it('keeps every character of a long poem without splitting a surrogate pair', () => {
    const text = '诗'.repeat(19999) + '𠀀' + '文'.repeat(20);
    const source = { kind: 'poet' as const, stageId: null, sceneId: null, verseKey: null,
      poemKey: 'poet:test', poemTitle: '测试诗人传', poemAuthor: '测试诗人', label: '传记', text: '', pageHref: '/poets/test' };
    const parts = poemNotebookSources({ ...poem, paragraphs: [text] }, source);
    expect(parts).toHaveLength(2);
    expect(parts.map(p => p.text).join('')).toBe(text);
    expect(parts.every(p => p.text.length <= 20000 && !/[\uD800-\uDBFF]$/u.test(p.text))).toBe(true);
  });
});
