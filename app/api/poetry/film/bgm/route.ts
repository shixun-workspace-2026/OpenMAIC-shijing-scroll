import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError } from '@/lib/server/api-response';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import {
  findPoetryFilmBgm,
  generateAndStorePoetryFilmBgm,
  isHappyShrimpConfigured,
} from '@/lib/server/poetry-film-bgm';
import { getSessionUserFromHeaders } from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';
export const maxDuration = 180;

const generateSchema = z.object({
  stageId: z.string().trim().max(120).optional(),
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(80).optional(),
  recitationDirection: z.string().trim().max(400).optional(),
  verses: z.array(z.string().trim().max(120)).max(24).optional(),
});

export async function GET(request: NextRequest) {
  const stageId = request.nextUrl.searchParams.get('stageId')?.trim() || null;
  const title = request.nextUrl.searchParams.get('title')?.trim() || null;
  if (!stageId && !title) {
    return apiError('INVALID_REQUEST', 400, '缺少 stageId 或 title 参数。');
  }

  try {
    const record = await findPoetryFilmBgm({ stageId, poemTitle: title });
    if (!record || record.audioBytes.byteLength === 0) {
      return NextResponse.json(
        { available: false, configurable: isHappyShrimpConfigured() },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    return new NextResponse(new Uint8Array(record.audioBytes), {
      status: 200,
      headers: {
        'Content-Type': record.mime || 'audio/mpeg',
        'Content-Length': String(record.audioBytes.byteLength),
        'Cache-Control': 'public, max-age=86400',
        ETag: `"bgm-${record.updatedAt}"`,
        'X-Poetry-Bgm-Title': encodeURIComponent(record.musicTitle),
        'X-Poetry-Bgm-Duration-Ms': String(record.durationMs),
        'X-Poetry-Bgm-Mean-Db': String(record.meanVolumeDb),
        'X-Poetry-Bgm-Model': record.model,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '读取专属配乐失败。';
    return apiError('INTERNAL_ERROR', 500, msg);
  }
}

export async function POST(request: NextRequest) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;

  const rawBody = await request.json().catch(() => null);
  const parsed = generateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError('INVALID_REQUEST', 400, '配乐生成参数无效。');
  }

  const { stageId, title, subtitle, recitationDirection, verses } = parsed.data;

  try {
    // Return cached track immediately without auth or rate limit cost if already generated
    const existing = await findPoetryFilmBgm({ stageId, poemTitle: title });
    if (existing) {
      const qs = new URLSearchParams();
      if (stageId) qs.set('stageId', stageId);
      qs.set('title', title);
      qs.set('v', '2');
      return NextResponse.json({
        available: true,
        cached: true,
        musicTitle: existing.musicTitle,
        durationMs: existing.durationMs,
        meanVolumeDb: existing.meanVolumeDb,
        url: `/api/poetry/film/bgm?${qs.toString()}`,
      });
    }

    if (process.env.OWNER_SINGLE_USER !== 'true' && process.env.DATABASE_URL?.trim()) {
      const user = await getSessionUserFromHeaders(request.headers);
      if (!user) {
        return apiError('UNAUTHENTICATED', 401, '请先登录后再生成古诗专属配乐。');
      }
    }

    const limited = consumeApiRateLimit(request, {
      bucket: 'poetry-film-bgm',
      max: 6,
      windowMs: 300_000,
      message: '专属配乐生成过于频繁，请稍后再试。',
    });
    if (limited) return limited;

    if (!isHappyShrimpConfigured()) {
      return NextResponse.json({ available: false, reason: 'not-configured' }, { status: 200 });
    }

    const generated = await generateAndStorePoetryFilmBgm({
      stageId,
      title,
      subtitle,
      recitationDirection,
      verses,
    });

    if (!generated) {
      return NextResponse.json({ available: false }, { status: 200 });
    }

    const qs = new URLSearchParams();
    if (stageId) qs.set('stageId', stageId);
    qs.set('title', title);
    qs.set('v', '2');

    return NextResponse.json({
      available: true,
      cached: false,
      musicTitle: generated.musicTitle,
      durationMs: generated.durationMs,
      meanVolumeDb: generated.meanVolumeDb,
      url: `/api/poetry/film/bgm?${qs.toString()}`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '生成专属配乐失败。';
    return apiError('INTERNAL_ERROR', 502, msg);
  }
}
