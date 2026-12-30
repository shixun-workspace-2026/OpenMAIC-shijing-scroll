import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError } from '@/lib/server/api-response';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { resolveUnknownTracePlace } from '@/lib/server/poetry-geography';

export const runtime = 'nodejs';

const postSchema = z.object({
  query: z.string().trim().min(1, '请输入地名。').max(40, '地名长度不超过 40 字。'),
});

export async function POST(request: NextRequest) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  const limited = consumeApiRateLimit(request, {
    bucket: 'poetry-geography-place',
    max: 20,
    windowMs: 60_000,
    message: '寻地考证过于频繁，请稍后再试。',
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
    return apiError('INVALID_REQUEST', 400, parsed.error.issues[0]?.message || '请输入有效古今地名。');
  }

  return withRequestOwner(request, async (_principal, responseHeaders) => {
    try {
      const place = await resolveUnknownTracePlace(request, parsed.data.query);
      responseHeaders.set('cache-control', 'no-store');
      return NextResponse.json(
        { found: Boolean(place), place },
        { status: 200, headers: responseHeaders },
      );
    } catch (error) {
      console.warn(
        '[poetry/geography/place] resolve failed:',
        error instanceof Error ? error.message : error,
      );
      return apiError('UPSTREAM_ERROR', 502, '地名考证服务暂不可用，请稍后重试。');
    }
  });
}
