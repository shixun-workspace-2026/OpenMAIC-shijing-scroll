export async function publicationRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      typeof data?.error === 'string' ? data.error : '作品暂时无法加载，请稍后重试。',
    );
  return data as T;
}
export function publicMediaUrl(
  id: string,
  ref: string,
  revision: number,
  options?: { readonly thumb?: boolean },
) {
  if (/^https?:\/\//i.test(ref) || /^\/poetry\//.test(ref)) return ref;
  const thumb = options?.thumb ? '&thumb=1' : '';
  return `/api/poetry/plaza/${encodeURIComponent(id)}/media?ref=${encodeURIComponent(ref)}&v=${revision}${thumb}`;
}
export function publicationDate(value: string) {
  return new Date(value).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}
