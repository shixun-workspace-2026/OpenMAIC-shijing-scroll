import { NextResponse } from 'next/server';
import { revokeSessionFromHeaders } from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const clearCookie = await revokeSessionFromHeaders(request.headers);
  const headers = new Headers();
  headers.append('Set-Cookie', clearCookie);
  headers.set('cache-control', 'no-store');
  return NextResponse.json({ ok: true, mode: 'guest' }, { status: 200, headers });
}
