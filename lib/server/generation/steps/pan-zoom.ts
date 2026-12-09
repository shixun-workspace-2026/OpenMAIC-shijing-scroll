import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { resolveFfmpegPath } from '@/lib/server/ffmpeg';

type CameraMotion = 'push-in' | 'pull-out' | 'pan-left' | 'pan-right';

/** Render a small camera move from an owned image without a video provider. */
export async function renderPanZoom(
  image: Buffer,
  options: { duration: number; cameraMotion: CameraMotion; signal?: AbortSignal },
): Promise<{ bytes: Uint8Array; mimeType: string }> {
  if (!(options.duration >= 1 && options.duration <= 15)) {
    throw new Error('A local poetry shot must be between 1 and 15 seconds');
  }
  options.signal?.throwIfAborted();
  const ffmpegPath = await resolveFfmpegPath();
  if (!ffmpegPath) throw new Error('FFmpeg binary is not available on this server');
  options.signal?.throwIfAborted();
  const directory = await mkdtemp(join(tmpdir(), 'poetry-camera-'));
  try {
    const input = join(directory, 'frame.png');
    const output = join(directory, 'shot.mp4');
    await writeFile(
      input,
      await sharp(image).resize(2560, 1440, { fit: 'cover' }).png().toBuffer(),
    );
    const frames = Math.ceil(options.duration * 24);
    const progress = `on/${frames - 1}`;
    const horizontal = options.cameraMotion === 'pan-left' || options.cameraMotion === 'pan-right';
    const zoom = horizontal
      ? '1.06'
      : options.cameraMotion === 'pull-out'
        ? `1.06-0.06*${progress}`
        : `1+0.06*${progress}`;
    const x = horizontal
      ? `(iw-iw/zoom)*${options.cameraMotion === 'pan-left' ? `(1-${progress})` : `(${progress})`}`
      : '(iw-iw/zoom)/2';
    const filter = `zoompan=z='${zoom}':x='${x}':y='(ih-ih/zoom)/2':d=1:s=1280x720:fps=24`;
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        ffmpegPath,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-loop',
          '1',
          '-i',
          input,
          '-vf',
          filter,
          '-frames:v',
          String(frames),
          '-an',
          '-c:v',
          process.env.POETRY_FFMPEG_ENCODER?.trim() ||
            (process.platform === 'win32' ? 'h264_mf' : 'libx264'),
          '-pix_fmt',
          'yuv420p',
          '-threads',
          '2',
          '-b:v',
          '3M',
          '-movflags',
          '+faststart',
          output,
        ],
        { windowsHide: true, signal: options.signal, stdio: ['ignore', 'ignore', 'pipe'] },
      );
      let error = '';
      child.stderr.on('data', (chunk: Buffer) => {
        error = (error + chunk.toString()).slice(-2000);
      });
      let processError: Error | undefined;
      child.on('error', (failure) => {
        processError = failure;
      });
      child.on('close', (code) => {
        if (processError) reject(processError);
        else if (code === 0) resolve();
        else reject(new Error(`Local video tool failed (${code}): ${error}`));
      });
    });
    return { bytes: await readFile(output), mimeType: 'video/mp4' };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
