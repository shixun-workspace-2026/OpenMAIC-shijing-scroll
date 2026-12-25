import { NextResponse } from 'next/server';
import { requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { revokeSessionFromHeaders } from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  const clearCookie = await revokeSessionFromHeaders(request.headers);
  const headers = new Headers();
  headers.append('Set-Cookie', clearCookie);
  headers.set('cache-control', 'no-store');
  return NextResponse.json({ ok: true, mode: 'guest' }, { status: 200, headers });
}
