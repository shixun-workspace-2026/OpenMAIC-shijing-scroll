import { z } from 'zod';
import { applySchemaMigrations } from '@openmaic/storage/pg-migrations';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { authDatabase } from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

const poemId = z.string().regex(/^cp-[a-f0-9]{24}$/);
const selection = z.object({ id: poemId }).strict();

// Store only the library identifier. Titles, editions and excerpts always come
// from the canonical catalogue; never accept user-supplied ownership or text.
const migration = {
  store: 'poetry-reading-shelf',
  migrations: [
    {
      version: 1,
      name: 'private-poem-bookmarks',
      transaction: true,
      up: `
      CREATE TABLE poetry_reading_shelf (
        user_id TEXT NOT NULL REFERENCES shijing_users(id) ON DELETE CASCADE,
        poem_id TEXT NOT NULL,
        saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY(user_id, poem_id)
      );
      CREATE INDEX poetry_reading_shelf_recent ON poetry_reading_shelf(user_id, saved_at DESC);
    `,
    },
  ],
};

let initialized: Promise<void> | undefined;
async function ensureShelf() {
  if (!initialized) {
    initialized = (async () => {
      await applySchemaMigrations(await authDatabase(), migration);
    })().catch((error) => {
      initialized = undefined;
      throw error;
    });
  }
  return initialized;
}

async function handle(request: Request) {
  return accountRoute(async () => {
    const checkUser = request.headers.get('x-shijing-reader');
    if (!checkUser) throw new AccountRequestError(400, '请先确认当前账号。');
    const isRead = request.method === 'GET';
    const params = new URL(request.url).searchParams;
    const input = isRead ? Object.fromEntries(params) : await request.json().catch(() => null);
    const parsed = isRead && !params.size ? null : selection.safeParse(input);
    if (parsed && !parsed.success) throw new AccountRequestError(400, '篇目格式有误。');
    const id = parsed?.data.id;
    await ensureShelf();
    return accountTransaction(request, {}, async (tx, user) => {
      // Another browser tab may have logged in or out in the meantime.
      if (user.id !== checkUser) throw new AccountRequestError(409, '当前账号已切换，请刷新页面。');
      if (isRead && id) {
        const saved = await tx.query(
          'SELECT 1 FROM poetry_reading_shelf WHERE user_id=$1 AND poem_id=$2',
          [user.id, id],
        );
        return { saved: !!saved.rows.length };
      }
      if (isRead) {
        const rows = await tx.query(
          `SELECT p.id,p.title,p.author,p.dynasty,p.collection,p.genre,
          left(coalesce(p.paragraphs->>0, ''),120) AS preview
          FROM poetry_reading_shelf s JOIN poetry_library p ON s.poem_id=p.id
          WHERE s.user_id=$1 ORDER BY s.saved_at DESC,s.poem_id LIMIT 500`,
          [user.id],
        );
        return { poems: rows.rows };
      }
      if (!id) throw new AccountRequestError(400, '请先选择诗作。');
      if (request.method === 'DELETE') {
        await tx.query('DELETE FROM poetry_reading_shelf WHERE user_id=$1 AND poem_id=$2', [
          user.id,
          id,
        ]);
        return { saved: false };
      }
      const result = await tx.query(`SELECT id FROM poetry_library WHERE id=$1`, [id]);
      if (!result.rows.length) throw new AccountRequestError(404, '此篇已不在诗库。');
      const count = await tx.query<{ total: number }>(
        'SELECT count(*)::int AS total FROM poetry_reading_shelf WHERE user_id=$1 AND poem_id<>$2',
        [user.id, id],
      );
      if (count.rows[0].total >= 500)
        throw new AccountRequestError(409, '已收藏 500 首，请整理后再试。');
      await tx.query(
        'INSERT INTO poetry_reading_shelf(user_id,poem_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [user.id, id],
      );
      return { saved: true };
    });
  });
}

export const GET = handle;
export const PUT = handle;
export const DELETE = handle;
