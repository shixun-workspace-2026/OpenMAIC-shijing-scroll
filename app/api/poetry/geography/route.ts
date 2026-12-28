import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError } from '@/lib/server/api-response';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import {
  analyzePoetryGeography,
  findHomonymousPoemsByTitle,
  findRelatedPoemsByPlace,
} from '@/lib/server/poetry-geography';

export const runtime = 'nodejs';

const postSchema = z.object({
  poemId: z
    .string()
    .regex(/^cp-[a-f0-9]{24}$/)
    .optional(),
  query: z.string().trim().min(1, '请输入诗句或诗名。').max(600),
  title: z.string().trim().max(80).optional(),
  author: z.string().trim().max(40).optional(),
});

export async function GET(request: NextRequest) {
  return withRequestOwner(request, async (_principal, responseHeaders) => {
    const sameTitle = request.nextUrl.searchParams.get('sameTitle')?.trim() ?? '';
    if (sameTitle) {
      const excludeAuthor = request.nextUrl.searchParams.get('excludeAuthor')?.trim() ?? '';
      const excludePreview = request.nextUrl.searchParams.get('excludePreview')?.trim() ?? '';
      const poems = await findHomonymousPoemsByTitle(sameTitle, excludeAuthor, excludePreview, 6);
      responseHeaders.set('cache-control', 'no-store');
      return NextResponse.json({ title: sameTitle, poems }, { status: 200, headers: responseHeaders });
    }
    const place = request.nextUrl.searchParams.get('place')?.trim() ?? '';
    if (!place) {
      return apiError('INVALID_REQUEST', 400, '请提供地名参数 place 或诗名参数 sameTitle。');
    }
    const poems = await findRelatedPoemsByPlace(place, 6);
    responseHeaders.set('cache-control', 'no-store');
    return NextResponse.json({ place, poems }, { status: 200, headers: responseHeaders });
  });
}

export async function POST(request: NextRequest) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  const limited = consumeApiRateLimit(request, {
    bucket: 'poetry-geography-analyze',
    max: 15,
    windowMs: 60_000,
    message: '舆图寻迹过于频繁，请稍后再试。',
  });
  if (limited) return limited;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, '请求格式无效。');
  }

  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'INVALID_REQUEST',
      400,
      parsed.error.issues[0]?.message || '请输入有效的诗句或诗名。',
    );
  }

  return withRequestOwner(request, async (_principal, responseHeaders) => {
    try {
      const analysis = await analyzePoetryGeography(request, parsed.data);
      responseHeaders.set('cache-control', 'no-store');
      return NextResponse.json({ analysis }, { status: 200, headers: responseHeaders });
    } catch (error) {
      console.warn('[poetry/geography] analysis fallback error:', error instanceof Error ? error.message : error);
      return apiError(
        'UPSTREAM_ERROR',
        502,
        '当前诗句暂未能在舆图中自动解析地标，请换一句含名胜地名的诗，或直接点选下方推荐名篇。',
      );
    }
  });
}
