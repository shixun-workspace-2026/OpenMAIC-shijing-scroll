// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePlaybackFullscreen } from '@/lib/hooks/use-playback-fullscreen';

let host: HTMLDivElement;
let root: Root;
let fullscreenElement: Element | null;
let requestFullscreen: ReturnType<typeof vi.fn>;
let exitFullscreen: ReturnType<typeof vi.fn>;
let controls: ReturnType<typeof usePlaybackFullscreen>;
let pendingRequest: Promise<void> | undefined;

function Player({ mode }: { mode: 'recitation' | 'lecture' }) {
  const fullscreen = usePlaybackFullscreen();
  useEffect(() => {
    controls = fullscreen;
  });
  return createElement(
    'div',
    { ref: fullscreen.containerRef },
    createElement('video', { 'data-mode': mode }),
    createElement(
      'button',
      { ref: fullscreen.buttonRef, onClick: fullscreen.toggle },
      'fullscreen',
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fullscreenElement = null;
  pendingRequest = undefined;
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    get: () => fullscreenElement,
  });
  requestFullscreen = vi.fn(async () => {
    if (pendingRequest) await pendingRequest;
    fullscreenElement = controls.containerRef.current;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  exitFullscreen = vi.fn(async () => {
    fullscreenElement = null;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
    configurable: true,
    value: requestFullscreen,
  });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  delete (HTMLElement.prototype as Partial<HTMLElement>).requestFullscreen;
  delete (document as Partial<Document>).exitFullscreen;
  Reflect.deleteProperty(document, 'fullscreenElement');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

for (const mode of ['recitation', 'lecture'] as const) {
  it(`enters and exits ${mode} fullscreen without replacing the video or resetting its progress`, async () => {
    await act(async () => root.render(createElement(Player, { mode })));
    const video = host.querySelector('video')!;
    video.currentTime = 12;
    expect(controls.available).toBe(true);
    await act(async () => controls.toggle());
    expect(fullscreenElement).toBe(controls.containerRef.current);
    expect(controls.fullscreen).toBe(true);
    expect(host.querySelector('video')).toBe(video);
    expect(video.currentTime).toBe(12);
    expect(video.dataset.mode).toBe(mode);
    await act(async () => controls.toggle());
    expect(exitFullscreen).toHaveBeenCalledOnce();
    expect(controls.fullscreen).toBe(false);
    expect(video.currentTime).toBe(12);
    expect(document.activeElement).toBe(controls.buttonRef.current);
  });
}

it('syncs browser Escape exit and ignores fullscreen on other surfaces', async () => {
  await act(async () => root.render(createElement(Player, { mode: 'recitation' })));
  await act(async () => controls.toggle());
  await act(async () => {
    fullscreenElement = null;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  expect(controls.fullscreen).toBe(false);
  await act(async () => {
    fullscreenElement = document.body;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  expect(controls.fullscreen).toBe(false);
});

it('shows request rejection and allows retry without changing playback', async () => {
  await act(async () => root.render(createElement(Player, { mode: 'lecture' })));
  requestFullscreen.mockRejectedValueOnce(new Error('denied'));
  await act(async () => controls.toggle());
  expect(controls.error).toContain('全屏切换失败');
  expect(controls.pending).toBe(false);
  expect(controls.fullscreen).toBe(false);
  await act(async () => controls.toggle());
  expect(controls.error).toBe('');
  expect(controls.fullscreen).toBe(true);
});

it('coalesces rapid fullscreen clicks while the browser request is pending', async () => {
  let finish!: () => void;
  pendingRequest = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await act(async () => root.render(createElement(Player, { mode: 'lecture' })));
  await act(async () => {
    const first = controls.toggle();
    void controls.toggle();
    finish();
    await first;
  });
  expect(requestFullscreen).toHaveBeenCalledOnce();
});

it('reports unsupported browsers without pretending fullscreen succeeded', async () => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).requestFullscreen;
  await act(async () => root.render(createElement(Player, { mode: 'recitation' })));
  expect(controls.available).toBe(false);
  await act(async () => controls.toggle());
  expect(controls.fullscreen).toBe(false);
  expect(controls.error).toContain('暂不支持');
});
