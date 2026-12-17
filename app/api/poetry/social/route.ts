import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import {
  ensureSocialSchema,
  findChatPeople,
  isChatId,
  socialAction,
  socialSnapshot,
  writeSocial,
} from '@/lib/server/poetry-social';

export const runtime = 'nodejs';

export function GET(request: Request) {
  return accountRoute(async () => {
    await ensureSocialSchema();
    const p = new URL(request.url).searchParams;
    const q = (p.get('user') ?? '').trim();
    const room = p.get('room') || null;
    const limit = Number(p.get('limit') ?? 100);
    if (!Number.isInteger(limit) || limit < 1 || limit > 500)
      throw new AccountRequestError(400, '消息范围无效。');
    if (q.length > 32 || (room && !isChatId(room)))
      throw new AccountRequestError(400, '查询条件无效。');
    return accountTransaction(request, {}, async (tx, user) =>
      q ? findChatPeople(tx, user.id, q) : socialSnapshot(tx, user.id, room, limit),
    );
  });
}

export function POST(request: Request) {
  return accountRoute(async () => {
    const parsed = socialAction.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new AccountRequestError(400, '消息或操作格式不正确。');
    await ensureSocialSchema();
    const data = parsed.data;
    return accountTransaction(
      request,
      { targetId: 'target' in data ? (data.target ?? undefined) : undefined },
      (tx, user) => writeSocial(tx, user.id, data),
    );
  });
}
