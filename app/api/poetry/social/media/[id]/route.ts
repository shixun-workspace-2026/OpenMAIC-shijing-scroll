import { NextResponse } from 'next/server';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { ensureSocialSchema, readSocialMedia } from '@/lib/server/poetry-social';

export const runtime = 'nodejs';

const SAFE_MEDIA_ID = /^[a-zA-Z0-9_-]{8,64}$/;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return accountRoute(async () => {
    const { id } = await context.params;
    if (!id || !SAFE_MEDIA_ID.test(id)) {
      throw new AccountRequestError(404, '媒体文件不存在。');
    }
    await ensureSocialSchema();
    const media = await accountTransaction(request, {}, (tx, user) =>
      readSocialMedia(tx, user.id, id),
    );
    if (!media) {
      throw new AccountRequestError(404, '媒体文件不存在。');
    }
    return new NextResponse(new Uint8Array(media.bytes), {
      status: 200,
      headers: {
        'content-type': media.mimeType,
        'cache-control': 'private, max-age=86400',
        'x-content-type-options': 'nosniff',
      },
    });
  });
}
