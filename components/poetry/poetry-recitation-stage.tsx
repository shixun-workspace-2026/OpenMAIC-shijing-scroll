'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePlaybackFullscreen } from '@/lib/hooks/use-playback-fullscreen';
import { VideoFullscreenButton } from './video-fullscreen-button';
import { saveAs } from 'file-saver';
import {
  ArrowRight,
  BookOpen,
  Clapperboard,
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
  isPlaceholderAuthorSubtitle,
  sanitizeFilmFilename,
  type PoetryFilmManifest,
  type PoetryFilmSegmentTiming,
} from '@/lib/poetry/film';
import { db } from '@/lib/device-storage/database';
import { poems as catalogPoems } from '@/lib/poetry/catalog';
import { poetBioHref } from '@/lib/poetry/author-types';
import {
  getYunjianPersona,
  readYunjianPersona,
  YUNJIAN_PERSONA_EVENT,
  YUNJIAN_PERSONA_STORAGE_KEY,
  type YunjianPersona,
} from '@/lib/poetry/yunjian';
import { FengqiaoBellExercise } from './fengqiao-bell-exercise';
import { PoetryStoryboardModal } from './poetry-storyboard-modal';
import { useShijingBgmDuck } from './shijing-bgm-provider';
import type { PoetryPlan } from '@/lib/poetry/plan';
import { resolveStoredBytes } from '@/lib/media/resolve-stored-bytes';
import { isConcreteMediaAddress } from '@/lib/media/resolve-media-ref';
import {
  getCachedFilmBgm,
  getCachedFilmClip,
  peekCachedFilmBgm,
  peekCachedFilmClip,
  putCachedFilmBgm,
  putCachedFilmClip,
} from '@/lib/poetry/film-clip-cache';
import {
  buildRecitationSynthesisPlan,
  buildTitleRecitationPlan,
  computeRecitationLeadInMs,
  computeTitleCardDurationMs,
  TITLE_RECITATION_LEAD_IN_MS,
  type RecitationSynthesisPlan,
} from '@/lib/poetry/recitation-prosody';
import styles from './poetry-recitation-stage.module.css';

export type RecitationAudioMode = 'recitation' | 'muted';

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
  readonly poetryPlan?: PoetryPlan | null;
  readonly active: boolean;
  readonly ttsEnabled: boolean;
  readonly ttsProviderId?: string;
  readonly muted?: boolean;
  readonly volume?: number;
  readonly onMutedChange?: (muted: boolean) => void;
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
  readonly mediaKind: 'video' | 'image';
  readonly clipBlob: Blob;
  readonly clipUrl: string;
  readonly clipDurationMs: number;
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
  planKey: string,
  persona: YunjianPersona,
): string {
  return `poetry-recite:v4:${stageId}:${shotIndex}:${persona}:${simpleTextHash(planKey)}`;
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
      finish(
        Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration * 1000) : null,
      );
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
  poetryPlan = null,
  active,
  ttsEnabled,
  ttsProviderId,
  muted,
  volume = 1,
  onMutedChange,
  pauseRequest,
  togglePlayRequest = 0,
  seekToShotRequest = null,
  onPlayingChange,
  onContextChange,
  onSwitchToLecture,
}: PoetryRecitationStageProps) {
  const videoFullscreen = usePlaybackFullscreen();
  const canGenerateRecitation = ttsEnabled && ttsProviderId !== 'browser-native-tts';
  const [yunjianPersona, setYunjianPersona] = useState<YunjianPersona>('female');
  const personaProfile = getYunjianPersona(yunjianPersona);
  const [loadingMedia, setLoadingMedia] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [resolvedShots, setResolvedShots] = useState<ResolvedShotMedia[]>([]);
  const [titleRecitationAudio, setTitleRecitationAudio] = useState<ResolvedAudioItem | null>(null);
  const [recitationAudioByShot, setRecitationAudioByShot] = useState<
    Record<number, ResolvedAudioItem>
  >({});
  const [synthesizingRecitation, setSynthesizingRecitation] = useState(false);
  const [recitationNotice, setRecitationNotice] = useState('');
  const [serverExportAvailable, setServerExportAvailable] = useState<boolean | null>(null);
  const [filmBgm, setFilmBgm] = useState<{
    readonly url: string;
    readonly title: string;
    readonly meanVolumeDb: number;
  } | null>(null);
  const [narrationSpeaking, setNarrationSpeaking] = useState(false);

  const [localAudioMode, setAudioMode] = useState<RecitationAudioMode>('recitation');
  const audioMode: RecitationAudioMode = muted === undefined ? localAudioMode : muted || volume <= 0 ? 'muted' : 'recitation';
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);

  const [exportingMp4, setExportingMp4] = useState(false);
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState('');
  const [storyboardOpen, setStoryboardOpen] = useState(false);

  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);
  const narrationElementRef = useRef<HTMLAudioElement>(null);
  const filmBgmElementRef = useRef<HTMLAudioElement | null>(null);
  const filmBgmRequestedKeyRef = useRef<string>('');
  const audioRequestRef = useRef(0);
  const activeAudioRef = useRef<{
    shotIndex: number;
    mode: RecitationAudioMode;
    persona: YunjianPersona;
    audio: HTMLAudioElement;
  } | null>(null);
  const playheadRef = useRef(0);
  const isPlayingRef = useRef(false);
  const manifestRef = useRef(manifest);
  const onPlayingChangeRef = useRef(onPlayingChange);
  const onContextChangeRef = useRef(onContextChange);
  playheadRef.current = playheadMs;
  isPlayingRef.current = isPlaying;
  manifestRef.current = manifest;
  onPlayingChangeRef.current = onPlayingChange;
  onContextChangeRef.current = onContextChange;

  // Stable content signatures so background stage/store re-renders that produce
  // a new `manifest` object with identical video refs never tear down
  // blob URLs, flash the loading overlay, or reset playback to 0.
  const mediaSignature = useMemo(
    () => `${manifest.stageId}::${manifest.shots.map((s) => `${s.id}|${s.videoRef}`).join(';;')}`,
    [manifest],
  );
  const recitationSignature = useMemo(
    () =>
      `${manifest.stageId}::${manifest.title}::${manifest.subtitle}::${manifest.recitationDirection ?? ''}::${manifest.shots
        .map(
          (s) =>
            `${s.id}|${s.verseText}|${s.recitationCue ?? ''}|${s.narrativeRole ?? ''}|${s.storyArcBeat ?? ''}`,
        )
        .join(';;')}`,
    [manifest],
  );

  const leadInTimerRef = useRef<number | null>(null);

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
    audioRequestRef.current += 1;
    if (leadInTimerRef.current !== null) {
      window.clearTimeout(leadInTimerRef.current);
      leadInTimerRef.current = null;
    }
    const current = activeAudioRef.current;
    if (current) {
      current.audio.onended = null;
      current.audio.onerror = null;
      current.audio.pause();
      current.audio.currentTime = 0;
      activeAudioRef.current = null;
    }
    setNarrationSpeaking(false);
  }, []);

  const playRecording = useCallback((item: ResolvedAudioItem, shotIndex: number, seekMs: number, ended?: () => void) => {
    const audio = narrationElementRef.current;
    if (!audio) return;
    const request = ++audioRequestRef.current;
    audio.onended = null;
    audio.onerror = null;
    audio.src = item.url;
    audio.muted = false;
    audio.volume = Math.max(0, Math.min(1, volume));
    audio.currentTime = Math.max(0, seekMs / 1000);
    activeAudioRef.current = { shotIndex, mode: audioMode, persona: yunjianPersona, audio };
    setNarrationSpeaking(true);
    audio.onended = () => {
      if (request === audioRequestRef.current) {
        setNarrationSpeaking(false);
        ended?.();
      }
    };
    const failed = (error: unknown) => {
      if (request !== audioRequestRef.current) return;
      setNarrationSpeaking(false);
      console.warn('[Poetry recitation] Recording playback failed', error);
      const reason = error instanceof Error ? error.name : '';
      setRecitationNotice(reason === 'NotAllowedError'
        ? '浏览器拦截了朗诵音频播放，请允许此网站播放声音后再次点击播放。'
        : reason === 'NotSupportedError' || audio.error?.code === 4
          ? '当前朗诵录音无法解码，请检查音频文件或浏览器格式支持。'
          : '朗诵录音播放失败，请点击播放重试，并检查浏览器是否将此页面静音。');
      setIsPlaying(false);
    };
    audio.onerror = failed;
    // The first call also runs directly from the Play click. Later segments
    // reuse this same element, as classroom narration does.
    void audio.play().catch(failed);
  }, [audioMode, volume, yunjianPersona]);

  // Load clip blobs + existing lecture narration blobs only when the actual
  // video/audio refs change (keyed by `mediaSignature`, not object identity).
  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    const currentManifest = manifestRef.current;

    const loadAll = async () => {
      setLoadError('');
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

      // Fast path: if every shot is already warm in Tier-1 memory LRU (e.g. re-entering
      // a recently viewed poem), hydrate synchronously with zero spinner flash and zero network.
      const memoryHits = currentManifest.shots.map((shot) =>
        peekCachedFilmClip(currentManifest.stageId, shot.videoRef),
      );
      if (currentManifest.shots.length > 0 && memoryHits.every((hit) => hit !== null)) {
        const instantResults: ResolvedShotMedia[] = [];
        for (let i = 0; i < currentManifest.shots.length; i++) {
          const hit = memoryHits[i]!;
          const clipUrl = URL.createObjectURL(hit.blob);
          createdUrls.push(clipUrl);
          instantResults.push({
            shotIndex: i,
            mediaKind: hit.mediaKind,
            clipBlob: hit.blob,
            clipUrl,
            clipDurationMs: hit.durationMs,
          });
        }
        setResolvedShots(instantResults);
        setLoadingMedia(false);
        return;
      }

      setLoadingMedia(true);
      setResolvedShots([]);

      // Progressive parallel resolution:
      // 1. Checks Tier-2 IndexedDB first (survives page refresh on HTTP);
      // 2. Falls back to the shot's poster image if MP4 download fails/times out so
      //    no poem verse is ever silently dropped;
      // 3. Clears the loading overlay as soon as Shot 0 is ready instead of blocking
      //    on all remaining shots.
      const slotResults: Array<ResolvedShotMedia | null> = Array.from(
        { length: currentManifest.shots.length },
        () => null,
      );
      let revealed = false;

      const publishAvailableShots = (forceReveal: boolean) => {
        if (cancelled) return;
        const ready = slotResults.filter((item): item is ResolvedShotMedia => item !== null);
        if (ready.length === 0) return;
        if (!revealed && (slotResults[0] !== null || forceReveal)) {
          revealed = true;
          setResolvedShots(ready);
          setLoadingMedia(false);
        } else if (revealed) {
          setResolvedShots(ready);
        }
      };

      const resolveOneShot = async (
        shot: PoetryFilmManifest['shots'][number],
        i: number,
      ): Promise<ResolvedShotMedia | null> => {
        const cached = await getCachedFilmClip(currentManifest.stageId, shot.videoRef);
        if (cancelled) return null;
        if (cached) {
          const clipUrl = URL.createObjectURL(cached.blob);
          createdUrls.push(clipUrl);
          return {
            shotIndex: i,
            mediaKind: cached.mediaKind,
            clipBlob: cached.blob,
            clipUrl,
            clipDurationMs: cached.durationMs,
          };
        }

        let clipBlob = await resolveClipBlob(currentManifest.stageId, shot.videoRef);
        let fallbackToPoster = false;
        if (!cancelled && !clipBlob && shot.posterRef) {
          clipBlob = await resolveClipBlob(currentManifest.stageId, shot.posterRef);
          fallbackToPoster = Boolean(clipBlob);
        }
        if (cancelled || !clipBlob) return null;

        const clipUrl = URL.createObjectURL(clipBlob);
        createdUrls.push(clipUrl);
        const mediaKind: 'video' | 'image' =
          fallbackToPoster || shot.mediaKind === 'image' || clipBlob.type.startsWith('image/')
            ? 'image'
            : 'video';
        const clipDurationMs =
          mediaKind === 'image'
            ? (shot.defaultDurationMs ?? FILM_DEFAULT_SHOT_MS)
            : ((await probeMediaElementDurationMs(clipUrl, 'video')) ??
              shot.defaultDurationMs ??
              FILM_DEFAULT_SHOT_MS);
        if (cancelled) return null;

        if (!fallbackToPoster) {
          void putCachedFilmClip(currentManifest.stageId, shot.videoRef, {
            blob: clipBlob,
            mediaKind,
            durationMs: clipDurationMs,
          });
        }

        return {
          shotIndex: i,
          mediaKind,
          clipBlob,
          clipUrl,
          clipDurationMs,
        };
      };

      await Promise.all(
        currentManifest.shots.map(async (shot, i) => {
          const resolved = await resolveOneShot(shot, i);
          if (cancelled) return;
          slotResults[i] = resolved;
          if (resolved) {
            publishAvailableShots(false);
          }
        }),
      );

      if (cancelled) return;
      const results = slotResults.filter((item): item is ResolvedShotMedia => item !== null);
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
  }, [mediaSignature, stopActiveAudio]);

  // Load cached recitation audio for the active Yunjian persona (female: Serena / male: Moon),
  // and synthesize any missing shots once via server TTS in parallel with video download
  // (indexed by manifest shot index so progressive shot arrival never resets audio).
  useEffect(() => {
    const currentManifest = manifestRef.current;
    if (currentManifest.shots.length === 0) return;

    let cancelled = false;
    const createdUrls: string[] = [];
    const activePersona = yunjianPersona;
    const activeVoice = ttsProviderId === 'qwen-tts' ? personaProfile.qwenVoice : undefined;

    const loadAndSynthesize = async () => {
      stopActiveAudio();
      let cachedTitleAudio: ResolvedAudioItem | null = null;
      const cachedMap: Record<number, ResolvedAudioItem> = {};
      const missing: Array<{
        kind: 'title' | 'shot';
        idx: number;
        verse: string;
        plan: RecitationSynthesisPlan;
        cacheId: string;
      }> = [];

      const titlePlan = buildTitleRecitationPlan({
        title: currentManifest.title,
        subtitle: currentManifest.subtitle,
        poemRecitationDirection: currentManifest.recitationDirection,
      });
      if (titlePlan) {
        const titlePlanKey = `${titlePlan.spokenText}|${titlePlan.instructions}|${titlePlan.speed}`;
        const titleCacheId = recitationCacheKey(
          currentManifest.stageId,
          -1,
          titlePlanKey,
          activePersona,
        );
        let titleLoaded = false;
        try {
          const cached = await db.audioFiles.get(titleCacheId);
          if (cached?.blob && cached.blob.size > 0) {
            const url = URL.createObjectURL(cached.blob);
            createdUrls.push(url);
            const durMs =
              (await probeMediaElementDurationMs(url, 'audio')) ??
              (cached.duration ? Math.round(cached.duration * 1000) : 0);
            if (durMs > 0 && !cancelled) {
              cachedTitleAudio = { blob: cached.blob, url, durationMs: durMs };
              titleLoaded = true;
            }
          }
        } catch {
          // Ignore IndexedDB unavailability
        }
        if (!titleLoaded) {
          missing.push({
            kind: 'title',
            idx: -1,
            verse: titlePlan.spokenText,
            plan: titlePlan,
            cacheId: titleCacheId,
          });
        }
      }

      for (let idx = 0; idx < currentManifest.shots.length; idx += 1) {
        if (cancelled) return;
        const shotMeta = currentManifest.shots[idx];
        const verse = shotMeta?.verseText.trim() ?? '';
        if (!verse) continue;

        const plan = buildRecitationSynthesisPlan({
          verseText: verse,
          poemRecitationDirection: currentManifest.recitationDirection,
          shotRecitationCue: shotMeta?.recitationCue,
          narrativeRole: shotMeta?.narrativeRole,
          storyArcBeat: shotMeta?.storyArcBeat,
          shotIndex: idx,
          shotCount: currentManifest.shots.length,
          targetDurationMs: shotMeta.defaultDurationMs ?? FILM_DEFAULT_SHOT_MS,
        });
        const planKey = `${plan.spokenText}|${plan.instructions}|${plan.speed}`;
        const cacheId = recitationCacheKey(
          currentManifest.stageId,
          idx,
          planKey,
          activePersona,
        );

        let loaded = false;
        try {
          // Earlier releases keyed an existing recording by verse alone. Reuse
          // those exact course/shot/persona bytes before requesting new speech.
          let cached = await db.audioFiles.get(cacheId);
          if (!cached?.blob?.size) {
            const previousId = `poetry-recite:${currentManifest.stageId}:${idx}:${activePersona}:${simpleTextHash(verse)}`;
            const previous = await db.audioFiles.get(previousId);
            if (previous?.blob?.size && (!previous.stageId || previous.stageId === currentManifest.stageId) && previous.text?.trim() === verse) {
              cached = previous;
            }
          }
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
          missing.push({ kind: 'shot', idx, verse, plan, cacheId });
        }
      }

      if (cancelled) return;
      setTitleRecitationAudio(cachedTitleAudio);
      setRecitationAudioByShot(cachedMap);

      if (
        !active ||
        audioMode !== 'recitation' ||
        !canGenerateRecitation ||
        missing.length === 0
      ) {
        setRecitationNotice('');
        return;
      }

      setSynthesizingRecitation(true);
      setRecitationNotice(`正在载入${personaProfile.label}云间朗诵配音…`);
      let anyFailed = false;
      let fatalError = false;

      // Fetch/synthesize missing segments with bounded concurrency (2) so cold browsers
      // pull cached server audio quickly without tripping DashScope Qwen-TTS burst rate limits.
      const queue = [...missing];
      const workerCount = Math.min(2, queue.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (queue.length > 0 && !cancelled && !fatalError) {
            const item = queue.shift();
            if (!item) break;
            const { cacheId, plan } = item;
            try {
              const response = await fetch('/api/generate/tts', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  text: plan.spokenText,
                  audioId: cacheId,
                  ...(activeVoice ? { ttsVoice: activeVoice } : {}),
                  ttsSpeed: plan.speed,
                  ttsInstructions: plan.instructions,
                }),
              });
              if (!response.ok) {
                if ([400, 401, 403, 429, 500, 502, 503].includes(response.status)) {
                  anyFailed = true;
                  fatalError = true;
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
                  stageId: currentManifest.stageId,
                  blob,
                  duration: durationMs / 1000,
                  format,
                  text: item.verse,
                  createdAt: Date.now(),
                });
              } catch {
                // Cache write failure does not block playback
              }

              if (item.kind === 'title') {
                setTitleRecitationAudio({ blob, url, durationMs });
              } else {
                setRecitationAudioByShot((prev) => ({
                  ...prev,
                  [item.idx]: { blob, url, durationMs },
                }));
              }
            } catch {
              anyFailed = true;
            }
          }
        }),
      );

      if (!cancelled) {
        setSynthesizingRecitation(false);
        setRecitationNotice(anyFailed ? '部分朗诵配音未能加载，请稍后重新打开课堂重试。已有录音会继续保留。' : '');
      }
    };

    void loadAndSynthesize();
    return () => {
      cancelled = true;
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [
    active,
    audioMode,
    canGenerateRecitation,
    recitationSignature,
    yunjianPersona,
    personaProfile.label,
    personaProfile.qwenVoice,
    ttsProviderId,
    stopActiveAudio,
  ]);

  const hasRecitationAudio =
    Boolean(titleRecitationAudio) || Object.keys(recitationAudioByShot).length > 0;

  const activeAudioTracksForShot = useCallback(
    (idx: number): readonly ResolvedAudioItem[] => {
      if (audioMode === 'muted') return [];
      const manifestIdx = resolvedShots[idx]?.shotIndex ?? idx;
      const recite = recitationAudioByShot[manifestIdx];
      return recite ? [recite] : [];
    },
    [audioMode, recitationAudioByShot, resolvedShots],
  );

  const titleCardDurationMs = useMemo(
    () =>
      audioMode === 'recitation'
        ? computeTitleCardDurationMs(titleRecitationAudio?.durationMs, FILM_TITLE_CARD_MS)
        : FILM_TITLE_CARD_MS,
    [audioMode, titleRecitationAudio],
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
        titleCardMs: titleCardDurationMs,
        endCardMs: FILM_END_CARD_MS,
        crossfadeMs: FILM_CROSSFADE_MS,
      }),
    [shotDurationsMs, titleCardDurationMs],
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
    activeSegment?.kind === 'shot' ? (resolvedShots[activeSegment.shotIndex] ?? null) : null;
  const activeShotManifest =
    activeShotMedia !== null ? (manifest.shots[activeShotMedia.shotIndex] ?? null) : null;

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
  }, [
    seekToShotRequest,
    active,
    resolvedShots,
    shotSegs,
    timeline.crossfadeMs,
    timeline.totalDurationMs,
    stopActiveAudio,
  ]);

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
  }, [
    manifest.title,
    manifest.subtitle,
    manifest.shots.length,
    activeSegment,
    activeShotManifest,
    resolvedShots.length,
  ]);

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

  // Sync <video> elements to timeline clock (stretch playbackRate slightly
  // instead of looping back to 0 when audio runs marginally past clip length).
  useEffect(() => {
    shotSegs.forEach((seg, idx) => {
      const video = videoRefs.current[idx];
      if (!video) return;
      const visible = active && playheadMs >= seg.startMs - 80 && playheadMs <= seg.endMs + 80;
      if (visible) {
        const localSec = Math.max(0, (playheadMs - seg.startMs) / 1000);
        const clipSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
        const segSec = Math.max(0.1, seg.durationMs / 1000);
        const desiredRate = segSec > clipSec + 0.08 ? Math.max(0.65, clipSec / segSec) : 1;
        if (Math.abs(video.playbackRate - desiredRate) > 0.03) {
          try {
            video.playbackRate = desiredRate;
          } catch {
            // Ignore unsupported rate updates
          }
        }
        const maxFrameSec = Math.max(0, clipSec - 0.05);
        const targetSec = Math.min(localSec * desiredRate, maxFrameSec);
        if (Math.abs(video.currentTime - targetSec) > 0.35) {
          try {
            video.currentTime = targetSec;
          } catch {
            // Seek ignored until video metadata is ready
          }
        }
        const reachedClipEnd = targetSec >= maxFrameSec - 0.02;
        if (isPlaying && !reachedClipEnd && video.paused) {
          void video.play().catch(() => undefined);
        } else if ((!isPlaying || reachedClipEnd) && !video.paused) {
          video.pause();
        }
      } else if (!video.paused) {
        video.pause();
      }
    });
  }, [active, playheadMs, isPlaying, shotSegs]);

  // Sync generated recordings per segment. Background manifest updates must
  // not stop an unchanged recording or reset its delayed start.
  const activeShotIndex = activeSegment?.kind === 'shot' ? activeSegment.shotIndex : -1;
  const activePhase = activeSegment?.kind ?? 'title';
  // Load bespoke HappyShrimp-2.0 instrumental BGM stored for this poem/stage
  // (or trigger one-time background synthesis for newly created classrooms).
  useEffect(() => {
    const title = manifest.title?.trim();
    const stageId = manifest.stageId?.trim();
    if (!title && !stageId) {
      setFilmBgm(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    const bgmKey = `${stageId ?? ''}::${title ?? ''}`;
    const qs = new URLSearchParams();
    if (stageId) qs.set('stageId', stageId);
    if (title) qs.set('title', title);
    qs.set('v', '2');
    const getUrl = `/api/poetry/film/bgm?${qs.toString()}`;

    const applyBgm = (blob: Blob, bgmTitle: string, meanVolumeDb: number) => {
      objectUrl = URL.createObjectURL(blob);
      setFilmBgm({
        url: objectUrl,
        title: bgmTitle,
        meanVolumeDb: Number.isFinite(meanVolumeDb) ? meanVolumeDb : -16,
      });
    };

    // Fast path: Tier-1 memory hit avoids network completely
    const memHit = peekCachedFilmBgm(stageId, title);
    if (memHit) {
      applyBgm(memHit.blob, memHit.title, memHit.meanVolumeDb);
      return () => {
        cancelled = true;
        if (filmBgmElementRef.current) {
          filmBgmElementRef.current.pause();
          filmBgmElementRef.current.removeAttribute('src');
          filmBgmElementRef.current = null;
        }
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    const loadBgm = async () => {
      try {
        // Tier-2 IndexedDB hit survives full page reloads
        const idbHit = await getCachedFilmBgm(stageId, title);
        if (cancelled) return;
        if (idbHit) {
          applyBgm(idbHit.blob, idbHit.title, idbHit.meanVolumeDb);
          return;
        }

        const res = await fetch(getUrl, { cache: 'default' });
        if (cancelled) return;
        const contentType = res.headers?.get?.('content-type') ?? '';
        if (res.ok && contentType.startsWith('audio/')) {
          const blob = await res.blob();
          if (cancelled || blob.size === 0) return;
          const rawTitle = res.headers?.get?.('x-poetry-bgm-title') ?? '';
          const rawMeanDb = Number(res.headers?.get?.('x-poetry-bgm-mean-db') ?? '-16');
          const bgmTitle = rawTitle ? decodeURIComponent(rawTitle) : '';
          const meanVolumeDb = Number.isFinite(rawMeanDb) ? rawMeanDb : -16;
          void putCachedFilmBgm(stageId, title, { blob, title: bgmTitle, meanVolumeDb });
          applyBgm(blob, bgmTitle, meanVolumeDb);
          return;
        }
        setFilmBgm(null);
        // If not generated yet and server has HappyShrimp configured, request one-time generation
        if (
          res.status === 404 &&
          title &&
          filmBgmRequestedKeyRef.current !== bgmKey
        ) {
          const probeJson = await res.json().catch(() => null) as { configurable?: boolean } | null;
          if (cancelled || !probeJson?.configurable) return;
          filmBgmRequestedKeyRef.current = bgmKey;
          const latestManifest = manifestRef.current;
          const postRes = await fetch('/api/poetry/film/bgm', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              stageId,
              title,
              subtitle: latestManifest.subtitle,
              recitationDirection: latestManifest.recitationDirection,
              verses: latestManifest.shots.map((s) => s.verseText).filter(Boolean).slice(0, 12),
            }),
          });
          if (cancelled || !postRes.ok) return;
          const postData = (await postRes.json().catch(() => null)) as {
            available?: boolean;
            url?: string;
            musicTitle?: string;
            meanVolumeDb?: number;
          } | null;
          if (cancelled || !postData?.available || !postData.url) return;
          const audioRes = await fetch(postData.url);
          if (cancelled || !audioRes.ok) return;
          const blob = await audioRes.blob();
          if (cancelled || blob.size === 0) return;
          const bgmTitle = postData.musicTitle ?? '';
          const meanVolumeDb =
            typeof postData.meanVolumeDb === 'number' && Number.isFinite(postData.meanVolumeDb)
              ? postData.meanVolumeDb
              : -16;
          void putCachedFilmBgm(stageId, title, { blob, title: bgmTitle, meanVolumeDb });
          applyBgm(blob, bgmTitle, meanVolumeDb);
        }
      } catch {
        // Silently fall back to default global BGM behavior
      }
    };

    void loadBgm();
    return () => {
      cancelled = true;
      if (filmBgmElementRef.current) {
        filmBgmElementRef.current.pause();
        filmBgmElementRef.current.removeAttribute('src');
        filmBgmElementRef.current = null;
      }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [manifest.stageId, manifest.title]);

  // Play & dynamically duck the bespoke poem BGM in sync with playback & narration
  useEffect(() => {
    if (!filmBgm) return;
    if (!filmBgmElementRef.current) {
      const el = new Audio();
      el.loop = true;
      el.preload = 'auto';
      filmBgmElementRef.current = el;
    }
    const el = filmBgmElementRef.current;
    if (el.src !== filmBgm.url) {
      el.src = filmBgm.url;
    }

    const shouldPlay = active && isPlaying && audioMode !== 'muted';
    if (!shouldPlay) {
      if (!el.paused) el.pause();
      if (!isPlaying && playheadRef.current <= 80) {
        try {
          el.currentTime = 0;
        } catch {
          // ignore
        }
      }
      return;
    }

    // Calibrate linear gain from probed meanVolumeDb (~ -26 dB idle, ducked ~ -34 dB while speaking)
    const userGain = Math.max(0, Math.min(1, volume));
    const baseDbOffset = Math.max(-24, Math.min(4, -26 - filmBgm.meanVolumeDb));
    const baseLinear = Math.min(0.45, Math.max(0.06, Math.pow(10, baseDbOffset / 20))) * userGain;
    const targetVol = narrationSpeaking ? baseLinear * 0.42 : baseLinear;
    el.volume = Math.max(0, Math.min(1, targetVol));

    if (el.paused) {
      void el.play().catch(() => undefined);
    }
  }, [filmBgm, active, isPlaying, audioMode, volume, narrationSpeaking]);

  // When bespoke poem BGM is playing, mute global site BGM so two scores never clash;
  // otherwise soft-duck global BGM during voiced title card & shots.
  useShijingBgmDuck(
    'poetry-recitation-stage',
    active &&
      isPlaying &&
      audioMode !== 'muted' &&
      (Boolean(filmBgm) ||
        activePhase === 'shot' ||
        (activePhase === 'title' && Boolean(titleRecitationAudio))),
    filmBgm ? 'mute' : 'soft',
  );
  useEffect(() => {
    if (!active || !isPlaying || audioMode === 'muted') {
      stopActiveAudio();
      return;
    }

    const isTitlePhase = activePhase === 'title';
    const trackShotIndex = isTitlePhase ? -1 : activeShotIndex;
    const tracks = isTitlePhase
      ? titleRecitationAudio
        ? [titleRecitationAudio]
        : []
      : activeShotIndex >= 0
        ? activeAudioTracksForShot(activeShotIndex)
        : [];
    if (tracks.length === 0) {
      stopActiveAudio();
      return;
    }
    if (
      activeAudioRef.current?.shotIndex === trackShotIndex &&
      activeAudioRef.current?.mode === audioMode &&
      activeAudioRef.current?.persona === yunjianPersona
    ) {
      return;
    }

    stopActiveAudio();
    const seg = isTitlePhase ? titleSeg : shotSegs[activeShotIndex];
    const totalAudioMs = tracks.reduce((sum, item) => sum + item.durationMs, 0);
    const startDelayMs = isTitlePhase
      ? TITLE_RECITATION_LEAD_IN_MS
      : audioMode === 'recitation'
        ? computeRecitationLeadInMs(seg?.durationMs ?? 0, totalAudioMs)
        : 200;
    const localMs = Math.max(0, playheadRef.current - (seg?.startMs ?? 0));

    let cancelled = false;
    const playTrack = (idx: number, seekMs: number) => {
      if (cancelled || !isPlayingRef.current || idx >= tracks.length) return;
      playRecording(tracks[idx], trackShotIndex, seekMs, () => {
        if (!cancelled) playTrack(idx + 1, 0);
      });
    };

    if (localMs < startDelayMs) {
      const waitMs = Math.max(0, Math.round(startDelayMs - localMs));
      leadInTimerRef.current = window.setTimeout(() => {
        leadInTimerRef.current = null;
        if (!cancelled && isPlayingRef.current) {
          playTrack(0, 0);
        }
      }, waitMs);
    } else {
      let offsetMs = localMs - startDelayMs;
      let trackIndex = 0;
      while (trackIndex < tracks.length && offsetMs >= tracks[trackIndex].durationMs) {
        offsetMs -= tracks[trackIndex].durationMs;
        trackIndex += 1;
      }
      if (trackIndex < tracks.length) {
        playTrack(trackIndex, offsetMs);
      }
    }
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
    volume,
    yunjianPersona,
    activeAudioTracksForShot,
    titleRecitationAudio,
    titleSeg,
    shotSegs,
    stopActiveAudio,
    playRecording,
  ]);

  const togglePlayback = () => {
    if (resolvedShots.length === 0) return;
    if (isPlaying) {
      setIsPlaying(false);
      stopActiveAudio();
      return;
    }
    const restart = playheadMs >= timeline.totalDurationMs - 80;
    const segment = restart ? titleSeg ?? shotSegs[0] : activeSegment;
    const trackIndex = segment?.kind === 'shot' ? segment.shotIndex : -1;
    const manifestIdx = trackIndex >= 0 ? (resolvedShots[trackIndex]?.shotIndex ?? trackIndex) : -1;
    const recording =
      segment?.kind === 'title'
        ? titleRecitationAudio
        : segment?.kind === 'shot'
          ? recitationAudioByShot[manifestIdx]
          : null;
    let targetMs = restart ? 0 : playheadMs;
    if (audioMode === 'recitation' && recording && segment) {
      stopActiveAudio();
      const delay = segment.kind === 'title' ? TITLE_RECITATION_LEAD_IN_MS : computeRecitationLeadInMs(segment.durationMs, recording.durationMs);
      targetMs = Math.max(targetMs, segment.startMs + delay);
      playRecording(recording, trackIndex, targetMs - segment.startMs - delay);
    }
    if (targetMs !== playheadMs) setPlayheadMs(targetMs);
    isPlayingRef.current = true;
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
      titleCardMs: titleCardDurationMs,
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
      const hasTitleAudio = audioMode !== 'muted' && Boolean(titleRecitationAudio);
      const anyAudio =
        hasTitleAudio ||
        (audioMode !== 'muted' && tracksPerShot.some((tracks) => tracks.length > 0));

      formData.append(
        'manifest',
        JSON.stringify({
          stageId: manifest.stageId,
          title: manifest.title,
          subtitle: manifest.subtitle,
          burnSubtitles,
          includeAudio: anyAudio,
          includeBgm: audioMode !== 'muted',
          hasTitleAudio,
          shots: resolvedShots.map((item, idx) => {
            const meta = manifest.shots[item.shotIndex];
            return {
              verseText: meta?.verseText ?? '',
              caption: meta?.caption ?? '',
              mediaKind: item.mediaKind,
              durationHintMs: Math.round(item.clipDurationMs),
              audioCount: anyAudio ? tracksPerShot[idx].length : 0,
            };
          }),
        }),
      );

      if (hasTitleAudio && titleRecitationAudio) {
        const tExt = titleRecitationAudio.blob.type.includes('wav')
          ? 'wav'
          : titleRecitationAudio.blob.type.includes('ogg')
            ? 'ogg'
            : 'mp3';
        formData.append('title_audio', titleRecitationAudio.blob, `title_audio.${tExt}`);
      }

      resolvedShots.forEach((item, idx) => {
        const ext =
          item.mediaKind === 'image'
            ? item.clipBlob.type.includes('png')
              ? 'png'
              : item.clipBlob.type.includes('webp')
                ? 'webp'
                : 'jpg'
            : item.clipBlob.type.includes('webm')
              ? 'webm'
              : 'mp4';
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
    activeShotManifest.verseText;
  const atEnd = timeline.totalDurationMs > 0 && playheadMs >= timeline.totalDurationMs - 80;

  return (
    <div
      className={`${styles.stageRoot} dark:bg-gray-900`}
      style={active ? undefined : { display: 'none' }}
      aria-hidden={!active}
      lang="zh-CN"
    >
      <audio ref={narrationElementRef} preload="auto" data-recitation-audio="" hidden />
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
          ref={videoFullscreen.containerRef}
          className={styles.cinemaFrame}
          onClick={() => {
            if (!loadingMedia && !loadError && isPlaying) togglePlayback();
          }}
        >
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

          {/* Video & Still-Image Layers */}
          {resolvedShots.map((shot, idx) => {
            const seg = shotSegs[idx];
            const alpha = seg
              ? segmentOpacity(seg, playheadMs, timeline.crossfadeMs, false, false)
              : 0;
            if (shot.mediaKind === 'image') {
              const progress =
                seg && seg.durationMs > 0
                  ? Math.max(0, Math.min(1, (playheadMs - seg.startMs) / seg.durationMs))
                  : 0;
              const zoom = (1 + progress * 0.06).toFixed(4);
              return (
                <img
                  key={shot.clipUrl}
                  src={shot.clipUrl}
                  alt={manifest.shots[shot.shotIndex]?.verseText || ''}
                  className={styles.videoLayer}
                  style={{
                    opacity: alpha,
                    zIndex: alpha > 0 ? 2 : 0,
                    transform: `scale(${zoom})`,
                    transformOrigin: 'center center',
                  }}
                  draggable={false}
                />
              );
            }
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
              style={{ right: 72, bottom: videoFullscreen.fullscreen ? 84 : 20 }}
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
          <VideoFullscreenButton controller={videoFullscreen} label="朗诵视频" />
          {videoFullscreen.fullscreen && (
            <div
              className={styles.fullscreenTransport}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className={styles.playBtn}
                aria-label={isPlaying ? '暂停朗诵' : '播放朗诵'}
                disabled={loadingMedia || resolvedShots.length === 0}
                onClick={togglePlayback}
                onKeyDown={(event) => {
                  if (event.key === ' ' || event.key === 'Spacebar') event.stopPropagation();
                }}
              >
                {isPlaying ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <input
                type="range"
                className={styles.scrubber}
                min={0}
                max={Math.max(1, timeline.totalDurationMs)}
                step={50}
                value={Math.min(playheadMs, timeline.totalDurationMs)}
                disabled={loadingMedia || resolvedShots.length === 0}
                aria-label="全屏朗诵播放进度"
                onKeyDown={(event) => event.stopPropagation()}
                onChange={(event) => seekToMs(Number(event.target.value))}
              />
              <span>
                {formatTime(playheadMs)} / {formatTime(timeline.totalDurationMs)}
              </span>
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
                const label = (
                  shotMeta?.verseText ||
                  shotMeta?.caption ||
                  `第 ${idx + 1} 镜`
                ).slice(0, 14);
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
                  disabled={!canGenerateRecitation && !hasRecitationAudio}
                  title={
                    canGenerateRecitation || hasRecitationAudio
                      ? '播放古诗纯朗诵配音'
                      : '当前暂不支持在线朗诵配音'
                  }
                  onClick={() => {
                    stopActiveAudio();
                    setAudioMode('recitation');
                    onMutedChange?.(false);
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
                  data-active={audioMode === 'muted'}
                  onClick={() => {
                    stopActiveAudio();
                    setAudioMode('muted');
                    onMutedChange?.(true);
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
              {manifest.stageId.startsWith("stage-shijing-fengqiao-v1-") && (
                <FengqiaoBellExercise
                  stageId={manifest.stageId}
                  className={styles.ghostBtn}
                  pause={() => { setIsPlaying(false); stopActiveAudio(); }}
                />
              )}
              {(() => {
                const rawSub = (manifest.subtitle || '').trim();
                const inferredFromSub =
                  rawSub && !isPlaceholderAuthorSubtitle(rawSub, manifest.title)
                    ? rawSub
                        .replace(
                          /^(?:先秦|两汉|汉末|汉|魏晋|晋|南北朝|隋|唐|五代|宋|北宋|南宋|金|元|明|清)\s*[·•\s]+/,
                          '',
                        )
                        .trim()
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
                disabled={manifest.shots.length === 0}
                title="查看完整视频策划方案、每句分镜首帧与独立视频片段"
                onClick={() => {
                  setIsPlaying(false);
                  stopActiveAudio();
                  setStoryboardOpen(true);
                }}
              >
                <Clapperboard size={13} />
                分镜方案
              </button>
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

      <PoetryStoryboardModal
        open={storyboardOpen}
        onOpenChange={setStoryboardOpen}
        manifest={manifest}
        poetryPlan={poetryPlan}
        resolvedShots={resolvedShots}
        onJumpToShot={(shotIndex) => {
          const resolvedIdx = resolvedShots.findIndex((item) => item.shotIndex === shotIndex);
          const seg = resolvedIdx >= 0 ? shotSegs[resolvedIdx] : shotSegs[shotIndex];
          if (!seg) return;
          seekToMs(seg.startMs + Math.min(300, timeline.crossfadeMs));
        }}
      />
    </div>
  );
}
