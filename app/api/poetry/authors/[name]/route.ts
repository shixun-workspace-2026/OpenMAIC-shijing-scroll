import { NextRequest, NextResponse } from 'next/server';
import { readPoetryAuthorDetail } from '@/lib/server/poetry-authors';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ name: string }> },
) {
  const { name } = await context.params;
  let decodedName = name;
  try {
    decodedName = decodeURIComponent(name);
  } catch {
    decodedName = name;
  }

  const { searchParams } = request.nextUrl;
  const dynasty = searchParams.get('dynasty') ?? '';
  const q = searchParams.get('q') ?? '';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const pageSize = Math.min(
    36,
    Math.max(6, Number.parseInt(searchParams.get('pageSize') ?? '12', 10) || 12),
  );

  try {
    const data = await readPoetryAuthorDetail(decodedName, {
      dynasty,
      query: q,
      page,
      pageSize,
    });
    if (!data) {
      return NextResponse.json({ error: `未找到诗人「${decodedName}」的相关记录` }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : '诗人传记读取失败',
      },
      { status: 500 },
    );
  }
}
