import { NextResponse } from 'next/server';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { listCustomLandmarks } from '@/lib/server/custom-landmarks';

export const runtime = 'nodejs';

export async function GET() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    return NextResponse.json({ landmarks: [] });
  }
  try {
    const { pool } = await getServerPersistenceProvider(databaseUrl);
    const landmarks = await listCustomLandmarks(pool);
    return NextResponse.json(
      { landmarks },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({ landmarks: [] });
  }
}
