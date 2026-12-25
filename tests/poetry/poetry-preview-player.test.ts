// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/components/poetry/shijing-bgm-provider', () => ({ useShijingBgmDuck: vi.fn() }));
import { PoetryPreviewPlayer } from '@/components/poetry/poetry-preview-player';

let host: HTMLDivElement;
let root: Root;
let video: HTMLVideoElement;
let fullElement: Element | null;
const requestFullscreen = vi.fn(async () => {
  fullElement = video.parentElement;
  document.dispatchEvent(new Event('fullscreenchange'));
});
const exitFullscreen = vi.fn(async () => {
  fullElement = null;
  document.dispatchEvent(new Event('fullscreenchange'));
});

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fullElement = null;
  requestFullscreen.mockClear();
  exitFullscreen.mockClear();
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: requestFullscreen });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullElement });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function () {
    Object.defineProperty(this, 'paused', { configurable: true, value: false });
    Object.defineProperty(this, 'ended', { configurable: true, value: false });
    this.dispatchEvent(new Event('play'));
    this.dispatchEvent(new Event('playing'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function () {
    Object.defineProperty(this, 'paused', { configurable: true, value: true });
    this.dispatchEvent(new Event('pause'));
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root.render(createElement(PoetryPreviewPlayer, {
    src: '/poetry/fengqiao-boat-preview.mp4', poster: '/poetry/fengqiao-night.webp', label: '客船意境片段',
  })));
  video = host.querySelector('video')!;
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
  Reflect.deleteProperty(document, 'exitFullscreen');
  Reflect.deleteProperty(document, 'fullscreenElement');
});
async function click(label: string) {
  const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  expect(button, label).not.toBeNull();
  await act(async () => button!.click());
}

it('keeps the matching scene and supports play, pause and resume with labeled controls', async () => {
  expect(video.controls).toBe(false);
  expect(video.poster).toContain('/poetry/fengqiao-night.webp');
  expect(video.querySelector('source')?.getAttribute('src')).toBe('/poetry/fengqiao-boat-preview.mp4');
  await click('播放意境');
  expect(video.paused).toBe(false);
  await click('暂停意境');
  expect(video.paused).toBe(true);
  await click('继续播放');
  expect(video.play).toHaveBeenCalledTimes(2);
});

it('replays from the beginning after the clip ends', async () => {
  await click('播放意境');
  video.currentTime = 5;
  Object.defineProperty(video, 'paused', { configurable: true, value: true });
  Object.defineProperty(video, 'ended', { configurable: true, value: true });
  await act(async () => video.dispatchEvent(new Event('ended')));
  await click('重播意境');
  expect(video.currentTime).toBe(0);
  expect(video.play).toHaveBeenCalledTimes(2);
});

it('offers retry when playback is rejected and clears the error after retry', async () => {
  vi.mocked(video.play).mockRejectedValueOnce(new Error('Playback failed'));
  await click('播放意境');
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('暂时无法播放');
  await click('重试播放');
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(video.paused).toBe(false);
});

it('changes the actual media volume state and enters and exits full-screen', async () => {
  await click('关闭视频声音');
  expect(video.muted).toBe(true);
  await click('开启视频声音');
  expect(video.muted).toBe(false);
  await click('全屏观看视频');
  expect(requestFullscreen).toHaveBeenCalledOnce();
  await click('退出视频全屏');
  expect(exitFullscreen).toHaveBeenCalledOnce();
});

it('reveals touch controls on the first tap and plays on the second tap', async () => {
  const button = host.querySelector<HTMLButtonElement>('button[aria-label="播放意境"]')!;
  const touchDown = () => {
    const event = new Event('pointerdown', { bubbles: true });
    Object.defineProperty(event, 'pointerType', { value: 'touch' });
    button.dispatchEvent(event);
  };
  await act(async () => { touchDown(); button.click(); });
  expect(video.play).not.toHaveBeenCalled();
  await act(async () => { touchDown(); button.click(); });
  expect(video.play).toHaveBeenCalledOnce();
});
