// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PPTVideoElement } from '@openmaic/dsl';
import { BaseVideoElement } from '@/components/slide-renderer/components/element/VideoElement/BaseVideoElement';

const media = vi.hoisted(() => ({ poster: undefined as string | undefined }));
vi.mock('@/lib/store/canvas', () => ({
  useCanvasStore: {
    use: { playingVideoElementId: () => '' },
    getState: () => ({ playingVideoElementId: '', pauseVideo: () => {} }),
  },
}));
vi.mock('@/lib/store/media-generation', () => ({
  useMediaGenerationStore: (select: (s: { tasks: object }) => unknown) => select({ tasks: {} }),
}));
vi.mock('@/lib/contexts/media-stage-context', () => ({ useMediaStageId: () => 'stage' }));
vi.mock('@/lib/media/media-orchestrator', () => ({
  mediaRetryTarget: vi.fn(),
  retryMediaTask: vi.fn(),
}));
vi.mock('@/lib/media/media-failure', () => ({ mediaFailureNoticeKey: () => undefined }));
vi.mock('@/lib/media/resolve-media-ref', () => ({ mediaResolutionCanRetry: () => false }));
vi.mock('@/lib/hooks/use-i18n', () => ({ useI18n: () => ({ t: (s: string) => s }) }));
vi.mock('@/lib/model-settings/capabilities', () => ({ mediaGenerationDisabled: () => false }));
vi.mock('@/lib/model-settings/use-model-settings', () => ({ useModelCapabilities: () => ({}) }));
vi.mock('@/lib/contexts/scene-context', () => ({
  useSceneData: () => ({ sceneId: 'scene', sceneData: {} }),
}));
vi.mock(
  '@/components/slide-renderer/components/element/VideoElement/useResolvedVideoMedia',
  () => ({
    useResolvedVideoMedia: () => ({
      mediaRef: 'video',
      resolution: { kind: 'ready' },
      resolvedSrc: '/clip.mp4',
      resolvedPoster: media.poster,
    }),
  }),
);

let host: HTMLDivElement;
let root: Root;
let fullscreenElement: Element | null;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  fullscreenElement = null;
  media.poster = undefined;
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    get: () => fullscreenElement,
  });
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
    configurable: true,
    value: async () => {
      fullscreenElement = host.querySelector('[data-video-element]');
      document.dispatchEvent(new Event('fullscreenchange'));
    },
  });
  Object.defineProperty(document, 'exitFullscreen', {
    configurable: true,
    value: async () => {
      fullscreenElement = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    },
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  delete (HTMLElement.prototype as Partial<HTMLElement>).requestFullscreen;
  Reflect.deleteProperty(document, 'fullscreenElement');
  delete (document as Partial<Document>).exitFullscreen;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

for (const poster of [undefined, '/poster.jpg']) {
  it(`fullscreens only the lecture media element (${poster ? 'poster' : 'video'})`, async () => {
    media.poster = poster;
    const element = {
      id: 'v',
      type: 'video',
      src: '/clip.mp4',
      left: 10,
      top: 20,
      width: 600,
      height: 338,
      rotate: 0,
    } as PPTVideoElement;
    await act(async () =>
      root.render(
        createElement(
          'section',
          null,
          createElement('h2', null, '课件标题'),
          createElement(BaseVideoElement, { elementInfo: element }),
        ),
      ),
    );
    const picture = host.querySelector(poster ? 'img' : 'video')!;
    if (picture instanceof HTMLVideoElement) picture.currentTime = 4;
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[aria-label="全屏观看讲解视频"]')!.click(),
    );
    const target = fullscreenElement as Element | null;
    expect(target?.hasAttribute('data-video-element')).toBe(true);
    expect(target?.contains(picture)).toBe(true);
    expect(target?.querySelector('h2')).toBeNull();
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[aria-label="退出视频全屏"]')!.click(),
    );
    expect(fullscreenElement).toBeNull();
    expect(host.querySelector(poster ? 'img' : 'video')).toBe(picture);
    if (picture instanceof HTMLVideoElement) expect(picture.currentTime).toBe(4);
  });
}
