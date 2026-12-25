import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { consumeApiRateLimit, requireSameOriginWrite } from '@/lib/server/api-rate-limit';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import {
  getSessionUserFromHeaders,
  ownerIdForUser,
  saveShijingUserAvatar,
} from '@/lib/server/shijing-auth';
import { MAX_AVATAR_UPLOAD_BYTES } from '@/lib/poetry/user-profile';

export const runtime = 'nodejs';

const ALLOWED_INPUT_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export async function POST(request: Request) {
  const csrf = requireSameOriginWrite(request);
  if (csrf) return csrf;
  const limited = consumeApiRateLimit(request, {
    bucket: 'auth-avatar-upload',
    max: 12,
    windowMs: 60_000,
    message: '上传头像过于频繁，请稍后再试。',
  });
  if (limited) return limited;

  return withRequestOwner(request, async (principal, headers) => {
    headers.set('cache-control', 'no-store');
    const user = await getSessionUserFromHeaders(request.headers);
    if (principal.kind !== 'user' || !user || principal.ownerId !== ownerIdForUser(user.id)) {
      return NextResponse.json({ error: '请先登录后再上传头像。' }, { status: 401, headers });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: '未收到有效的图片表单数据。' }, { status: 400, headers });
    }

    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: '请选择需要上传的图片文件。' }, { status: 400, headers });
    }
    if (file.size > MAX_AVATAR_UPLOAD_BYTES) {
      return NextResponse.json({ error: '头像图片不能超过 2MB。' }, { status: 400, headers });
    }
    if (file.type && !ALLOWED_INPUT_MIME.has(file.type.toLowerCase())) {
      return NextResponse.json(
        { error: '仅支持 JPG、PNG、WebP 或 GIF 格式图片。' },
        { status: 400, headers },
      );
    }

    let normalizedWebp: Buffer;
    try {
      const raw = Buffer.from(await file.arrayBuffer());
      normalizedWebp = await sharp(raw, { failOn: 'error', limitInputPixels: 25_000_000 })
        .rotate()
        .resize(256, 256, { fit: 'cover', position: 'attention' })
        .webp({ quality: 84 })
        .toBuffer();
    } catch {
      return NextResponse.json(
        { error: '无法解析该图片，请换一张 JPG/PNG/WebP 图片重试。' },
        { status: 400, headers },
      );
    }

    try {
      const saved = await saveShijingUserAvatar(user.id, normalizedWebp, 'image/webp');
      if (!saved) {
        return NextResponse.json({ error: '账号已失效，请重新登录。' }, { status: 401, headers });
      }
      return NextResponse.json(saved, { status: 200, headers });
    } catch {
      return NextResponse.json({ error: '头像保存失败，请稍后重试。' }, { status: 500, headers });
    }
  });
}
