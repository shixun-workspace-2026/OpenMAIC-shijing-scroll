import { createHash } from 'node:crypto';
import { isSameOriginRequest } from '@/lib/persistence/owner-claim-http';
import { SlidingWindowFailureLimiter } from './attempt-limiter';
import { clientIdentity } from './client-identity';
import {
  getSessionUserFromHeaders,
  hashSessionToken,
  readCookieFromHeaders,
  SHIJING_SESSION_COOKIE,
} from './shijing-auth';

export interface ApiRateLimitOptions {
  readonly bucket: string;
  readonly max: number;
  readonly windowMs: number;
  readonly keySuffix?: string;
  readonly message?: string;
}

const limiters = new Map<string, SlidingWindowFailureLimiter>();

function getLimiter(bucket: string, max: number, windowMs: number): SlidingWindowFailureLimiter {
  const key = `${bucket}:${max}:${windowMs}`;
  let limiter = limiters.get(key);
  if (!limiter) {
    limiter = new SlidingWindowFailureLimiter({
      maxFailures: max,
      windowMs,
      maxIdentities: 10_000,
    });
    limiters.set(key, limiter);
  }
  return limiter;
}

function callerPartition(request: Pick<Request, 'headers'>): string {
  const ip = clientIdentity(request);
  const session = readCookieFromHeaders(request.headers, SHIJING_SESSION_COOKIE);
  if (session) {
    return `${ip}:u:${hashSessionToken(session).slice(0, 12)}`;
  }
  const cookieHeader = request.headers.get('cookie') ?? '';
  if (cookieHeader) {
    const anonHash = createHash('sha256').update(cookieHeader).digest('hex').slice(0, 12);
    return `${ip}:c:${anonHash}`;
  }
  return `${ip}:pub`;
}

/**
 * Enforce an in-process sliding-window rate limit per caller partition.
 * Returns a 429 Response when exceeded, or null when allowed.
 */
export function consumeApiRateLimit(
  request: Pick<Request, 'headers'>,
  options: ApiRateLimitOptions,
): Response | null {
  const limiter = getLimiter(options.bucket, options.max, options.windowMs);
  const identity = options.keySuffix
    ? `${callerPartition(request)}:${options.keySuffix.slice(0, 48)}`
    : callerPartition(request);
  const status = limiter.consume(identity);
  if (!status.limited) return null;
  return Response.json(
    {
      error: options.message ?? '请求过于频繁，请稍后再试。',
      retryAfterSeconds: status.retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(status.retryAfterSeconds),
        'Cache-Control': 'no-store',
      },
    },
  );
}

/**
 * Reject cross-origin browser state-changing requests (CSRF defense).
 * Requests without `Origin` or `Sec-Fetch-Site` (e.g. non-browser server/test calls) are permitted.
 */
export function requireSameOriginWrite(request: Request): Response | null {
  if (isSameOriginRequest(request)) return null;
  return Response.json(
    { error: '请从诗境站内提交操作。' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * Require an authenticated administrator when running with multi-user Postgres auth.
 */
export async function requireAdminInMultiUser(
  request: Pick<Request, 'headers'>,
  message = '需要管理员权限。',
): Promise<Response | null> {
  if (process.env.OWNER_SINGLE_USER === 'true' || !process.env.DATABASE_URL?.trim()) {
    return null;
  }
  const user = await getSessionUserFromHeaders(request.headers);
  if (!user) {
    return Response.json(
      { error: '请先登录管理员账号。' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (user.role !== 'admin') {
    return Response.json(
      { error: message },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  return null;
}

export function resetApiRateLimitersForTest(): void {
  for (const limiter of limiters.values()) {
    limiter.reset();
  }
}
