import { NextRequest, NextResponse } from 'next/server';
import { consumeApiRateLimit } from '@/lib/server/api-rate-limit';
import {
  getOrGeneratePoetItinerary,
  ItineraryAuthRequiredError,
} from '@/lib/server/poetry-itinerary';
import { getSessionUserFromHeaders } from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const poet = request.nextUrl.searchParams.get('poet')?.trim() ?? '';
  if (!poet || poet.length > 24) {
    return NextResponse.json({ error: '请输入有效的诗人姓名。' }, { status: 400 });
  }
  const limited = consumeApiRateLimit(request, {
    bucket: 'poetry-itinerary-get',
    max: 30,
    windowMs: 60_000,
    message: '查询行迹过于频繁，请稍后再试。',
  });
  if (limited) return limited;

  const isMultiUser =
    process.env.OWNER_SINGLE_USER !== 'true' && Boolean(process.env.DATABASE_URL?.trim());
  const sessionUser = isMultiUser ? await getSessionUserFromHeaders(request.headers) : null;
  const allowGenerate = !isMultiUser || Boolean(sessionUser);

  try {
    const data = await getOrGeneratePoetItinerary(
      request,
      poet,
      request.nextUrl.searchParams.get('dynasty')?.trim() ?? '',
      { allowGenerate },
    );
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    if (error instanceof ItineraryAuthRequiredError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: '暂未能梳理该诗人的生平行迹，您可先浏览精选名家或稍后再试。' },
      { status: 502 },
    );
  }
}
