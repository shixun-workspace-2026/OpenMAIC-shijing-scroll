// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
vi.mock('@/components/poetry/auth-menu', () => ({ ShijingAuthMenu: () => null }));
import { NotebookWorkspace } from '@/components/poetry/study-notes/notebook-workspace';
import { notebookDraftKey } from '@/lib/poetry/notebook-client';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { Notebook, NotebookSource } from '@/lib/poetry/notebook-types';

let root: Root, host: HTMLDivElement;
let writes: Array<{ method: string; body: Record<string, unknown> }>;
const books = new Map<string, Notebook>();
const quote = (text: string): NotebookSource => ({ id: crypto.randomUUID(), kind: 'verse', stageId: null,
  sceneId: null, verseKey: null, poemKey: 'p', poemTitle: '静夜思', poemAuthor: '李白',
  text, label: '原诗', pageHref: '/map' });
const inserted = vi.fn();
const render = async (pending?: NotebookSource) => act(async () => root.render(createElement(NotebookWorkspace, { pending, onInserted: inserted })));
const click = async (text: string) => {
  const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent === text);
  expect(button).toBeTruthy();
  await act(async () => button!.click());
};
const tick = async (ms = 900) => act(async () => vi.advanceTimersByTimeAsync(ms));
const responseFor = (body: Record<string, unknown>) => {
  const notebook = { ...body, revision: Number(body.expectedRevision ?? 0) + 1, createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(), poemCount: 1, preview: '', availableSourceIds: [] } as unknown as Notebook;
  books.set(notebook.id, notebook);
  return Response.json({ notebook });
};
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  sessionStorage.clear(); localStorage.clear(); books.clear(); writes = []; inserted.mockClear();
  useShijingAuth.setState({ loaded: true, mode: 'user', ownerId: 'user:test', authVersion: 1 });
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    if (init?.method === 'POST' || init?.method === 'PATCH') {
      const body = JSON.parse(init.body as string);
      writes.push({ method: init.method, body });
      return responseFor(body);
    }
    return Response.json({ notebooks: [...books.values()], total: books.size, page: 1, pageSize: 12 });
  }));
  host = document.body.appendChild(document.createElement('div')); root = createRoot(host);
  await render(quote('床前明月光，'));
  await click('新建札记');
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});
describe('notebook autosave', () => {
  it('persists immediately on this device and saves to the cloud after editing settles', async () => {
    expect(localStorage.getItem(notebookDraftKey('user:test'))).toContain('床前明月光');
    const leaving = new Event('beforeunload', { cancelable: true });
    expect(window.dispatchEvent(leaving)).toBe(true);
    expect(writes).toHaveLength(0);
    await tick();
    expect(writes).toHaveLength(1);
    expect(writes[0].method).toBe('POST');
    expect(host.textContent).toContain('已自动保存到我的书斋');
    expect(JSON.parse(localStorage.getItem(notebookDraftKey('user:test'))!).drafts).toEqual({});
  });
  it('keeps typing enabled while saving and patches newer edits with the returned revision', async () => {
    let finish!: (value: Response) => void;
    const defaultFetch = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementationOnce(async (url, init) => {
      if (init?.method !== 'POST') return defaultFetch(url, init);
      writes.push({ method: 'POST', body: JSON.parse(init.body as string) });
      return new Promise<Response>(resolve => { finish = resolve; });
    });
    await tick();
    expect(host.querySelector('[role="textbox"]')?.getAttribute('contenteditable')).toBe('true');
    await render(quote('疑是地上霜。'));
    expect(host.querySelector('[role="textbox"]')?.textContent).toContain('疑是地上霜');
    await act(async () => finish(responseFor(writes[0].body)));
    expect(host.querySelector('[role="textbox"]')?.textContent).toContain('疑是地上霜');
    await tick();
    expect(writes[1]).toMatchObject({ method: 'PATCH', body: { expectedRevision: 1 } });
    expect(JSON.stringify(writes[1].body.document)).toContain('疑是地上霜');
    expect(JSON.parse(localStorage.getItem(notebookDraftKey('user:test'))!).drafts).toEqual({});
  });
  it('restores locally preserved content after a refresh even if cloud saving failed', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: '网络暂不可用' }, { status: 503 }));
    await tick();
    expect(host.textContent).toContain('网络暂不可用');
    await act(async () => root.unmount());
    sessionStorage.clear(); root = createRoot(host);
    await render();
    await click('未题名札记 · 恢复草稿');
    expect(host.querySelector('[role="textbox"]')?.textContent).toContain('床前明月光');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  });
  it('pauses on version conflict and never overwrites the local draft automatically', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: '云端版本有更新' }, { status: 409 }));
    await tick();
    expect(host.textContent).toContain('载入云端版本');
    expect(localStorage.getItem(notebookDraftKey('user:test'))).toContain('床前明月光');
    const count = vi.mocked(fetch).mock.calls.length;
    await tick(10000);
    expect(vi.mocked(fetch).mock.calls.length).toBe(count);
  });
  it('keeps the old owner draft isolated when the account changes during a save', async () => {
    let finish!: (value: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
    await tick();
    await act(async () => {
      useShijingAuth.setState({ ownerId: 'user:other', authVersion: 2 });
      // The classroom/reading dock clears its excerpt queue on identity changes.
      root.render(createElement(NotebookWorkspace, { onInserted: inserted }));
      finish(Response.json({ notebook: { id: 'other', revision: 1 } }));
    });
    expect(host.textContent).not.toContain('床前明月光');
    expect(localStorage.getItem(notebookDraftKey('user:test'))).toContain('床前明月光');
    expect(localStorage.getItem(notebookDraftKey('user:other'))).toBeNull();
  });
  it('still warns if browser storage cannot retain the newest text', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage full'); });
    await render(quote('这段新内容不能丢失。'));
    expect(host.textContent).toContain('本地草稿空间不足');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  });
});
