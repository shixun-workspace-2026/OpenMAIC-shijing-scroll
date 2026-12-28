import type { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  accountRoute,
  accountTransaction,
  AccountRequestError,
} from '@/lib/server/shijing-account-route';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import {
  createCustomLandmark,
  listCustomLandmarks,
} from '@/lib/server/custom-landmarks';

export const runtime = 'nodejs';

const landmarkBodySchema = z.object({
  name: z.string().trim().min(1, '请填写地点名称').max(40),
  ancientNames: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  modernName: z.string().trim().min(1, '请填写今地名').max(120),
  province: z.string().trim().max(30).optional(),
  region: z.string().trim().max(40).optional(),
  lng: z.coerce.number().min(72, '经度需在 72–136 之间').max(136, '经度需在 72–136 之间'),
  lat: z.coerce.number().min(16, '纬度需在 16–55 之间').max(55, '纬度需在 16–55 之间'),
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

export async function GET(request: NextRequest) {
  return accountRoute(async () => {
    await accountTransaction(request, { admin: true }, async () => true);
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) return { landmarks: [] };
    const { pool } = await getServerPersistenceProvider(databaseUrl);
    const landmarks = await listCustomLandmarks(pool, { bypassCache: true });
    return { landmarks };
  });
}

export async function POST(request: NextRequest) {
  return accountRoute(async () => {
    const rawBody: unknown = await request.json().catch(() => null);
    const parsed = landmarkBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new AccountRequestError(
        400,
        parsed.error.issues[0]?.message || '地点参数无效。',
      );
    }

    return accountTransaction(request, { admin: true }, async (tx) => {
      try {
        const landmark = await createCustomLandmark(tx, parsed.data);
        return { landmark };
      } catch (error) {
        throw new AccountRequestError(
          409,
          error instanceof Error ? error.message : '创建地点失败。',
        );
      }
    });
  });
}
