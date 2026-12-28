import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { deleteAdminPoem, updateAdminPoem } from '@/lib/server/admin-poetry';

export const runtime = 'nodejs';

const updatePoemSchema = z.object({
  title: z.string().trim().min(1, '请填写诗题').max(160),
  author: z.string().trim().min(1, '请填写作者').max(60),
  dynasty: z.string().trim().min(1, '请填写朝代').max(30),
  genre: z.string().trim().min(1).max(30).default('诗'),
  collection: z.string().trim().max(60).optional(),
  paragraphs: z.array(z.string().trim().min(1).max(500)).min(1, '请至少填写一句正文').max(400),
  authorBio: z.string().trim().max(2000).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  return accountRoute(async () => {
    const { id } = await context.params;
    const poemId = decodeURIComponent(id ?? '').trim();
    if (!poemId) throw new AccountRequestError(400, '缺少诗词编号。');

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = updatePoemSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AccountRequestError(
        400,
        parsed.error.issues[0]?.message || '请完整填写诗题、作者、朝代与正文。',
      );
    }

    return accountTransaction(request, { admin: true }, async (client) => {
      const poem = await updateAdminPoem(client, poemId, parsed.data);
      if (!poem) throw new AccountRequestError(404, '未找到该首诗词。');
      return { poem };
    });
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  return accountRoute(async () => {
    const { id } = await context.params;
    const poemId = decodeURIComponent(id ?? '').trim();
    if (!poemId) throw new AccountRequestError(400, '缺少诗词编号。');

    return accountTransaction(request, { admin: true }, async (client) => {
      const result = await deleteAdminPoem(client, poemId);
      if (!result.deleted) throw new AccountRequestError(404, '未找到该首诗词。');
      return result;
    });
  });
}
