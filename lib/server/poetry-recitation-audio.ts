import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';

/**
 * Server-side PostgreSQL cache for poetry recitation TTS audio (`poetry-recite:*`).
 *
 * Ensures that once any verse or title card is synthesized for a given
 * (provider, model, voice, speed, instructions, text), every subsequent device,
 * browser, or visitor serves the exact audio bytes directly from PostgreSQL with
 * zero external TTS API calls and zero extra cost.
 */

export interface RecitationAudioCacheLookup {
  readonly audioId?: string;
  readonly providerId: string;
  readonly modelId?: string;
  readonly voice?: string;
  readonly speed?: number;
  readonly instructions?: string;
  readonly text: string;
}

export interface CachedRecitationAudio {
  readonly cacheKey: string;
  readonly format: string;
  readonly audioBytes: Buffer;
}

let schemaReadyPromise: Promise<void> | null = null;

async function getRecitationAudioPool(): Promise<Pool | null> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  const { pool } = await getServerPersistenceProvider(databaseUrl);
  return pool;
}

export function isCacheableRecitationAudioId(audioId: string | undefined): boolean {
  return typeof audioId === 'string' && audioId.startsWith('poetry-recite:');
}

export function computeRecitationAudioCacheKey(input: RecitationAudioCacheLookup): string {
  const normalizedSpeed =
    typeof input.speed === 'number' && Number.isFinite(input.speed)
      ? input.speed.toFixed(3)
      : '1.000';
  const canonical = JSON.stringify([
    'v1',
    (input.providerId || '').trim().toLowerCase(),
    (input.modelId || '').trim().toLowerCase(),
    (input.voice || '').trim().toLowerCase(),
    normalizedSpeed,
    (input.instructions || '').trim(),
    (input.text || '').trim(),
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

export async function ensureRecitationAudioSchema(pool: Pool): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS poetry_recitation_audio (
          cache_key TEXT PRIMARY KEY,
          audio_id TEXT NOT NULL DEFAULT '',
          provider_id TEXT NOT NULL DEFAULT '',
          model_id TEXT NOT NULL DEFAULT '',
          voice TEXT NOT NULL DEFAULT '',
          speed REAL NOT NULL DEFAULT 1,
          text TEXT NOT NULL DEFAULT '',
          format TEXT NOT NULL DEFAULT 'mp3',
          audio_bytes BYTEA NOT NULL,
          created_at BIGINT NOT NULL,
          updated_at BIGINT NOT NULL
        )
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_poetry_recitation_audio_lookup
        ON poetry_recitation_audio (provider_id, model_id, voice, text)
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export async function findCachedRecitationAudio(
  input: RecitationAudioCacheLookup,
): Promise<CachedRecitationAudio | null> {
  try {
    const pool = await getRecitationAudioPool();
    if (!pool) return null;
    await ensureRecitationAudioSchema(pool);
    const cacheKey = computeRecitationAudioCacheKey(input);
    const res = await pool.query<{ format: string; audio_bytes: Buffer }>(
      'SELECT format, audio_bytes FROM poetry_recitation_audio WHERE cache_key = $1',
      [cacheKey],
    );
    let row = res.rows[0];
    if (!row?.audio_bytes || row.audio_bytes.byteLength === 0) {
      const normalizedSpeed =
        typeof input.speed === 'number' && Number.isFinite(input.speed) ? input.speed : 1;
      const fallback = await pool.query<{
        cache_key: string;
        format: string;
        audio_bytes: Buffer;
      }>(
        `SELECT cache_key, format, audio_bytes
         FROM poetry_recitation_audio
         WHERE provider_id = $1 AND model_id = $2 AND voice = $3 AND text = $4
           AND ABS(speed - $5) <= 0.04
         ORDER BY ABS(speed - $5) ASC, updated_at DESC
         LIMIT 1`,
        [
          (input.providerId || '').trim(),
          (input.modelId || '').trim(),
          (input.voice || '').trim(),
          (input.text || '').trim(),
          normalizedSpeed,
        ],
      );
      row = fallback.rows[0];
    }
    if (!row?.audio_bytes || row.audio_bytes.byteLength === 0) return null;
    return {
      cacheKey,
      format: row.format || 'mp3',
      audioBytes: Buffer.isBuffer(row.audio_bytes) ? row.audio_bytes : Buffer.from(row.audio_bytes),
    };
  } catch {
    return null;
  }
}

export async function saveCachedRecitationAudio(
  input: RecitationAudioCacheLookup,
  audioBytes: Uint8Array,
  format: string,
): Promise<void> {
  if (!audioBytes || audioBytes.byteLength === 0) return;
  try {
    const pool = await getRecitationAudioPool();
    if (!pool) return;
    await ensureRecitationAudioSchema(pool);
    const cacheKey = computeRecitationAudioCacheKey(input);
    const now = Date.now();
    await pool.query(
      `INSERT INTO poetry_recitation_audio (
         cache_key, audio_id, provider_id, model_id, voice, speed, text, format, audio_bytes, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (cache_key) DO UPDATE SET
         audio_id = EXCLUDED.audio_id,
         format = EXCLUDED.format,
         audio_bytes = EXCLUDED.audio_bytes,
         updated_at = EXCLUDED.updated_at`,
      [
        cacheKey,
        (input.audioId || '').slice(0, 200),
        (input.providerId || '').slice(0, 80),
        (input.modelId || '').slice(0, 120),
        (input.voice || '').slice(0, 120),
        typeof input.speed === 'number' && Number.isFinite(input.speed) ? input.speed : 1,
        (input.text || '').slice(0, 1000),
        (format || 'mp3').slice(0, 24),
        Buffer.from(audioBytes),
        now,
        now,
      ],
    );
  } catch {
    // Non-fatal: cache write failure must never fail TTS playback
  }
}
