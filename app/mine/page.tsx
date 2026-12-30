import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import type { StudyData } from '@/lib/poetry/study-cache';
import { readAnonymousOwnerId } from '@/lib/server/identity/anonymous-cookie';
import { loadPersonalStudyForOwner } from '@/lib/server/personal-study';
import { getSessionUserFromHeaders, ownerIdForUser } from '@/lib/server/shijing-auth';
import '../../tokens.css';
import { PersonalStudy } from './personal-study';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '我的书斋 · 诗境',
  description: '藏诗、录札记、续前作，回案头便能接着读。',
};

async function loadInitialStudy(): Promise<{
  initialData: StudyData | null;
  initialOwnerId: string | null;
}> {
  if (!isServerPersistenceConfigured() || process.env.ACCESS_CODE?.trim()) {
    return { initialData: null, initialOwnerId: null };
  }
  try {
    const reqHeaders = new Headers(await headers());
    const sessionUser = await getSessionUserFromHeaders(reqHeaders);
    const ownerId = sessionUser
      ? ownerIdForUser(sessionUser.id)
      : (readAnonymousOwnerId(reqHeaders) ?? null);
    if (!ownerId) return { initialData: null, initialOwnerId: null };
    const initialData = await loadPersonalStudyForOwner(ownerId);
    return { initialData, initialOwnerId: ownerId };
  } catch {
    return { initialData: null, initialOwnerId: null };
  }
}

export default async function MinePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ tab }, { initialData, initialOwnerId }] = await Promise.all([
    searchParams,
    loadInitialStudy(),
  ]);
  const initialTab = tab === 'works' || tab === 'notes' || tab === 'shelf' ? tab : 'shelf';
  return (
    <PersonalStudy
      initialTab={initialTab}
      initialData={initialData}
      initialOwnerId={initialOwnerId}
    />
  );
}
