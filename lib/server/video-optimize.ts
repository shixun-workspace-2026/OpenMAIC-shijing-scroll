import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { resolveFfmpegPath } from './ffmpeg';

const execFileAsync = promisify(execFile);

/**
 * Generated Wan/Seedance 720p clips frequently arrive at 14–34 Mbps (8–21 MB for 5s),
 * which stalls low-bandwidth cloud playback. Re-encoding with H.264 CRF 24 + faststart
 * shrinks typical 5s poetry clips from ~9 MB down to ~1 MB in ~1–2s of CPU time.
 */
const DEFAULT_MIN_BYTES_TO_COMPRESS = 2 * 1024 * 1024; // 2 MB
const DEFAULT_TIMEOUT_MS = 45_000;

export interface OptimizedVideoResult {
  readonly bytes: Uint8Array;
  readonly mimeType: string;
  readonly compressed: boolean;
  readonly originalBytes: number;
}

export async function optimizeGeneratedVideoBytes(
  rawBytes: Uint8Array,
  options: {
    readonly mimeType?: string;
    readonly signal?: AbortSignal;
    readonly minBytesToCompress?: number;
    readonly timeoutMs?: number;
  } = {},
): Promise<OptimizedVideoResult> {
  const mimeType = options.mimeType || 'video/mp4';
  const originalBytes = rawBytes.byteLength;
  const minBytes = options.minBytesToCompress ?? DEFAULT_MIN_BYTES_TO_COMPRESS;

  if (originalBytes < minBytes || options.signal?.aborted) {
    return { bytes: rawBytes, mimeType, compressed: false, originalBytes };
  }

  const ffmpegPath = await resolveFfmpegPath();
  if (!ffmpegPath || options.signal?.aborted) {
    return { bytes: rawBytes, mimeType, compressed: false, originalBytes };
  }

  let tempDir: string | null = null;
  try {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'shijing-vid-opt-'));
    const inputPath = path.join(tempDir, 'input.mp4');
    const outputPath = path.join(tempDir, 'output.mp4');
    await writeFile(inputPath, rawBytes);

    await execFileAsync(
      ffmpegPath,
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        inputPath,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '24',
        '-pix_fmt',
        'yuv420p',
        '-maxrate',
        '2400k',
        '-bufsize',
        '4800k',
        '-movflags',
        '+faststart',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        outputPath,
      ],
      {
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        signal: options.signal,
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024,
      },
    );

    const optimized = await readFile(outputPath);
    if (optimized.byteLength > 0 && optimized.byteLength < originalBytes * 0.9) {
      return {
        bytes: new Uint8Array(optimized.buffer, optimized.byteOffset, optimized.byteLength),
        mimeType: 'video/mp4',
        compressed: true,
        originalBytes,
      };
    }
    return { bytes: rawBytes, mimeType, compressed: false, originalBytes };
  } catch {
    return { bytes: rawBytes, mimeType, compressed: false, originalBytes };
  } finally {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
