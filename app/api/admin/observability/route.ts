import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { readObservabilityOverview } from '@/lib/server/observability';

export const runtime = 'nodejs';

const querySchema = z.object({
  window: z.coerce.number().int().refine((v) => [1, 24, 168, 720].includes(v)).default(24),
});

export async function GET(request: NextRequest) {
  return accountRoute(async () => {
    await accountTransaction(request, { admin: true }, async () => true);

    const parsed = querySchema.safeParse({
      window: request.nextUrl.searchParams.get('window') ?? '24',
    });
    if (!parsed.success) {
      throw new AccountRequestError(400, '时间窗口参数仅支持 1 / 24 / 168 / 720 小时。');
    }

    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new AccountRequestError(503, '未连接持久化数据库，暂无法读取监控数据。');
    }

    const { pool } = await getServerPersistenceProvider(databaseUrl);
    return readObservabilityOverview(pool, { windowHours: parsed.data.window });
  });
}
