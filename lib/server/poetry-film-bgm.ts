import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Pool } from 'pg';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { resolveFfmpegPath } from '@/lib/server/ffmpeg';
import { resolveMediaSlot } from '@/lib/server/model-config/media';
import { recordObservabilitySpan } from '@/lib/server/observability';

async function getPoetryBgmPool(): Promise<Pool | null> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  const { pool } = await getServerPersistenceProvider(databaseUrl);
  return pool;
}

const execFileAsync = promisify(execFile);

const HAPPYSHRIMP_MODEL = 'happyshrimp-2.0';
const POLL_INTERVAL_MS = 3500;
const MAX_POLL_ATTEMPTS = 75;
/** HappyShrimp appends a ~2.25s spoken AIGC notice when watermark is enabled. */
const HAPPYSHRIMP_WATERMARK_TRIM_SEC = 2.4;
const HAPPYSHRIMP_WATERMARK_FADE_SEC = 0.9;

let schemaReadyPromise: Promise<void> | null = null;
const inFlightGenerations = new Map<string, Promise<PoetryFilmBgmRecord | null>>();

export interface PoetryFilmBgmRecord {
  readonly poemKey: string;
  readonly poemTitle: string;
  readonly stageId: string | null;
  readonly musicTitle: string;
  readonly prompt: string;
  readonly model: string;
  readonly mime: string;
  readonly durationMs: number;
  readonly meanVolumeDb: number;
  readonly audioBytes: Buffer;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface GeneratePoetryFilmBgmInput {
  readonly stageId?: string | null;
  readonly title: string;
  readonly subtitle?: string;
  readonly recitationDirection?: string;
  readonly verses?: readonly string[];
  readonly force?: boolean;
}

export function normalizePoemBgmKey(rawTitle: string | null | undefined): string {
  if (!rawTitle) return '';
  return rawTitle
    .replace(/[《》〈〉「」『』【】\[\]()（）]/g, '')
    .replace(/节选/g, '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
}

export async function ensurePoetryFilmBgmSchema(pool: Pool): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS poetry_film_bgm (
          poem_key TEXT PRIMARY KEY,
          poem_title TEXT NOT NULL,
          stage_id TEXT,
          music_title TEXT NOT NULL DEFAULT '',
          prompt TEXT NOT NULL DEFAULT '',
          model TEXT NOT NULL DEFAULT 'happyshrimp-2.0',
          mime TEXT NOT NULL DEFAULT 'audio/mpeg',
          duration_ms INTEGER NOT NULL DEFAULT 0,
          mean_volume_db REAL NOT NULL DEFAULT -16,
          audio_bytes BYTEA NOT NULL,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL
        )
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_poetry_film_bgm_stage
        ON poetry_film_bgm (stage_id)
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

function rowToRecord(row: Record<string, unknown>): PoetryFilmBgmRecord {
  const rawBytes = row.audio_bytes;
  const audioBytes = Buffer.isBuffer(rawBytes)
    ? rawBytes
    : rawBytes instanceof Uint8Array
      ? Buffer.from(rawBytes)
      : Buffer.alloc(0);
  return {
    poemKey: String(row.poem_key ?? ''),
    poemTitle: String(row.poem_title ?? ''),
    stageId: row.stage_id ? String(row.stage_id) : null,
    musicTitle: String(row.music_title ?? ''),
    prompt: String(row.prompt ?? ''),
    model: String(row.model ?? HAPPYSHRIMP_MODEL),
    mime: String(row.mime ?? 'audio/mpeg'),
    durationMs: Number(row.duration_ms ?? 0),
    meanVolumeDb: Number(row.mean_volume_db ?? -16),
    audioBytes,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export async function findPoetryFilmBgm(
  query: { readonly stageId?: string | null; readonly poemTitle?: string | null },
  poolArg?: Pool,
): Promise<PoetryFilmBgmRecord | null> {
  const pool = poolArg ?? (await getPoetryBgmPool());
  if (!pool) return null;
  await ensurePoetryFilmBgmSchema(pool);

  const stageId = query.stageId?.trim() || null;
  let poemTitle = query.poemTitle?.trim() || null;

  if (stageId) {
    const byStage = await pool.query(
      'SELECT * FROM poetry_film_bgm WHERE stage_id = $1 LIMIT 1',
      [stageId],
    );
    if (byStage.rows[0]) return rowToRecord(byStage.rows[0] as Record<string, unknown>);

    // Resolve poem title from publication or document_stages when not provided explicitly
    if (!poemTitle) {
      if (stageId.startsWith('plaza:')) {
        const pubId = stageId.slice('plaza:'.length);
        const pubRes = await pool
          .query('SELECT title, stage_id FROM shijing_publications WHERE id = $1 LIMIT 1', [pubId])
          .catch(() => ({ rows: [] }));
        const pubRow = pubRes.rows[0] as { title?: string; stage_id?: string } | undefined;
        if (pubRow?.stage_id) {
          const byOriginStage = await pool.query(
            'SELECT * FROM poetry_film_bgm WHERE stage_id = $1 LIMIT 1',
            [pubRow.stage_id],
          );
          if (byOriginStage.rows[0]) {
            return rowToRecord(byOriginStage.rows[0] as Record<string, unknown>);
          }
        }
        if (pubRow?.title) poemTitle = pubRow.title;
      } else {
        const stageRes = await pool
          .query('SELECT name FROM document_stages WHERE id = $1 LIMIT 1', [stageId])
          .catch(() => ({ rows: [] }));
        const stageName = (stageRes.rows[0] as { name?: string } | undefined)?.name;
        if (stageName) poemTitle = stageName;
      }
    }
  }

  const poemKey = normalizePoemBgmKey(poemTitle);
  if (!poemKey) return null;

  const byKey = await pool.query('SELECT * FROM poetry_film_bgm WHERE poem_key = $1 LIMIT 1', [
    poemKey,
  ]);
  return byKey.rows[0] ? rowToRecord(byKey.rows[0] as Record<string, unknown>) : null;
}

export async function probeAudioMetrics(
  bytes: Buffer,
  ext = 'mp3',
): Promise<{ durationMs: number; meanVolumeDb: number }> {
  const ffmpegPath = await resolveFfmpegPath();
  if (!ffmpegPath) return { durationMs: 30_000, meanVolumeDb: -16 };

  const workDir = await mkdtemp(path.join(os.tmpdir(), 'shijing-bgm-probe-'));
  try {
    const filePath = path.join(workDir, `track.${ext}`);
    await writeFile(filePath, bytes);
    const { stderr } = await execFileAsync(
      ffmpegPath,
      ['-hide_banner', '-t', '35', '-i', filePath, '-af', 'volumedetect', '-f', 'null', '-'],
      { timeout: 15_000, windowsHide: true },
    ).catch((err: { stderr?: string }) => ({ stderr: err?.stderr ?? '' }));

    let durationMs = 30_000;
    const dm = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
    if (dm) {
      const ms = Math.round((Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3])) * 1000);
      if (Number.isFinite(ms) && ms > 0) durationMs = ms;
    }

    let meanVolumeDb = -16;
    const vm = stderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
    if (vm) {
      const parsed = Number(vm[1]);
      if (Number.isFinite(parsed)) meanVolumeDb = parsed;
    }

    return { durationMs, meanVolumeDb };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function probeWindowVolume(
  ffmpegPath: string,
  filePath: string,
  startSec: number,
  windowSec: number,
): Promise<{ mean: number; max: number }> {
  const { stderr } = await execFileAsync(
    ffmpegPath,
    [
      '-hide_banner',
      '-ss',
      Math.max(0, startSec).toFixed(3),
      '-t',
      windowSec.toFixed(3),
      '-i',
      filePath,
      '-af',
      'volumedetect',
      '-f',
      'null',
      '-',
    ],
    { timeout: 10_000, windowsHide: true },
  ).catch((err: { stderr?: string }) => ({ stderr: err?.stderr ?? '' }));

  const meanMatch = stderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  const maxMatch = stderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
  return {
    mean: meanMatch ? Number(meanMatch[1]) : Number.NaN,
    max: maxMatch ? Number(maxMatch[1]) : Number.NaN,
  };
}

/**
 * Detect whether a HappyShrimp MP3 ends with the fixed ~2.25s spoken AIGC
 * watermark ("当前音频由AI生成"). Works even if DashScope silently ignores
 * `enable_aigc_watermark: false` on a workspace tier.
 */
export async function detectTrailingHappyShrimpWatermark(
  bytes: Buffer,
  ext = 'mp3',
): Promise<{ detected: boolean; durationSec: number }> {
  const ffmpegPath = await resolveFfmpegPath();
  if (!ffmpegPath) return { detected: false, durationSec: 0 };

  const workDir = await mkdtemp(path.join(os.tmpdir(), 'shijing-bgm-wm-'));
  try {
    const filePath = path.join(workDir, `track.${ext}`);
    await writeFile(filePath, bytes);
    const { stderr } = await execFileAsync(
      ffmpegPath,
      ['-hide_banner', '-i', filePath],
      { timeout: 10_000, windowsHide: true },
    ).catch((err: { stderr?: string }) => ({ stderr: err?.stderr ?? '' }));

    const dm = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
    if (!dm) return { detected: false, durationSec: 0 };
    const durationSec = Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3]);
    if (!Number.isFinite(durationSec) || durationSec < 8) {
      return { detected: false, durationSec: 0 };
    }

    const [pre, wm1, wm2] = await Promise.all([
      probeWindowVolume(ffmpegPath, filePath, durationSec - 2.85, 0.45),
      probeWindowVolume(ffmpegPath, filePath, durationSec - 2.25, 0.5),
      probeWindowVolume(ffmpegPath, filePath, durationSec - 1.75, 0.5),
    ]);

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

    return { detected: exactVoiceFingerprint || trailingSpeechSpike, durationSec };
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Trim the last `trimSeconds` of an MP3 and apply a smooth fade-out so the
 * trailing spoken watermark is completely removed with no abrupt cut.
 */
export async function trimTrailingAudioTail(
  bytes: Buffer,
  options?: {
    readonly durationSec?: number;
    readonly trimSeconds?: number;
    readonly fadeOutSeconds?: number;
    readonly ext?: string;
  },
): Promise<Buffer> {
  const ffmpegPath = await resolveFfmpegPath();
  if (!ffmpegPath) return bytes;

  const trimSeconds = options?.trimSeconds ?? HAPPYSHRIMP_WATERMARK_TRIM_SEC;
  const fadeOutSeconds = options?.fadeOutSeconds ?? HAPPYSHRIMP_WATERMARK_FADE_SEC;
  const ext = options?.ext ?? 'mp3';

  const workDir = await mkdtemp(path.join(os.tmpdir(), 'shijing-bgm-trim-'));
  try {
    const inPath = path.join(workDir, `in.${ext}`);
    const outPath = path.join(workDir, 'out.mp3');
    await writeFile(inPath, bytes);

    let durationSec = options?.durationSec ?? 0;
    if (!durationSec || !Number.isFinite(durationSec)) {
      const { stderr } = await execFileAsync(
        ffmpegPath,
        ['-hide_banner', '-i', inPath],
        { timeout: 10_000, windowsHide: true },
      ).catch((err: { stderr?: string }) => ({ stderr: err?.stderr ?? '' }));
      const dm = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
      if (dm) {
        durationSec = Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3]);
      }
    }

    const keepSec = durationSec - trimSeconds;
    if (!Number.isFinite(keepSec) || keepSec < 5) return bytes;
    const fadeStart = Math.max(0, keepSec - fadeOutSeconds);

    const attempts: string[][] = [
      [
        '-hide_banner',
        '-y',
        '-i',
        inPath,
        '-t',
        keepSec.toFixed(3),
        '-af',
        `afade=t=out:st=${fadeStart.toFixed(3)}:d=${fadeOutSeconds.toFixed(3)}`,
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
        `afade=t=out:st=${fadeStart.toFixed(3)}:d=${fadeOutSeconds.toFixed(3)}`,
        '-c:a',
        'mp3_mf',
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
        '-c:a',
        'copy',
        outPath,
      ],
    ];

    let encoded = false;
    for (const args of attempts) {
      try {
        await execFileAsync(ffmpegPath, args, { timeout: 30_000, windowsHide: true });
        encoded = true;
        break;
      } catch {
        // try next encoder / lossless stream copy fallback
      }
    }
    if (!encoded) return bytes;

    const trimmed = await readFile(outPath);
    return trimmed.byteLength >= 4096 ? trimmed : bytes;
  } catch {
    return bytes;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function savePoetryFilmBgm(
  input: {
    readonly poemKey: string;
    readonly poemTitle: string;
    readonly stageId?: string | null;
    readonly musicTitle?: string;
    readonly prompt?: string;
    readonly model?: string;
    readonly mime?: string;
    readonly durationMs?: number;
    readonly meanVolumeDb?: number;
    readonly audioBytes: Buffer;
  },
  poolArg?: Pool,
): Promise<PoetryFilmBgmRecord> {
  const pool = poolArg ?? (await getPoetryBgmPool());
  if (!pool) throw new Error('Database is not configured for poetry_film_bgm');
  await ensurePoetryFilmBgmSchema(pool);

  let durationMs = input.durationMs ?? 0;
  let meanVolumeDb = input.meanVolumeDb;
  if (!durationMs || meanVolumeDb === undefined) {
    const probed = await probeAudioMetrics(input.audioBytes, input.mime?.includes('wav') ? 'wav' : 'mp3');
    if (!durationMs) durationMs = probed.durationMs;
    if (meanVolumeDb === undefined) meanVolumeDb = probed.meanVolumeDb;
  }

  const now = Date.now();
  await pool.query(
    `INSERT INTO poetry_film_bgm (
      poem_key, poem_title, stage_id, music_title, prompt, model, mime,
      duration_ms, mean_volume_db, audio_bytes, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT (poem_key) DO UPDATE SET
      poem_title = EXCLUDED.poem_title,
      stage_id = COALESCE(EXCLUDED.stage_id, poetry_film_bgm.stage_id),
      music_title = EXCLUDED.music_title,
      prompt = EXCLUDED.prompt,
      model = EXCLUDED.model,
      mime = EXCLUDED.mime,
      duration_ms = EXCLUDED.duration_ms,
      mean_volume_db = EXCLUDED.mean_volume_db,
      audio_bytes = EXCLUDED.audio_bytes,
      updated_at = EXCLUDED.updated_at`,
    [
      input.poemKey,
      input.poemTitle,
      input.stageId ?? null,
      input.musicTitle ?? '',
      input.prompt ?? '',
      input.model ?? HAPPYSHRIMP_MODEL,
      input.mime ?? 'audio/mpeg',
      Math.round(durationMs),
      meanVolumeDb,
      input.audioBytes,
      now,
      now,
    ],
  );

  return {
    poemKey: input.poemKey,
    poemTitle: input.poemTitle,
    stageId: input.stageId ?? null,
    musicTitle: input.musicTitle ?? '',
    prompt: input.prompt ?? '',
    model: input.model ?? HAPPYSHRIMP_MODEL,
    mime: input.mime ?? 'audio/mpeg',
    durationMs: Math.round(durationMs),
    meanVolumeDb,
    audioBytes: input.audioBytes,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildHappyShrimpPoetryPrompt(input: {
  readonly title: string;
  readonly subtitle?: string;
  readonly recitationDirection?: string;
  readonly verses?: readonly string[];
}): string {
  const cleanTitle = input.title.replace(/[《》]/g, '').trim() || '古诗';
  const moodSource = [
    cleanTitle,
    input.recitationDirection ?? '',
    ...(input.verses ?? []),
  ].join(' ');

  let instrumentation: string;
  if (/苍凉|孤寂|寒江|独钓|寒雪|沉郁|悲秋|愁眠|夜泊|登高|霜天/.test(moodSource)) {
    instrumentation =
      '主奏乐器为沉稳古琴与低回洞箫，辅以极轻柔的深沉低音弦乐铺底，62 BPM 极慢板，氛围苍茫静谧、克制深远';
  } else if (/轻快|明快|欣喜|顺流|飞驰|轻舟|黄鹂|春色|畅快|豪迈|昂扬/.test(moodSource)) {
    instrumentation =
      '主奏乐器为清亮竹笛与明快古筝，辅以轻盈琵琶点缀与暖色弦乐，78 BPM 舒展轻快，氛围明朗开阔、生机盎然';
  } else if (/峭拔|飞光|急促|长歌|壮阔|千里|黄河|瀑布/.test(moodSource)) {
    instrumentation =
      '主奏乐器为清越古筝与辽阔竹箫，辅以舒展大气的中国风交响弦乐，72 BPM 沉稳开阔、有山水气象但克制不喧闹';
  } else {
    instrumentation =
      '主奏乐器为温润古筝与低回洞箫，辅以极轻柔的暖弦乐与微弱钢琴点缀，68 BPM 慢板，氛围温润清雅、含蓄深情';
  }

  const authorNote = input.subtitle?.trim() ? `（${input.subtitle.trim()}）` : '';
  const directionNote = input.recitationDirection?.trim()
    ? `情感基调参考：${input.recitationDirection.trim().slice(0, 70)}。`
    : '';

  return (
    `一首约35秒的中国古典国风电影配乐纯音乐，为古诗《${cleanTitle}》${authorNote}量身创作。` +
    '绝对纯器乐，禁止出现任何人声、歌词、哼唱或对白。' +
    `${instrumentation}。${directionNote}` +
    '留白自然舒展，音色干净通透，无重鼓点，适合作为古诗朗诵背景铺底。'
  );
}

async function resolveDashScopeMusicCredentials(): Promise<{
  apiKey: string;
  workspaceId: string;
} | null> {
  const workspaceId =
    process.env.DASHSCOPE_MUSIC_WORKSPACE_ID?.trim() ||
    process.env.DASHSCOPE_WORKSPACE_ID?.trim() ||
    '';
  if (!workspaceId) return null;

  let apiKey =
    process.env.DASHSCOPE_MUSIC_API_KEY?.trim() ||
    process.env.VIDEO_WAN_API_KEY?.trim() ||
    process.env.DASHSCOPE_API_KEY?.trim() ||
    process.env.QWEN_TTS_API_KEY?.trim() ||
    '';

  if (!apiKey) {
    try {
      const videoConn = await resolveMediaSlot('video', { workspaceId: null });
      if (videoConn.providerId === 'wan' && videoConn.apiKey) {
        apiKey = videoConn.apiKey;
      }
    } catch {
      // ignore slot lookup failure
    }
  }
  if (!apiKey) {
    try {
      const ttsConn = await resolveMediaSlot('tts', { workspaceId: null });
      if (ttsConn.providerId === 'qwen-tts' && ttsConn.apiKey) {
        apiKey = ttsConn.apiKey;
      }
    } catch {
      // ignore slot lookup failure
    }
  }

  if (!apiKey) return null;
  return { apiKey, workspaceId };
}

export function isHappyShrimpConfigured(): boolean {
  return Boolean(
    (process.env.DASHSCOPE_MUSIC_WORKSPACE_ID?.trim() ||
      process.env.DASHSCOPE_WORKSPACE_ID?.trim()) &&
      (process.env.DASHSCOPE_MUSIC_API_KEY?.trim() ||
        process.env.VIDEO_WAN_API_KEY?.trim() ||
        process.env.DASHSCOPE_API_KEY?.trim() ||
        process.env.QWEN_TTS_API_KEY?.trim()),
  );
}

async function runHappyShrimpSynthesis(
  input: GeneratePoetryFilmBgmInput,
  poemKey: string,
  pool: Pool,
): Promise<PoetryFilmBgmRecord | null> {
  const creds = await resolveDashScopeMusicCredentials();
  if (!creds) return null;

  const prompt = buildHappyShrimpPoetryPrompt(input);
  const host = `https://${creds.workspaceId}.cn-beijing.maas.aliyuncs.com`;
  const submitUrl = `${host}/api/v1/services/aigc/music-generation/music-synthesis`;
  const startedAt = Date.now();

  try {
    const submitRequest = (disableWatermark: boolean) =>
      fetch(submitUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.apiKey}`,
          'Content-Type': 'application/json',
          'X-DashScope-Async': 'enable',
        },
        body: JSON.stringify({
          model: HAPPYSHRIMP_MODEL,
          input: { prompt },
          parameters: disableWatermark
            ? { output_format: 'mp3', enable_aigc_watermark: false }
            : { output_format: 'mp3' },
        }),
        signal: AbortSignal.timeout(30_000),
      });

    let fallbackWithoutWatermarkParam = false;
    let submitRes = await submitRequest(true);
    if (!submitRes.ok && submitRes.status === 400) {
      const errText = await submitRes.text().catch(() => submitRes.statusText);
      if (/watermark|enable_aigc_watermark|InvalidParameter|parameter/i.test(errText)) {
        fallbackWithoutWatermarkParam = true;
        submitRes = await submitRequest(false);
      } else {
        throw new Error(`HappyShrimp submit HTTP ${submitRes.status}: ${errText.slice(0, 220)}`);
      }
    }

    if (!submitRes.ok) {
      const errText = await submitRes.text().catch(() => submitRes.statusText);
      throw new Error(`HappyShrimp submit HTTP ${submitRes.status}: ${errText.slice(0, 220)}`);
    }

    const submitJson = (await submitRes.json()) as {
      output?: { task_id?: string };
    };
    const taskId = submitJson.output?.task_id;
    if (!taskId) {
      throw new Error('HappyShrimp submit returned no task_id');
    }

    let audioUrl: string | null = null;
    let musicTitle = '';
    const pollUrl = `${host}/api/v1/tasks/${encodeURIComponent(taskId)}`;

    for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      const pollRes = await fetch(pollUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${creds.apiKey}` },
        signal: AbortSignal.timeout(20_000),
      });
      if (!pollRes.ok) continue;
      const pollJson = (await pollRes.json()) as {
        output?: {
          task_status?: string;
          audio_url?: string;
          audio?: { url?: string };
          title?: string;
          message?: string;
        };
      };
      const out = pollJson.output;
      if (!out) continue;
      if (out.task_status === 'SUCCEEDED') {
        audioUrl = out.audio_url ?? out.audio?.url ?? null;
        musicTitle = typeof out.title === 'string' ? out.title.trim() : '';
        break;
      }
      if (out.task_status === 'FAILED' || out.task_status === 'CANCELED') {
        throw new Error(`HappyShrimp task ${out.task_status}: ${out.message ?? 'unknown error'}`);
      }
    }

    if (!audioUrl) {
      throw new Error('HappyShrimp task timed out without returning audio_url');
    }

    const dlRes = await fetch(audioUrl, { signal: AbortSignal.timeout(60_000) });
    if (!dlRes.ok) {
      throw new Error(`HappyShrimp audio download failed: HTTP ${dlRes.status}`);
    }
    const rawAudioBytes = Buffer.from(await dlRes.arrayBuffer());
    if (rawAudioBytes.byteLength < 4096) {
      throw new Error('HappyShrimp returned unexpectedly small audio payload');
    }

    // Double-shield against trailing spoken AIGC watermark ("当前音频由AI生成"):
    // even when `enable_aigc_watermark: false` is accepted, verify the tail
    // signature and trim cleanly if DashScope still appended the voice notice.
    let audioBytes: Buffer = rawAudioBytes;
    const wmProbe = await detectTrailingHappyShrimpWatermark(rawAudioBytes, 'mp3');
    if (wmProbe.detected || fallbackWithoutWatermarkParam) {
      audioBytes = await trimTrailingAudioTail(rawAudioBytes, {
        durationSec: wmProbe.durationSec || undefined,
      });
    }

    const saved = await savePoetryFilmBgm(
      {
        poemKey,
        poemTitle: input.title.trim(),
        stageId: input.stageId ?? null,
        musicTitle: musicTitle || `${input.title.replace(/[《》]/g, '').trim()} · 定制配乐`,
        prompt,
        model: HAPPYSHRIMP_MODEL,
        mime: 'audio/mpeg',
        audioBytes,
      },
      pool,
    );

    void recordObservabilitySpan({
      kind: 'tts',
      source: 'poetry-film-bgm',
      name: `music:${HAPPYSHRIMP_MODEL}`,
      provider: 'dashscope-music',
      model: HAPPYSHRIMP_MODEL,
      status: 'ok',
      latencyMs: Date.now() - startedAt,
      quantity: Math.round(saved.durationMs / 1000),
      unit: 'second',
      decisionSummary: `为《${input.title.replace(/[《》]/g, '').trim()}》生成专属纯乐「${saved.musicTitle}」`,
    }).catch(() => {});

    return saved;
  } catch (error) {
    void recordObservabilitySpan({
      kind: 'tts',
      source: 'poetry-film-bgm',
      name: `music:${HAPPYSHRIMP_MODEL}`,
      provider: 'dashscope-music',
      model: HAPPYSHRIMP_MODEL,
      status: 'error',
      latencyMs: Date.now() - startedAt,
      errorCode: error instanceof Error ? error.name : 'MusicError',
      errorMessage: error instanceof Error ? error.message : String(error),
    }).catch(() => {});
    throw error;
  }
}

export async function generateAndStorePoetryFilmBgm(
  input: GeneratePoetryFilmBgmInput,
  poolArg?: Pool,
): Promise<PoetryFilmBgmRecord | null> {
  const poemKey = normalizePoemBgmKey(input.title);
  if (!poemKey) return null;

  const pool = poolArg ?? (await getPoetryBgmPool());
  if (!pool) return null;
  if (!input.force) {
    const existing = await findPoetryFilmBgm(
      { stageId: input.stageId, poemTitle: input.title },
      pool,
    );
    if (existing) return existing;
  }

  const inflight = inFlightGenerations.get(poemKey);
  if (inflight) return inflight;

  const promise = runHappyShrimpSynthesis(input, poemKey, pool).finally(() => {
    inFlightGenerations.delete(poemKey);
  });
  inFlightGenerations.set(poemKey, promise);
  return promise;
}
