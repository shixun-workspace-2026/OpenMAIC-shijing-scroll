import type { SocialSnapshot } from '@/lib/poetry/social-types';

export async function socialRequest<T = SocialSnapshot>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || '暂时无法连接聊天服务，请重试。');
  return data as T;
}

export function socialPost<T = Record<string, unknown>>(body: Record<string, unknown>, url = '/api/poetry/social') {
  return socialRequest<T>(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
