import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { listAiChatLogs, listAiChatLogOwners } from '@/lib/server/ai-chat-logs';

export const runtime = 'nodejs';

const querySchema = z.object({
  view: z.enum(['logs', 'owners']).default('logs'),
  agent: z.enum(['', 'yunjian', 'motuan', 'poet', 'classroom']).default(''),
  status: z.enum(['', 'ok', 'refused', 'error']).default(''),
  q: z.string().max(120).default(''),
  ownerId: z.string().trim().max(160).default(''),
  unassigned: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export async function GET(request: NextRequest) {
  return accountRoute(async () => {
    // Enforce administrator role before reading any observability logs.
    await accountTransaction(request, { admin: true }, async () => true);

    const parsed = querySchema.safeParse({
      view: request.nextUrl.searchParams.get('view') ?? 'logs',
      agent: request.nextUrl.searchParams.get('agent') ?? '',
      status: request.nextUrl.searchParams.get('status') ?? '',
      q: request.nextUrl.searchParams.get('q') ?? '',
      ownerId: request.nextUrl.searchParams.get('ownerId') ?? '',
      unassigned: request.nextUrl.searchParams.get('unassigned') ?? 'false',
      page: request.nextUrl.searchParams.get('page') ?? '1',
      pageSize: request.nextUrl.searchParams.get('pageSize') ?? '20',
    });
    if (!parsed.success) {
      throw new AccountRequestError(400, '查询参数无效。');
    }

    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      return {
        items: [],
        total: 0,
        page: parsed.data.page,
        pageSize: parsed.data.pageSize,
        stats: { total: 0, okCount: 0, refusedCount: 0, errorCount: 0, avgLatencyMs: 0 },
      };
    }

    const { pool } = await getServerPersistenceProvider(databaseUrl);
    return parsed.data.view === 'owners'
      ? listAiChatLogOwners(pool, parsed.data)
      : listAiChatLogs(pool, parsed.data);
  });
}
