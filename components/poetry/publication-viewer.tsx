'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, LoaderCircle } from 'lucide-react';
import { ShijingLink as Link } from './shijing-link';
import {
  PlaybackChromeRoot,
  type SharedPublicationPlaybackConfig,
} from '@/components/edit/PlaybackChromeRoot';
import { MediaStageProvider } from '@/lib/contexts/media-stage-context';
import { ThemeProvider } from '@/lib/hooks/use-theme';
import { restoreAgentSelection } from '@/lib/orchestration/registry/agent-selection';
import { useAgentRegistry, whenAgentRegistryLoaded } from '@/lib/orchestration/registry/store';
import {
  buildPublishedClassroomBundle,
  plazaStageId,
  readPlazaViewerChats,
  writePlazaViewerChats,
} from '@/lib/poetry/publication-classroom';
import { publicationRequest } from '@/lib/poetry/publication-client';
import type { PublicPublication } from '@/lib/poetry/publication-types';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { useStageStore } from '@/lib/store';
import { useSettingsStore } from '@/lib/store/settings';
import styles from './publication-styles.module.css';

export function PublicationViewer({ id, back = '/plaza' }: { id: string; back?: string }) {
  const [result, setResult] = useState<{ id: string; work: PublicPublication } | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  const authLoaded = useShijingAuth((s) => s.loaded);
  const authMode = useShijingAuth((s) => s.mode);
  const authOwnerId = useShijingAuth((s) => s.ownerId);
  const authVersion = useShijingAuth((s) => s.authVersion);
  const refreshAuth = useShijingAuth((s) => s.refresh);

  const stageChats = useStageStore((s) => s.chats);
  const loadedStageId = useStageStore((s) => s.stage?.id ?? null);
  const loadedLocalOnly = useStageStore((s) => s.localOnly);

  useEffect(() => {
    if (!authLoaded) void refreshAuth();
  }, [authLoaded, refreshAuth]);

  useEffect(() => {
    const controller = new AbortController();
    publicationRequest<PublicPublication>(`/api/poetry/plaza/${encodeURIComponent(id)}`, {
      signal: controller.signal,
    })
      .then((work) => {
        if (!controller.signal.aborted) {
          setResult({ id, work });
          setError('');
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : '作品暂不可用。');
        }
      });
    return () => controller.abort();
  }, [id, revision]);

  const work = result?.id === id ? result.work : null;
  const bundle = useMemo(() => (work ? buildPublishedClassroomBundle(work) : null), [work]);

  const viewerIdentity = useMemo(
    () => (authMode === 'user' && authOwnerId ? `user:${authOwnerId}` : 'guest'),
    [authMode, authOwnerId],
  );
  const sessionScopeKey = bundle
    ? `${bundle.stage.id}:v${work?.revision ?? 0}:${authVersion}:${viewerIdentity}`
    : null;

  const expectedStageId = plazaStageId(id);
  const skipNextPersistRef = useRef(true);

  useEffect(() => {
    if (!bundle || !work || !sessionScopeKey) return;
    let cancelled = false;
    skipNextPersistRef.current = true;

    const viewerChats = readPlazaViewerChats(viewerIdentity, work.id);
    useStageStore.getState().loadLocalStageSnapshot({
      stage: bundle.stage,
      scenes: bundle.scenes,
      chats: viewerChats,
    });

    void whenAgentRegistryLoaded()
      .then((ready) => {
        if (cancelled) return;
        const settings = useSettingsStore.getState();
        const getAgent = (agentId: string) => useAgentRegistry.getState().getAgent(agentId);
        const {
          selection: next,
          isUserSet,
          presetChoice = [],
        } = restoreAgentSelection({
          persisted: {
            mode: settings.agentMode,
            selectedAgentIds: settings.selectedAgentIds,
          },
          persistedIsUserSet: settings.agentSelectionIsUserSet,
          persistedPresetChoice: settings.presetAgentChoice,
          generatedAgentIds: [],
          stageAgentIds: bundle.stage.agentIds,
          isPresetAgent: (agentId) => {
            const agent = getAgent(agentId);
            if (!agent) return !ready;
            return !agent.isGenerated;
          },
        });
        if (next.mode !== settings.agentMode) settings.setAgentMode(next.mode);
        if (next.selectedAgentIds !== settings.selectedAgentIds) {
          settings.setSelectedAgentIds(next.selectedAgentIds);
        }
        if (isUserSet !== settings.agentSelectionIsUserSet) {
          settings.setAgentSelectionIsUserSet(isUserSet);
        }
        if (presetChoice.join() !== settings.presetAgentChoice.join()) {
          settings.setPresetAgentChoice(presetChoice);
        }
      })
      .catch(() => {
        // Default preset agents remain usable if registry hydration is unavailable.
      })
      .finally(() => {
        if (!cancelled) setHydratedKey(sessionScopeKey);
      });

    return () => {
      cancelled = true;
    };
  }, [bundle, work, sessionScopeKey, viewerIdentity]);

  // Persist ONLY this viewer's own AI dialogue locally under their viewer scope.
  // Creator chat history is never loaded and never mutated.
  useEffect(() => {
    if (!work || hydratedKey !== sessionScopeKey) return;
    if (!loadedLocalOnly || loadedStageId !== expectedStageId) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    writePlazaViewerChats(viewerIdentity, work.id, stageChats);
  }, [
    work,
    hydratedKey,
    sessionScopeKey,
    loadedLocalOnly,
    loadedStageId,
    expectedStageId,
    viewerIdentity,
    stageChats,
  ]);

  // Clean up ephemeral plaza snapshot on unmount if no other stage has taken over.
  useEffect(() => {
    return () => {
      const current = useStageStore.getState();
      if (current.localOnly && current.stage?.id === expectedStageId) {
        current.clearStore();
      }
    };
  }, [expectedStageId]);

  const sharedPublication = useMemo<SharedPublicationPlaybackConfig | null>(() => {
    if (!work || !bundle) return null;
    return {
      publicationId: work.id,
      authorName: work.authorName,
      backHref: back,
      filmManifest: bundle.filmManifest,
      studyContext: bundle.studyContext,
    };
  }, [work, bundle, back]);

  const ready =
    Boolean(work && bundle && sharedPublication) &&
    hydratedKey === sessionScopeKey &&
    loadedLocalOnly &&
    loadedStageId === expectedStageId;

  if (!work) {
    return (
      <main className={`${styles.page} shijingTokens`} lang="zh-CN">
        {error ? (
          <section className={styles.empty}>
            <BookOpen size={36} />
            <h1>这份诗境暂不可见</h1>
            <p>{error}</p>
            <button className={styles.secondary} onClick={() => setRevision((n) => n + 1)}>
              重新加载
            </button>
            <Link href={back}>返回作品广场</Link>
          </section>
        ) : (
          <section className={styles.empty}>
            <LoaderCircle className={styles.spin} />
            正在展开诗卷…
          </section>
        )}
      </main>
    );
  }

  return (
    <ThemeProvider>
      <MediaStageProvider value={expectedStageId}>
        <div
          className="h-screen flex flex-col overflow-hidden"
          style={{ height: 'calc(100dvh - 48px - 1px)' }}
          lang="zh-CN"
        >
          {ready && sharedPublication ? (
            <div className="relative flex flex-1 overflow-hidden">
              <div className="absolute inset-0 flex">
                <PlaybackChromeRoot
                  key={sessionScopeKey ?? expectedStageId}
                  sharedPublication={sharedPublication}
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center bg-[#f7f3e9] text-[#252e29]">
              <div className="flex flex-col items-center gap-3 text-[#5c635b]">
                <LoaderCircle className={styles.spin} />
                <p className="font-serif tracking-wider">正在展开诗卷…</p>
              </div>
            </div>
          )}
        </div>
      </MediaStageProvider>
    </ThemeProvider>
  );
}
