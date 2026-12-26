import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { resolveFfmpegPath } from './ffmpeg';

const run = promisify(execFile);

/** Extract the opening visible frame from already-owned bytes; never call a generation model. */
export async function extractVideoFirstFrame(bytes: Uint8Array): Promise<Buffer> {
  const ffmpeg = await resolveFfmpegPath();
  if (!ffmpeg) throw new Error('FFmpeg unavailable for video cover extraction');
  const dir = await mkdtemp(path.join(tmpdir(), 'shijing-cover-'));
  try {
    const input = path.join(dir, 'video.mp4');
    const output = path.join(dir, 'cover.jpg');
    await writeFile(input, bytes);
    await run(
      ffmpeg,
      [
        '-nostdin',
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        input,
        '-ss',
        '0.1',
        '-frames:v',
        '1',
        '-an',
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=decrease',
        '-q:v',
        '3',
        output,
      ],
      { timeout: 30000, windowsHide: true },
    );
    try {
      return await readFile(output);
    } catch {
      // Very short clips may end before 0.1s; their actual frame zero is valid.
      await run(
        ffmpeg,
        [
          '-nostdin',
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          input,
          '-frames:v',
          '1',
          '-an',
          '-vf',
          'scale=1280:720:force_original_aspect_ratio=decrease',
          '-q:v',
          '3',
          output,
        ],
        { timeout: 30000, windowsHide: true },
      );
      return await readFile(output);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
