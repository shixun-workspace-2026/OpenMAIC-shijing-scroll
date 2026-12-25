import { NextResponse, type NextRequest } from 'next/server';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { canonicalProvinceName } from '@/lib/poetry/province-exploration';
import { readProvinceExploration } from '@/lib/server/province-exploration';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  return withRequestOwner(request, async (_principal, headers) => {
    const province = canonicalProvinceName(request.nextUrl.searchParams.get('province') ?? '');
    const rawOffset = request.nextUrl.searchParams.get('offset') ?? '0';
    const offset = /^\d{1,4}$/.test(rawOffset) ? Number(rawOffset) : -1;
    if (!province || offset < 0 || offset > 1200) {
      return NextResponse.json({ error: '请选择有效的省份及分页位置。' }, { status: 400, headers });
    }
    headers.set('cache-control', 'private, no-store');
    try {
      return NextResponse.json(await readProvinceExploration(province, offset), { headers });
    } catch {
      return NextResponse.json(
        { error: '暂时无法读取省内诗词，请检查诗词库连接后重试。' },
        { status: 503, headers },
      );
    }
  });
}
