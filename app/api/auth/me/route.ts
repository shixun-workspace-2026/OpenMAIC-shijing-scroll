import { NextResponse } from 'next/server';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import {
  clearSessionCookieHeader,
  countOwnerCourses,
  getSessionUserFromHeaders,
  readCookieFromHeaders,
  SHIJING_SESSION_COOKIE,
} from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  return withRequestOwner(request, async (principal, responseHeaders) => {
    responseHeaders.set('cache-control', 'no-store');

    const rawCookie = readCookieFromHeaders(request.headers, SHIJING_SESSION_COOKIE);
    const user = await getSessionUserFromHeaders(request.headers);

    // Clear stale/expired session cookie cleanly if it no longer resolves to a user.
    if (rawCookie && !user) {
      responseHeaders.append('Set-Cookie', clearSessionCookieHeader());
    }

    const courseCount = await countOwnerCourses(principal.ownerId);

    let pendingClaim: { fromOwnerId: string; courseCount: number } | null = null;
    if (principal.kind === 'user' && principal.pendingClaim) {
      const guestCourseCount = await countOwnerCourses(principal.pendingClaim.fromOwnerId);
      if (guestCourseCount > 0) {
        pendingClaim = {
          fromOwnerId: principal.pendingClaim.fromOwnerId,
          courseCount: guestCourseCount,
        };
      }
    }

    return NextResponse.json(
      {
        mode: principal.kind === 'user' && user ? 'user' : 'guest',
        ownerId: principal.ownerId,
        user: principal.kind === 'user' ? user : null,
        courseCount,
        pendingClaim,
      },
      { status: 200, headers: responseHeaders },
    );
  });
}
