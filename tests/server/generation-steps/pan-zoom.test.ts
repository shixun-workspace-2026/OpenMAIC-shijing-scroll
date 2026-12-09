import { EventEmitter } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolveFfmpegPath: vi.fn(),
  spawn: vi.fn(),
}));
vi.mock('@/lib/server/ffmpeg', () => ({
  resolveFfmpegPath: mocks.resolveFfmpegPath,
}));
vi.mock('node:child_process', () => ({ spawn: mocks.spawn }));

import { renderPanZoom } from '@/lib/server/generation/steps/pan-zoom';

describe('local poetry camera rendering', () => {
  beforeEach(() => {
    vi.stubEnv('FFMPEG_PATH', '');
    mocks.resolveFfmpegPath.mockReset().mockResolvedValue('C:/project/tools/ffmpeg.exe');
    mocks.spawn.mockReset().mockImplementation((_program: string, args: string[]) => {
      const child = Object.assign(new EventEmitter(), { stderr: new PassThrough() });
      queueMicrotask(async () => {
        await writeFile(args[args.length - 1], Buffer.from('rendered-video'));
        child.emit('close', 0);
      });
      return child;
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('uses the same resolved FFmpeg binary as film export when it is absent from PATH', async () => {
    const image = await sharp({
      create: { width: 64, height: 64, channels: 3, background: '#faf8f0' },
    })
      .png()
      .toBuffer();
    const result = await renderPanZoom(image, { duration: 1, cameraMotion: 'pull-out' });
    expect(mocks.spawn.mock.calls[0][0]).toBe('C:/project/tools/ffmpeg.exe');
    expect(Buffer.from(result.bytes).toString()).toBe('rendered-video');
    expect(result.mimeType).toBe('video/mp4');
  });

  it('reports a missing local renderer before trying to encode', async () => {
    mocks.resolveFfmpegPath.mockResolvedValue(null);
    await expect(
      renderPanZoom(Buffer.from('unused'), { duration: 1, cameraMotion: 'push-in' }),
    ).rejects.toThrow(/FFmpeg/);
    expect(mocks.spawn).not.toHaveBeenCalled();
  });
});
