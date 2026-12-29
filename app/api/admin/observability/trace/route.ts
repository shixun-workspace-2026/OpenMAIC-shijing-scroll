import type { NextRequest } from 'next/server';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { readTraceDetail } from '@/lib/server/observability';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  return accountRoute(async () => {
    await accountTransaction(request, { admin: true }, async () => true);

    const traceId = (request.nextUrl.searchParams.get('traceId') ?? '').trim().slice(0, 80);
    const runId = (request.nextUrl.searchParams.get('runId') ?? '').trim().slice(0, 80);
    if (!traceId && !runId) {
      throw new AccountRequestError(400, '请提供 traceId 或 runId。');
    }

    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new AccountRequestError(503, '未连接持久化数据库。');
    }

    const { pool } = await getServerPersistenceProvider(databaseUrl);
    return readTraceDetail(pool, { traceId, runId });
  });
}
