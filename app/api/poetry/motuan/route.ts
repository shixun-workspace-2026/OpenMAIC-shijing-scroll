import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/server/api-response';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { answerMotuanChat } from '@/lib/server/motuan-chat';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const csrf = requireSameOriginWrite(req);
  if (csrf) return csrf;
  const limited = consumeApiRateLimit(req, {
    bucket: 'poetry-motuan-chat',
    max: 20,
    windowMs: 60_000,
    message: '提问太快啦，先歇口气再问墨团吧。',
  });
  if (limited) return limited;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, '请求格式有误，请重试。');
  }
  return await answerMotuanChat(req, body);
}
