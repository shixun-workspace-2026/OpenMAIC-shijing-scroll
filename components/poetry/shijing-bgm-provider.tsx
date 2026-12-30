'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export const SHIJING_BGM_SRC = '/poetry/audio/shijing-bgm-instrumental.m4a';
export const SHIJING_BGM_TITLE = '书斋纯乐 · 钢琴与琵琶';

const STORAGE_VOLUME_KEY = 'shijing_bgm_volume_v1';
const DEFAULT_VOLUME = 0.22;
const MIN_VOLUME = 0.04;
const MAX_VOLUME = 0.65;

export type ShijingBgmDuckMode = 'mute' | 'soft';

const SOFT_DUCK_RATIO = 0.28;
const SOFT_DUCK_MIN_VOLUME = 0.03;

export interface ShijingBgmContextValue {
  /** User's desired preference (true = wants BGM on when not ducked). */
  readonly enabled: boolean;
  /** True when the audio element is actively audible right now. */
  readonly playing: boolean;
  /** True when classroom audio / recitation is active and BGM has auto-ducked. */
  readonly ducked: boolean;
  /** True when browser autoplay policy blocked ungestured startup and waits for first click/key. */
  readonly awaitingGesture: boolean;
  /** Target playback volume (0.04 – 0.65). */
  readonly volume: number;
  readonly toggle: () => void;
  readonly setEnabled: (next: boolean) => void;
  readonly setVolume: (next: number) => void;
  readonly setDuckReason: (key: string, active: boolean, mode?: ShijingBgmDuckMode) => void;
}

const ShijingBgmContext = createContext<ShijingBgmContextValue | null>(null);

type WindowWithBgm = Window & {
  __shijingBgmAudio?: HTMLAudioElement;
};

function getSingletonAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithBgm;
  if (!win.__shijingBgmAudio) {
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'none';
    audio.volume = 0;
    win.__shijingBgmAudio = audio;
  }
  return win.__shijingBgmAudio;
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME;
  return Math.min(MAX_VOLUME, Math.max(MIN_VOLUME, Math.round(value * 100) / 100));
}

function readSavedVolume(): number {
  if (typeof window === 'undefined') return DEFAULT_VOLUME;
  try {
    const raw = window.localStorage.getItem(STORAGE_VOLUME_KEY);
    if (raw !== null) {
      const parsed = Number.parseFloat(raw);
      if (Number.isFinite(parsed)) return clampVolume(parsed);
    }
  } catch {
    // Ignore storage access restrictions
  }
  return DEFAULT_VOLUME;
}

export function ShijingBgmProvider({ children }: { readonly children: ReactNode }) {
  const [enabled, setEnabledState] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [awaitingGesture, setAwaitingGesture] = useState(false);
  const [volume, setVolumeState] = useState(DEFAULT_VOLUME);
  const [duckReasons, setDuckReasons] = useState<ReadonlyMap<string, ShijingBgmDuckMode>>(
    () => new Map(),
  );

  const fadeRafRef = useRef<number | null>(null);
  const targetVolumeRef = useRef(DEFAULT_VOLUME);
  const enabledRef = useRef(false);
  const duckModeRef = useRef<'none' | ShijingBgmDuckMode>('none');

  const duckMode: 'none' | ShijingBgmDuckMode = useMemo(() => {
    if (duckReasons.size === 0) return 'none';
    for (const mode of duckReasons.values()) {
      if (mode === 'mute') return 'mute';
    }
    return 'soft';
  }, [duckReasons]);
  const ducked = duckMode === 'mute';

  const effectiveTargetVolume = useCallback((baseVolume: number, mode: 'none' | ShijingBgmDuckMode) => {
    if (mode === 'mute') return 0;
    if (mode === 'soft') return Math.max(SOFT_DUCK_MIN_VOLUME, baseVolume * SOFT_DUCK_RATIO);
    return baseVolume;
  }, []);

  useEffect(() => {
    enabledRef.current = enabled;
    duckModeRef.current = duckMode;
    targetVolumeRef.current = volume;
  }, [enabled, duckMode, volume]);

  const cancelFade = useCallback(() => {
    if (fadeRafRef.current !== null) {
      window.cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
  }, []);

  const rampVolume = useCallback(
    (audio: HTMLAudioElement, to: number, durationMs: number, onComplete?: () => void) => {
      cancelFade();
      const from = audio.volume;
      const clampedTo = Math.min(1, Math.max(0, to));
      if (durationMs <= 16 || Math.abs(clampedTo - from) < 0.002) {
        audio.volume = clampedTo;
        onComplete?.();
        return;
      }
      const startTime = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - startTime) / durationMs);
        const eased = 0.5 - 0.5 * Math.cos(progress * Math.PI);
        audio.volume = from + (clampedTo - from) * eased;
        if (progress < 1) {
          fadeRafRef.current = window.requestAnimationFrame(step);
        } else {
          fadeRafRef.current = null;
          audio.volume = clampedTo;
          onComplete?.();
        }
      };
      fadeRafRef.current = window.requestAnimationFrame(step);
    },
    [cancelFade],
  );

  const startPlayback = useCallback(
    (fadeMs: number) => {
      const audio = getSingletonAudio();
      if (!audio) return;
      const desiredVolume = effectiveTargetVolume(targetVolumeRef.current, duckModeRef.current);
      if (!audio.paused) {
        rampVolume(audio, desiredVolume, fadeMs);
        return;
      }
      audio.volume = 0;
      if (!audio.getAttribute("src")) audio.src = SHIJING_BGM_SRC;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (!enabledRef.current || duckModeRef.current === 'mute') {
              audio.pause();
              audio.volume = 0;
              return;
            }
            rampVolume(audio, effectiveTargetVolume(targetVolumeRef.current, duckModeRef.current), fadeMs);
          })
          .catch(() => {
            // Browser Autoplay Policy blocked ungestured playback on cold load/refresh
            if (enabledRef.current && duckModeRef.current !== 'mute') {
              setAwaitingGesture(true);
            }
          });
      } else {
        rampVolume(audio, desiredVolume, fadeMs);
      }
    },
    [effectiveTargetVolume, rampVolume],
  );

  const stopPlayback = useCallback(
    (fadeMs: number) => {
      const audio = getSingletonAudio();
      if (!audio) return;
      if (audio.paused) {
        cancelFade();
        audio.volume = 0;
        return;
      }
      rampVolume(audio, 0, fadeMs, () => {
        audio.pause();
      });
    },
    [cancelFade, rampVolume],
  );

  // Subscribe to singleton audio events & attempt immediate autoplay on mount (zero delay).
  useEffect(() => {
    const saved = readSavedVolume();
    targetVolumeRef.current = saved;
    const syncTimer = window.setTimeout(() => {
      setVolumeState(saved);
    }, 0);

    const audio = getSingletonAudio();
    if (!audio) {
      return () => window.clearTimeout(syncTimer);
    }

    const onPlay = () => {
      setPlaying(true);
      setAwaitingGesture(false);
    };
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    const onPageHide = () => {
      cancelFade();
      audio.pause();
      audio.volume = 0;
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    window.addEventListener('pagehide', onPageHide);

    if (enabledRef.current && duckModeRef.current !== 'mute' && document.visibilityState === 'visible') {
      startPlayback(1000);
    }

    return () => {
      window.clearTimeout(syncTimer);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [cancelFade, startPlayback]);

  // React to classroom ducking (mute during lecture/Q&A, gently soften during poetry recitation)
  useEffect(() => {
    if (!enabledRef.current) return;
    if (duckMode === 'mute') {
      stopPlayback(500);
    } else if (document.visibilityState === 'visible') {
      startPlayback(duckMode === 'soft' ? 550 : 950);
    }
  }, [duckMode, startPlayback, stopPlayback]);

  // Resume automatically when the tab becomes visible if enabled and not hard-muted
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && enabledRef.current && duckModeRef.current !== 'mute') {
        startPlayback(1000);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [startPlayback]);

  const effectiveAwaitingGesture = awaitingGesture && enabled && !ducked && !playing;

  // When browser autoplay policy blocks cold-load sound, unlock immediately on the first click/key anywhere
  useEffect(() => {
    if (!effectiveAwaitingGesture) return;
    const unlock = (event: Event) => {
      const target = event.target as HTMLElement | null;
      // Let the BGM button's own onClick handle playback cleanly without double-triggering
      if (target?.closest?.('[data-shijing-bgm-control]')) return;
      if (!enabledRef.current || duckModeRef.current === 'mute') return;
      startPlayback(900);
    };
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
    };
  }, [effectiveAwaitingGesture, startPlayback]);

  const setEnabled = useCallback(
    (next: boolean) => {
      setEnabledState(next);
      enabledRef.current = next;
      if (!next) {
        setAwaitingGesture(false);
        cancelFade();
        const audio = getSingletonAudio();
        if (audio) {
          audio.pause();
          audio.volume = 0;
        }
        setPlaying(false);
      } else if (duckModeRef.current !== 'mute') {
        startPlayback(800);
      }
    },
    [cancelFade, startPlayback],
  );

  // Single-click always matches what the user hears:
  // silent right now -> 1st click plays immediately; audible right now -> 1st click mutes immediately.
  const toggle = useCallback(() => {
    const audio = getSingletonAudio();
    const isActuallyPlaying =
      enabledRef.current && duckModeRef.current !== 'mute' && Boolean(audio && !audio.paused);
    if (isActuallyPlaying) {
      setEnabled(false);
    } else if (enabledRef.current && duckModeRef.current === 'mute') {
      setEnabled(false);
    } else {
      setEnabled(true);
    }
  }, [setEnabled]);

  const setVolume = useCallback(
    (next: number) => {
      const clamped = clampVolume(next);
      setVolumeState(clamped);
      targetVolumeRef.current = clamped;
      try {
        window.localStorage.setItem(STORAGE_VOLUME_KEY, String(clamped));
      } catch {
        // Ignore storage failures
      }
      const audio = getSingletonAudio();
      if (audio && !audio.paused && enabledRef.current && duckModeRef.current !== 'mute') {
        cancelFade();
        audio.volume = effectiveTargetVolume(clamped, duckModeRef.current);
      }
    },
    [cancelFade, effectiveTargetVolume],
  );

  const setDuckReason = useCallback(
    (key: string, active: boolean, mode: ShijingBgmDuckMode = 'mute') => {
      setDuckReasons((prev) => {
        const currentMode = prev.get(key);
        if (active && currentMode === mode) return prev;
        if (!active && currentMode === undefined) return prev;
        const next = new Map(prev);
        if (active) {
          next.set(key, mode);
        } else {
          next.delete(key);
        }
        return next;
      });
    },
    [],
  );

  const value = useMemo<ShijingBgmContextValue>(
    () => ({
      enabled,
      playing,
      ducked,
      awaitingGesture: effectiveAwaitingGesture,
      volume,
      toggle,
      setEnabled,
      setVolume,
      setDuckReason,
    }),
    [
      enabled,
      playing,
      ducked,
      effectiveAwaitingGesture,
      volume,
      toggle,
      setEnabled,
      setVolume,
      setDuckReason,
    ],
  );

  return <ShijingBgmContext.Provider value={value}>{children}</ShijingBgmContext.Provider>;
}

export function useShijingBgm(): ShijingBgmContextValue {
  const ctx = useContext(ShijingBgmContext);
  if (!ctx) {
    return {
      enabled: false,
      playing: false,
      ducked: false,
      awaitingGesture: false,
      volume: DEFAULT_VOLUME,
      toggle: () => {},
      setEnabled: () => {},
      setVolume: () => {},
      setDuckReason: () => {},
    };
  }
  return ctx;
}

/**
 * Automatically fades out the global BGM while `active` is true (e.g. during
 * classroom recitation, lecture TTS, or video playback), and releases the lock
 * cleanly on unmount or when playback pauses.
 */
export function useShijingBgmDuck(
  key: string,
  active: boolean,
  mode: ShijingBgmDuckMode = 'mute',
): void {
  const { setDuckReason } = useShijingBgm();

  useEffect(() => {
    setDuckReason(key, active, mode);
    return () => {
      setDuckReason(key, false, mode);
    };
  }, [key, active, mode, setDuckReason]);
}
