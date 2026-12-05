import { NextResponse } from 'next/server';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import {
  clearSessionCookieHeader,
  countOwnerCourses,
  getSessionUserFromHeaders,
  readCookieFromHeaders,
  SHIJING_SESSION_COOKIE,
  ownerIdForUser,
  profileUpdateSchema,
  updateShijingDisplayName,
} from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  return withRequestOwner(request, async (principal, headers) => {
    headers.set('cache-control', 'no-store');
    const user = await getSessionUserFromHeaders(request.headers);
    if (principal.kind !== 'user' || !user || principal.ownerId !== ownerIdForUser(user.id)) {
      return NextResponse.json({ error: '请先登录后再修改昵称。' }, { status: 401, headers });
    }
    const parsed = profileUpdateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? '昵称格式无效。' },
        { status: 400, headers },
      );
    }
    try {
      const updated = await updateShijingDisplayName(user.id, parsed.data.displayName);
      if (!updated)
        return NextResponse.json({ error: '账号已失效，请重新登录。' }, { status: 401, headers });
      return NextResponse.json({ user: updated }, { headers });
    } catch {
      return NextResponse.json({ error: '昵称保存失败，请稍后重试。' }, { status: 500, headers });
    }
  });
}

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
