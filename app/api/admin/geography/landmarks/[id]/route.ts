import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import {
  deleteCustomLandmark,
  updateCustomLandmark,
} from '@/lib/server/custom-landmarks';

export const runtime = 'nodejs';

const updateLandmarkSchema = z.object({
  name: z.string().trim().min(1, '请填写地点名称').max(40),
  ancientNames: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  modernName: z.string().trim().min(1, '请填写今地名').max(120),
  province: z.string().trim().max(30).optional(),
  region: z.string().trim().max(40).optional(),
  lng: z.coerce.number().min(72).max(136),
  lat: z.coerce.number().min(16).max(55),
  category: z.enum(['city', 'landmark', 'mountain', 'water', 'frontier']).default('landmark'),
  archetype: z
    .enum([
      'auto',
      'none',
      'pavilion-tower',
      'temple-bell',
      'ferry-pier',
      'city-gate',
      'frontier-pass',
      'mountain-peak',
      'lake-pond',
      'stone-bridge',
    ])
    .default('auto'),
  landform: z.string().trim().max(180).optional(),
  climate: z.string().trim().max(180).optional(),
  sceneryTheme: z
    .enum(['jiangnan', 'gorge', 'capital', 'frontier', 'lake', 'mountain'])
    .optional(),
  photoSubject: z.string().trim().max(160).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  return accountRoute(async () => {
    const { id } = await context.params;
    const landmarkId = decodeURIComponent(id ?? '').trim();
    if (!landmarkId) throw new AccountRequestError(400, '缺少地点编号。');

    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = updateLandmarkSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AccountRequestError(
        400,
        parsed.error.issues[0]?.message || '地点参数无效。',
      );
    }

    return accountTransaction(request, { admin: true }, async (tx) => {
      try {
        const landmark = await updateCustomLandmark(tx, landmarkId, parsed.data);
        if (!landmark) throw new AccountRequestError(404, '未找到该自定义地点。');
        return { landmark };
      } catch (error) {
        if (error instanceof AccountRequestError) throw error;
        throw new AccountRequestError(
          409,
          error instanceof Error ? error.message : '更新地点失败。',
        );
      }
    });
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  return accountRoute(async () => {
    const { id } = await context.params;
    const landmarkId = decodeURIComponent(id ?? '').trim();
    if (!landmarkId) throw new AccountRequestError(400, '缺少地点编号。');

    return accountTransaction(request, { admin: true }, async (tx) => {
      const deleted = await deleteCustomLandmark(tx, landmarkId);
      if (!deleted) throw new AccountRequestError(404, '未找到该自定义地点。');
      return { deleted: true };
    });
  });
}
