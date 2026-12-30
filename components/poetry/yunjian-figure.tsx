'use client';

import { useEffect, useRef, useState } from 'react';
import {
  getYunjianPersona,
  readYunjianPersona,
  writeYunjianPersona,
  YUNJIAN_PERSONA_EVENT,
  YUNJIAN_PERSONA_STORAGE_KEY,
  type YunjianPersona,
  type YunjianVideoState,
} from '@/lib/poetry/yunjian';
import styles from './yunjian-figure.module.css';

const poses: readonly YunjianVideoState[] = ['idle', 'lecturing', 'annotating'];
/** Track personas whose inactive action loops have already been warmed in this tab. */
const warmedFigurePersonas = new Set<YunjianPersona>();

export function useYunjianPersona() {
  const [persona, setPersona] = useState<YunjianPersona>('female');
  useEffect(() => {
    const sync = () => setPersona(readYunjianPersona());
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key === YUNJIAN_PERSONA_STORAGE_KEY) sync();
    };
    sync();
    window.addEventListener(YUNJIAN_PERSONA_EVENT, sync);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(YUNJIAN_PERSONA_EVENT, sync);
      window.removeEventListener('storage', storage);
    };
  }, []);
  const togglePersona = () => {
    const next = persona === 'female' ? 'male' : 'female';
    writeYunjianPersona(next);
    setPersona(next);
  };
  return { profile: getYunjianPersona(persona), togglePersona };
}

export function YunjianFigure({
  persona,
  state,
}: {
  persona: YunjianPersona;
  state: YunjianVideoState;
}) {
  const profile = getYunjianPersona(persona);
  const videos = useRef<Partial<Record<YunjianVideoState, HTMLVideoElement | null>>>({});
  const introFinished = useRef<YunjianPersona | null>(null);
  const [warmedPersona, setWarmedPersona] = useState<YunjianPersona | null>(() =>
    warmedFigurePersonas.has(persona) ? persona : null,
  );
  const secondaryWarmed = warmedPersona === persona || warmedFigurePersonas.has(persona);

  useEffect(() => {
    if (warmedFigurePersonas.has(persona)) return;
    const timer = window.setTimeout(() => {
      warmedFigurePersonas.add(persona);
      setWarmedPersona(persona);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [persona]);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const video = videos.current[state];
    if (!video) return;
    const sync = () => {
      if (motion.matches || document.hidden) {
        video.pause();
        return;
      }
      const start = profile.idleLoopStartSec;
      if (state !== 'idle') introFinished.current = persona;
      if (state === 'idle' && introFinished.current === persona && video.currentTime < start) {
        video.currentTime = start;
      }
      void video.play().catch(() => {
        /* The poster remains visible if autoplay is blocked. */
      });
    };
    sync();
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      video.pause();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [persona, profile, state]);

  return (
    <span
      aria-hidden="true"
      className={styles.videoFrame}
      data-yunjian-state={state}
      data-persona={persona}
    >
      {poses.map((pose) => {
        const media = profile.videos[pose];
        const loopStart = pose === 'idle' ? profile.idleLoopStartSec : 0;
        return (
          <video
            key={persona + '-' + pose}
            ref={(node) => {
              videos.current[pose] = node;
            }}
            className={styles.videoLayer}
            data-active={pose === state}
            muted
            playsInline
            disablePictureInPicture
            loop={!loopStart}
            src={media.src}
            poster={media.poster}
            preload={pose === state || secondaryWarmed ? 'auto' : 'none'}
            onCanPlay={
              pose === state && !secondaryWarmed
                ? () => {
                    warmedFigurePersonas.add(persona);
                    setWarmedPersona(persona);
                  }
                : undefined
            }
            onTimeUpdate={
              loopStart
                ? (e) => {
                    if (e.currentTarget.currentTime >= loopStart) introFinished.current = persona;
                  }
                : undefined
            }
            onEnded={
              loopStart
                ? (e) => {
                    if (
                      pose !== state ||
                      document.hidden ||
                      window.matchMedia('(prefers-reduced-motion: reduce)').matches
                    )
                      return;
                    e.currentTarget.currentTime = loopStart;
                    void e.currentTarget.play().catch(() => undefined);
                  }
                : undefined
            }
          />
        );
      })}
    </span>
  );
}
