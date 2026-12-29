import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { resolveAllOpenAlerts, updateAlertStatus } from '@/lib/server/observability';

export const runtime = 'nodejs';

const patchSchema = z.union([
  z.object({
    action: z.literal('resolve_all'),
  }),
  z.object({
    id: z.string().trim().min(1).max(64),
    status: z.enum(['open', 'acknowledged', 'resolved']),
  }),
]);

export async function PATCH(request: NextRequest) {
  return accountRoute(async () => {
    await accountTransaction(request, { admin: true }, async () => true);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AccountRequestError(400, '请求体格式无效。');
    }
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      throw new AccountRequestError(400, '告警更新参数无效。');
    }

    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new AccountRequestError(503, '未连接持久化数据库。');
    }
    const { pool } = await getServerPersistenceProvider(databaseUrl);

    if ('action' in parsed.data) {
      const resolvedCount = await resolveAllOpenAlerts(pool);
      return { ok: true, resolvedCount };
    }

    const updated = await updateAlertStatus(pool, parsed.data.id, parsed.data.status);
    if (!updated) {
      throw new AccountRequestError(404, '未找到对应告警记录。');
    }
    return { ok: true };
  });
}
