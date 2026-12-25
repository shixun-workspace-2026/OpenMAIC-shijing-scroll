import { NextRequest, NextResponse } from 'next/server';
import { getOrGeneratePoetItinerary } from '@/lib/server/poetry-itinerary';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const poet = request.nextUrl.searchParams.get('poet')?.trim() ?? '';
  if (!poet || poet.length > 24) {
    return NextResponse.json({ error: '请输入有效的诗人姓名。' }, { status: 400 });
  }
  try {
    const data = await getOrGeneratePoetItinerary(request, poet, request.nextUrl.searchParams.get('dynasty')?.trim() ?? '');
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : '未能梳理该诗人的生平行迹，请稍后重试。';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
