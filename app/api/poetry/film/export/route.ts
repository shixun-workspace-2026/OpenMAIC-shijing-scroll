import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sanitizeFilmFilename } from '@/lib/poetry/film';
import { findPoetryFilmBgm } from '@/lib/server/poetry-film-bgm';
import { renderPoetryFilmMp4, resolveFfmpegPath } from '@/lib/server/poetry-film-render';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { getSessionUserFromHeaders } from '@/lib/server/shijing-auth';
import { apiError } from '@/lib/server/api-response';

export const runtime = 'nodejs';
export const maxDuration = 180;

const MAX_SHOTS = 24;
const MAX_CLIP_BYTES = 45 * 1024 * 1024;
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_BYTES = 160 * 1024 * 1024;

const manifestSchema = z.object({
  stageId: z.string().trim().max(120).optional(),
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(80).optional().default(''),
  burnSubtitles: z.boolean().optional().default(true),
  includeAudio: z.boolean().optional().default(true),
  includeBgm: z.boolean().optional().default(true),
  hasTitleAudio: z.boolean().optional().default(false),
  shots: z
    .array(
      z.object({
        verseText: z.string().trim().max(240).optional().default(''),
        caption: z.string().trim().max(120).optional().default(''),
        mediaKind: z.enum(['video', 'image']).optional().default('video'),
        durationHintMs: z.number().int().positive().max(30_000).optional(),
        audioCount: z.number().int().min(0).max(8).optional().default(0),
      }),
    )
    .min(1)
    .max(MAX_SHOTS),
});

function extFromFile(file: File, fallback: string): string {
  const fromName = file.name.split('.').pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
  const fromMime = file.type.split('/').pop()?.toLowerCase();
  if (fromMime === 'mpeg') return 'mp3';
  if (fromMime === 'quicktime') return 'mov';
  if (fromMime && /^[a-z0-9]{2,5}$/.test(fromMime)) return fromMime;
  return fallback;
}

export async function GET() {
  const ffmpegPath = await resolveFfmpegPath();
  return NextResponse.json({
    available: ffmpegPath !== null,
  });
}

export async function POST(request: Request) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  if (process.env.OWNER_SINGLE_USER !== 'true' && process.env.DATABASE_URL?.trim()) {
    const user = await getSessionUserFromHeaders(request.headers);
    if (!user) {
      return apiError('UNAUTHENTICATED', 401, '请先登录后再合成导出古诗成片。');
    }
  }
  const limited = consumeApiRateLimit(request, {
    bucket: 'poetry-film-export',
    max: 4,
    windowMs: 300_000,
    message: '成片合成任务过于频繁，请稍后再试。',
  });
  if (limited) return limited;

  const ffmpegPath = await resolveFfmpegPath();
  if (!ffmpegPath) {
    return apiError(
      'INTERNAL_ERROR',
      503,
      '成片合成服务暂未就绪，请先预览镜次或稍后重试。',
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError('INVALID_REQUEST', 400, '无法解析成片合成请求，请重试。');
  }

  const rawManifest = formData.get('manifest');
  if (typeof rawManifest !== 'string') {
    return apiError('INVALID_REQUEST', 400, '缺少成片清单参数。');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawManifest);
  } catch {
    return apiError('INVALID_REQUEST', 400, '成片清单格式无效。');
  }

  const parsed = manifestSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return apiError(
      'INVALID_REQUEST',
      400,
      `成片清单参数校验失败：${parsed.error.issues[0]?.message ?? '格式错误'}`,
    );
  }

  const manifest = parsed.data;
  let totalBytes = 0;
  let titleAudio: { bytes: Buffer; ext: string } | undefined;
  if (manifest.includeAudio && manifest.hasTitleAudio) {
    const titleAudioEntry = formData.get('title_audio');
    if (
      titleAudioEntry instanceof File &&
      titleAudioEntry.size > 0 &&
      titleAudioEntry.size <= MAX_AUDIO_BYTES
    ) {
      totalBytes += titleAudioEntry.size;
      if (totalBytes > MAX_TOTAL_BYTES) {
        return apiError('INVALID_REQUEST', 413, '成片素材总大小超出限制。');
      }
      titleAudio = {
        bytes: Buffer.from(await titleAudioEntry.arrayBuffer()),
        ext: extFromFile(titleAudioEntry, 'mp3'),
      };
    }
  }
  const shots = [];

  for (let i = 0; i < manifest.shots.length; i++) {
    const shotMeta = manifest.shots[i];
    const clipEntry = formData.get(`clip_${i}`);
    if (!(clipEntry instanceof File) || clipEntry.size === 0) {
      return apiError('INVALID_REQUEST', 400, `缺少第 ${i + 1} 镜视频素材。`);
    }
    if (clipEntry.size > MAX_CLIP_BYTES) {
      return apiError('INVALID_REQUEST', 413, `第 ${i + 1} 镜视频超出大小限制。`);
    }
    totalBytes += clipEntry.size;
    if (totalBytes > MAX_TOTAL_BYTES) {
      return apiError('INVALID_REQUEST', 413, '成片素材总大小超出限制。');
    }

    const clipBytes = Buffer.from(await clipEntry.arrayBuffer());
    const audioFiles: Array<{ bytes: Buffer; ext: string }> = [];

    if (manifest.includeAudio) {
      for (let a = 0; a < shotMeta.audioCount; a++) {
        const audioEntry = formData.get(`audio_${i}_${a}`);
        if (!(audioEntry instanceof File) || audioEntry.size === 0) continue;
        if (audioEntry.size > MAX_AUDIO_BYTES) continue;
        totalBytes += audioEntry.size;
        if (totalBytes > MAX_TOTAL_BYTES) {
          return apiError('INVALID_REQUEST', 413, '成片素材总大小超出限制。');
        }
        audioFiles.push({
          bytes: Buffer.from(await audioEntry.arrayBuffer()),
          ext: extFromFile(audioEntry, 'mp3'),
        });
      }
    }

    shots.push({
      verseText: shotMeta.verseText,
      caption: shotMeta.caption,
      mediaKind: shotMeta.mediaKind,
      clipBytes,
      clipExt: extFromFile(clipEntry, shotMeta.mediaKind === 'image' ? 'jpg' : 'mp4'),
      audioFiles,
      durationHintMs: shotMeta.durationHintMs,
    });
  }

  try {
    let customBgm:
      | { readonly bytes: Buffer; readonly ext: string; readonly meanVolumeDb: number }
      | undefined;
    if (manifest.includeAudio && manifest.includeBgm) {
      const storedBgm = await findPoetryFilmBgm({
        stageId: manifest.stageId,
        poemTitle: manifest.title,
      }).catch(() => null);
      if (storedBgm && storedBgm.audioBytes.byteLength > 0) {
        customBgm = {
          bytes: storedBgm.audioBytes,
          ext: storedBgm.mime.includes('wav') ? 'wav' : 'mp3',
          meanVolumeDb: storedBgm.meanVolumeDb,
        };
      }
    }

    const result = await renderPoetryFilmMp4({
      title: manifest.title,
      subtitle: manifest.subtitle,
      burnSubtitles: manifest.burnSubtitles,
      includeAudio: manifest.includeAudio,
      includeBgm: manifest.includeAudio && manifest.includeBgm,
      ...(customBgm ? { customBgm } : {}),
      ...(titleAudio ? { titleAudio } : {}),
      shots,
    });

    const safeName = sanitizeFilmFilename(manifest.title);
    const filenameUtf8 = encodeURIComponent(`${safeName}-诗境成片.mp4`);

    return new NextResponse(new Uint8Array(result.mp4Bytes), {
      status: 200,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(result.mp4Bytes.byteLength),
        'Content-Disposition': `attachment; filename="poetry-film.mp4"; filename*=UTF-8''${filenameUtf8}`,
        'Cache-Control': 'no-store',
        'X-Poetry-Film-Duration-Ms': String(result.totalDurationMs),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '成片合成失败，请稍后重试。';
    return apiError('INTERNAL_ERROR', 500, `古诗成片合成失败：${message}`);
  }
}
