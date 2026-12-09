import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
let cachedFfmpegPath: string | null | undefined;

/** Locate a usable FFmpeg for both local camera shots and film export. */
export async function resolveFfmpegPath(): Promise<string | null> {
  if (cachedFfmpegPath !== undefined) return cachedFfmpegPath;

  const binName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const roots = Array.from(new Set([process.cwd(), moduleRoot]));
  const candidates = [
    process.env.FFMPEG_PATH?.trim(),
    ...roots.flatMap((root) => [
      path.join(root, 'data', 'tools', 'ffmpeg-pkg', 'node_modules', 'ffmpeg-static', binName),
      path.join(root, 'node_modules', 'ffmpeg-static', binName),
    ]),
    'ffmpeg',
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    if (candidate !== 'ffmpeg' && !existsSync(candidate)) continue;
    try {
      await execFileAsync(candidate, ['-version'], { timeout: 5000, windowsHide: true });
      cachedFfmpegPath = candidate;
      return candidate;
    } catch {
      // Try the next installed binary.
    }
  }
  cachedFfmpegPath = null;
  return null;
}
