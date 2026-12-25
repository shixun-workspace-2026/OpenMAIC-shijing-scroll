import { NextResponse } from 'next/server';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import {
  clearSessionCookieHeader,
  countOwnerCourses,
  getSessionUserFromHeaders,
  isShijingDisplayNameAvailable,
  readCookieFromHeaders,
  SHIJING_SESSION_COOKIE,
  ShijingAuthError,
  ownerIdForUser,
  profileUpdateSchema,
  updateShijingProfile,
} from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  const limited = consumeApiRateLimit(request, {
    bucket: 'auth-profile-patch',
    max: 20,
    windowMs: 60_000,
    message: '修改频率过高，请稍后再试。',
  });
  if (limited) return limited;

  return withRequestOwner(request, async (principal, headers) => {
    headers.set('cache-control', 'no-store');
    const user = await getSessionUserFromHeaders(request.headers);
    if (principal.kind !== 'user' || !user || principal.ownerId !== ownerIdForUser(user.id)) {
      return NextResponse.json({ error: '请先登录后再编辑个人资料。' }, { status: 401, headers });
    }
    const parsed = profileUpdateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? '个人资料格式无效。' },
        { status: 400, headers },
      );
    }
    try {
      const updated = await updateShijingProfile(user.id, parsed.data);
      if (!updated)
        return NextResponse.json({ error: '账号已失效，请重新登录。' }, { status: 401, headers });
      return NextResponse.json({ user: updated }, { headers });
    } catch (err) {
      if (err instanceof ShijingAuthError) {
        return NextResponse.json(
          { error: err.message, code: err.code },
          { status: err.status, headers },
        );
      }
      return NextResponse.json({ error: '资料保存失败，请稍后重试。' }, { status: 500, headers });
    }
  });
}

export async function GET(request: Request) {
  const checkNickname = new URL(request.url).searchParams.get('checkNickname');
  if (checkNickname !== null) {
    const limited = consumeApiRateLimit(request, {
      bucket: 'auth-check-nickname',
      max: 60,
      windowMs: 60_000,
      message: '校验过于频繁，请稍后再试。',
    });
    if (limited) return limited;
    const trimmed = checkNickname.trim();
    if (!trimmed || trimmed.length > 32) {
      return NextResponse.json(
        { available: false, reason: trimmed ? '昵称最多 32 个字符' : '请输入昵称' },
        { status: 200, headers: { 'cache-control': 'no-store' } },
      );
    }
    const currentUser = await getSessionUserFromHeaders(request.headers);
    const available = await isShijingDisplayNameAvailable(trimmed, currentUser?.id);
    return NextResponse.json(
      { available, reason: available ? '' : '该昵称已被其他诗友使用，请换一个昵称。' },
      { status: 200, headers: { 'cache-control': 'no-store' } },
    );
  }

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
