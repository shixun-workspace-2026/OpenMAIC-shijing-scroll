'use client';

import { useEffect } from 'react';
import type { LibraryPoemSummary } from '@/lib/poetry/library-types';
import { useShijingAuth } from '@/lib/store/shijing-auth';

export type ShelfPoem = Pick<
  LibraryPoemSummary,
  'id' | 'title' | 'author' | 'dynasty' | 'collection' | 'preview'
>;
export type Reader = { key: string; userId: string | null };
export const shelfChanged = 'shijing:shelf-change';

export function useReader(): Reader | null {
  const loaded = useShijingAuth((s) => s.loaded);
  const mode = useShijingAuth((s) => s.mode);
  const owner = useShijingAuth((s) => s.ownerId);
  const userId = useShijingAuth((s) => s.user?.id ?? null);
  const refresh = useShijingAuth((s) => s.refresh);
  useEffect(() => {
    if (!loaded) void refresh();
  }, [loaded, refresh]);
  if (!loaded || !owner || (mode === 'user' && !userId)) return null;
  return { key: 'shijing:reading-v1:' + owner, userId };
}

function readLocal(store: Storage, key: string): ShelfPoem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(store.getItem(key) || '[]');
  } catch {
    return [];
  }
  return Array.isArray(parsed)
    ? parsed.filter(
        (p) =>
          p &&
          typeof p === 'object' &&
          typeof p.id === 'string' &&
          /^cp-[a-f0-9]{24}$/.test(p.id) &&
          ['title', 'author', 'dynasty', 'collection', 'preview'].every(
            (k) => typeof p[k] === 'string',
          ),
      )
    : [];
}

// A visit is a tab-local convenience, not a server-side tracking event.
export function recentPoems(key: string) {
  try {
    return readLocal(sessionStorage, key + ':recent').slice(0, 12);
  } catch {
    return [];
  }
}
export function rememberPoem(key: string, poem: ShelfPoem) {
  try {
    const remaining = recentPoems(key).filter((p) => p.id !== poem.id);
    sessionStorage.setItem(key + ':recent', JSON.stringify([poem, ...remaining].slice(0, 12)));
  } catch {
    /* Browsing works when session storage is disabled. */
  }
}
export function clearRecent(key: string) {
  try {
    sessionStorage.removeItem(key + ':recent');
  } catch {
    /* unavailable */
  }
}
async function accountShelf<T>(userId: string, method: string, id?: string): Promise<T> {
  const writing = method !== 'GET';
  const res = await fetch(
    '/api/poetry/shelf' + (!writing && id ? '?id=' + encodeURIComponent(id) : ''),
    {
      method,
      cache: 'no-store',
      headers: {
        'x-shijing-reader': userId,
        ...(writing ? { 'content-type': 'application/json' } : {}),
      },
      body: writing ? JSON.stringify({ id }) : undefined,
      signal: AbortSignal.timeout(10000),
    },
  );
  const data = await res.json().catch(() => null);
  if (
    (res.status === 401 || (method === 'GET' && res.status === 409)) &&
    useShijingAuth.getState().user?.id === userId
  ) {
    // A different tab may have changed the session. Never retry a write as another user.
    await useShijingAuth.getState().refresh();
  }
  if (!res.ok || !data)
    throw new Error(typeof data?.error === 'string' ? data.error : '收藏未能同步，请重试。');
  return data as T;
}
export async function readShelf(reader: Reader): Promise<ShelfPoem[]> {
  if (reader.userId)
    return (await accountShelf<{ poems: ShelfPoem[] }>(reader.userId, 'GET')).poems;
  return readLocal(localStorage, reader.key + ':saved');
}
export async function isSaved(reader: Reader, id: string): Promise<boolean> {
  if (reader.userId)
    return (await accountShelf<{ saved: boolean }>(reader.userId, 'GET', id)).saved;
  return (await readShelf(reader)).some((p) => p.id === id);
}
export async function setSaved(reader: Reader, poem: ShelfPoem, enable: boolean) {
  if (reader.userId) await accountShelf(reader.userId, enable ? 'PUT' : 'DELETE', poem.id);
  else {
    const others = (await readShelf(reader)).filter((p) => p.id !== poem.id);
    if (enable && others.length >= 500) throw new Error('已收藏 500 首，请整理后再试。');
    try {
      localStorage.setItem(
        reader.key + ':saved',
        JSON.stringify(enable ? [poem, ...others] : others),
      );
    } catch {
      throw new Error('浏览器无法保存，请检查存储空间和隐私设置。');
    }
  }
  window.dispatchEvent(new Event(shelfChanged));
}
