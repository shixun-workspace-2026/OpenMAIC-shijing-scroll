import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createLogger } from '@/lib/logger';
import { apiError } from '@/lib/server/api-response';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { resolveMediaSlot } from '@/lib/server/model-config/media';
import { requestWorkspaceId } from '@/lib/server/model-config/runtime';
import { generateImageStep } from '@/lib/server/generation/steps/image';
import { persistSceneryImageInCache } from '@/lib/server/poetry-geography';

export const runtime = 'nodejs';

const log = createLogger('PoetryGeoScenery');

const requestSchema = z.object({
  query: z.string().trim().min(1).max(600),
  placeId: z.string().trim().min(1).max(80),
  ancientName: z.string().trim().min(1).max(60),
  modernName: z.string().trim().max(100).default(''),
  poemTitle: z.string().trim().max(80).default(''),
  matchedPhrase: z.string().trim().max(120).default(''),
  sceneryPrompt: z.string().trim().max(400).default(''),
});

export async function POST(request: NextRequest) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  const limited = consumeApiRateLimit(request, {
    bucket: 'poetry-geography-scenery',
    max: 10,
    windowMs: 60_000,
    message: '绘制诗景过于频繁，请稍后再试。',
  });
  if (limited) return limited;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, '请求格式无效。');
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('INVALID_REQUEST', 400, '缺少景点描绘参数。');
  }

  return withRequestOwner(request, async (_principal, responseHeaders) => {
    try {
      const connection = await resolveMediaSlot('image', {
        workspaceId: await requestWorkspaceId(request),
      });

      const { ancientName, modernName, poemTitle, matchedPhrase, sceneryPrompt } = parsed.data;
      const prompt = [
        '16:9 淡彩水墨与青绿山水结合的中国古典画卷，宣纸留白温润，绝不出现任何文字、印章或题款。',
        sceneryPrompt ||
          `描绘《${poemTitle}》诗句「${matchedPhrase}」对应的真实历史地理风貌：${ancientName}（今${modernName}）。`,
      ].join('\n');

      const result = await generateImageStep(
        {
          options: {
            prompt,
            aspectRatio: '16:9',
            width: 1024,
            height: 576,
          },
          connection,
        },
        { log },
      );

      const imageUrl = result.url
        ? result.url
        : result.base64
          ? `data:image/png;base64,${result.base64}`
          : '';

      if (!imageUrl) {
        return apiError('UPSTREAM_ERROR', 502, '暂未能生成此地诗景图，请稍后再试。');
      }

      await persistSceneryImageInCache(parsed.data.query, parsed.data.placeId, imageUrl);
      responseHeaders.set('cache-control', 'no-store');
      return NextResponse.json({ imageUrl }, { status: 200, headers: responseHeaders });
    } catch (error) {
      log.warn('Scenery image generation failed:', error instanceof Error ? error.message : String(error));
      return apiError('UPSTREAM_ERROR', 502, '此地诗景暂未绘制完成，请稍后重试。');
    }
  });
}
