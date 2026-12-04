'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveAs } from 'file-saver';
import {
  ArrowRight,
  BookOpen,
  Download,
  FileText,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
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
import { db } from '@/lib/device-storage/database';
import { resolveAudioBlob } from '@/lib/media/resolve-audio-bytes';
import { poems as catalogPoems } from '@/lib/poetry/catalog';
import { poetBioHref } from '@/lib/poetry/author-types';
import {
  getYunjianPersona,
  readYunjianPersona,
  YUNJIAN_PERSONA_EVENT,
  YUNJIAN_PERSONA_STORAGE_KEY,
  type YunjianPersona,
} from '@/lib/poetry/yunjian';
import { useShijingBgmDuck } from './shijing-bgm-provider';
import { resolveStoredBytes } from '@/lib/media/resolve-stored-bytes';
import { isConcreteMediaAddress } from '@/lib/media/resolve-media-ref';
import styles from './poetry-recitation-stage.module.css';

export type RecitationAudioMode = 'recitation' | 'lecture' | 'muted';

export interface PoetryRecitationContext {
  readonly title: string;
  readonly subtitle: string;
  readonly phase: 'title' | 'shot' | 'end';
  readonly shotIndex: number;
  readonly shotCount: number;
  readonly verseText: string;
  readonly caption: string;
  readonly narrationText: string;
}

export interface PoetryRecitationStageProps {
  readonly manifest: PoetryFilmManifest;
  readonly active: boolean;
  readonly ttsEnabled: boolean;
  readonly ttsProviderId?: string;
  readonly pauseRequest: number;
  readonly togglePlayRequest?: number;
  readonly seekToShotRequest?: { readonly shotIndex: number; readonly nonce: number } | null;
  readonly onPlayingChange: (playing: boolean) => void;
  readonly onContextChange: (context: PoetryRecitationContext) => void;
  readonly onSwitchToLecture: () => void;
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
  readonly lectureAudio: readonly ResolvedAudioItem[];
  readonly lectureAudioMs: number;
}

function simpleTextHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

function recitationCacheKey(
  stageId: string,
  shotIndex: number,
  text: string,
  persona: YunjianPersona,
): string {
  return `poetry-recite:${stageId}:${shotIndex}:${persona}:${simpleTextHash(text)}`;
}

function base64ToBlob(base64: string, format: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const mime =
    format === 'wav'
      ? 'audio/wav'
      : format === 'ogg'
        ? 'audio/ogg'
        : format === 'webm'
          ? 'audio/webm'
          : 'audio/mpeg';
  return new Blob([bytes], { type: mime });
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

export function PoetryRecitationStage({
  manifest,
  active,
  ttsEnabled,
  ttsProviderId,
  pauseRequest,
  togglePlayRequest = 0,
  seekToShotRequest = null,
  onPlayingChange,
  onContextChange,
  onSwitchToLecture,
}: PoetryRecitationStageProps) {
  const isBrowserNativeTts = ttsProviderId === 'browser-native-tts';
  const [serverTtsUnsupported, setServerTtsUnsupported] = useState(false);
  const useBrowserSpeech = isBrowserNativeTts || serverTtsUnsupported;
  const [yunjianPersona, setYunjianPersona] = useState<YunjianPersona>('female');
  const personaProfile = getYunjianPersona(yunjianPersona);
  const [loadingMedia, setLoadingMedia] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [resolvedShots, setResolvedShots] = useState<ResolvedShotMedia[]>([]);
  const [recitationAudioByShot, setRecitationAudioByShot] = useState<
    Record<number, ResolvedAudioItem>
  >({});
  const [synthesizingRecitation, setSynthesizingRecitation] = useState(false);
  const [recitationNotice, setRecitationNotice] = useState('');
  const [serverExportAvailable, setServerExportAvailable] = useState<boolean | null>(null);

  const [audioMode, setAudioMode] = useState<RecitationAudioMode>(
    ttsEnabled ? 'recitation' : 'lecture',
  );
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);

  useShijingBgmDuck('poetry-recitation-stage', active && isPlaying);

  const [exportingMp4, setExportingMp4] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState('');

  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);
  const activeAudioRef = useRef<{
    shotIndex: number;
    mode: RecitationAudioMode;
    persona: YunjianPersona;
    audio: HTMLAudioElement;
  } | null>(null);
  const playheadRef = useRef(0);
  const isPlayingRef = useRef(false);
  const onPlayingChangeRef = useRef(onPlayingChange);
  const onContextChangeRef = useRef(onContextChange);
  playheadRef.current = playheadMs;
  isPlayingRef.current = isPlaying;
  onPlayingChangeRef.current = onPlayingChange;
  onContextChangeRef.current = onContextChange;

  const lastSpokenKeyRef = useRef<string | null>(null);

  // Sync live Female <-> Male Yunjian persona so recitation TTS voice switches immediately
  useEffect(() => {
    const sync = () => setYunjianPersona(readYunjianPersona());
    const initTimer = window.setTimeout(sync, 0);
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<YunjianPersona>).detail;
      setYunjianPersona(detail === 'male' ? 'male' : 'female');
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === YUNJIAN_PERSONA_STORAGE_KEY) sync();
    };
    window.addEventListener(YUNJIAN_PERSONA_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener(YUNJIAN_PERSONA_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const stopActiveAudio = useCallback(() => {
    const current = activeAudioRef.current;
    if (current) {
      current.audio.onended = null;
      current.audio.pause();
      current.audio.currentTime = 0;
      activeAudioRef.current = null;
    }
    lastSpokenKeyRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  // Load clip blobs + existing lecture narration blobs + cached recitation audio
  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];

    const loadAll = async () => {
      setLoadingMedia(true);
      setLoadError('');
      setResolvedShots([]);
      setRecitationAudioByShot({});
      setRecitationNotice('');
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

      const results: ResolvedShotMedia[] = [];

      for (let i = 0; i < manifest.shots.length; i++) {
        const shot = manifest.shots[i];
        const clipBlob = await resolveClipBlob(manifest.stageId, shot.videoRef);
        if (cancelled) return;
        if (!clipBlob) continue;

        const clipUrl = URL.createObjectURL(clipBlob);
        createdUrls.push(clipUrl);
        const clipDurationMs =
          (await probeMediaElementDurationMs(clipUrl, 'video')) ??
          shot.defaultDurationMs ??
          FILM_DEFAULT_SHOT_MS;
        if (cancelled) return;

        const lectureAudio: ResolvedAudioItem[] = [];
        let lectureAudioMs = 0;
        for (const audioId of shot.audioIds) {
          const audioBlob = await resolveAudioBlob(audioId);
          if (cancelled) return;
          if (!audioBlob) continue;
          const audioUrl = URL.createObjectURL(audioBlob);
          createdUrls.push(audioUrl);
          const durMs = (await probeMediaElementDurationMs(audioUrl, 'audio')) ?? 0;
          if (cancelled) return;
          if (durMs > 0) {
            lectureAudio.push({ blob: audioBlob, url: audioUrl, durationMs: durMs });
            lectureAudioMs += durMs;
          }
        }

        results.push({
          shotIndex: i,
          clipBlob,
          clipUrl,
          clipDurationMs,
          lectureAudio,
          lectureAudioMs,
        });
      }

      if (cancelled) return;
      if (results.length === 0) {
        setLoadError('当前课堂暂未读取到已生成的分镜视频。');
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
  }, [manifest, stopActiveAudio]);

  // Load cached recitation audio for the active Yunjian persona (female: Serena / male: Moon),
  // and synthesize any missing shots once via server TTS (cached in IndexedDB per persona).
  useEffect(() => {
    if (loadingMedia || resolvedShots.length === 0) return;

    let cancelled = false;
    const createdUrls: string[] = [];
    const activePersona = yunjianPersona;
    const activeVoice = ttsProviderId === 'qwen-tts' ? personaProfile.qwenVoice : undefined;

    const loadAndSynthesize = async () => {
      stopActiveAudio();
      const cachedMap: Record<number, ResolvedAudioItem> = {};
      const missing: Array<{ shot: ResolvedShotMedia; idx: number; verse: string }> = [];

      for (let idx = 0; idx < resolvedShots.length; idx += 1) {
        if (cancelled) return;
        const shot = resolvedShots[idx];
        const verse = manifest.shots[shot.shotIndex]?.verseText.trim() ?? '';
        if (!verse) continue;

        let loaded = false;
        try {
          const cacheId = recitationCacheKey(manifest.stageId, shot.shotIndex, verse, activePersona);
          const cached = await db.audioFiles.get(cacheId);
          if (cached?.blob && cached.blob.size > 0) {
            const url = URL.createObjectURL(cached.blob);
            createdUrls.push(url);
            const durMs =
              (await probeMediaElementDurationMs(url, 'audio')) ??
              (cached.duration ? Math.round(cached.duration * 1000) : 0);
            if (durMs > 0 && !cancelled) {
              cachedMap[idx] = { blob: cached.blob, url, durationMs: durMs };
              loaded = true;
            }
          }
        } catch {
          // Ignore IndexedDB unavailability
        }
        if (!loaded) {
          missing.push({ shot, idx, verse });
        }
      }

      if (cancelled) return;
      setRecitationAudioByShot(cachedMap);

      if (
        !active ||
        audioMode !== 'recitation' ||
        !ttsEnabled ||
        useBrowserSpeech ||
        missing.length === 0
      ) {
        setRecitationNotice('');
        return;
      }

      setSynthesizingRecitation(true);
      setRecitationNotice(
        `正在生成${personaProfile.label}云间朗诵配音（首次生成后本地缓存）…`,
      );
      let anyFailed = false;

      for (const item of missing) {
        if (cancelled) return;
        const cacheId = recitationCacheKey(
          manifest.stageId,
          item.shot.shotIndex,
          item.verse,
          activePersona,
        );
        try {
          const response = await fetch('/api/generate/tts', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              text: item.verse,
              audioId: cacheId,
              ...(activeVoice ? { ttsVoice: activeVoice } : {}),
              ttsSpeed: 0.92,
            }),
          });
          if (!response.ok) {
            if (response.status === 400) {
              setServerTtsUnsupported(true);
              break;
            }
            anyFailed = true;
            continue;
          }
          const payload = (await response.json()) as {
            data?: { base64?: string; format?: string };
            base64?: string;
            format?: string;
          };
          const base64 = payload.data?.base64 ?? payload.base64;
          const format = payload.data?.format ?? payload.format ?? 'mp3';
          if (!base64) {
            anyFailed = true;
            continue;
          }
          const blob = base64ToBlob(base64, format);
          const url = URL.createObjectURL(blob);
          createdUrls.push(url);
          const durationMs = (await probeMediaElementDurationMs(url, 'audio')) ?? 3000;
          if (cancelled) return;

          try {
            await db.audioFiles.put({
              id: cacheId,
              stageId: manifest.stageId,
              blob,
              duration: durationMs / 1000,
              format,
              text: item.verse,
              createdAt: Date.now(),
            });
          } catch {
            // Cache write failure does not block playback
          }

          setRecitationAudioByShot((prev) => ({
            ...prev,
            [item.idx]: { blob, url, durationMs },
          }));
        } catch {
          anyFailed = true;
        }
      }

      if (!cancelled) {
        setSynthesizingRecitation(false);
        setRecitationNotice(
          anyFailed ? '部分诗句朗诵配音暂不可用，已自动切换为浏览器朗读。' : '',
        );
      }
    };

    void loadAndSynthesize();
    return () => {
      cancelled = true;
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [
    active,
    loadingMedia,
    resolvedShots,
    audioMode,
    ttsEnabled,
    useBrowserSpeech,
    manifest.stageId,
    manifest.shots,
    yunjianPersona,
    personaProfile.label,
    personaProfile.qwenVoice,
    ttsProviderId,
    stopActiveAudio,
  ]);

  const hasLectureAudio = useMemo(
    () => resolvedShots.some((shot) => shot.lectureAudio.length > 0),
    [resolvedShots],
  );
  const hasRecitationAudio = Object.keys(recitationAudioByShot).length > 0;

  // If TTS is disabled and user is on 'recitation' with no cached recitation, gracefully default
  useEffect(() => {
    if (loadingMedia || resolvedShots.length === 0) return;
    if (audioMode === 'recitation' && !ttsEnabled && !hasRecitationAudio) {
      setAudioMode(hasLectureAudio ? 'lecture' : 'muted');
    }
  }, [audioMode, ttsEnabled, hasRecitationAudio, hasLectureAudio, loadingMedia, resolvedShots.length]);

  const activeAudioTracksForShot = useCallback(
    (idx: number): readonly ResolvedAudioItem[] => {
      if (audioMode === 'muted') return [];
      if (audioMode === 'recitation') {
        const recite = recitationAudioByShot[idx];
        return recite ? [recite] : [];
      }
      return resolvedShots[idx]?.lectureAudio ?? [];
    },
    [audioMode, recitationAudioByShot, resolvedShots],
  );

  const shotDurationsMs = useMemo(
    () =>
      resolvedShots.map((shot, idx) => {
        const tracks = activeAudioTracksForShot(idx);
        const audioMs = tracks.reduce((sum, item) => sum + item.durationMs, 0);
        const target = Math.max(shot.clipDurationMs, audioMs > 0 ? audioMs + 450 : 0);
        return Math.min(FILM_MAX_SHOT_MS, Math.max(FILM_MIN_SHOT_MS, target));
      }),
    [resolvedShots, activeAudioTracksForShot],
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

  const activeSegment = useMemo(() => {
    const mid = playheadMs + 1;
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

  // Pause immediately whenever stage becomes inactive or parent requests pause (e.g. opening Yunjian)
  useEffect(() => {
    if (!active) {
      setIsPlaying(false);
      stopActiveAudio();
    }
  }, [active, stopActiveAudio]);

  useEffect(() => {
    if (pauseRequest <= 0) return;
    setIsPlaying(false);
    stopActiveAudio();
  }, [pauseRequest, stopActiveAudio]);

  useEffect(() => {
    if (togglePlayRequest <= 0 || !active || resolvedShots.length === 0) return;
    if (isPlayingRef.current) {
      setIsPlaying(false);
      stopActiveAudio();
      return;
    }
    if (playheadRef.current >= timeline.totalDurationMs - 80) {
      setPlayheadMs(0);
    }
    setIsPlaying(true);
  }, [togglePlayRequest, active, resolvedShots.length, timeline.totalDurationMs, stopActiveAudio]);

  useEffect(() => {
    if (!seekToShotRequest || !active || shotSegs.length === 0) return;
    const resolvedIdx = resolvedShots.findIndex(
      (item) => item.shotIndex === seekToShotRequest.shotIndex,
    );
    const seg = resolvedIdx >= 0 ? shotSegs[resolvedIdx] : shotSegs[seekToShotRequest.shotIndex];
    if (!seg) return;
    const targetMs = seg.startMs + Math.min(300, timeline.crossfadeMs);
    const raf = window.requestAnimationFrame(() => {
      stopActiveAudio();
      setPlayheadMs(Math.max(0, Math.min(timeline.totalDurationMs, targetMs)));
    });
    return () => window.cancelAnimationFrame(raf);
  }, [seekToShotRequest, active, resolvedShots, shotSegs, timeline.crossfadeMs, timeline.totalDurationMs, stopActiveAudio]);

  // Report live playing state & current paused verse/shot context to parent (for Yunjian)
  useEffect(() => {
    onPlayingChangeRef.current(active && isPlaying);
  }, [active, isPlaying]);

  useEffect(() => {
    onContextChangeRef.current({
      title: manifest.title,
      subtitle: manifest.subtitle,
      phase: activeSegment?.kind ?? 'title',
      shotIndex: activeSegment?.kind === 'shot' ? activeSegment.shotIndex : -1,
      shotCount: resolvedShots.length || manifest.shots.length,
      verseText: activeShotManifest?.verseText ?? '',
      caption: activeShotManifest?.caption ?? '',
      narrationText: activeShotManifest?.narrationText ?? '',
    });
  }, [manifest.title, manifest.subtitle, manifest.shots.length, activeSegment, activeShotManifest, resolvedShots.length]);

  // Playback clock
  useEffect(() => {
    if (!active || !isPlaying || timeline.totalDurationMs <= 0) return;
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
  }, [active, isPlaying, timeline.totalDurationMs]);

  // Sync <video> elements to timeline clock
  useEffect(() => {
    shotSegs.forEach((seg, idx) => {
      const video = videoRefs.current[idx];
      if (!video) return;
      const visible = active && playheadMs >= seg.startMs - 80 && playheadMs <= seg.endMs + 80;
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
  }, [active, playheadMs, isPlaying, shotSegs]);

  // Sync sequential audio tracks (or browser-native speech synthesis) per segment
  const activeShotIndex = activeSegment?.kind === 'shot' ? activeSegment.shotIndex : -1;
  const activePhase = activeSegment?.kind ?? 'title';
  useEffect(() => {
    if (!active || !isPlaying || audioMode === 'muted') {
      stopActiveAudio();
      return;
    }

    // Browser-native TTS fallback for pure poetry recitation (when server TTS is unavailable)
    if (audioMode === 'recitation' && useBrowserSpeech) {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const speakKey = `${activePhase}:${activeShotIndex}:${yunjianPersona}`;
      if (lastSpokenKeyRef.current === speakKey) return;

      const cleanTitle = manifest.title.replace(/[《》]/g, '').trim();
      const rawSub = (manifest.subtitle || '').trim();
      const cleanAuthor =
        rawSub && rawSub !== '诗境声画成片' ? rawSub : '';
      const textToRead =
        activePhase === 'title'
          ? cleanAuthor
            ? `${cleanTitle}，${cleanAuthor}`
            : cleanTitle
          : activePhase === 'shot'
            ? (manifest.shots[resolvedShots[activeShotIndex]?.shotIndex ?? -1]?.verseText ?? '')
            : '';

      window.speechSynthesis.cancel();
      lastSpokenKeyRef.current = speakKey;
      if (!textToRead.trim()) return;

      const utterance = new SpeechSynthesisUtterance(textToRead);
      utterance.lang = 'zh-CN';
      utterance.rate = 0.86;
      const voices = window.speechSynthesis.getVoices();
      const zhVoice =
        voices.find(
          (v) => /zh[-_]CN/i.test(v.lang) && personaProfile.browserVoicePattern.test(v.name),
        ) ??
        voices.find((v) => /zh[-_]CN/i.test(v.lang) && /Microsoft|Google/i.test(v.name)) ??
        voices.find((v) => /zh/i.test(v.lang));
      if (zhVoice) utterance.voice = zhVoice;
      window.speechSynthesis.speak(utterance);
      return;
    }

    if (activeShotIndex < 0) {
      stopActiveAudio();
      return;
    }
    const tracks = activeAudioTracksForShot(activeShotIndex);
    if (tracks.length === 0) {
      stopActiveAudio();
      return;
    }
    if (
      activeAudioRef.current?.shotIndex === activeShotIndex &&
      activeAudioRef.current?.mode === audioMode &&
      activeAudioRef.current?.persona === yunjianPersona
    ) {
      return;
    }

    stopActiveAudio();
    const seg = shotSegs[activeShotIndex];
    let offsetMs = Math.max(0, playheadRef.current - (seg?.startMs ?? 0) - 200);
    let trackIndex = 0;
    while (trackIndex < tracks.length && offsetMs >= tracks[trackIndex].durationMs) {
      offsetMs -= tracks[trackIndex].durationMs;
      trackIndex += 1;
    }
    if (trackIndex >= tracks.length) return;

    let cancelled = false;
    const playTrack = (idx: number, seekMs: number) => {
      if (cancelled || !isPlayingRef.current || idx >= tracks.length) return;
      const audio = new Audio(tracks[idx].url);
      activeAudioRef.current = {
        shotIndex: activeShotIndex,
        mode: audioMode,
        persona: yunjianPersona,
        audio,
      };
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
  }, [
    active,
    activePhase,
    activeShotIndex,
    isPlaying,
    audioMode,
    useBrowserSpeech,
    yunjianPersona,
    personaProfile.browserVoicePattern,
    activeAudioTracksForShot,
    manifest.title,
    manifest.subtitle,
    manifest.shots,
    resolvedShots,
    shotSegs,
    stopActiveAudio,
  ]);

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
    setExportStatus('正在整理全诗分镜与当前音轨…');

    try {
      const formData = new FormData();
      const tracksPerShot = resolvedShots.map((_, idx) => activeAudioTracksForShot(idx));
      const anyAudio = audioMode !== 'muted' && tracksPerShot.some((tracks) => tracks.length > 0);

      formData.append(
        'manifest',
        JSON.stringify({
          title: manifest.title,
          subtitle: manifest.subtitle,
          burnSubtitles,
          includeAudio: anyAudio,
          shots: resolvedShots.map((item, idx) => {
            const meta = manifest.shots[item.shotIndex];
            return {
              verseText: meta?.verseText ?? '',
              caption: meta?.caption ?? '',
              durationHintMs: Math.round(item.clipDurationMs),
              audioCount: anyAudio ? tracksPerShot[idx].length : 0,
            };
          }),
        }),
      );

      resolvedShots.forEach((item, idx) => {
        const ext = item.clipBlob.type.includes('webm') ? 'webm' : 'mp4';
        formData.append(`clip_${idx}`, item.clipBlob, `clip_${idx}.${ext}`);
        if (anyAudio) {
          tracksPerShot[idx].forEach((audio, aIdx) => {
            const aExt = audio.blob.type.includes('wav')
              ? 'wav'
              : audio.blob.type.includes('ogg')
                ? 'ogg'
                : 'mp3';
            formData.append(`audio_${idx}_${aIdx}`, audio.blob, `audio_${idx}_${aIdx}.${aExt}`);
          });
        }
      });

      setExportStatus('正在合成转场与古风字幕（约 5–12 秒）…');
      const response = await fetch('/api/poetry/film/export', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errPayload?.error || '成片合成失败，请稍后重试。');
      }
      const mp4Blob = await response.blob();
      if (mp4Blob.size === 0) throw new Error('合成结果为空，请重试。');
      saveAs(mp4Blob, `${sanitizeFilmFilename(manifest.title)}-诗境成片.mp4`);
      setExportStatus('完整 MP4 已合成并开始下载');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : '成片合成失败，请稍后重试。');
      setExportStatus('');
    } finally {
      setExportingMp4(false);
    }
  };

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
    (activeShotManifest.verseText || activeShotManifest.caption);
  const atEnd = timeline.totalDurationMs > 0 && playheadMs >= timeline.totalDurationMs - 80;

  return (
    <div
      className={`${styles.stageRoot} dark:bg-gray-900`}
      style={active ? undefined : { display: 'none' }}
      aria-hidden={!active}
      lang="zh-CN"
    >
      {/* Decorative Song-style gongbi corner accents (top-left willow, top-right sparse plum) */}
      <img
        src="/poetry/stage/willow-tl.png"
        alt=""
        aria-hidden="true"
        className={styles.cornerWillow}
        draggable={false}
      />
      <img
        src="/poetry/stage/plum-tr.png"
        alt=""
        aria-hidden="true"
        className={styles.cornerPlum}
        draggable={false}
      />

      <div className={styles.stageInner}>
        <div
          className={styles.cinemaFrame}
          onClick={() => {
            if (!loadingMedia && !loadError && isPlaying) togglePlayback();
          }}
        >
          {/* Corner badge */}
          <span className={styles.stageCornerBadge}>
            <span className={styles.badgeDot} aria-hidden="true" />
            {activeSegment?.kind === 'shot'
              ? `完整朗诵 · 第 ${activeSegment.shotIndex + 1}/${resolvedShots.length} 镜`
              : activeSegment?.kind === 'end'
                ? '全诗终'
                : `${manifest.title} · 完整朗诵`}
          </span>

          {/* Title Card */}
          <div
            className={styles.paperCard}
            style={{ opacity: titleAlpha, zIndex: titleAlpha > 0 ? 4 : 0 }}
          >
            <span className={styles.cardKicker}>诗 境 · 完 整 朗 诵</span>
            <h2 className={styles.cardMainTitle}>{manifest.title}</h2>
            <span className={styles.cardRule} aria-hidden="true" />
            {manifest.subtitle && <span className={styles.cardSub}>{manifest.subtitle}</span>}
            <span className={styles.cardSeal} aria-hidden="true">
              诗境
            </span>
          </div>

          {/* Video Layers */}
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
            <h2 className={styles.cardMainTitle}>{manifest.title}</h2>
            <span className={styles.cardSub}>
              {manifest.subtitle ? `${manifest.subtitle} · 全诗终` : '全诗终'}
            </span>
          </div>

          {/* Antique Subtitles */}
          {showSubtitle && (
            <div className={styles.subtitleScrim}>
              {activeShotManifest.verseText && (
                <div className={styles.subtitleVerse}>{activeShotManifest.verseText}</div>
              )}
              {activeShotManifest.caption &&
                activeShotManifest.caption !== activeShotManifest.verseText && (
                  <div className={styles.subtitleCaption}>
                    <span className={styles.captionDot} aria-hidden="true" />
                    {activeShotManifest.caption}
                  </div>
                )}
            </div>
          )}

          {/* Center Play / Replay Overlay — clean transparent backdrop; on paper title/end card place pill cleanly below calligraphy */}
          {!loadingMedia && !loadError && !isPlaying && (
            <button
              type="button"
              className={styles.centerOverlayBtn}
              data-on-paper={activeSegment?.kind !== 'shot' ? 'true' : 'false'}
              aria-label={atEnd ? '重播完整朗诵' : '播放完整朗诵'}
              onClick={(e) => {
                e.stopPropagation();
                togglePlayback();
              }}
            >
              {activeSegment?.kind !== 'shot' ? (
                <span className={styles.paperPlayPill}>
                  {atEnd ? <RotateCcw size={15} /> : <Play size={15} fill="currentColor" />}
                  {atEnd ? '重播完整朗诵' : '开始完整朗诵'}
                </span>
              ) : (
                <span className={styles.centerPlayCircle}>
                  <Play size={26} style={{ marginLeft: 3 }} />
                </span>
              )}
            </button>
          )}

          {/* Smooth transition CTA on End Card */}
          {!loadingMedia && atEnd && (
            <div
              className={styles.endActionRow}
              style={{ right: 20, bottom: 20 }}
            >
              <button
                type="button"
                className={styles.endSwitchBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  onSwitchToLecture();
                }}
              >
                进入课件逐句精讲
                <ArrowRight size={15} />
              </button>
            </div>
          )}

          {loadingMedia && (
            <div className={styles.loadingOverlay}>
              <Loader2 size={24} className={styles.spin} />
              <span>正在载入全诗完整朗诵影片…</span>
            </div>
          )}
        </div>

        {/* Control Deck beneath cinema frame */}
        <div className={styles.controlDeck}>
          <div className={styles.transportRow}>
            <button
              type="button"
              className={styles.playBtn}
              aria-label={isPlaying ? '暂停朗诵' : atEnd ? '重播朗诵' : '播放朗诵'}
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
              aria-label="完整朗诵播放进度"
              onChange={(e) => seekToMs(Number(e.target.value))}
            />
            <span className={styles.timeReadout}>
              {formatTime(playheadMs)} / {formatTime(timeline.totalDurationMs)}
            </span>
          </div>

          {resolvedShots.length > 0 && (
            <div className={styles.shotStrip} role="list" aria-label="全诗分镜">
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
                const label = (shotMeta?.verseText || shotMeta?.caption || `第 ${idx + 1} 镜`).slice(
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

          <div className={styles.toolsRow}>
            <div className={styles.leftControls}>
              <div className={styles.audioModeGroup} role="group" aria-label="音轨选择">
                <button
                  type="button"
                  className={styles.audioModeBtn}
                  data-active={audioMode === 'recitation'}
                  disabled={!ttsEnabled && !hasRecitationAudio}
                  title={
                    ttsEnabled || hasRecitationAudio
                      ? '播放古诗纯朗诵配音'
                      : '当前未配置 TTS 语音服务'
                  }
                  onClick={() => {
                    stopActiveAudio();
                    setAudioMode('recitation');
                  }}
                >
                  {synthesizingRecitation ? (
                    <Loader2 size={12} className={styles.spin} />
                  ) : (
                    <Volume2 size={12} />
                  )}
                  朗诵音轨
                </button>
                <button
                  type="button"
                  className={styles.audioModeBtn}
                  data-active={audioMode === 'lecture'}
                  disabled={!hasLectureAudio}
                  title={hasLectureAudio ? '播放课堂讲解旁白' : '当前课堂暂无讲解音频'}
                  onClick={() => {
                    stopActiveAudio();
                    setAudioMode('lecture');
                  }}
                >
                  讲解音轨
                </button>
                <button
                  type="button"
                  className={styles.audioModeBtn}
                  data-active={audioMode === 'muted'}
                  onClick={() => {
                    stopActiveAudio();
                    setAudioMode('muted');
                  }}
                >
                  <VolumeX size={12} />
                  静音
                </button>
              </div>

              <label className={styles.toggleLabel}>
                <input
                  type="checkbox"
                  checked={burnSubtitles}
                  disabled={exportingMp4}
                  onChange={(e) => setBurnSubtitles(e.target.checked)}
                />
                <span>古风字幕</span>
              </label>
            </div>

            <div className={styles.rightActions}>
              {(() => {
                const rawSub = (manifest.subtitle || '').trim();
                const inferredFromSub =
                  rawSub && rawSub !== '诗境声画成片'
                    ? rawSub.replace(/^(?:唐|宋|元|明|清|五代|先秦|汉末|晋)\s*[·•\s]+/, '').trim()
                    : '';
                const matchedCatalog = catalogPoems.find((p) => manifest.title.includes(p.title));
                const poetName = inferredFromSub || matchedCatalog?.author || '';
                const href = poetBioHref(poetName);
                return href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.ghostBtn}
                    style={{ textDecoration: 'none' }}
                    title={`新标签页查看 ${poetName} 的诗人传记`}
                  >
                    <BookOpen size={13} />
                    {poetName} · 传
                  </a>
                ) : null;
              })()}
              <button
                type="button"
                className={styles.ghostBtn}
                disabled={loadingMedia || resolvedShots.length === 0 || exportingMp4}
                onClick={handleDownloadSrt}
              >
                <FileText size={13} />
                字幕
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
                onClick={() => void handleExportMp4()}
              >
                {exportingMp4 ? (
                  <>
                    <Loader2 size={13} className={styles.spin} />
                    合成中…
                  </>
                ) : (
                  <>
                    <Download size={13} />
                    下载完整 MP4
                  </>
                )}
              </button>
            </div>
          </div>

          {(loadError || exportError || exportStatus || recitationNotice) && (
            <div className={styles.statusBar}>
              {loadError || exportError ? (
                <span className={styles.errorText}>{loadError || exportError}</span>
              ) : (
                <span>{exportStatus || recitationNotice}</span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
