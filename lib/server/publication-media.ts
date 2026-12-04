import { DEFAULT_RENDERABLE_TYPES, type AssetBytes } from '@openmaic/storage';
import { AccountRequestError } from './shijing-account-route';

export function publicationMediaResponse(asset: AssetBytes, request: Request): Response {
  if (!DEFAULT_RENDERABLE_TYPES.includes(asset.mime))
    throw new AccountRequestError(415, '此媒体格式暂不支持播放。');
  const length = asset.bytes.byteLength;
  const headers = new Headers({
    'content-type': asset.mime,
    'accept-ranges': 'bytes',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
  });
  let start = 0,
    end = length - 1;
  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) {
      headers.set('content-range', `bytes */${length}`);
      return new Response(null, { status: 416, headers });
    }
    if (!match[1]) start = Math.max(0, length - Number(match[2]));
    else {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    }
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start > end ||
      start < 0 ||
      start >= length
    ) {
      headers.set('content-range', `bytes */${length}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set('content-range', `bytes ${start}-${end}/${length}`);
  }
  const bytes = Uint8Array.from(asset.bytes.subarray(start, end + 1));
  headers.set('content-length', String(bytes.byteLength));
  return new Response(bytes.buffer, { status: range ? 206 : 200, headers });
}
