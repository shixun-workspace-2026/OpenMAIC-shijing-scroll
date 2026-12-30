import { isSameOriginRequest } from '@/lib/persistence/owner-claim-http';
import {
  authTransaction,
  hashSessionToken,
  readCookieFromHeaders,
  SHIJING_SESSION_COOKIE,
  toShijingUser,
  type Queryable,
  type UserRow,
  type ShijingUser,
} from './shijing-auth';

export class AccountRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function validateAccountWrite(
  request: Request,
  options: { multipart?: boolean } = {},
): void {
  if (!isSameOriginRequest(request)) {
    throw new AccountRequestError(403, '请从诗境站内提交操作。');
  }
  const type = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/json' && !(options.multipart && type === 'multipart/form-data'))
    throw new AccountRequestError(415, '请使用 JSON 或受支持的表单格式提交。');
}

export async function accountRoute(
  body: () => Promise<unknown>,
  headers = new Headers(),
): Promise<Response> {
  headers.set('cache-control', 'no-store');
  try {
    const result = await body();
    if (result instanceof Response) {
      headers.forEach((value, name) => {
        if (name.toLowerCase() === 'cache-control' && result.headers.has('cache-control')) return;
        result.headers.set(name, value);
      });
      return result;
    }
    return Response.json(result, { headers });
  } catch (error) {
    const known = error instanceof AccountRequestError;
    return Response.json(
      { error: known ? error.message : '账号服务暂时不可用，请稍后重试。' },
      { status: known ? error.status : 503, headers },
    );
  }
}

/** Re-read the session after ordered user-row locks, so a revoked credential cannot mutate. */
export async function accountTransaction<T>(
  request: Request,
  options: { admin?: boolean; targetId?: string; multipart?: boolean },
  body: (tx: Queryable, user: ShijingUser, row: UserRow) => Promise<T>,
): Promise<T> {
  if (request.method !== 'GET') validateAccountWrite(request, options);
  const token = readCookieFromHeaders(request.headers, SHIJING_SESSION_COOKIE);
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) throw new AccountRequestError(401, '请先登录。');
  const tokenHash = hashSessionToken(token);
  return authTransaction(async (tx) => {
    const initial = await tx.query<UserRow>(
      `SELECT u.* FROM shijing_users u JOIN shijing_sessions s ON s.user_id = u.id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'`,
      [tokenHash],
    );
    const actor = initial.rows[0];
    if (!actor) throw new AccountRequestError(401, '登录已失效，请重新登录。');
    if (options.admin && actor.role !== 'admin')
      throw new AccountRequestError(403, '需要管理员权限。');
    const ids = [...new Set([actor.id, ...(options.targetId ? [options.targetId] : [])])].sort();
    await tx.query(
      'SELECT id FROM shijing_users WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE',
      [ids],
    );
    const checked = await tx.query<UserRow>(
      `SELECT u.* FROM shijing_users u JOIN shijing_sessions s ON s.user_id = u.id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'`,
      [tokenHash],
    );
    const row = checked.rows[0];
    if (!row) throw new AccountRequestError(401, '登录已失效，请重新登录。');
    if (options.admin && row.role !== 'admin')
      throw new AccountRequestError(403, '需要管理员权限。');
    return body(tx, toShijingUser(row), row);
  });
}
