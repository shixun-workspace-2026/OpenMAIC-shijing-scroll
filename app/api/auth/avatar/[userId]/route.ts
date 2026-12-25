import { NextResponse } from 'next/server';
import { readShijingUserAvatar } from '@/lib/server/shijing-auth';

export const runtime = 'nodejs';

const SAFE_USER_ID = /^[a-zA-Z0-9_-]{1,64}$/;

export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string }> },
) {
  const { userId } = await context.params;
  if (!userId || !SAFE_USER_ID.test(userId)) {
    return NextResponse.json({ error: '头像不存在。' }, { status: 404 });
  }
  const avatar = await readShijingUserAvatar(userId);
  if (!avatar) {
    return NextResponse.json({ error: '头像不存在。' }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(avatar.bytes), {
    status: 200,
    headers: {
      'content-type': avatar.mimeType,
      'cache-control': 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
    },
  });
}
