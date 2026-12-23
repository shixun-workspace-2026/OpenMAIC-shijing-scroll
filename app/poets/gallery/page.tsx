import { redirect } from 'next/navigation';

export default async function LegacyPoetGalleryRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = await searchParams;
  const params = new URLSearchParams();
  for (const key of ['era', 'q', 'sort', 'view'] as const) {
    const value = Array.isArray(filters[key]) ? filters[key][0] : filters[key];
    if (typeof value === 'string' && value.trim()) params.set(key, value.trim());
  }
  const qs = params.toString();
  redirect(qs ? `/poets?${qs}` : '/poets');
}
