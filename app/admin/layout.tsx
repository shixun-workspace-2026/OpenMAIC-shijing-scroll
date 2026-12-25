import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { lookupUserBySessionToken, SHIJING_SESSION_COOKIE } from '@/lib/server/shijing-auth';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SHIJING_SESSION_COOKIE)?.value;
  const user = await lookupUserBySessionToken(token).catch(() => null);
  if (!user || user.role !== 'admin' || user.status !== 'active') {
    notFound();
  }
  return <>{children}</>;
}
