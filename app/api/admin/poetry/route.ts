import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  batchImportAdminPoems,
  createAdminPoem,
  findDuplicatePoem,
  listAdminPoems,
} from '@/lib/server/admin-poetry';

export const runtime = 'nodejs';

const listQuerySchema = z.object({
  q: z.string().max(120).default(''),
  dynasty: z.string().max(30).default(''),
  genre: z.string().max(30).default(''),
  source: z.enum(['all', 'manual', 'corpus']).default('all'),
  page: z.coerce.number().int().min(1).max(20_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(15),
});

const poemInputSchema = z.object({
  title: z.string().trim().min(1, '请填写诗题').max(160),
  author: z.string().trim().min(1, '请填写作者').max(60),
  dynasty: z.string().trim().min(1, '请填写朝代').max(30),
  genre: z.string().trim().min(1).max(30).default('诗'),
  collection: z.string().trim().max(60).optional(),
  paragraphs: z.array(z.string().trim().min(1).max(500)).min(1, '请至少填写一句正文').max(400),
  authorBio: z.string().trim().max(2000).optional(),
});

const createBodySchema = z.object({
  action: z.literal('create').optional(),
  allowDuplicate: z.boolean().optional(),
  poem: poemInputSchema,
});

const checkDuplicateBodySchema = z.object({
  action: z.literal('check-duplicate'),
  title: z.string().trim().min(1).max(160),
  author: z.string().trim().min(1).max(60),
  excludeId: z.string().trim().max(120).optional(),
});

const batchBodySchema = z.object({
  action: z.literal('batch'),
  mode: z.enum(['skip', 'overwrite']).default('skip'),
  items: z.array(poemInputSchema).min(1, '请至少提供一首诗词').max(200, '单次批量导入最多 200 首'),
});

async function requirePool() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new AccountRequestError(503, '诗词数据库未配置。');
  }
  const { pool } = await getServerPersistenceProvider(databaseUrl);
  return pool;
}

export async function GET(request: NextRequest) {
  return accountRoute(async () => {
    await accountTransaction(request, { admin: true }, async () => true);

    const parsed = listQuerySchema.safeParse({
      q: request.nextUrl.searchParams.get('q') ?? '',
      dynasty: request.nextUrl.searchParams.get('dynasty') ?? '',
      genre: request.nextUrl.searchParams.get('genre') ?? '',
      source: request.nextUrl.searchParams.get('source') ?? 'all',
      page: request.nextUrl.searchParams.get('page') ?? '1',
      pageSize: request.nextUrl.searchParams.get('pageSize') ?? '15',
    });
    if (!parsed.success) {
      throw new AccountRequestError(400, '查询参数无效。');
    }

    const pool = await requirePool();
    return listAdminPoems(pool, parsed.data);
  });
}

export async function POST(request: NextRequest) {
  return accountRoute(async () => {
    const rawBody: unknown = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== 'object') {
      throw new AccountRequestError(400, '请求体格式无效。');
    }
    const action = (rawBody as { action?: unknown }).action;

    if (action === 'check-duplicate') {
      await accountTransaction(request, { admin: true }, async () => true);
      const parsed = checkDuplicateBodySchema.safeParse(rawBody);
      if (!parsed.success) {
        throw new AccountRequestError(400, '查重参数无效。');
      }
      const pool = await requirePool();
      const duplicate = await findDuplicatePoem(
        pool,
        parsed.data.title,
        parsed.data.author,
        parsed.data.excludeId,
      );
      return { duplicate };
    }

    if (action === 'batch') {
      const parsed = batchBodySchema.safeParse(rawBody);
      if (!parsed.success) {
        throw new AccountRequestError(
          400,
          parsed.error.issues[0]?.message || '批量导入数据格式无效。',
        );
      }
      return accountTransaction(request, { admin: true }, async (client) => {
        const summary = await batchImportAdminPoems(client, parsed.data.items, parsed.data.mode);
        return { summary };
      });
    }

    const parsed = createBodySchema.safeParse(
      'poem' in rawBody ? rawBody : { action: 'create', poem: rawBody },
    );
    if (!parsed.success) {
      throw new AccountRequestError(
        400,
        parsed.error.issues[0]?.message || '请完整填写诗题、作者、朝代与正文。',
      );
    }

    return accountTransaction(request, { admin: true }, async (client) => {
      try {
        return await createAdminPoem(client, parsed.data.poem, {
          allowDuplicate: parsed.data.allowDuplicate,
        });
      } catch (error) {
        throw new AccountRequestError(
          409,
          error instanceof Error ? error.message : '诗词录入失败。',
        );
      }
    });
  });
}
