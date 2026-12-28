// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
vi.mock('@/components/poetry/auth-menu', () => ({ ShijingAuthMenu: () => null }));
import { ClassroomNotesDock } from '@/components/poetry/study-notes/classroom-tools';
import type { ClassroomStudyNotes } from '@/components/poetry/study-notes/classroom-panel';
import { requestNotebookExcerpt } from '@/lib/poetry/notebook-client';
import { useShijingAuth } from '@/lib/store/shijing-auth';
let root: Root, host: HTMLDivElement;
const controller: ClassroomStudyNotes = {
  context: {
    stageId: 'lesson',
    poemKey: 'p',
    title: '静夜思',
    author: '李白',
    contextHash: 'h',
    sourceKind: 'generation',
    verses: [{ index: 0, key: 'v', text: '床前明月光，' }],
  },
  summary: null,
  summaryError: '',
  loading: false,
  error: '',
  reload: () => {},
  identity: '1:user:test',
  signedIn: true,
  request: undefined,
  annotate: () => {},
};
const click = async (text: string) => {
  const button = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === text);
  expect(button).toBeTruthy();
  await act(async () => button!.click());
};
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ notebooks: [], total: 0, page: 1, pageSize: 12 })),
  );
  sessionStorage.clear();
  localStorage.clear();
  useShijingAuth.setState({ loaded: true, mode: 'user', ownerId: 'user:test', authVersion: 1 });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(createElement(ClassroomNotesDock, { controller, stageId: 'lesson' })),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
describe('notebook picker and excerpt queue', () => {
  it('retains a quote until selecting a notebook, inserts it once, and preserves text while collapsed', async () => {
    await act(async () =>
      requestNotebookExcerpt({ stageId: 'lesson', kind: 'verse', text: '床前明月光，' }),
    );
    expect(host.querySelector('section[aria-label="课堂札记"]')?.hasAttribute('inert')).toBe(
      false,
    );
    expect(host.textContent).toContain('请打开一本札记');
    expect(host.querySelector('[role="textbox"]')).toBeNull();
    await click('新建札记');
    expect(host.querySelectorAll('figure[data-notebook-excerpt]')).toHaveLength(1);
    expect(host.querySelector('[role="textbox"]')?.textContent).toContain('床前明月光');
    await click('收起');
    expect(host.querySelectorAll('figure[data-notebook-excerpt]')).toHaveLength(1);
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[aria-label="打开札记"]')!.click(),
    );
    expect(host.querySelectorAll('figure[data-notebook-excerpt]')).toHaveLength(1);
    await click('返回札记目录');
    expect(host.textContent).toContain('恢复草稿');
    await click('未题名札记 · 恢复草稿');
    expect(host.querySelectorAll('figure[data-notebook-excerpt]')).toHaveLength(1);
  });
  it('ignores excerpts from another classroom', async () => {
    await act(async () =>
      requestNotebookExcerpt({ stageId: 'other', kind: 'verse', text: '不应插入' }),
    );
    expect(host.querySelector('section[aria-label="课堂札记"]')?.hasAttribute('inert')).toBe(true);
    expect(host.textContent).not.toContain('不应插入');
  });
  it('retains a failed save and offers cloud comparison after a create conflict', async () => {
    vi.mocked(fetch).mockImplementation(async (_url, init) =>
      init?.method === 'POST'
        ? Response.json({ error: '札记已在别处更新' }, { status: 409 })
        : Response.json({ notebooks: [], total: 0, page: 1, pageSize: 12 }),
    );
    await act(async () =>
      requestNotebookExcerpt({ stageId: 'lesson', kind: 'verse', text: '我的引文不能丢失' }),
    );
    await click('新建札记');
    await click('保存札记');
    expect(host.textContent).toContain('札记已在别处更新');
    expect(host.querySelector('[role="textbox"]')?.textContent).toContain('我的引文不能丢失');
    await click('载入云端版本');
    expect(host.textContent).toContain('确认替换当前草稿');
    expect(host.querySelectorAll('figure[data-notebook-excerpt]')).toHaveLength(1);
  });
  it('deletes a notebook directly from the list row after inline confirmation', async () => {
    const notebooks = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        title: '未题名札记',
        preview: '123',
        revision: 2,
        poemCount: 0,
        createdAt: '2026-12-28T01:00:00.000Z',
        updatedAt: '2026-12-28T01:00:00.000Z',
      },
    ];
    let deletedPayload: Record<string, unknown> | null = null;
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if (init?.method === 'DELETE') {
        deletedPayload = JSON.parse(String(init.body));
        notebooks.splice(0, notebooks.length);
        return Response.json({ deleted: true });
      }
      return Response.json({ notebooks: [...notebooks], total: notebooks.length, page: 1, pageSize: 12 });
    });
    await act(async () =>
      window.dispatchEvent(new Event('shijing-study-notes-changed')),
    );
    expect(host.textContent).toContain('未题名札记');
    const deleteBtn = host.querySelector<HTMLButtonElement>('button[aria-label="删除札记《未题名札记》"]');
    expect(deleteBtn).toBeTruthy();
    await act(async () => deleteBtn!.click());
    await click('确认删除');
    expect(deletedPayload).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      expectedRevision: 2,
    });
    expect(host.textContent).not.toContain('未题名札记');
  });
});
