import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { apiError } from '@/lib/server/api-response';
import { lookupPoetryCompanion } from '@/lib/server/poetry-annotations';
import { answerYunjianChat } from '@/lib/server/yunjian-chat';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = searchParams.get('title')?.trim() ?? '';
  const author = searchParams.get('author')?.trim() ?? '';

  if (!title && !author) {
    return NextResponse.json(
      { error: 'Missing title or author query parameter' },
      { status: 400 },
    );
  }

  const data = await lookupPoetryCompanion({ title, author });
  return NextResponse.json(data, {
    status: 200,
    headers: { 'cache-control': 'public, max-age=300' },
  });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, '请求格式有误，请重试。');
  }
  return await answerYunjianChat(req, body);
}
