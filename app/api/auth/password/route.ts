import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { clearSessionCookieHeader, hashPassword, verifyPassword } from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';
const schema = z
  .object({
    currentPassword: z.string().min(1).max(72),
    password: z.string().min(6, '新密码至少需要 6 位').max(72, '新密码最多 72 位'),
  })
  .strict();

export async function POST(request: Request) {
  const headers = new Headers();
  return accountRoute(async () => {
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      throw new AccountRequestError(400, parsed.error.issues[0]?.message ?? '密码格式无效。');
    await accountTransaction(request, {}, async (tx, user, row) => {
      if (!row.password_hash || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
        throw new AccountRequestError(401, '当前密码不正确。');
      }
      if (parsed.data.currentPassword === parsed.data.password)
        throw new AccountRequestError(400, '新密码需要与当前密码不同。');
      await tx.query('UPDATE shijing_users SET password_hash = $2 WHERE id = $1', [
        user.id,
        hashPassword(parsed.data.password),
      ]);
      await tx.query('DELETE FROM shijing_sessions WHERE user_id = $1', [user.id]);
    });
    headers.append('set-cookie', clearSessionCookieHeader());
    return { ok: true };
  }, headers);
}
