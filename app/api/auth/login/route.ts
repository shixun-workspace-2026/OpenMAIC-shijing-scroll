import { NextResponse } from 'next/server';
import { apiError } from '@/lib/server/api-response';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import {
  countOwnerCourses,
  loginCredentialsSchema,
  loginShijingUser,
  ownerIdForUser,
  ShijingAuthError,
} from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, '请求格式无效。');
  }

  const parsed = loginCredentialsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'INVALID_REQUEST',
      400,
      parsed.error.issues[0]?.message || '请输入用户名和密码。',
    );
  }

  return withRequestOwner(request, async (principal, responseHeaders) => {
    try {
      const { user, setCookie } = await loginShijingUser(parsed.data);
      const userOwnerId = ownerIdForUser(user.id);
      const anonOwnerId =
        principal.kind === 'anonymous'
          ? principal.ownerId
          : principal.pendingClaim?.fromOwnerId;
      const [courseCount, guestCourses] = await Promise.all([
        countOwnerCourses(userOwnerId),
        anonOwnerId ? countOwnerCourses(anonOwnerId) : Promise.resolve(0),
      ]);

      responseHeaders.append('Set-Cookie', setCookie);
      responseHeaders.set('cache-control', 'no-store');

      return NextResponse.json(
        {
          mode: 'user',
          ownerId: userOwnerId,
          user,
          courseCount,
          pendingClaim:
            anonOwnerId && guestCourses > 0
              ? { fromOwnerId: anonOwnerId, courseCount: guestCourses }
              : null,
        },
        { status: 200, headers: responseHeaders },
      );
    } catch (err) {
      if (err instanceof ShijingAuthError) {
        return apiError('INVALID_REQUEST', err.status, err.message);
      }
      return apiError('INTERNAL_ERROR', 500, '登录失败，请稍后重试。');
    }
  });
}
