'use client';

import { useCallback, useEffect, useState } from 'react';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { noteRequest, studyIdentity, subscribeNotesChanged } from '@/lib/poetry/study-note-client';

export function useNotesResource<T>(path: string | null, endpoint = '/api/poetry/notes') {
  const { loaded, mode, ownerId, authVersion, refresh } = useShijingAuth();
  const identity = `${authVersion}:${ownerId}`;
  const key = `${identity}:${endpoint}:${path}`;
  const enabled = loaded && mode === 'user' && !!ownerId && path !== null;
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; data: T | null; error: string } | null>(null);
  const reload = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    if (!loaded) void refresh();
  }, [loaded, refresh]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void noteRequest<T>(path!, { signal: controller.signal }, endpoint)
      .then((data) => {
        if (!controller.signal.aborted && studyIdentity() === identity)
          setResult({ key, data, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted && studyIdentity() === identity)
          setResult({
            key,
            data: null,
            error: error instanceof Error ? error.message : '加载失败，请重试。',
          });
      });
    return () => controller.abort();
  }, [enabled, path, key, identity, revision, endpoint]);
  useEffect(() => (enabled ? subscribeNotesChanged(reload) : undefined), [enabled, reload]);
  return {
    data: enabled && result?.key === key ? result.data : null,
    error: enabled && result?.key === key ? result.error : '',
    loading: enabled && result?.key !== key,
    reload,
    identity,
    enabled,
    signedIn: loaded && mode === 'user',
  };
}
