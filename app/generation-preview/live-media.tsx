'use client';

import { useMemo, useState } from 'react';
import { Clapperboard } from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useAssetUrl } from '@/lib/media/use-asset-url';
import type { RunMediaView, RunView } from '@/lib/generation-run-client/types';
import { retryRunMedia } from '@/lib/generation-run-client/commands';
import { extractPoetryFilmFromRun } from '@/lib/poetry/film';
import { PoetryFilmModal } from '@/components/poetry/poetry-film-modal';
import styles from './generation-preview.module.css';

function MediaItem({
  id,
  item,
  index,
  view,
}: {
  id: string;
  item: RunMediaView;
  index: number;
  view: RunView;
}) {
  const { t } = useI18n();
  const url = useAssetUrl(item.assetId);
  const poster = useAssetUrl(item.posterAssetId);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = t(
    item.mediaType === 'image'
      ? 'poetryGeneration.live.imageTitle'
      : 'poetryGeneration.live.videoTitle',
    { index },
  );
  const retry = async () => {
    setRetrying(true);
    setError(null);
    try {
      await retryRunMedia(view, id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRetrying(false);
    }
  };
  return (
    <article className={styles.resultCard} data-media-status={item.status}>
      <h4>{title}</h4>
      {url ? (
        item.mediaType === 'image' ? (
          <a href={url} target="_blank" rel="noreferrer" aria-label={title}>
            {/* Generated owner assets use URL leases, including blob URLs. */}
            <img className={styles.mediaPreview} src={url} alt={title} loading="lazy" />
          </a>
        ) : (
          <video
            className={styles.mediaPreview}
            src={url}
            poster={poster ?? undefined}
            controls
            preload="metadata"
          />
        )
      ) : (
        <p>{t(`poetryGeneration.live.mediaStates.${item.status}`)}</p>
      )}
      {(item.message || error) && <p role="alert">{error ?? item.message}</p>}
      {(item.status === 'failed' || item.status === 'disabled') && item.retryable !== false && (
        <button
          type="button"
          className={styles.secondary}
          onClick={() => void retry()}
          disabled={retrying}
        >
          {t(retrying ? 'poetryGeneration.running' : 'poetryGeneration.live.retryMedia')}
        </button>
      )}
    </article>
  );
}

export function LiveMedia({ view }: { view: RunView }) {
  const { t } = useI18n();
  const [filmOpen, setFilmOpen] = useState(false);
  const entries = Object.entries(view.media);
  const filmManifest = useMemo(() => extractPoetryFilmFromRun(view), [view]);
  if (!entries.length) return null;
  const readyVideos = filmManifest.shots.length;
  const totalVideos = entries.filter(([, item]) => item.mediaType === 'video').length;
  return (
    <section className={styles.resultSection} aria-label={t('poetryGeneration.live.media')}>
      <h3>{t('poetryGeneration.live.media')}</h3>
      <p className={styles.contextNote}>{t('poetryGeneration.live.mediaHint')}</p>
      {readyVideos > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 14,
            padding: '12px 16px',
            borderRadius: 12,
            border: '1px solid #dedfd7',
            background: '#fffdf8',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <strong style={{ fontSize: 14, color: '#28352f' }}>
              {filmManifest.title} · 诗境完整成片（已就绪 {readyVideos}/{Math.max(readyVideos, totalVideos)} 镜）
            </strong>
            <span style={{ fontSize: 12, color: '#69746e' }}>
              自动按分镜顺序拼接淡入淡出转场与古风诗句字幕，支持在线连播与下载完整 MP4
            </span>
          </div>
          <button
            type="button"
            className={styles.primary}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            onClick={() => setFilmOpen(true)}
          >
            <Clapperboard size={15} aria-hidden="true" />
            预览 / 下载完整成片
          </button>
        </div>
      )}
      <div className={styles.assetGrid}>
        {entries.map(([id, item], index) => (
          <MediaItem key={id} id={id} item={item} index={index + 1} view={view} />
        ))}
      </div>
      {readyVideos > 0 && (
        <PoetryFilmModal open={filmOpen} onOpenChange={setFilmOpen} manifest={filmManifest} />
      )}
    </section>
  );
}
