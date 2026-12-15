import { accountRoute, accountTransaction, AccountRequestError } from '@/lib/server/shijing-account-route';
import { ensureSocialSchema, moderationAction, readChatModeration, writeModeration } from '@/lib/server/poetry-social';

export const runtime = 'nodejs';

export function GET(request: Request) {
  return accountRoute(async () => {
    await ensureSocialSchema();
    return accountTransaction(request, { admin: true }, readChatModeration);
  });
}

export function POST(request: Request) {
  return accountRoute(async () => {
    const parsed = moderationAction.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new AccountRequestError(400, '无效的管理操作。');
    await ensureSocialSchema();
    const data = parsed.data;
    return accountTransaction(request, { admin: true, targetId: 'target' in data ? data.target : undefined },
      (tx, user) => writeModeration(tx, user.id, data),
    );
  });
}
