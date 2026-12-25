'use client';

import { create } from 'zustand';

export interface ShijingAuthUser {
  readonly id: string;
  readonly username: string;
  readonly displayName: string;
  readonly poetryCode: string;
  readonly avatar: string;
  readonly signature: string;
  readonly gender: string;
  readonly birthday: string;
  readonly zodiac: string;
  readonly mbti: string;
  readonly region: string;
  readonly createdAt: string;
  readonly role?: 'user' | 'admin';
  readonly status?: 'active' | 'disabled';
  readonly lastLoginAt?: string | null;
}

export interface ShijingPendingClaim {
  readonly fromOwnerId: string;
  readonly courseCount: number;
}

export interface ShijingAuthSnapshot {
  readonly mode: 'guest' | 'user';
  readonly ownerId: string | null;
  readonly user: ShijingAuthUser | null;
  readonly courseCount: number;
  readonly pendingClaim: ShijingPendingClaim | null;
}

interface ShijingAuthState extends ShijingAuthSnapshot {
  readonly loaded: boolean;
  readonly loading: boolean;
  /** Increments whenever the active owner changes (login/register/logout/claim). */
  readonly authVersion: number;
  refresh: () => Promise<ShijingAuthSnapshot | null>;
  login: (input: { username: string; password: string }) => Promise<ShijingAuthSnapshot>;
  register: (input: {
    username: string;
    password: string;
    displayName?: string;
  }) => Promise<ShijingAuthSnapshot>;
  logout: () => Promise<void>;
  claimGuestWork: () => Promise<{ status: string }>;
}

let inflightRefresh: {
  version: number;
  promise: Promise<ShijingAuthSnapshot | null>;
} | null = null;

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const payload = (await response.json()) as {
      error?: string | { message?: string };
      message?: string;
    };
    if (typeof payload.error === 'string' && payload.error.trim()) return payload.error;
    if (typeof payload.error === 'object' && payload.error?.message) return payload.error.message;
    if (typeof payload.message === 'string' && payload.message.trim()) return payload.message;
  } catch {
    // Use fallback message
  }
  return fallback;
}

export const useShijingAuth = create<ShijingAuthState>((set, get) => ({
  loaded: false,
  loading: false,
  mode: 'guest',
  ownerId: null,
  user: null,
  courseCount: 0,
  pendingClaim: null,
  authVersion: 0,

  refresh: async () => {
    const version = get().authVersion;
    if (inflightRefresh?.version === version) return inflightRefresh.promise;
    set({ loading: true });
    const promise = (async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (!res.ok) {
          if (get().authVersion === version) set({ loaded: true, loading: false });
          return null;
        }
        const data = (await res.json()) as ShijingAuthSnapshot;
        if (get().authVersion !== version) return null;
        set({
          loaded: true,
          loading: false,
          mode: data.mode === 'user' && data.user ? 'user' : 'guest',
          ownerId: data.ownerId ?? null,
          user: data.user ?? null,
          courseCount: Number(data.courseCount ?? 0),
          pendingClaim: data.pendingClaim ?? null,
        });
        return data;
      } catch {
        if (get().authVersion === version) set({ loaded: true, loading: false });
        return null;
      } finally {
        if (inflightRefresh?.version === version) inflightRefresh = null;
      }
    })();
    inflightRefresh = { version, promise };
    return promise;
  },

  login: async ({ username, password }) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, '登录失败，请检查用户名和密码。'));
    }
    const data = (await res.json()) as ShijingAuthSnapshot;
    set((state) => ({
      loaded: true,
      loading: false,
      mode: 'user',
      ownerId: data.ownerId,
      user: data.user,
      courseCount: Number(data.courseCount ?? 0),
      pendingClaim: data.pendingClaim ?? null,
      authVersion: state.authVersion + 1,
    }));
    return data;
  },

  register: async ({ username, password, displayName }) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username,
        password,
        ...(displayName?.trim() ? { displayName: displayName.trim() } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, '注册失败，请检查输入信息。'));
    }
    const data = (await res.json()) as ShijingAuthSnapshot;
    set((state) => ({
      loaded: true,
      loading: false,
      mode: 'user',
      ownerId: data.ownerId,
      user: data.user,
      courseCount: Number(data.courseCount ?? 0),
      pendingClaim: data.pendingClaim ?? null,
      authVersion: state.authVersion + 1,
    }));
    return data;
  },

  logout: async () => {
    const response = await fetch('/api/auth/logout', { method: 'POST' });
    if (!response.ok) throw new Error(await parseErrorMessage(response, '退出失败，请稍后重试。'));
    set((state) => ({
      mode: 'guest',
      ownerId: null,
      user: null,
      courseCount: 0,
      loaded: false,
      pendingClaim: null,
      authVersion: state.authVersion + 1,
    }));
    await get().refresh();
  },

  claimGuestWork: async () => {
    const res = await fetch('/api/identity/claim', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, '游客作品认领失败，请稍后重试。'));
    }
    const result = (await res.json()) as { status: string };
    await get().refresh();
    set((state) => ({ authVersion: state.authVersion + 1 }));
    return result;
  },
}));
