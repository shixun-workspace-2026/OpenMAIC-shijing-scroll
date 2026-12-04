import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { createLogger } from '@/lib/logger';
import { apiError, apiSuccess } from '@/lib/server/api-response';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';

const log = createLogger('Motuan Chat');

/**
 * Intentionally accepts ONLY light-chat messages — never classroom slides,
 * scripts, or stage context — so Motuan stays strictly isolated from teaching
 * records and leaves in-depth poem analysis to Master Yunjian.
 */
const requestSchema = z
  .object({
    messages: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().trim().min(1).max(1200),
        }),
      )
      .min(1)
      .max(11),
  })
  .strict();

const MOTUAN_PERSONA = [
  '你是墨团，诗境书斋里的水墨熊猫小灵宠（头顶竹叶、背着小线装书、常伴纸鹤与朱红小印）。',
  '你的职责是轻松陪伴、按心情推荐古诗词方向、温和回应日常闲聊。回答简短温暖，一般 1 到 3 句话，自然亲切，不装幼稚、不说教。',
  '你没有读取当前课堂课件或讲解稿；如果用户想精读某句诗、追问当前课堂里的意象典故或朗读节奏，温和提醒对方点击「请先生讲解」交给云间先生。',
  '绝不编造诗句出处或历史细节，不索取私人信息，不发起任何操作或课堂控制指令。',
].join('\n');

export async function answerMotuanChat(req: NextRequest, input: unknown) {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success || parsed.data.messages.at(-1)?.role !== 'user') {
    return apiError('INVALID_REQUEST', 400, '先和墨团说一句吧。');
  }

  try {
    const { model, providerId, apiKey, thinkingConfig, serverManaged } =
      await resolveModelFromRequest(req, input, 'chat-adapter');
    if (isProviderKeyRequired(providerId) && !apiKey) {
      return apiError('MISSING_API_KEY', 401, '请先在设置中配置语言模型。');
    }

    const result = await callLLM(
      {
        model,
        system: MOTUAN_PERSONA,
        messages: parsed.data.messages,
        maxOutputTokens: 280,
        maxRetries: 0,
        abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(20000)]),
      },
      'motuan-chat',
      undefined,
      thinkingConfig ?? { mode: 'disabled', enabled: false },
      { serverManaged },
    );

    const text = result.text.trim();
    return text
      ? apiSuccess({ text })
      : apiError('UPSTREAM_ERROR', 502, '墨团一时词穷，稍后再试试吧。');
  } catch (error) {
    log.warn('Model request failed', error instanceof Error ? error.name : 'UnknownError');
    return apiError('UPSTREAM_ERROR', 502, '墨团暂时没连上模型，稍后再试。');
  }
}
