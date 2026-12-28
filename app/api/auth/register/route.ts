import { NextResponse } from 'next/server';
import { apiError } from '@/lib/server/api-response';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import {
  countOwnerCourses,
  ownerIdForUser,
  registerCredentialsSchema,
  registerShijingUser,
  ShijingAuthError,
} from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  const limited = consumeApiRateLimit(request, {
    bucket: 'auth-register',
    max: 10,
    windowMs: 300_000,
    message: '注册请求过于频繁，请稍后再试。',
  });
  if (limited) return limited;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, '请求格式无效。');
  }

  const parsed = registerCredentialsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      'INVALID_REQUEST',
      400,
      parsed.error.issues[0]?.message || '请检查用户名和密码格式。',
    );
  }

  return withRequestOwner(request, async (principal, responseHeaders) => {
    try {
      const { user, setCookie } = await registerShijingUser(parsed.data, { welcomeClassroom: true });
      const anonOwnerId =
        principal.kind === 'anonymous'
          ? principal.ownerId
          : principal.pendingClaim?.fromOwnerId;
      const guestCourses = anonOwnerId ? await countOwnerCourses(anonOwnerId) : 0;

      responseHeaders.append('Set-Cookie', setCookie);
      responseHeaders.set('cache-control', 'no-store');

      return NextResponse.json(
        {
          mode: 'user',
          ownerId: ownerIdForUser(user.id),
          user,
          courseCount: 1,
          pendingClaim:
            anonOwnerId && guestCourses > 0
              ? { fromOwnerId: anonOwnerId, courseCount: guestCourses }
              : null,
        },
        { status: 201, headers: responseHeaders },
      );
    } catch (err) {
      if (err instanceof ShijingAuthError) {
        return apiError('INVALID_REQUEST', err.status, err.message);
      }
      return apiError('INTERNAL_ERROR', 500, '注册失败，请稍后重试。');
    }
  });
}
