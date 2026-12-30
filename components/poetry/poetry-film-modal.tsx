'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import { Download, FileText, Loader2, Pause, Play, RotateCcw, X } from 'lucide-react';
import {
  buildPoetryFilmSrt,
  computePoetryFilmTimeline,
  FILM_CROSSFADE_MS,
  FILM_DEFAULT_SHOT_MS,
  FILM_END_CARD_MS,
  FILM_MAX_SHOT_MS,
  FILM_MIN_SHOT_MS,
  FILM_TITLE_CARD_MS,
  sanitizeFilmFilename,
  type PoetryFilmManifest,
  type PoetryFilmSegmentTiming,
} from '@/lib/poetry/film';
import { getCachedFilmClip, putCachedFilmClip } from '@/lib/poetry/film-clip-cache';
import { resolveAudioBlob } from '@/lib/media/resolve-audio-bytes';
import { resolveStoredBytes } from '@/lib/media/resolve-stored-bytes';
import { isConcreteMediaAddress } from '@/lib/media/resolve-media-ref';
import { useShijingBgmDuck } from './shijing-bgm-provider';
import styles from './poetry-film-modal.module.css';

export interface PoetryFilmModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly manifest: PoetryFilmManifest;
}

interface ResolvedAudioItem {
  readonly blob: Blob;
  readonly url: string;
  readonly durationMs: number;
}

interface ResolvedShotMedia {
  readonly shotIndex: number;
  readonly clipBlob: Blob;
  readonly clipUrl: string;
  readonly clipDurationMs: number;
  readonly audioItems: readonly ResolvedAudioItem[];
  readonly totalAudioMs: number;
  readonly targetDurationMs: number;
}

function probeMediaElementDurationMs(url: string, kind: 'video' | 'audio'): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(kind);
    el.preload = 'metadata';
    let settled = false;
    const finish = (value: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      el.removeAttribute('src');
      el.load();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 8000);
    el.onloadedmetadata = () =>
      finish(Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration * 1000) : null);
    el.onerror = () => finish(null);
    el.src = url;
  });
}

async function resolveClipBlob(stageId: string, videoRef: string): Promise<Blob | null> {
  if (!videoRef) return null;
  if (isConcreteMediaAddress(videoRef)) {
    try {
      const response = await fetch(videoRef);
      if (response.ok) {
        const blob = await response.blob();
        if (blob.size > 0) return blob;
      }
    } catch {
      // Fall through to pooled/stored resolver
    }
  }
  return resolveStoredBytes(videoRef, {
    stageId,
    loadCompatRow: true,
    compatRowCdnFallback: true,
    taskUrlFallback: true,
    fetchPolicy: { requireOk: true, requireNonEmpty: true },
  });
}

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function segmentOpacity(
  seg: PoetryFilmSegmentTiming,
  playheadMs: number,
  crossfadeMs: number,
  isFirst: boolean,
  isLast: boolean,
): number {
  if (playheadMs < seg.startMs || playheadMs > seg.endMs) return 0;
  let alpha = 1;
  if (crossfadeMs > 0) {
    if (!isFirst && playheadMs < seg.startMs + crossfadeMs) {
      alpha = Math.min(alpha, (playheadMs - seg.startMs) / crossfadeMs);
    }
    if (!isLast && playheadMs > seg.endMs - crossfadeMs) {
      alpha = Math.min(alpha, (seg.endMs - playheadMs) / crossfadeMs);
    }
  }
  return Math.max(0, Math.min(1, alpha));
}

export function PoetryFilmModal({ open, onOpenChange, manifest }: PoetryFilmModalProps) {
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [resolvedShots, setResolvedShots] = useState<ResolvedShotMedia[]>([]);
  const [serverExportAvailable, setServerExportAvailable] = useState<boolean | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);

  useShijingBgmDuck('poetry-film-modal', open && isPlaying);
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);

  const [exportingMp4, setExportingMp4] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState('');

  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);
  const activeAudioRef = useRef<{ shotIndex: number; audio: HTMLAudioElement } | null>(null);
  const playheadRef = useRef(0);
  const isPlayingRef = useRef(false);
  playheadRef.current = playheadMs;
  isPlayingRef.current = isPlaying;

  const stopActiveAudio = useCallback(() => {
    const current = activeAudioRef.current;
    if (!current) return;
    current.audio.onended = null;
    current.audio.pause();
    current.audio.currentTime = 0;
    activeAudioRef.current = null;
  }, []);

  // Probe server MP4 export capability + resolve all clip & narration blobs on open
  useEffect(() => {
    if (!open) {
      setIsPlaying(false);
      setPlayheadMs(0);
      setExportError('');
      setExportStatus('');
      stopActiveAudio();
      return;
    }

    let cancelled = false;
    const createdUrls: string[] = [];

    const loadAll = async () => {
      setLoadingMedia(true);
      setLoadError('');
      setExportError('');
      setResolvedShots([]);
      setPlayheadMs(0);
      setIsPlaying(false);

      fetch('/api/poetry/film/export')
        .then((res) => (res.ok ? res.json() : { available: false }))
        .then((data: { available?: boolean }) => {
          if (!cancelled) setServerExportAvailable(Boolean(data.available));
        })
        .catch(() => {
          if (!cancelled) setServerExportAvailable(false);
        });

      const settled = await Promise.all(
        manifest.shots.map(async (shot, i): Promise<ResolvedShotMedia | null> => {
          const cached = await getCachedFilmClip(manifest.stageId, shot.videoRef);
          if (cancelled) return null;

          let clipBlob: Blob;
          let clipUrl: string;
          let clipDurationMs: number;
          if (cached) {
            clipBlob = cached.blob;
            clipUrl = URL.createObjectURL(clipBlob);
            createdUrls.push(clipUrl);
            clipDurationMs = cached.durationMs;
          } else {
            const fetched = await resolveClipBlob(manifest.stageId, shot.videoRef);
            if (cancelled || !fetched) return null;
            clipBlob = fetched;
            clipUrl = URL.createObjectURL(clipBlob);
            createdUrls.push(clipUrl);
            clipDurationMs =
              (await probeMediaElementDurationMs(clipUrl, 'video')) ??
              shot.defaultDurationMs ??
              FILM_DEFAULT_SHOT_MS;
            if (cancelled) return null;
            void putCachedFilmClip(manifest.stageId, shot.videoRef, {
              blob: clipBlob,
              mediaKind: clipBlob.type.startsWith('image/') ? 'image' : 'video',
              durationMs: clipDurationMs,
            });
          }

          const audioItems: ResolvedAudioItem[] = [];
          let totalAudioMs = 0;
          for (const audioId of shot.audioIds) {
            const audioBlob = await resolveAudioBlob(audioId);
            if (cancelled) return null;
            if (!audioBlob) continue;
            const audioUrl = URL.createObjectURL(audioBlob);
            createdUrls.push(audioUrl);
            const durMs = (await probeMediaElementDurationMs(audioUrl, 'audio')) ?? 0;
            if (cancelled) return null;
            if (durMs > 0) {
              audioItems.push({ blob: audioBlob, url: audioUrl, durationMs: durMs });
              totalAudioMs += durMs;
            }
          }

          const targetDurationMs = Math.min(
            FILM_MAX_SHOT_MS,
            Math.max(
              FILM_MIN_SHOT_MS,
              Math.max(clipDurationMs, totalAudioMs > 0 ? totalAudioMs + 450 : 0),
            ),
          );

          return {
            shotIndex: i,
            clipBlob,
            clipUrl,
            clipDurationMs,
            audioItems,
            totalAudioMs,
            targetDurationMs,
          };
        }),
      );
      const results = settled.filter((item): item is ResolvedShotMedia => item !== null);

      if (cancelled) return;
      if (results.length === 0) {
        setLoadError('当前课堂暂未读取到已生成的分镜视频，请等待视频生成完成后重试。');
      }
      setResolvedShots(results);
      setLoadingMedia(false);
    };

    void loadAll();

    return () => {
      cancelled = true;
      stopActiveAudio();
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [open, manifest, stopActiveAudio]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !exportingMp4) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, exportingMp4, onOpenChange]);

  const hasAnyNarrationAudio = useMemo(
    () => resolvedShots.some((shot) => shot.audioItems.length > 0),
    [resolvedShots],
  );

  const shotDurationsMs = useMemo(
    () =>
      resolvedShots.map((shot) =>
        includeAudio && shot.totalAudioMs > 0
          ? shot.targetDurationMs
          : Math.min(FILM_MAX_SHOT_MS, Math.max(FILM_MIN_SHOT_MS, shot.clipDurationMs)),
      ),
    [resolvedShots, includeAudio],
  );

  const timeline = useMemo(
    () =>
      computePoetryFilmTimeline(shotDurationsMs, {
        titleCardMs: FILM_TITLE_CARD_MS,
        endCardMs: FILM_END_CARD_MS,
        crossfadeMs: FILM_CROSSFADE_MS,
      }),
    [shotDurationsMs],
  );

  const titleSeg = timeline.segments.find((s) => s.kind === 'title');
  const endSeg = timeline.segments.find((s) => s.kind === 'end');
  const shotSegs = useMemo(
    () => timeline.segments.filter((s) => s.kind === 'shot'),
    [timeline.segments],
  );

  // Determine primary active segment for subtitles & audio sync
  const activeSegment = useMemo(() => {
    const mid = playheadMs + 1;
    // Prefer the newer segment during crossfade overlap once halfway through the dissolve
    for (let i = timeline.segments.length - 1; i >= 0; i--) {
      const seg = timeline.segments[i];
      const threshold = i === 0 ? seg.startMs : seg.startMs + timeline.crossfadeMs * 0.45;
      if (mid >= threshold && playheadMs <= seg.endMs) {
        return seg;
      }
    }
    return timeline.segments[0] ?? null;
  }, [timeline, playheadMs]);

  const activeShotMedia =
    activeSegment?.kind === 'shot' ? resolvedShots[activeSegment.shotIndex] ?? null : null;
  const activeShotManifest =
    activeShotMedia !== null ? manifest.shots[activeShotMedia.shotIndex] ?? null : null;

  // Drive playback clock with requestAnimationFrame
  useEffect(() => {
    if (!isPlaying || timeline.totalDurationMs <= 0) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const delta = Math.min(120, Math.max(0, now - lastTs));
      lastTs = now;
      const next = playheadRef.current + delta;
      if (next >= timeline.totalDurationMs) {
        setPlayheadMs(timeline.totalDurationMs);
        setIsPlaying(false);
        return;
      }
      setPlayheadMs(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, timeline.totalDurationMs]);

  // Keep visible <video> elements synced with the timeline clock
  useEffect(() => {
    shotSegs.forEach((seg, idx) => {
      const video = videoRefs.current[idx];
      if (!video) return;
      const visible = playheadMs >= seg.startMs - 80 && playheadMs <= seg.endMs + 80;
      if (visible) {
        const localSec = Math.max(0, (playheadMs - seg.startMs) / 1000);
        const clipSec =
          Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
        const targetSec = localSec % clipSec;
        if (Math.abs(video.currentTime - targetSec) > 0.35) {
          try {
            video.currentTime = targetSec;
          } catch {
            // Seek ignored until video metadata is ready
          }
        }
        if (isPlaying && video.paused) {
          void video.play().catch(() => undefined);
        } else if (!isPlaying && !video.paused) {
          video.pause();
        }
      } else if (!video.paused) {
        video.pause();
      }
    });
  }, [playheadMs, isPlaying, shotSegs]);

  // Sync sequential narration audio when entering a shot during playback
  const activeShotIndex = activeSegment?.kind === 'shot' ? activeSegment.shotIndex : -1;
  useEffect(() => {
    if (!isPlaying || !includeAudio || activeShotIndex < 0) {
      stopActiveAudio();
      return;
    }

    const shot = resolvedShots[activeShotIndex];
    if (!shot || shot.audioItems.length === 0) {
      stopActiveAudio();
      return;
    }

    if (activeAudioRef.current?.shotIndex === activeShotIndex) {
      return;
    }

    stopActiveAudio();
    const seg = shotSegs[activeShotIndex];
    let offsetMs = Math.max(0, playheadRef.current - (seg?.startMs ?? 0) - 200);
    let trackIndex = 0;
    while (
      trackIndex < shot.audioItems.length &&
      offsetMs >= shot.audioItems[trackIndex].durationMs
    ) {
      offsetMs -= shot.audioItems[trackIndex].durationMs;
      trackIndex += 1;
    }
    if (trackIndex >= shot.audioItems.length) return;

    let cancelled = false;
    const playTrack = (idx: number, seekMs: number) => {
      if (cancelled || !isPlayingRef.current || idx >= shot.audioItems.length) return;
      const audio = new Audio(shot.audioItems[idx].url);
      activeAudioRef.current = { shotIndex: activeShotIndex, audio };
      audio.onended = () => {
        if (!cancelled) playTrack(idx + 1, 0);
      };
      if (seekMs > 120) {
        audio.currentTime = seekMs / 1000;
      }
      void audio.play().catch(() => undefined);
    };

    playTrack(trackIndex, offsetMs);
    return () => {
      cancelled = true;
      stopActiveAudio();
    };
  }, [activeShotIndex, isPlaying, includeAudio, resolvedShots, shotSegs, stopActiveAudio]);

  const togglePlayback = () => {
    if (resolvedShots.length === 0) return;
    if (isPlaying) {
      setIsPlaying(false);
      stopActiveAudio();
      return;
    }
    if (playheadMs >= timeline.totalDurationMs - 80) {
      setPlayheadMs(0);
    }
    setIsPlaying(true);
  };

  const seekToMs = (ms: number) => {
    stopActiveAudio();
    setPlayheadMs(Math.max(0, Math.min(timeline.totalDurationMs, ms)));
  };

  const handleDownloadSrt = () => {
    if (resolvedShots.length === 0) return;
    const activeManifest: PoetryFilmManifest = {
      ...manifest,
      shots: resolvedShots.map((item) => manifest.shots[item.shotIndex]),
    };
    const srt = buildPoetryFilmSrt(activeManifest, shotDurationsMs, {
      titleCardMs: FILM_TITLE_CARD_MS,
      endCardMs: FILM_END_CARD_MS,
      crossfadeMs: FILM_CROSSFADE_MS,
    });
    const blob = new Blob([srt], { type: 'application/x-subrip;charset=utf-8' });
    saveAs(blob, `${sanitizeFilmFilename(manifest.title)}-诗境字幕.srt`);
  };

  const handleExportMp4 = async () => {
    if (exportingMp4 || resolvedShots.length === 0) return;
    setIsPlaying(false);
    stopActiveAudio();
    setExportingMp4(true);
    setExportError('');
    setExportStatus('正在整理全诗分镜视频与配音…');

    try {
      const formData = new FormData();
      const payloadShots = resolvedShots.map((item) => {
        const meta = manifest.shots[item.shotIndex];
        return {
          verseText: meta?.verseText ?? '',
          caption: meta?.caption ?? '',
          durationHintMs: Math.round(item.clipDurationMs),
          audioCount: includeAudio ? item.audioItems.length : 0,
        };
      });

      formData.append(
        'manifest',
        JSON.stringify({
          title: manifest.title,
          subtitle: manifest.subtitle,
          burnSubtitles,
          includeAudio: includeAudio && hasAnyNarrationAudio,
          shots: payloadShots,
        }),
      );

      resolvedShots.forEach((item, idx) => {
        const ext = item.clipBlob.type.includes('webm') ? 'webm' : 'mp4';
        formData.append(`clip_${idx}`, item.clipBlob, `clip_${idx}.${ext}`);
        if (includeAudio) {
          item.audioItems.forEach((audio, aIdx) => {
            const aExt = audio.blob.type.includes('wav')
              ? 'wav'
              : audio.blob.type.includes('ogg')
                ? 'ogg'
                : 'mp3';
            formData.append(`audio_${idx}_${aIdx}`, audio.blob, `audio_${idx}_${aIdx}.${aExt}`);
          });
        }
      });

      setExportStatus('正在拼接转场、压制古风诗句字幕与音频（约 5–15 秒）…');
      const response = await fetch('/api/poetry/film/export', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errPayload?.error || '成片合成失败，请稍后重试。');
      }

      const mp4Blob = await response.blob();
      if (mp4Blob.size === 0) {
        throw new Error('合成结果为空，请重试。');
      }
      saveAs(mp4Blob, `${sanitizeFilmFilename(manifest.title)}-诗境成片.mp4`);
      setExportStatus('完整 MP4 已合成并开始下载');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : '成片合成失败，请稍后重试。');
      setExportStatus('');
    } finally {
      setExportingMp4(false);
    }
  };

  if (!open) return null;

  const titleAlpha = titleSeg
    ? segmentOpacity(titleSeg, playheadMs, timeline.crossfadeMs, true, false)
    : 0;
  const endAlpha = endSeg
    ? segmentOpacity(endSeg, playheadMs, timeline.crossfadeMs, false, true)
    : 0;
  const showSubtitle =
    burnSubtitles &&
    activeSegment?.kind === 'shot' &&
    activeShotManifest &&
    activeShotManifest.verseText;
  const atEnd = timeline.totalDurationMs > 0 && playheadMs >= timeline.totalDurationMs - 80;

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !exportingMp4) onOpenChange(false);
      }}
    >
      <section
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={`${manifest.title} 诗境完整成片`}
        lang="zh-CN"
      >
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <span className={styles.sealBadge} aria-hidden="true">
              影
            </span>
            <div className={styles.titleGroup}>
              <h2 className={styles.title}>{manifest.title} · 诗境成片</h2>
              <p className={styles.subtitle}>
                共 {manifest.shots.length} 段分镜 · 自动串联淡入淡出转场、古风诗句字幕
                {hasAnyNarrationAudio ? '与朗诵讲解音频' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="关闭诗境成片"
            disabled={exportingMp4}
            onClick={() => onOpenChange(false)}
          >
            <X size={18} />
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.stageWrap}>
            {/* Title Card */}
            <div
              className={styles.paperCard}
              style={{ opacity: titleAlpha, zIndex: titleAlpha > 0 ? 4 : 0 }}
            >
              <span className={styles.cardKicker}>诗 境 · 声 画 成 片</span>
              <h3 className={styles.cardMainTitle}>{manifest.title}</h3>
              <span className={styles.cardRule} aria-hidden="true" />
              {manifest.subtitle && <span className={styles.cardSub}>{manifest.subtitle}</span>}
              <span className={styles.cardSeal} aria-hidden="true">
                诗境
              </span>
            </div>

            {/* Shot Video Layers (cross-dissolve capable) */}
            {resolvedShots.map((shot, idx) => {
              const seg = shotSegs[idx];
              const alpha = seg
                ? segmentOpacity(seg, playheadMs, timeline.crossfadeMs, false, false)
                : 0;
              return (
                <video
                  key={shot.clipUrl}
                  ref={(node) => {
                    videoRefs.current[idx] = node;
                  }}
                  src={shot.clipUrl}
                  className={styles.videoLayer}
                  style={{ opacity: alpha, zIndex: alpha > 0 ? 2 : 0 }}
                  muted
                  loop
                  playsInline
                  preload="auto"
                />
              );
            })}

            {/* End Card */}
            <div
              className={styles.paperCard}
              style={{ opacity: endAlpha, zIndex: endAlpha > 0 ? 4 : 0 }}
            >
              <span className={styles.cardSeal} aria-hidden="true">
                诗境
              </span>
              <h3 className={styles.cardMainTitle}>{manifest.title}</h3>
              <span className={styles.cardSub}>
                {manifest.subtitle ? `${manifest.subtitle} · 全诗终` : '全诗终'}
              </span>
            </div>

            {/* Antique Subtitle Overlay */}
            {showSubtitle && (
              <div className={styles.subtitleScrim}>
                {activeShotManifest.verseText && (
                  <div className={styles.subtitleVerse}>{activeShotManifest.verseText}</div>
                )}
              </div>
            )}

            {/* Center Play / Replay Overlay */}
            {!loadingMedia && !loadError && !isPlaying && (
              <button
                type="button"
                className={styles.centerOverlayBtn}
                aria-label={atEnd ? '重播完整成片' : '播放完整成片'}
                onClick={togglePlayback}
              >
                <span className={styles.centerPlayCircle}>
                  {atEnd ? <RotateCcw size={24} /> : <Play size={26} style={{ marginLeft: 3 }} />}
                </span>
              </button>
            )}

            {loadingMedia && (
              <div className={styles.loadingOverlay}>
                <Loader2 size={24} className={styles.spin} />
                <span>正在载入全诗分镜视频与音轨…</span>
              </div>
            )}
          </div>

          {loadError && <p className={styles.errorNote}>{loadError}</p>}

          {/* Playback transport */}
          <div className={styles.transport}>
            <button
              type="button"
              className={styles.playBtn}
              aria-label={isPlaying ? '暂停' : atEnd ? '重播' : '播放'}
              disabled={loadingMedia || resolvedShots.length === 0}
              onClick={togglePlayback}
            >
              {isPlaying ? (
                <Pause size={16} />
              ) : atEnd ? (
                <RotateCcw size={16} />
              ) : (
                <Play size={16} style={{ marginLeft: 2 }} />
              )}
            </button>
            <input
              type="range"
              className={styles.scrubber}
              min={0}
              max={Math.max(1, timeline.totalDurationMs)}
              step={50}
              value={Math.min(playheadMs, timeline.totalDurationMs)}
              disabled={loadingMedia || resolvedShots.length === 0}
              aria-label="成片播放进度"
              onChange={(e) => seekToMs(Number(e.target.value))}
            />
            <span className={styles.timeReadout}>
              {formatTime(playheadMs)} / {formatTime(timeline.totalDurationMs)}
            </span>
          </div>

          {/* Clickable Shot Strip */}
          {resolvedShots.length > 0 && (
            <div className={styles.shotStrip} role="list" aria-label="分镜目录">
              {titleSeg && (
                <button
                  type="button"
                  className={styles.shotPill}
                  data-active={activeSegment?.kind === 'title'}
                  onClick={() => seekToMs(titleSeg.startMs)}
                >
                  片头
                </button>
              )}
              {shotSegs.map((seg, idx) => {
                const shotMeta = manifest.shots[resolvedShots[idx].shotIndex];
                const label = (shotMeta?.caption || shotMeta?.verseText || `第 ${idx + 1} 镜`).slice(
                  0,
                  14,
                );
                return (
                  <button
                    key={shotMeta?.id ?? idx}
                    type="button"
                    className={styles.shotPill}
                    data-active={activeSegment?.kind === 'shot' && activeSegment.shotIndex === idx}
                    onClick={() => seekToMs(seg.startMs + Math.min(300, timeline.crossfadeMs))}
                  >
                    {String(idx + 1).padStart(2, '0')} · {label}
                  </button>
                );
              })}
              {endSeg && (
                <button
                  type="button"
                  className={styles.shotPill}
                  data-active={activeSegment?.kind === 'end'}
                  onClick={() => seekToMs(endSeg.startMs + Math.min(300, timeline.crossfadeMs))}
                >
                  尾声
                </button>
              )}
            </div>
          )}

          {exportError && <p className={styles.errorNote}>{exportError}</p>}
          {exportStatus && !exportError && <p className={styles.statusNote}>{exportStatus}</p>}

          <div className={styles.footer}>
            <div className={styles.toggles}>
              <label className={styles.toggleLabel}>
                <input
                  type="checkbox"
                  checked={burnSubtitles}
                  disabled={exportingMp4}
                  onChange={(e) => setBurnSubtitles(e.target.checked)}
                />
                <span>古风诗句字幕</span>
              </label>
              <label className={styles.toggleLabel}>
                <input
                  type="checkbox"
                  checked={includeAudio && hasAnyNarrationAudio}
                  disabled={exportingMp4 || !hasAnyNarrationAudio}
                  onChange={(e) => setIncludeAudio(e.target.checked)}
                />
                <span>朗诵/讲解音轨</span>
                {!loadingMedia && !hasAnyNarrationAudio && (
                  <span className={styles.toggleMuted}>（当前无配音，将导出纯画面）</span>
                )}
              </label>
            </div>

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={loadingMedia || resolvedShots.length === 0 || exportingMp4}
                onClick={handleDownloadSrt}
              >
                <FileText size={15} />
                下载字幕 (.srt)
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                disabled={
                  loadingMedia ||
                  resolvedShots.length === 0 ||
                  exportingMp4 ||
                  serverExportAvailable === false
                }
                title={
                  serverExportAvailable === false
                    ? '当前环境暂不支持成片合成，可先下载字幕或在课堂内完整播放'
                    : '合成并下载 720p H.264 完整成片 MP4'
                }
                onClick={() => void handleExportMp4()}
              >
                {exportingMp4 ? (
                  <>
                    <Loader2 size={15} className={styles.spin} />
                    正在合成 MP4…
                  </>
                ) : (
                  <>
                    <Download size={15} />
                    合成并下载完整 MP4
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
