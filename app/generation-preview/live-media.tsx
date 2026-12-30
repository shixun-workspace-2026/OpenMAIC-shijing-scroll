'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, ImageIcon, Film, CheckCircle2, Loader2 } from 'lucide-react';
import { useAssetUrl, useAssetUrlLease } from '@/lib/media/use-asset-url';
import type { RunView } from '@/lib/generation-run-client/types';
import { retryRunMedia } from '@/lib/generation-run-client/commands';
import {
  mediaStoryboard,
  mediaSlotStatus,
  isMediaGenerated,
  type StoryboardMediaSlot,
} from '@/lib/generation-run-client/media-storyboard';
import { extractPoetryFilmFromRun } from '@/lib/poetry/film';
import {
  getCachedFilmClip,
  peekCachedFilmClip,
  putCachedFilmClip,
} from '@/lib/poetry/film-clip-cache';
import { PoetryFilmModal } from '@/components/poetry/poetry-film-modal';
import styles from './generation-preview.module.css';

function directPoolAssetUrl(assetId: string | undefined): string | null {
  if (!assetId || !/^ast_[A-Za-z0-9_-]+$/u.test(assetId)) return null;
  return `/api/persistence/assets/${encodeURIComponent(assetId)}/content`;
}

function cachedImagePreviewUrl(assetId: string | undefined): string | null {
  if (!assetId || !/^ast_[A-Za-z0-9_-]+$/u.test(assetId)) return null;
  return `/api/poetry/cover/${encodeURIComponent(assetId)}`;
}

function MediaItem({ slot, view }: { slot: StoryboardMediaSlot; view: RunView }) {
  const item = view.media[slot.id],
    generated = isMediaGenerated(item);
  const directUrl = generated ? directPoolAssetUrl(item?.assetId) : null;
  const cachedImageUrl =
    generated && slot.mediaType === 'image' ? cachedImagePreviewUrl(item?.assetId) : null;
  const cachedPosterUrl = cachedImagePreviewUrl(item?.posterAssetId);
  // Only fall back to JS blob leasing for non-pool refs (e.g. legacy ids in tests);
  // pool assets stream directly via same-origin cookie URLs so large MP4s never
  // download eagerly in the background and starve image/SSE connections.
  const lease = useAssetUrlLease(generated && !directUrl ? item?.assetId : undefined);
  const leasedPoster = useAssetUrl(!cachedPosterUrl ? item?.posterAssetId : undefined);
  const url = directUrl ?? (lease.status === 'resolved' ? lease.url : null);
  const previewImageUrl = cachedImageUrl ?? url;
  const poster = cachedPosterUrl ?? leasedPoster;
  const cacheStageId = view.stageId || view.runId;
  const videoAssetId = slot.mediaType === 'video' && generated ? item?.assetId : undefined;
  const [cachedVideoUrl, setCachedVideoUrl] = useState<string | null>(null);
  const warmingCacheRef = useRef(false);

  // Reuse classroom two-tier video cache (memory LRU + IndexedDB) whenever
  // this shot has already been downloaded, so revisiting avoids re-fetching.
  useEffect(() => {
    if (!videoAssetId || !cacheStageId) {
      setCachedVideoUrl(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    const applyBlob = (blob: Blob) => {
      objectUrl = URL.createObjectURL(blob);
      setCachedVideoUrl(objectUrl);
    };
    const memHit = peekCachedFilmClip(cacheStageId, videoAssetId);
    if (memHit) {
      applyBlob(memHit.blob);
    } else {
      void getCachedFilmClip(cacheStageId, videoAssetId).then((idbHit) => {
        if (!cancelled && idbHit) applyBlob(idbHit.blob);
      });
    }
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [cacheStageId, videoAssetId]);

  const warmVideoCacheOnce = (durationSec: number) => {
    if (
      cachedVideoUrl ||
      warmingCacheRef.current ||
      !directUrl ||
      !videoAssetId ||
      !cacheStageId
    ) {
      return;
    }
    warmingCacheRef.current = true;
    const durationMs =
      Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec * 1000) : 5000;
    void fetch(directUrl)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (blob && blob.size > 0) {
          void putCachedFilmClip(cacheStageId, videoAssetId, {
            blob,
            mediaKind: 'video',
            durationMs,
          });
        }
      })
      .catch(() => {
        warmingCacheRef.current = false;
      });
  };
  const [retrying, setRetrying] = useState(false),
    [error, setError] = useState<string | null>(null);
  const status = mediaSlotStatus(slot, view.media);
  const active = item?.status === 'generating' && !generated;
  const retry = async () => {
    setRetrying(true);
    setError(null);
    try {
      await retryRunMedia(view, slot.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRetrying(false);
    }
  };
  return (
    <article
      className={styles.mediaCard}
      data-media-id={slot.id}
      data-media-status={item?.status ?? 'pending'}
    >
      <header className={styles.mediaCardHeading}>
        <h5>
          {slot.mediaType === 'image' ? (
            <ImageIcon size={14} aria-hidden="true" />
          ) : (
            <Film size={14} aria-hidden="true" />
          )}
          {slot.title}
        </h5>
        <span
          className={styles.mediaStatus}
          data-ready={generated}
          data-failed={item?.status === 'failed'}
        >
          {generated ? (
            <CheckCircle2 size={13} aria-hidden="true" />
          ) : active ? (
            <Loader2 size={13} className={styles.mediaSpinner} aria-hidden="true" />
          ) : null}
          {status}
        </span>
      </header>
      {url ? (
        slot.mediaType === 'image' ? (
          <a href={url} target="_blank" rel="noreferrer" aria-label={`查看${slot.title}`}>
            <img
              className={styles.mediaPreview}
              src={previewImageUrl ?? url}
              alt={slot.title}
              loading="lazy"
            />
          </a>
        ) : (
          <video
            className={styles.mediaPreview}
            src={cachedVideoUrl ?? url}
            poster={poster ?? undefined}
            controls
            preload="none"
            aria-label={slot.title}
            onCanPlayThrough={(event) => warmVideoCacheOnce(event.currentTarget.duration)}
          />
        )
      ) : (
        <div className={styles.mediaPlaceholder}>
          {slot.mediaType === 'image' ? (
            <ImageIcon size={26} aria-hidden="true" />
          ) : (
            <Film size={26} aria-hidden="true" />
          )}
          <span>
            {generated
              ? lease.status === 'missing'
                ? '素材暂不可用，请稍后重新打开'
                : '正在载入预览…'
              : status}
          </span>
        </div>
      )}
      {generated && item?.status === 'generating' && (
        <p className={styles.mediaNote}>素材已生成，正在整理课堂引用</p>
      )}
      {(item?.message || error) && (
        <p className={styles.mediaError} role="alert">
          {error ??
            (item?.errorCode === 'CONTENT_SENSITIVE' && slot.mediaType === 'image'
              ? '上游生图审核误拦截了该分镜提示词，点击下方按钮将自动柔化描述并重新生成。'
              : item?.message)}
        </p>
      )}
      {(item?.status === 'failed' || item?.status === 'disabled') &&
        (item.retryable !== false ||
          (slot.mediaType === 'image' &&
            item.errorCode === 'CONTENT_SENSITIVE' &&
            slot.id.startsWith('gen_img_poetry_'))) && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => void retry()}
            disabled={retrying}
          >
            {retrying
              ? '正在提交重试…'
              : item.errorCode === 'CONTENT_SENSITIVE'
                ? '优化提示词并重试'
                : `重试${slot.mediaType === 'image' ? '图片' : '视频'}`}
          </button>
        )}
    </article>
  );
}

export function LiveMedia({ view, visible = true }: { view: RunView; visible?: boolean }) {
  const [filmOpen, setFilmOpen] = useState(false),
    [referencesOpen, setReferencesOpen] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (visible) return;
    sectionRef.current?.querySelectorAll('video').forEach((video) => {
      if (!video.paused) video.pause();
    });
  }, [visible]);
  const board = useMemo(() => mediaStoryboard(view), [view]);
  const filmManifest = useMemo(() => extractPoetryFilmFromRun(view), [view]);
  const { shots, references, other, totals, unscheduled } = board;
  const visibleReferences =
    view.state === 'completed' ? references.filter((slot) => Boolean(slot.state)) : references;
  if (!shots.length && !visibleReferences.length && !other.length) return null;
  const filmReady = filmManifest.shots.length;
  const totalVideos = shots.length
    ? totals.videos
    : [...visibleReferences, ...other].filter((s) => s.mediaType === 'video').length;
  const hasStatic = shots.some((s) => s.method === 'still');
  const partial = filmReady < totalVideos || hasStatic;
  return (
    <section ref={sectionRef} className={styles.resultSection} aria-label="分镜制作进度">
      <div className={styles.mediaSectionHeading}>
        <div>
          <h3>{shots.length ? '分镜制作进度' : '生成素材'}</h3>
          <p className={styles.contextNote}>
            {shots.length
              ? '按策划分镜排列，每个镜头先有画面，再生成运动。'
              : '按制作清单排列，已生成素材可直接预览。'}
          </p>
        </div>
        {shots.length > 0 && (
          <div className={styles.mediaCounts} aria-label="素材完成数量">
            <span>
              分镜图 {totals.imagesReady}/{totals.images}
            </span>
            <span>
              视频 {totals.videosReady}/{totals.videos}
            </span>
          </div>
        )}
      </div>
      {unscheduled.length > 0 && (
        <p className={styles.mediaError} role="alert">
          当前方案有素材未加入生成任务，尚未全部完成。这些素材不会自动开始生成。
        </p>
      )}
      {shots.map((shot) => (
        <section
          key={shot.id}
          data-shot-id={shot.id}
          className={styles.storyboardShot}
          aria-label={`分镜 ${shot.index}`}
        >
          <header className={styles.shotHeading}>
            <span className={styles.shotNumber}>{String(shot.index).padStart(2, '0')}</span>
            <div>
              <h4>
                分镜 {shot.index}
                {shot.verses.length ? ` · ${shot.verses.join('')}` : ''}
              </h4>
              <p>{shot.description}</p>
            </div>
            <span className={styles.shotMethod}>
              {shot.method === 'still'
                ? '静态画面'
                : shot.method === 'pan-zoom'
                  ? '视频片段'
                  : 'AI 动态镜头'}
            </span>
          </header>
          <div className={styles.shotColumns}>
            <div className={styles.shotImages}>
              {shot.images.map((image) => (
                <MediaItem key={image.id} slot={image} view={view} />
              ))}
            </div>
            {shot.video ? (
              <MediaItem key={shot.video.id} slot={shot.video} view={view} />
            ) : (
              <div className={styles.stillExplanation}>
                <ImageIcon size={24} aria-hidden="true" />
                <strong>静态画面</strong>
                <p>直接使用本镜分镜图，无需生成视频。</p>
              </div>
            )}
          </div>
        </section>
      ))}
      {visibleReferences.length > 0 && (
        <details
          className={styles.mediaReferences}
          onToggle={(e) => setReferencesOpen(e.currentTarget.open)}
        >
          <summary>
            角色与参考素材（{visibleReferences.length} 张）
            <span>
              {visibleReferences.filter((s) => isMediaGenerated(s.state)).length} 张已生成
            </span>
          </summary>
          <p className={styles.contextNote}>用于统一人物外形和画风；共享素材只生成一次。</p>
          {referencesOpen && (
            <div className={styles.assetGrid}>
              {visibleReferences.map((slot) => (
                <MediaItem key={slot.id} slot={slot} view={view} />
              ))}
            </div>
          )}
        </details>
      )}
      {other.length > 0 && (
        <section className={styles.otherMedia} aria-label={shots.length ? '其他素材' : '素材清单'}>
          {shots.length > 0 && <h4>其他素材</h4>}
          <div className={styles.assetGrid}>
            {other.map((slot) => (
              <MediaItem key={slot.id} slot={slot} view={view} />
            ))}
          </div>
        </section>
      )}
      {filmReady > 0 && (
        <div className={styles.filmAction}>
          <div>
            <strong>
              {filmManifest.title} · {partial ? '已完成视频片段' : '视频成片'}
            </strong>
            <p>
              已就绪 {filmReady}/{Math.max(filmReady, totalVideos)} 段视频
              {hasStatic
                ? '，静态画面可在上方单独预览。'
                : partial
                  ? unscheduled.length > 0
                    ? '，其余镜头未安排生成。'
                    : view.state === 'completed'
                      ? '，其余镜头尚未生成完成。'
                      : '，后续镜头仍在制作中。'
                  : '，可连播预览或下载 MP4。'}
            </p>
          </div>
          <button type="button" className={styles.primary} onClick={() => setFilmOpen(true)}>
            <Clapperboard size={15} aria-hidden="true" />
            {partial ? '预览 / 下载已完成视频' : '预览 / 下载成片'}
          </button>
        </div>
      )}
      {filmReady > 0 && (
        <PoetryFilmModal open={filmOpen} onOpenChange={setFilmOpen} manifest={filmManifest} />
      )}
    </section>
  );
}
