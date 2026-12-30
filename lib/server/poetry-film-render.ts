import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { resolveFfmpegPath } from '@/lib/server/ffmpeg';
export { resolveFfmpegPath } from '@/lib/server/ffmpeg';
import {
  computePoetryFilmTimeline,
  FILM_CROSSFADE_MS,
  FILM_DEFAULT_SHOT_MS,
  FILM_END_CARD_MS,
  FILM_MAX_SHOT_MS,
  FILM_MIN_SHOT_MS,
  FILM_TITLE_CARD_MS,
} from '@/lib/poetry/film';
import {
  computeRecitationLeadInMs,
  computeTitleCardDurationMs,
  TITLE_RECITATION_LEAD_IN_MS,
} from '@/lib/poetry/recitation-prosody';

const AUDIO_SAMPLE_RATE = 48000;

function resolveFilmBgmPath(): string | null {
  const candidate = path.join(process.cwd(), 'public', 'poetry', 'audio', 'shijing-bgm-instrumental.m4a');
  return existsSync(candidate) ? candidate : null;
}

const execFileAsync = promisify(execFile);

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 24;
const SERIF_FONT =
  '"Source Han Serif SC", "Noto Serif SC", "FangSong", "KaiTi", "STSong", "SimSun", serif';
const SUB_FONT = '"KaiTi", "Source Han Serif SC", "Noto Serif SC", "Microsoft YaHei", serif';

export interface RenderPoetryFilmShotInput {
  readonly verseText: string;
  readonly caption: string;
  readonly mediaKind?: 'video' | 'image';
  readonly clipBytes: Buffer;
  readonly clipExt: string;
  readonly audioFiles: readonly { readonly bytes: Buffer; readonly ext: string }[];
  readonly durationHintMs?: number;
}

export interface RenderPoetryFilmInput {
  readonly title: string;
  readonly subtitle: string;
  readonly burnSubtitles: boolean;
  readonly includeAudio: boolean;
  readonly includeBgm?: boolean;
  readonly customBgm?: {
    readonly bytes: Buffer;
    readonly ext: string;
    readonly meanVolumeDb?: number;
  };
  readonly titleAudio?: { readonly bytes: Buffer; readonly ext: string };
  readonly shots: readonly RenderPoetryFilmShotInput[];
}

export interface RenderPoetryFilmResult {
  readonly mp4Bytes: Buffer;
  readonly totalDurationMs: number;
  readonly shotDurationsMs: readonly number[];
}

async function probeMediaDurationMs(ffmpegPath: string, filePath: string): Promise<number | null> {
  try {
    await execFileAsync(ffmpegPath, ['-hide_banner', '-i', filePath], {
      timeout: 8000,
      windowsHide: true,
    });
    return null;
  } catch (err) {
    const stderr =
      typeof (err as { stderr?: unknown })?.stderr === 'string'
        ? (err as { stderr: string }).stderr
        : '';
    const match = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    const ms = Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
}

function wrapCjkText(
  ctx: SKRSContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const lines: string[] = [];

  for (const para of paragraphs) {
    let current = '';
    for (const ch of para) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current.length > 0) {
        lines.push(current.trim());
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current = next;
      }
    }
    if (current.trim() && lines.length < maxLines) {
      lines.push(current.trim());
    }
    if (lines.length >= maxLines) break;
  }
  return lines.slice(0, maxLines);
}

function drawVermilionSeal(
  ctx: SKRSContext2D,
  cx: number,
  cy: number,
  size: number,
  label: string,
) {
  ctx.save();
  const half = size / 2;
  ctx.fillStyle = '#974e40';
  ctx.beginPath();
  ctx.roundRect(cx - half, cy - half, size, size, 6);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 253, 248, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - half + 3, cy - half + 3, size - 6, size - 6);

  ctx.fillStyle = '#fffdf8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(size * 0.4)}px ${SERIF_FONT}`;
  if (label.length === 2) {
    ctx.fillText(label[0], cx, cy - size * 0.2);
    ctx.fillText(label[1], cx, cy + size * 0.22);
  } else {
    ctx.fillText(label, cx, cy + 1);
  }
  ctx.restore();
}

function drawPaperBackdrop(ctx: SKRSContext2D) {
  const grad = ctx.createRadialGradient(
    WIDTH * 0.5,
    HEIGHT * 0.45,
    80,
    WIDTH * 0.5,
    HEIGHT * 0.5,
    WIDTH * 0.72,
  );
  grad.addColorStop(0, '#faf8f3');
  grad.addColorStop(0.65, '#f4f0e6');
  grad.addColorStop(1, '#e7e1d4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Soft ink-mist wash along bottom corners
  const mist = ctx.createLinearGradient(0, HEIGHT * 0.65, 0, HEIGHT);
  mist.addColorStop(0, 'rgba(49, 82, 70, 0)');
  mist.addColorStop(1, 'rgba(49, 82, 70, 0.08)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, HEIGHT * 0.65, WIDTH, HEIGHT * 0.35);

  // Hairline scroll border
  ctx.strokeStyle = 'rgba(120, 128, 120, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(36, 36, WIDTH - 72, HEIGHT - 72);
  ctx.strokeStyle = 'rgba(120, 128, 120, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(46, 46, WIDTH - 92, HEIGHT - 92);
}

function renderTitleCardPng(title: string, subtitle: string): Buffer {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  drawPaperBackdrop(ctx);

  // Subtle top label
  ctx.fillStyle = '#69746e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 18px ${SUB_FONT}`;
  ctx.fillText('诗 境  ·  声 画 成 片', WIDTH / 2, HEIGHT * 0.31);

  // Main title
  ctx.fillStyle = '#24312b';
  ctx.font = `700 66px ${SERIF_FONT}`;
  const titleLines = wrapCjkText(ctx, title, WIDTH - 260, 2);
  const baseY = titleLines.length > 1 ? HEIGHT * 0.45 : HEIGHT * 0.48;
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, WIDTH / 2, baseY + idx * 82);
  });

  // Hairline divider
  const dividerY = baseY + titleLines.length * 64 + 14;
  ctx.strokeStyle = 'rgba(151, 78, 64, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(WIDTH / 2 - 58, dividerY);
  ctx.lineTo(WIDTH / 2 + 58, dividerY);
  ctx.stroke();

  // Subtitle (author / theme)
  if (subtitle.trim()) {
    ctx.fillStyle = '#53615b';
    ctx.font = `500 25px ${SUB_FONT}`;
    ctx.fillText(subtitle.trim(), WIDTH / 2, dividerY + 42);
  }

  // Vermilion seal
  drawVermilionSeal(ctx, WIDTH / 2, dividerY + 112, 46, '诗境');

  return canvas.toBuffer('image/png');
}

function renderEndCardPng(title: string, subtitle: string): Buffer {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  drawPaperBackdrop(ctx);

  drawVermilionSeal(ctx, WIDTH / 2, HEIGHT * 0.34, 48, '诗境');

  ctx.fillStyle = '#24312b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 42px ${SERIF_FONT}`;
  ctx.fillText(title, WIDTH / 2, HEIGHT * 0.5);

  ctx.fillStyle = '#69746e';
  ctx.font = `500 22px ${SUB_FONT}`;
  const footer = subtitle.trim() ? `${subtitle.trim()}  ·  全诗终` : '全 诗 终';
  ctx.fillText(footer, WIDTH / 2, HEIGHT * 0.61);

  return canvas.toBuffer('image/png');
}

function renderSubtitleOverlayPng(verseText: string): Buffer {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, WIDTH, HEIGHT);

  const hasVerse = verseText.trim().length > 0;
  if (!hasVerse) {
    return canvas.toBuffer('image/png');
  }

  // Soft ink-wash bottom gradient for clean contrast on bright or dark scenes
  const scrimTop = HEIGHT - 204;
  const scrim = ctx.createLinearGradient(0, scrimTop, 0, HEIGHT);
  scrim.addColorStop(0, 'rgba(18, 25, 22, 0)');
  scrim.addColorStop(0.45, 'rgba(18, 25, 22, 0.42)');
  scrim.addColorStop(1, 'rgba(18, 25, 22, 0.78)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, scrimTop, WIDTH, HEIGHT - scrimTop);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (hasVerse) {
    ctx.font = `600 38px ${SERIF_FONT}`;
    const verseLines = wrapCjkText(ctx, verseText, WIDTH - 200, 2);
    const startY = HEIGHT - 72 - (verseLines.length - 1) * 44;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#fffdf8';
    verseLines.forEach((line, idx) => {
      ctx.fillText(line, WIDTH / 2, startY + idx * 46);
    });
    ctx.restore();
  }

  return canvas.toBuffer('image/png');
}

function safeExt(ext: string, fallback: string): string {
  const clean = ext.toLowerCase().replace(/[^a-z0-9]/g, '');
  return clean || fallback;
}

/**
 * Assemble all poem shot videos, narration audio tracks, antique calligraphy
 * title/end cards, subtitle overlays, and cross-dissolve transitions into a
 * single H.264 + AAC `.mp4` film.
 */
export async function renderPoetryFilmMp4(
  input: RenderPoetryFilmInput,
): Promise<RenderPoetryFilmResult> {
  if (input.shots.length === 0) {
    throw new Error('At least one video shot is required to render a poetry film');
  }

  const ffmpegPath = await resolveFfmpegPath();
  if (!ffmpegPath) {
    throw new Error('FFmpeg binary is not available on this server');
  }

  const workDir = await mkdtemp(path.join(os.tmpdir(), 'shijing-film-'));
  try {
    // 1. Write title & end cards (+ optional title-card recitation audio)
    const titlePath = path.join(workDir, 'title.png');
    const endPath = path.join(workDir, 'end.png');
    await Promise.all([
      writeFile(titlePath, renderTitleCardPng(input.title, input.subtitle)),
      writeFile(endPath, renderEndCardPng(input.title, input.subtitle)),
    ]);

    let titleAudioPath: string | null = null;
    let titleAudioDurMs = 0;
    let titleCardMs = FILM_TITLE_CARD_MS;
    if (input.includeAudio && input.titleAudio && input.titleAudio.bytes.byteLength > 0) {
      const candidatePath = path.join(
        workDir,
        `title_audio.${safeExt(input.titleAudio.ext, 'mp3')}`,
      );
      await writeFile(candidatePath, input.titleAudio.bytes);
      const durMs = await probeMediaDurationMs(ffmpegPath, candidatePath);
      if (durMs && durMs > 0) {
        titleAudioPath = candidatePath;
        titleAudioDurMs = durMs;
        titleCardMs = computeTitleCardDurationMs(durMs, FILM_TITLE_CARD_MS);
      }
    }

    // 2. Write clips, audio files, and subtitle PNGs + probe actual durations
    const clipPaths: string[] = [];
    const subtitlePaths: Array<string | null> = [];
    const shotAudioPaths: string[][] = [];
    const shotAudioDurationsMs: number[] = [];
    const shotDurationsMs: number[] = [];

    for (let i = 0; i < input.shots.length; i++) {
      const shot = input.shots[i];
      const isImage = shot.mediaKind === 'image';
      const clipPath = path.join(workDir, `clip_${i}.${safeExt(shot.clipExt, isImage ? 'jpg' : 'mp4')}`);
      await writeFile(clipPath, shot.clipBytes);
      clipPaths.push(clipPath);

      const probedVideoMs = isImage
        ? (shot.durationHintMs ?? FILM_DEFAULT_SHOT_MS)
        : ((await probeMediaDurationMs(ffmpegPath, clipPath)) ??
          shot.durationHintMs ??
          FILM_DEFAULT_SHOT_MS);

      let totalAudioMs = 0;
      const audioPathsForShot: string[] = [];
      if (input.includeAudio && shot.audioFiles.length > 0) {
        for (let a = 0; a < shot.audioFiles.length; a++) {
          const audio = shot.audioFiles[a];
          const audioPath = path.join(workDir, `audio_${i}_${a}.${safeExt(audio.ext, 'mp3')}`);
          await writeFile(audioPath, audio.bytes);
          const durMs = await probeMediaDurationMs(ffmpegPath, audioPath);
          if (durMs && durMs > 0) {
            audioPathsForShot.push(audioPath);
            totalAudioMs += durMs;
          }
        }
      }
      shotAudioPaths.push(audioPathsForShot);
      shotAudioDurationsMs.push(totalAudioMs);

      // Fit shot duration cleanly to cover both the clip and its narration audio
      const targetMs = Math.max(probedVideoMs, totalAudioMs > 0 ? totalAudioMs + 450 : 0);
      const clampedMs = Math.min(FILM_MAX_SHOT_MS, Math.max(FILM_MIN_SHOT_MS, targetMs));
      shotDurationsMs.push(clampedMs);

      if (input.burnSubtitles && shot.verseText.trim()) {
        const subPath = path.join(workDir, `sub_${i}.png`);
        await writeFile(subPath, renderSubtitleOverlayPng(shot.verseText));
        subtitlePaths.push(subPath);
      } else {
        subtitlePaths.push(null);
      }
    }

    const timeline = computePoetryFilmTimeline(shotDurationsMs, {
      titleCardMs,
      endCardMs: FILM_END_CARD_MS,
      crossfadeMs: FILM_CROSSFADE_MS,
    });
    const totalSec = (timeline.totalDurationMs / 1000).toFixed(3);
    const fadeSec = (timeline.crossfadeMs / 1000).toFixed(3);

    // 3. Build FFmpeg inputs & filter_complex
    const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error'];
    const filterParts: string[] = [];
    let inputIndex = 0;

    // Input 0: Title card
    const titleDurSec = (titleCardMs / 1000).toFixed(3);
    args.push('-loop', '1', '-t', titleDurSec, '-framerate', String(FPS), '-i', titlePath);
    const titleInputIdx = inputIndex++;
    filterParts.push(
      `[${titleInputIdx}:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,fps=${FPS},setsar=1,format=yuv420p,fade=t=in:st=0:d=0.45[vseg0]`,
    );

    // Shot inputs (+ optional subtitle PNG overlays)
    const videoSegLabels: string[] = ['[vseg0]'];
    for (let i = 0; i < clipPaths.length; i++) {
      const segDurSec = (shotDurationsMs[i] / 1000).toFixed(3);
      if (input.shots[i]?.mediaKind === 'image') {
        args.push('-loop', '1', '-t', segDurSec, '-framerate', String(FPS), '-i', clipPaths[i]);
      } else {
        args.push('-stream_loop', '-1', '-t', segDurSec, '-i', clipPaths[i]);
      }
      const clipIdx = inputIndex++;

      const baseLabel = `vbase${i}`;
      filterParts.push(
        `[${clipIdx}:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},fps=${FPS},setsar=1,trim=duration=${segDurSec},setpts=PTS-STARTPTS[${baseLabel}]`,
      );

      const subPath = subtitlePaths[i];
      const outLabel = `vseg${i + 1}`;
      if (subPath) {
        args.push('-loop', '1', '-t', segDurSec, '-framerate', String(FPS), '-i', subPath);
        const subIdx = inputIndex++;
        const fadeOutStart = Math.max(0.4, shotDurationsMs[i] / 1000 - 0.55).toFixed(3);
        filterParts.push(
          `[${subIdx}:v]format=rgba,fade=t=in:st=0.2:d=0.35:alpha=1,fade=t=out:st=${fadeOutStart}:d=0.35:alpha=1[sub${i}]`,
        );
        filterParts.push(
          `[${baseLabel}][sub${i}]overlay=0:0:shortest=1:format=auto,format=yuv420p[${outLabel}]`,
        );
      } else {
        filterParts.push(`[${baseLabel}]format=yuv420p[${outLabel}]`);
      }
      videoSegLabels.push(`[${outLabel}]`);
    }

    // End card input
    const endDurSec = (FILM_END_CARD_MS / 1000).toFixed(3);
    args.push('-loop', '1', '-t', endDurSec, '-framerate', String(FPS), '-i', endPath);
    const endInputIdx = inputIndex++;
    const endLabel = `vseg${clipPaths.length + 1}`;
    const endFadeStart = Math.max(0.4, FILM_END_CARD_MS / 1000 - 0.5).toFixed(3);
    filterParts.push(
      `[${endInputIdx}:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,fps=${FPS},setsar=1,format=yuv420p,fade=t=out:st=${endFadeStart}:d=0.5[${endLabel}]`,
    );
    videoSegLabels.push(`[${endLabel}]`);

    // Chain xfade transitions across Title -> Shots -> End
    let currentVideoLabel = videoSegLabels[0];
    for (let s = 1; s < videoSegLabels.length; s++) {
      const nextLabel = s === videoSegLabels.length - 1 ? '[vout]' : `[vx${s}]`;
      const offsetSec = (timeline.segments[s].startMs / 1000).toFixed(3);
      if (timeline.crossfadeMs > 0) {
        filterParts.push(
          `${currentVideoLabel}${videoSegLabels[s]}xfade=transition=fade:duration=${fadeSec}:offset=${offsetSec}${nextLabel}`,
        );
      } else {
        filterParts.push(`${currentVideoLabel}${videoSegLabels[s]}concat=n=2:v=1:a=0${nextLabel}`);
      }
      currentVideoLabel = nextLabel;
    }

    // Audio base silent track (guarantees exact total duration & valid stereo AAC)
    args.push(
      '-f',
      'lavfi',
      '-t',
      totalSec,
      '-i',
      `anullsrc=channel_layout=stereo:sample_rate=${AUDIO_SAMPLE_RATE}`,
    );
    const silentAudioIdx = inputIndex++;
    const voiceMixLabels: string[] = [`[${silentAudioIdx}:a]`];

    // Optional title-card recitation audio (title & author announcement)
    if (titleAudioPath) {
      args.push('-i', titleAudioPath);
      const titleAudioIdx = inputIndex++;
      const maxTitleAudioSecNum = Math.max(0.5, (titleCardMs - TITLE_RECITATION_LEAD_IN_MS) / 1000);
      const effectiveTitleSec = Math.min(maxTitleAudioSecNum, Math.max(0.3, titleAudioDurMs / 1000));
      const titleFadeOutStart = Math.max(0.15, effectiveTitleSec - 0.14).toFixed(3);
      const titleAudioLabel = '[atitle]';
      filterParts.push(
        `[${titleAudioIdx}:a]aformat=sample_rates=${AUDIO_SAMPLE_RATE}:channel_layouts=stereo,atrim=0:${maxTitleAudioSecNum.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.08,afade=t=out:st=${titleFadeOutStart}:d=0.14,adelay=${TITLE_RECITATION_LEAD_IN_MS}|${TITLE_RECITATION_LEAD_IN_MS}${titleAudioLabel}`,
      );
      voiceMixLabels.push(titleAudioLabel);
    }

    // Add narration tracks aligned to each shot's centered recitation lead-in window
    for (let i = 0; i < shotAudioPaths.length; i++) {
      const files = shotAudioPaths[i];
      if (files.length === 0) continue;
      const segTiming = timeline.segments.find((seg) => seg.kind === 'shot' && seg.shotIndex === i);
      if (!segTiming) continue;

      const audioIndices: number[] = [];
      for (const filePath of files) {
        args.push('-i', filePath);
        audioIndices.push(inputIndex++);
      }

      const shotTotalAudioMs = shotAudioDurationsMs[i] ?? 0;
      const leadInMs = computeRecitationLeadInMs(segTiming.durationMs, shotTotalAudioMs);
      const maxAudioSecNum = Math.max(0.5, (segTiming.durationMs - leadInMs - 80) / 1000);
      const effectiveShotSec = Math.min(maxAudioSecNum, Math.max(0.3, shotTotalAudioMs / 1000));
      const fadeOutStart = Math.max(0.15, effectiveShotSec - 0.14).toFixed(3);
      const delayMs = Math.max(0, Math.round(segTiming.startMs + leadInMs));
      const shotAudioLabel = `[ashot${i}]`;

      if (audioIndices.length === 1) {
        filterParts.push(
          `[${audioIndices[0]}:a]aformat=sample_rates=${AUDIO_SAMPLE_RATE}:channel_layouts=stereo,atrim=0:${maxAudioSecNum.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.10,afade=t=out:st=${fadeOutStart}:d=0.14,adelay=${delayMs}|${delayMs}${shotAudioLabel}`,
        );
      } else {
        const normLabels = audioIndices.map((idx, k) => {
          const norm = `[anorm_${i}_${k}]`;
          filterParts.push(
            `[${idx}:a]aformat=sample_rates=${AUDIO_SAMPLE_RATE}:channel_layouts=stereo,asetpts=PTS-STARTPTS${norm}`,
          );
          return norm;
        });
        filterParts.push(
          `${normLabels.join('')}concat=n=${normLabels.length}:v=0:a=1,atrim=0:${maxAudioSecNum.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.10,afade=t=out:st=${fadeOutStart}:d=0.14,adelay=${delayMs}|${delayMs}${shotAudioLabel}`,
        );
      }
      voiceMixLabels.push(shotAudioLabel);
    }

    const hasVoiceTracks = voiceMixLabels.length > 1;
    const wantBgm = input.includeAudio && (input.includeBgm ?? true);
    let bgmPath: string | null = null;
    let bgmGainFilter = 'volume=0.22';
    if (wantBgm) {
      if (input.customBgm && input.customBgm.bytes.byteLength > 0) {
        const customBgmPath = path.join(workDir, `custom_bgm.${safeExt(input.customBgm.ext, 'mp3')}`);
        await writeFile(customBgmPath, input.customBgm.bytes);
        bgmPath = customBgmPath;
        const meanDb =
          typeof input.customBgm.meanVolumeDb === 'number' &&
          Number.isFinite(input.customBgm.meanVolumeDb)
            ? input.customBgm.meanVolumeDb
            : -16;
        const gainDb = Math.max(-26, Math.min(6, -28 - meanDb));
        bgmGainFilter = `volume=${gainDb.toFixed(1)}dB`;
      } else {
        bgmPath = resolveFilmBgmPath();
      }
    }

    if (bgmPath) {
      args.push('-stream_loop', '-1', '-t', totalSec, '-i', bgmPath);
      const bgmIdx = inputIndex++;
      const totalSecNum = timeline.totalDurationMs / 1000;
      const bgmFadeOutDur = Math.min(1.8, Math.max(0.4, totalSecNum * 0.12));
      const bgmFadeOutStart = Math.max(0, totalSecNum - bgmFadeOutDur).toFixed(3);
      filterParts.push(
        `[${bgmIdx}:a]aformat=sample_rates=${AUDIO_SAMPLE_RATE}:channel_layouts=stereo,atrim=0:${totalSec},asetpts=PTS-STARTPTS,${bgmGainFilter},highpass=f=80,equalizer=f=2200:t=q:w=1.2:g=-4,afade=t=in:st=0:d=0.90,afade=t=out:st=${bgmFadeOutStart}:d=${bgmFadeOutDur.toFixed(3)}[abgm_raw]`,
      );

      if (hasVoiceTracks) {
        filterParts.push(
          `${voiceMixLabels.join('')}amix=inputs=${voiceMixLabels.length}:duration=first:normalize=0,acompressor=threshold=-20dB:ratio=2.4:attack=15:release=180:makeup=1.15,atrim=0:${totalSec}[avoice_raw]`,
        );
        filterParts.push('[avoice_raw]asplit=2[avoice_mix][avoice_sc]');
        filterParts.push(
          '[abgm_raw][avoice_sc]sidechaincompress=threshold=0.025:ratio=3.5:attack=120:release=750:makeup=1[abgm_ducked]',
        );
        filterParts.push(
          `[abgm_ducked][avoice_mix]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95,atrim=0:${totalSec}[aout]`,
        );
      } else {
        filterParts.push(`[abgm_raw]alimiter=limit=0.95,atrim=0:${totalSec}[aout]`);
      }
    } else if (!hasVoiceTracks) {
      filterParts.push(`${voiceMixLabels[0]}atrim=0:${totalSec}[aout]`);
    } else {
      filterParts.push(
        `${voiceMixLabels.join('')}amix=inputs=${voiceMixLabels.length}:duration=first:normalize=0,acompressor=threshold=-20dB:ratio=2.4:attack=15:release=180:makeup=1.15,alimiter=limit=0.95,atrim=0:${totalSec}[aout]`,
      );
    }

    const outputPath = path.join(workDir, 'poetry-film.mp4');
    args.push(
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      currentVideoLabel,
      '-map',
      '[aout]',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-ar',
      String(AUDIO_SAMPLE_RATE),
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      '-shortest',
      outputPath,
    );

    await execFileAsync(ffmpegPath, args, {
      timeout: 180_000,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    });

    const mp4Bytes = await readFile(outputPath);
    return {
      mp4Bytes,
      totalDurationMs: timeline.totalDurationMs,
      shotDurationsMs,
    };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
