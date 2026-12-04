// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import enUS from '@/lib/i18n/locales/en-US.json';
import { LiveScenes } from '@/app/generation-preview/live-scenes';
import { LiveMedia } from '@/app/generation-preview/live-media';
import { viewFromSnapshot } from '@/lib/generation-run-client/reducer';
import { snapshot } from '../generation-run-client/fixtures';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const mocks = vi.hoisted(() => ({ retry: vi.fn(async () => {}) }));
vi.mock('@/lib/generation-run-client/commands', () => ({ retryRunMedia: mocks.retry }));
vi.mock('@/lib/media/use-asset-url', () => ({
  useAssetUrl: (ref: string | undefined) => (ref ? `/test-assets/${ref}` : null),
}));
vi.mock('next/dynamic', () => ({
  default: () =>
    function Preview({ slide }: { slide: { id: string } }) {
      return createElement('div', { 'data-testid': 'slide-preview' }, slide.id);
    },
}));
vi.mock('@/lib/hooks/use-i18n', () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, unknown>) => {
      let value: unknown = enUS;
      for (const part of key.split('.')) value = (value as Record<string, unknown>)?.[part];
      return String(value ?? key).replace(/{{(\w+)}}/g, (_, name) => String(values?.[name] ?? ''));
    },
  }),
}));

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  mocks.retry.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const view = () => viewFromSnapshot(snapshot({ state: 'generating', stageId: 'stage-poem' }));
const scene = (index: number) => ({
  id: `scene-${index}`,
  title: `Page ${index}`,
  order: index,
  content: { type: 'slide', canvas: { id: `canvas-${index}` } },
  actions: [{ id: `speech-${index}`, type: 'speech', text: `Teaching script ${index}` }],
});

describe('completed production artifacts', () => {
  it('loads existing pages after a refresh, appends new pages, and lets the reader select a script', async () => {
    let count = 1;
    const request = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes('/manifest')
          ? { scenes: Array.from({ length: count }, (_, i) => ({ id: `scene-${i + 1}` })) }
          : { scenes: Array.from({ length: count }, (_, i) => scene(i + 1)) },
    }));
    vi.stubGlobal('fetch', request);
    const current = view();
    await act(async () => root.render(createElement(LiveScenes, { view: current })));
    expect(host.textContent).toContain('canvas-1');
    expect(host.textContent).toContain('Teaching script 1');
    expect(request.mock.calls[0][0]).toBe('/api/stages/stage-poem/manifest');
    count = 2;
    await act(async () =>
      root.render(
        createElement(LiveScenes, {
          view: { ...current, progress: { scenesTotal: 2, scenesCompleted: 2 } },
        }),
      ),
    );
    const next = [...host.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Page 2'),
    )!;
    act(() => next.click());
    expect(next.getAttribute('aria-pressed')).toBe('true');
    expect(host.textContent).toContain('canvas-2');
    expect(host.textContent).toContain('Teaching script 2');
  });

  it('keeps the last good page when a preview refresh fails', async () => {
    const request = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes('/manifest') ? { scenes: [{ id: 'scene-1' }] } : { scenes: [scene(1)] },
    }));
    vi.stubGlobal('fetch', request);
    const current = view();
    await act(async () => root.render(createElement(LiveScenes, { view: current })));
    request.mockResolvedValueOnce({ ok: false, json: async () => ({ scenes: [] }) });
    await act(async () =>
      root.render(
        createElement(LiveScenes, {
          view: { ...current, progress: { scenesTotal: 2, scenesCompleted: 2 } },
        }),
      ),
    );
    expect(host.textContent).toContain('canvas-1');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      enUS.poetryGeneration.live.previewFailed,
    );
  });

  it('shows real images and playable clips and retries an asset only when requested', async () => {
    const current = view();
    current.media = {
      frame: { seq: 1, mediaType: 'image', status: 'done', assetId: 'frame-asset' },
      clip: { seq: 2, mediaType: 'video', status: 'done', assetId: 'clip-asset' },
      failed: {
        seq: 3,
        mediaType: 'image',
        status: 'failed',
        retryable: true,
        message: 'Provider timeout',
      },
    };
    await act(async () => root.render(createElement(LiveMedia, { view: current })));
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/test-assets/frame-asset');
    expect(host.querySelector('video')?.getAttribute('src')).toBe('/test-assets/clip-asset');
    expect(host.querySelector('video')?.controls).toBe(true);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Provider timeout');
    expect(mocks.retry).not.toHaveBeenCalled();
    await act(async () => host.querySelector('button')!.click());
    expect(mocks.retry).toHaveBeenCalledWith(current, 'failed');
  });
});
