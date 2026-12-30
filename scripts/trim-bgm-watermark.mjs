#!/usr/bin/env node
/**
 * Idempotent cleanup script: detects and trims HappyShrimp-2.0's trailing
 * ~2.25s spoken AIGC watermark ("当前音频由AI生成") from existing rows in
 * `poetry_film_bgm`, applying a smooth fade-out and updating duration/loudness.
 *
 * Usage:
 *   node scripts/trim-bgm-watermark.mjs           # dry-run=false, trims matching rows
 *   node scripts/trim-bgm-watermark.mjs --dry-run # inspect only
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');

const TRIM_SEC = 2.4;
const FADE_OUT_SEC = 0.9;
const DRY_RUN = process.argv.includes('--dry-run');

function readEnvVar(name) {
  if (process.env[name]?.trim()) return process.env[name].trim();
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const text = fs.readFileSync(envPath, 'utf8');
    const re = new RegExp(`^${name}=(.+)$`, 'm');
    const match = text.match(re);
    if (match?.[1]) return match[1].trim().replace(/^['"]|['"]$/g, '');
  }
  return '';
}

function resolveFfmpeg() {
  const binName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const cwd = process.cwd();
  const candidates = [
    readEnvVar('FFMPEG_PATH'),
    path.join(cwd, 'data', 'tools', 'ffmpeg-pkg', 'node_modules', 'ffmpeg-static', binName),
    path.join(cwd, 'node_modules', 'ffmpeg-static', binName),
    'ffmpeg',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (candidate !== 'ffmpeg' && !fs.existsSync(candidate)) continue;
    const probe = spawnSync(candidate, ['-version'], { encoding: 'utf8' });
    if (probe.status === 0) return candidate;
  }

  throw new Error(
    'FFmpeg not found! Checked FFMPEG_PATH, data/tools/ffmpeg-pkg/node_modules/ffmpeg-static, node_modules/ffmpeg-static, and PATH.',
  );
}

function resolveDatabaseUrl() {
  const url = readEnvVar('DATABASE_URL');
  if (url) return url;
  throw new Error('DATABASE_URL not found in environment or .env.local');
}

function probeDurationSec(ffmpeg, filePath) {
  const res = spawnSync(ffmpeg, ['-hide_banner', '-i', filePath], { encoding: 'utf8' });
  const dm = (res.stderr || '').match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
  if (!dm) return 0;
  return Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3]);
}

function probeVolume(ffmpeg, filePath, startSec, windowSec) {
  const args = ['-hide_banner'];
  if (typeof startSec === 'number') args.push('-ss', Math.max(0, startSec).toFixed(3));
  if (typeof windowSec === 'number') args.push('-t', windowSec.toFixed(3));
  args.push('-i', filePath, '-af', 'volumedetect', '-f', 'null', '-');
  const res = spawnSync(ffmpeg, args, { encoding: 'utf8' });
  const stderr = res.stderr || '';
  const meanMatch = stderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  const maxMatch = stderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  return {
    mean: meanMatch ? Number(meanMatch[1]) : Number.NaN,
    max: maxMatch ? Number(maxMatch[1]) : Number.NaN,
  };
}

function hasTrailingWatermark(ffmpeg, filePath, durationSec) {
  if (!Number.isFinite(durationSec) || durationSec < 8) return false;
  const pre = probeVolume(ffmpeg, filePath, durationSec - 2.85, 0.45);
  const wm1 = probeVolume(ffmpeg, filePath, durationSec - 2.25, 0.5);
  const wm2 = probeVolume(ffmpeg, filePath, durationSec - 1.75, 0.5);

  const exactVoiceFingerprint =
    Number.isFinite(wm1.mean) &&
    Number.isFinite(wm1.max) &&
    Number.isFinite(wm2.mean) &&
    Number.isFinite(wm2.max) &&
    Math.abs(wm1.mean - -17.9) <= 1.2 &&
    Math.abs(wm1.max - -2.3) <= 1.0 &&
    Math.abs(wm2.mean - -20.0) <= 1.5 &&
    Math.abs(wm2.max - -9.1) <= 1.2;

  const trailingSpeechSpike =
    Number.isFinite(pre.mean) &&
    Number.isFinite(wm1.mean) &&
    Number.isFinite(wm1.max) &&
    Number.isFinite(wm2.mean) &&
    wm1.mean - pre.mean >= 8 &&
    wm1.mean >= -24 &&
    wm1.mean <= -12 &&
    wm1.max >= -6 &&
    wm2.mean >= -26 &&
    wm2.mean <= -13;

  return exactVoiceFingerprint || trailingSpeechSpike;
}

async function main() {
  const ffmpeg = resolveFfmpeg();
  const dbUrl = resolveDatabaseUrl();
  const pool = new Pool({ connectionString: dbUrl });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shijing-bgm-clean-'));

  try {
    const { rows } = await pool.query(
      'SELECT poem_key, poem_title, duration_ms, mean_volume_db, audio_bytes FROM poetry_film_bgm ORDER BY updated_at DESC',
    );
    console.log(`Found ${rows.length} rows in poetry_film_bgm (dryRun=${DRY_RUN})`);

    let trimmedCount = 0;
    let skippedCount = 0;

    for (const row of rows) {
      const inPath = path.join(tmpDir, 'in.mp3');
      const outPath = path.join(tmpDir, 'out.mp3');
      fs.writeFileSync(inPath, row.audio_bytes);

      const durSec = probeDurationSec(ffmpeg, inPath);
      const detected = hasTrailingWatermark(ffmpeg, inPath, durSec);
      if (!detected) {
        skippedCount++;
        console.log(`  [SKIP] ${row.poem_title} (${durSec.toFixed(2)}s) — no trailing watermark detected`);
        continue;
      }

      const keepSec = durSec - TRIM_SEC;
      const fadeStart = Math.max(0, keepSec - FADE_OUT_SEC);
      if (DRY_RUN) {
        console.log(`  [DRY]  ${row.poem_title} ${durSec.toFixed(2)}s -> ${keepSec.toFixed(2)}s`);
        trimmedCount++;
        continue;
      }

      const attempts = [
        [
          '-hide_banner',
          '-y',
          '-i',
          inPath,
          '-t',
          keepSec.toFixed(3),
          '-af',
          `afade=t=out:st=${fadeStart.toFixed(3)}:d=${FADE_OUT_SEC.toFixed(3)}`,
          '-c:a',
          'libmp3lame',
          '-b:a',
          '192k',
          outPath,
        ],
        [
          '-hide_banner',
          '-y',
          '-i',
          inPath,
          '-t',
          keepSec.toFixed(3),
          '-af',
          `afade=t=out:st=${fadeStart.toFixed(3)}:d=${FADE_OUT_SEC.toFixed(3)}`,
          '-c:a',
          'mp3_mf',
          '-b:a',
          '192k',
          outPath,
        ],
        ['-hide_banner', '-y', '-i', inPath, '-t', keepSec.toFixed(3), '-c:a', 'copy', outPath],
      ];

      let res = null;
      let usedMode = '';
      for (const [idx, args] of attempts.entries()) {
        const r = spawnSync(ffmpeg, args, { encoding: 'utf8' });
        if (r.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size >= 4096) {
          res = r;
          usedMode = idx === 0 ? 'libmp3lame+fade' : idx === 1 ? 'mp3_mf+fade' : 'stream-copy';
          break;
        }
        res = r;
      }
      if (!usedMode) {
        throw new Error(`ffmpeg failed for ${row.poem_title}: ${res?.stderr || ''}`);
      }

      const newBytes = fs.readFileSync(outPath);
      const newDurSec = probeDurationSec(ffmpeg, outPath);
      const newVol = probeVolume(ffmpeg, outPath, 0, Math.min(35, newDurSec));
      const newDurMs = Math.round(newDurSec * 1000);
      const newMeanDb = Number.isFinite(newVol.mean) ? newVol.mean : Number(row.mean_volume_db ?? -16);

      await pool.query(
        'UPDATE poetry_film_bgm SET audio_bytes = $1, duration_ms = $2, mean_volume_db = $3, updated_at = $4 WHERE poem_key = $5',
        [newBytes, newDurMs, newMeanDb, Date.now(), row.poem_key],
      );

      trimmedCount++;
      console.log(
        `  [OK]   ${row.poem_title}: ${durSec.toFixed(2)}s (${Math.round(row.audio_bytes.length / 1024)}KB) -> ${newDurSec.toFixed(2)}s (${Math.round(newBytes.length / 1024)}KB), mean=${newMeanDb.toFixed(1)}dB`,
      );
    }

    console.log(`Done: trimmed=${trimmedCount}, skipped=${skippedCount}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
