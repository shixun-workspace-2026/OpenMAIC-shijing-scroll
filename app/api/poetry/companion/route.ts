import type { NextRequest } from 'next/server';
import { apiError } from '@/lib/server/api-response';
import { answerYunjianChat } from '@/lib/server/yunjian-chat';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, '请求格式有误，请重试。');
  }
  return await answerYunjianChat(req, body);
}
