import { NextRequest, NextResponse } from 'next/server';
import { searchPoetryAuthors } from '@/lib/server/poetry-authors';

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const q = searchParams.get('q') ?? '';
  const dynasty = searchParams.get('dynasty') ?? '';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const pageSize = Math.min(
    48,
    Math.max(6, Number.parseInt(searchParams.get('pageSize') ?? '18', 10) || 18),
  );

  try {
    const data = await searchPoetryAuthors(q, dynasty, page, pageSize);
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : '诗人列传读取失败，请确认数据库已导入 poetry_authors 表。',
      },
      { status: 500 },
    );
  }
}
