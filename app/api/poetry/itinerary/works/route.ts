import { NextResponse, type NextRequest } from 'next/server';
import { readPoetChronology } from '@/lib/server/poetry-chronology';

export async function GET(request: NextRequest) {
  const poet = request.nextUrl.searchParams.get('poet')?.trim();
  if (!poet || poet.length > 40)
    return NextResponse.json({ error: '请指定诗人。' }, { status: 400 });
  try {
    return NextResponse.json({ works: await readPoetChronology(poet) });
  } catch (error) {
    console.error('Failed to read poet chronology', error);
    return NextResponse.json({ error: '暂时无法读取创作编年。' }, { status: 503 });
  }
}
