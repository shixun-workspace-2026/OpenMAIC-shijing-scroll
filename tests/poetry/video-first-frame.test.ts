import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { resolveFfmpegPath } from '@/lib/server/ffmpeg';
import { extractVideoFirstFrame } from '@/lib/server/video-first-frame';
const run = promisify(execFile);
it('decodes the opening video frame rather than a later scene or provider image', async () => {
  const ffmpeg = await resolveFfmpegPath();
  expect(ffmpeg).toBeTruthy();
  const dir = await mkdtemp(path.join(tmpdir(), 'cover-test-'));
  try {
    const video = path.join(dir, 'colors.mp4');
    await run(
      ffmpeg!,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=red:s=32x32:r=10:d=1',
        '-vf',
        "drawbox=c=blue:t=fill:enable='gte(t,0.3)'",
        '-pix_fmt',
        'yuv420p',
        video,
      ],
      { windowsHide: true },
    );
    const jpeg = await extractVideoFirstFrame(await readFile(video));
    expect(jpeg.subarray(0, 2)).toEqual(Buffer.from([255, 216]));
    const image = path.join(dir, 'frame.jpg');
    await writeFile(image, jpeg);
    const { stdout } = await run(
      ffmpeg!,
      [
        '-v',
        'error',
        '-i',
        image,
        '-vf',
        'scale=1:1',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        'pipe:1',
      ],
      { encoding: 'buffer', windowsHide: true },
    );
    expect(stdout[0]).toBeGreaterThan(200);
    expect(stdout[2]).toBeLessThan(50);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 30000);
