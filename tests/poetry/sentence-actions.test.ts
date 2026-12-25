// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { SentenceActions } from '@/components/poetry/study-notes/sentence-actions';
import { PoetryCompanionPanel } from '@/components/poetry/poetry-companion-panel';
import { ClassroomPoemDrawer } from '@/components/poetry/classroom-poem-drawer';
import type { Scene } from '@/lib/types/stage';
let root: Root, host: HTMLDivElement;
const excerpt = vi.fn(),
  jump = vi.fn();
const button = (text: string) =>
  Array.from(document.querySelectorAll('button')).find((b) => b.textContent === text)!;
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  excerpt.mockClear();
  jump.mockClear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      createElement(
        SentenceActions,
        {
          label: '诗句操作',
          onExcerpt: excerpt,
          jump: { label: '跳至本句讲解', onSelect: jump },
        } as unknown as ComponentProps<typeof SentenceActions>,
        createElement('button', { type: 'button' }, '床前明月光，'),
      ),
    ),
  );
});
afterEach(async () => {
  window.getSelection()?.removeAllRanges();
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
it('shows actions only after clicking the sentence and excerpts exactly once', async () => {
  expect(button('摘录到札记')).toBeUndefined();
  await act(async () => button('床前明月光，').click());
  expect(jump).not.toHaveBeenCalled();
  expect(excerpt).not.toHaveBeenCalled();
  expect(button('摘录到札记')).toBeTruthy();
  await act(async () => button('摘录到札记').click());
  expect(excerpt).toHaveBeenCalledTimes(1);
  expect(button('摘录到札记')).toBeUndefined();
});
it('keeps playback navigation as a separate choice', async () => {
  await act(async () => button('床前明月光，').click());
  await act(async () => button('跳至本句讲解').click());
  expect(jump).toHaveBeenCalledTimes(1);
  expect(excerpt).not.toHaveBeenCalled();
});
it('lets readers select text without opening the actions', async () => {
  const text = button('床前明月光，').firstChild!;
  const range = document.createRange();
  range.setStart(text, 0);
  range.setEnd(text, 2);
  window.getSelection()!.addRange(range);
  await act(async () => button('床前明月光，').click());
  expect(button('摘录到札记')).toBeUndefined();
  expect(window.getSelection()?.toString()).toBe('床前');
});
it('excerpts an annotation by clicking its text, without trailing action buttons', async () => {
  await act(async () =>
    root.render(
      createElement(PoetryCompanionPanel, {
        title: '点击注释验收',
        data: null,
        loading: false,
        fallbackNotes: ['晓：天刚亮的时候。'],
        onExcerpt: excerpt,
      }),
    ),
  );
  expect(button('摘录')).toBeUndefined();
  const text = host.querySelector<HTMLElement>('[aria-label="注释操作：晓：天刚亮的时候。"]')!;
  expect(text).toBeTruthy();
  await act(async () => text.click());
  await act(async () => button('摘录到札记').click());
  expect(excerpt).toHaveBeenCalledWith('annotation', '晓：天刚亮的时候。');
});
it('keeps poem playback navigation behind the sentence menu', async () => {
  const scene = {
    id: 's1',
    stageId: 'lesson',
    title: '床前明月光',
    type: 'slide',
    order: 0,
    content: {
      type: 'slide',
      canvas: { elements: [{ type: 'text', content: '床前明月光，疑是地上霜。' }] },
    },
  } as unknown as Scene;
  await act(async () =>
    root.render(
      createElement(ClassroomPoemDrawer, {
        stageId: 'lesson',
        stageTitle: '静夜思',
        scenes: [scene],
        currentScene: scene,
        poetryFilmManifest: null,
        mode: 'lecture',
        studyNotes: { context: null, summary: null, annotate: excerpt },
        onJumpToScene: jump,
      }),
    ),
  );
  const line = host.querySelector<HTMLButtonElement>('[data-verse-text="床前明月光，"]')!;
  expect(line).toBeTruthy();
  expect(button('批注')).toBeUndefined();
  await act(async () => line.click());
  expect(jump).not.toHaveBeenCalled();
  await act(async () => button('跳至本句讲解').click());
  expect(jump).toHaveBeenCalledWith('s1');
});
