import type { NextRequest } from 'next/server';
import { resolvePoetryQuery } from '@/lib/server/poetry-library';

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 100);
  let href = '/poems';
  if (query) {
    href = await resolvePoetryQuery(query, true, { req: request, allowSemantic: true }).catch(() =>
      '/poems?' + new URLSearchParams({ q: query }),
    );
  }
  return new Response(null, { status: 303, headers: { Location: href, 'Cache-Control': 'no-store' } });
}
