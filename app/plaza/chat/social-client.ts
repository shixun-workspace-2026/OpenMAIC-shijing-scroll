import type { SocialSnapshot } from '@/lib/poetry/social-types';

export async function socialRequest<T = SocialSnapshot>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const timer = new AbortController();
  const timeout = window.setTimeout(() => timer.abort(), 15000);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: timer.signal, ...init });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new Error(data?.error || '聊天服务暂时不可用，请稍后再试。');
    return data as T;
  } catch (error) {
    if (timer.signal.aborted) throw new Error('请求超时，请检查网络后重试。');
    if (error instanceof TypeError) throw new Error('网络暂时中断，恢复后可重试。');
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function socialPost<T = Record<string, unknown>>(
  body: Record<string, unknown>,
  url = '/api/poetry/social',
) {
  return socialRequest<T>(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
