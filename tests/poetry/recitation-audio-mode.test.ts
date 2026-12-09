// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PoetryRecitationStage } from '@/components/poetry/poetry-recitation-stage';
import type { PoetryFilmManifest } from '@/lib/poetry/film';

vi.mock('@/lib/device-storage/database', () => ({
  db: { audioFiles: { get: async () => undefined } },
}));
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
  vi.unstubAllGlobals();
});

async function render(ttsEnabled: boolean) {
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
