// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PoetryRecitationStage, type PoetryRecitationStageProps } from '@/components/poetry/poetry-recitation-stage';
import type { PoetryFilmManifest } from '@/lib/poetry/film';

const cache = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('@/lib/device-storage/database', () => ({ db: { audioFiles: cache } }));
vi.mock('@/lib/media/resolve-stored-bytes', () => ({
  resolveStoredBytes: async () => new Blob(['video']),
}));
vi.mock('@/lib/media/resolve-audio-bytes', () => ({
  resolveAudioBlob: async () => new Blob(['lecture']),
}));
vi.mock('@/components/poetry/shijing-bgm-provider', () => ({ useShijingBgmDuck: () => {} }));

const manifest: PoetryFilmManifest = {
  stageId: 's',
  title: '《早发白帝城》',
  subtitle: '李白',
  shots: [
    {
      id: 'shot',
      index: 1,
      sceneId: 'scene',
      sceneTitle: '课件',
      videoRef: 'ast_video',
      verseText: '朝辞白帝彩云间，',
      caption: '',
      narrationText: '课堂讲解',
      audioIds: ['lecture'],
      defaultDurationMs: 5000,
    },
  ],
};
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  cache.get.mockReset().mockResolvedValue(undefined);
  cache.put.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ available: false }) }));
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL() {
        return 'blob:media';
      }
      static revokeObjectURL() {}
    },
  );
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(5);
  vi.spyOn(HTMLMediaElement.prototype, 'src', 'set').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata')));
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function render(ttsEnabled: boolean, props: Partial<PoetryRecitationStageProps> = {}) {
  await act(async () =>
    root.render(
      createElement(PoetryRecitationStage, {
        manifest,
        active: false,
        ttsEnabled,
        pauseRequest: 0,
        onPlayingChange: () => {},
        onContextChange: () => {},
        onSwitchToLecture: () => {},
        ...props,
      }),
    ),
  );
}
function audioButton(label: string) {
  return Array.from(
    host.querySelectorAll<HTMLButtonElement>('[aria-label="音轨选择"] button'),
  ).find((button) => button.textContent?.trim() === label);
}

it('shows only recitation and mute tracks without the redundant lecture audio option', async () => {
  await render(true);
  expect(audioButton('讲解音轨')).toBeUndefined();
  expect(audioButton('朗诵音轨')?.dataset.active).toBe('true');
  expect(audioButton('静音')?.dataset.active).toBe('false');
  await act(async () => audioButton('静音')!.click());
  expect(audioButton('静音')?.dataset.active).toBe('true');
  expect(audioButton('朗诵音轨')?.dataset.active).toBe('false');
});

it('stays on recitation mode cleanly when TTS becomes unavailable', async () => {
  await render(true);
  expect(audioButton('朗诵音轨')?.dataset.active).toBe('true');
  await render(false);
  expect(audioButton('讲解音轨')).toBeUndefined();
  expect(audioButton('静音')?.dataset.active).toBe('false');
});

it('shows global mute accurately and lets the recitation track unmute playback', async () => {
  function MutedPlayer() {
    const [muted, setMuted] = useState(true);
    return createElement(PoetryRecitationStage, {
      manifest, active: false, ttsEnabled: true, pauseRequest: 0,
      muted, onMutedChange: setMuted, onPlayingChange: () => {},
      onContextChange: () => {}, onSwitchToLecture: () => {},
    });
  }
  await act(async () => root.render(createElement(MutedPlayer)));
  expect(audioButton('静音')?.dataset.active).toBe('true');
  await act(async () => audioButton('朗诵音轨')!.click());
  expect(audioButton('朗诵音轨')?.dataset.active).toBe('true');
  expect(audioButton('静音')?.dataset.active).toBe('false');
});

it('reuses an existing old-key poem recording instead of generating it again', async () => {
  const stored = { blob: new Blob(['recorded']), duration: 5, stageId: 's', text: '朝辞白帝彩云间，' };
  cache.get.mockImplementation(async (id: string) =>
    id.startsWith('poetry-recite:v4:s:-1:') || id.startsWith('poetry-recite:s:0:female:') ? stored : undefined);
  const fetcher = vi.fn(async () => ({ ok: true, json: async () => ({ available: false }) }));
  vi.stubGlobal('fetch', fetcher);
  await render(true, { active: true });
  expect(cache.get.mock.calls.some(([id]) => id.startsWith('poetry-recite:s:0:female:'))).toBe(true);
  expect(fetcher.mock.calls.every(([url]) => url !== '/api/generate/tts')).toBe(true);
});

it('reports generated audio failure without ever using browser speech', async () => {
  const speak = vi.fn();
  vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn(), getVoices: () => [] });
  vi.stubGlobal('fetch', async (url: string) => url === '/api/generate/tts'
    ? { ok: false, status: 502 }
    : { ok: true, json: async () => ({ available: false }) });
  await render(true, { active: true });
  expect(host.textContent).toContain('部分朗诵配音未能加载');
  expect(speak).not.toHaveBeenCalled();
});

it('surfaces cached audio playback rejection instead of silently playing the picture', async () => {
  cache.get.mockResolvedValue({ blob: new Blob(['recorded']), duration: 5 });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function () {
    return this.tagName === 'AUDIO' ? Promise.reject(new Error('blocked')) : Promise.resolve();
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await render(true, { active: true });
  vi.useFakeTimers();
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="播放朗诵"]')!.click());
  await act(async () => { await vi.advanceTimersByTimeAsync(450); });
  expect(host.textContent).toContain('朗诵录音播放失败');
  expect(host.querySelector('[aria-label="播放朗诵"]')).not.toBeNull();
});

it('keeps the same recording running when the parent supplies an equivalent manifest', async () => {
  cache.get.mockResolvedValue({ blob: new Blob(['recorded']), duration: 5 });
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  await render(true, { active: true });
  vi.useFakeTimers();
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="播放朗诵"]')!.click());
  await act(async () => { await vi.advanceTimersByTimeAsync(450); });
  const recordingsBefore = play.mock.instances.filter((media) => media.tagName === 'AUDIO');
  expect(recordingsBefore).toHaveLength(1);
  await render(true, { active: true, manifest: { ...manifest, shots: manifest.shots.map((shot) => ({ ...shot })) } });
  const recordingsAfter = play.mock.instances.filter((media) => media.tagName === 'AUDIO');
  expect(recordingsAfter).toHaveLength(1);
  const pause = vi.mocked(HTMLMediaElement.prototype.pause);
  expect(pause.mock.instances.filter((media) => media === recordingsBefore[0])).toHaveLength(0);
});

it('starts the existing recording inside the Play click and reuses that element on resume', async () => {
  cache.get.mockResolvedValue({ blob: new Blob(['recorded']), duration: 5 });
  let inClick = false;
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function () {
    if (this.tagName === 'AUDIO') expect(inClick).toBe(true);
    return Promise.resolve();
  });
  await render(true, { active: true });
  const clickPlay = async () => {
    await act(async () => {
      inClick = true;
      host.querySelector<HTMLButtonElement>('[aria-label="播放朗诵"]')!.click();
      inClick = false;
    });
  };
  await clickPlay();
  const element = host.querySelector('[data-recitation-audio]');
  expect(play.mock.instances.filter((media) => media.tagName === 'AUDIO')).toEqual([element]);
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="暂停朗诵"]')!.click());
  await clickPlay();
  expect(play.mock.instances.filter((media) => media.tagName === 'AUDIO')).toEqual([element, element]);
});

it('fullscreens only the film picture, keeping the deck and classroom tools outside', async () => {
  let fullscreenElement: Element | null = null;
  Object.defineProperty(document, 'fullscreenElement', {
    configurable: true,
    get: () => fullscreenElement,
  });
  const request = vi.fn(async () => {
    fullscreenElement =
      host.querySelector('[aria-label="全屏观看朗诵视频"]')!.parentElement!.parentElement;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
    configurable: true,
    value: request,
  });
  Object.defineProperty(document, 'exitFullscreen', {
    configurable: true,
    value: async () => {
      fullscreenElement = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    },
  });
  try {
    await render(true);
    const video = host.querySelector('video');
    const button = host.querySelector<HTMLButtonElement>('[aria-label="全屏观看朗诵视频"]')!;
    await act(async () => button.click());
    expect(request).toHaveBeenCalledOnce();
    const target = fullscreenElement as Element | null;
    expect(target?.contains(host.querySelector('video'))).toBe(true);
    expect(target?.querySelector('[aria-label="全屏朗诵播放进度"]')).not.toBeNull();
    expect(target?.querySelector('[aria-label="全诗分镜"]')).toBeNull();
    expect(target?.querySelector('[aria-label="音轨选择"]')).toBeNull();
    expect(target?.textContent).not.toContain('下载完整 MP4');
    expect(host.querySelector('video')).toBe(video);
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[aria-label="退出视频全屏"]')!.click(),
    );
    expect(fullscreenElement).toBeNull();
    expect(host.querySelector('video')).toBe(video);
  } finally {
    delete (HTMLElement.prototype as Partial<HTMLElement>).requestFullscreen;
    Reflect.deleteProperty(document, 'fullscreenElement');
    delete (document as Partial<Document>).exitFullscreen;
  }
});
