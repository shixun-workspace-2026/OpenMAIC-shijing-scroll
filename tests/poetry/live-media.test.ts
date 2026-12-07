// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { LiveMedia } from '@/app/generation-preview/live-media';
import { snapshot, outline } from '../generation-run-client/fixtures';
import { viewFromSnapshot } from '@/lib/generation-run-client/reducer';
import type { PoetryPlan } from '@/lib/poetry/plan';
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/media/use-asset-url', () => ({
  useAssetUrlLease: (id?: string) =>
    id ? { status: 'resolved', url: `blob:${id}` } : { status: 'pending' },
  useAssetUrl: (id?: string) => (id ? `blob:${id}` : null),
}));
vi.mock('@/components/poetry/poetry-film-modal', () => ({ PoetryFilmModal: () => null }));
vi.mock('@/lib/generation-run-client/commands', () => ({
  retryRunMedia: vi.fn(async () => undefined),
}));
import { retryRunMedia } from '@/lib/generation-run-client/commands';
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.mocked(retryRunMedia).mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const view = () => {
  const plan = {
    subjects: [{ id: 'poet', kind: 'character', description: '青衣诗人' }],
    frames: [{ id: 'a', subjectIds: ['poet'], imagePrompt: '月光' }],
    shots: [
      {
        id: 'a',
        method: 'image-to-video',
        startFrameId: 'a',
        storyBeat: '抬头望月',
        durationMs: 5000,
      },
      { id: 'b', method: 'still', startFrameId: 'a', storyBeat: '凝望月色', durationMs: 3000 },
    ],
    verses: [{ id: 'v1', text: '床前明月光，' }],
    cues: [{ verseId: 'v1', shotId: 'a' }],
  } as unknown as PoetryPlan;
  const o = outline(0);
  o.mediaGenerations = [
    {
      type: 'image',
      elementId: 'gen_img_poetry_subject_poet',
      prompt: '角色',
      referenceOnly: true,
    },
    { type: 'image', elementId: 'gen_img_poetry_frame_a', prompt: '月光' },
    {
      type: 'video',
      elementId: 'gen_vid_poetry_shot_a',
      prompt: '抬头',
      startFrameElementId: 'gen_img_poetry_frame_a',
    },
  ];
  return viewFromSnapshot(
    snapshot({
      state: 'generating',
      outline: {
        outlines: [o],
        poetryPlan: plan,
        languageDirective: '',
        taskEngineMode: false,
        revision: 1,
      },
      media: {
        gen_vid_poetry_shot_a: {
          mediaType: 'video',
          status: 'failed',
          message: '生成失败',
          retryable: true,
        },
        gen_img_poetry_frame_a: {
          mediaType: 'image',
          status: 'generating',
          generated: true,
          assetId: 'ast_frame',
        },
        gen_img_poetry_subject_poet: { mediaType: 'image', status: 'done', assetId: 'ast_subject' },
      },
    }),
  );
};
it('shows paired storyboard slots, deduplicated counts and collapsed references, with local retry', async () => {
  const run = view();
  await act(async () => root.render(createElement(LiveMedia, { view: run })));
  const shots = host.querySelectorAll('[data-shot-id]');
  expect(shots).toHaveLength(2);
  expect(shots[0].textContent).toContain('床前明月光');
  expect(shots[0].querySelector('img')?.getAttribute('src')).toBe('blob:ast_frame');
  expect(shots[0].textContent).toContain('图片已生成');
  expect(host.textContent).toContain('分镜图 1/1');
  expect(host.textContent).toContain('视频 0/1');
  expect(shots[1].textContent).toContain('静态画面');
  expect(shots[1].querySelectorAll('video')).toHaveLength(0);
  expect(host.querySelector('details')?.open).toBe(false);
  const retry = Array.from(shots[0].querySelectorAll('button')).find(
    (b) => b.textContent === '重试视频',
  )!;
  expect(retry).toBeTruthy();
  await act(async () => retry.click());
  expect(retryRunMedia).toHaveBeenCalledWith(run, 'gen_vid_poetry_shot_a');
  expect(shots[0].querySelector('img')).toBeTruthy();
  await act(async () =>
    root.render(
      createElement(LiveMedia, {
        view: { ...run, media: Object.fromEntries(Object.entries(run.media).reverse()) },
      }),
    ),
  );
  expect(
    Array.from(host.querySelectorAll('[data-shot-id]')).map((s) => s.getAttribute('data-shot-id')),
  ).toEqual(['a', 'b']);
});
