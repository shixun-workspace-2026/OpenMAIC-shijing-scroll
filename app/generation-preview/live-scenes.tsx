'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useI18n } from '@/lib/hooks/use-i18n';
import type { Scene } from '@/lib/types/stage';
import type { RunView } from '@/lib/generation-run-client/types';
import styles from './generation-preview.module.css';

const SlideThumbnail = dynamic(
  () =>
    import('@/components/slide-renderer/SlideThumbnail').then((module) => module.SlideThumbnail),
  { ssr: false },
);

interface CachedScenesEntry {
  readonly versionKey: string;
  readonly scenes: Scene[];
}

const MAX_CACHED_STAGES = 16;
const scenePreviewCache = new Map<string, CachedScenesEntry>();

function readCachedScenes(stageId: string): CachedScenesEntry | null {
  const hit = scenePreviewCache.get(stageId);
  if (!hit) return null;
  scenePreviewCache.delete(stageId);
  scenePreviewCache.set(stageId, hit);
  return hit;
}

function writeCachedScenes(stageId: string, entry: CachedScenesEntry): void {
  scenePreviewCache.delete(stageId);
  scenePreviewCache.set(stageId, entry);
  while (scenePreviewCache.size > MAX_CACHED_STAGES) {
    const oldest = scenePreviewCache.keys().next().value;
    if (oldest === undefined) break;
    scenePreviewCache.delete(oldest);
  }
}

/** The existing owner-scoped stage API also restores completed pages after a reload. */
export function LiveScenes({ view }: { view: RunView }) {
  const { t } = useI18n();
  const stageId = view.stageId;
  const mediaVersion = Object.values(view.media)
    .map((item) => `${item.status}:${item.assetId ?? ''}`)
    .join('|');
  const versionKey = `${view.progress.scenesCompleted}::${mediaVersion}`;

  const [loaded, setLoaded] = useState<{ stageId: string; scenes: Scene[] } | null>(null);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!stageId) return;
    const cached = retry === 0 ? readCachedScenes(stageId) : null;
    if (cached && cached.versionKey === versionKey) {
      return;
    }

    const controller = new AbortController();
    const get = async (url: string) => {
      const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('Preview unavailable');
      return response.json();
    };
    void (async () => {
      setError(false);
      const base = `/api/stages/${encodeURIComponent(stageId)}`;
      const manifest = (await get(`${base}/manifest`)) as { scenes: Array<{ id: string }> };
      const ids = manifest.scenes.map((scene) => scene.id);
      const scenes: Scene[] = [];
      for (let index = 0; index < ids.length; index += 32) {
        const batch = (await get(
          `${base}/scenes?ids=${encodeURIComponent(ids.slice(index, index + 32).join(','))}`,
        )) as { scenes: Scene[] };
        scenes.push(...batch.scenes);
      }
      if (!controller.signal.aborted) {
        const sorted = scenes.sort((a, b) => a.order - b.order);
        writeCachedScenes(stageId, { versionKey, scenes: sorted });
        setLoaded({ stageId, scenes: sorted });
      }
    })().catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [stageId, versionKey, retry]);
  if (!stageId) return null;
  const scenes =
    loaded?.stageId === stageId ? loaded.scenes : (readCachedScenes(stageId)?.scenes ?? []);
  const scene = scenes[Math.min(selected, scenes.length - 1)];
  return (
    <section className={styles.resultSection} aria-label={t('poetryGeneration.live.pages')}>
      <h3>
        {t('poetryGeneration.live.pages')} · {scenes.length}
      </h3>
      {error && (
        <p role="alert">
          {t('poetryGeneration.live.previewFailed')}{' '}
          <button className={styles.secondary} onClick={() => setRetry((value) => value + 1)}>
            {t('poetryGeneration.live.reload')}
          </button>
        </p>
      )}
      {!scene && !error && <p>{t('poetryGeneration.loading')}</p>}
      {scene && (
        <>
          <div className={styles.pageTabs} aria-label={t('poetryGeneration.live.pages')}>
            {scenes.map((item, index) => (
              <button
                type="button"
                key={item.id}
                className={styles.secondary}
                aria-pressed={item.id === scene.id}
                onClick={() => setSelected(index)}
              >
                {index + 1}. {item.title}
              </button>
            ))}
          </div>
          {scene.content.type === 'slide' && (
            <div className={styles.slidePreview}>
              <SlideThumbnail
                slide={scene.content.canvas}
                viewportRatio={0.5625}
                sceneId={scene.id}
              />
            </div>
          )}
          <details className={styles.resultCard}>
            <summary>{t('poetryGeneration.live.script')}</summary>
            {scene.actions
              ?.filter((action) => action.type === 'speech')
              .map((action) => (
                <p className={styles.prose} key={action.id}>
                  {action.text}
                </p>
              ))}
          </details>
        </>
      )}
    </section>
  );
}
