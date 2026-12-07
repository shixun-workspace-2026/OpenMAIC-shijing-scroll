'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, ChevronLeft, ChevronRight, Volume2, X } from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import {
  SCROLL_HEIGHT,
  SCROLL_PANEL_WIDTH,
  SCROLL_WIDTH,
  getScrollPoet,
  scrollPoets,
  type ScrollPoet,
} from '@/lib/poetry/scroll-poets';
import generatedMotionAnchors from '@/lib/poetry/gestures-v6.json';
import layeredScrollManifest from '@/lib/poetry/layered-scroll-scenes.json';
import { localRecitationSource, recitationReferences } from '@/lib/poetry/scroll-audio';
import { ScrollMusic } from './scroll-music';
import { useShijingBgm, useShijingBgmDuck } from './shijing-bgm-provider';
import styles from './scroll-hero.module.css';

const SCROLL_KEY = 'shijing:scroll:ink:source-x';
const panelCount = SCROLL_WIDTH / SCROLL_PANEL_WIDTH;
const panels = Array.from(
  { length: panelCount },
  (_, index) => `/poetry/scroll/ink/panel-${String(index + 1).padStart(2, '0')}.webp`,
);
const artworkStyle = {
  '--scroll-aspect': SCROLL_WIDTH / SCROLL_HEIGHT,
  '--scroll-panel-share': `${100 / panelCount}%`,
} as CSSProperties;

const COMPACT_CALLIGRAPHY = '(max-width: 900px), (max-aspect-ratio: 4/5)';

function calligraphyImage(slug: string, compact = false) {
  return `/poetry/scroll/ink/calligraphy/${slug}-${compact ? 'compact' : 'wide'}.webp`;
}

function verseLines(poet: ScrollPoet) {
  return poet.slug === 'li-qingzhao'
    ? ['知否，知否，', '应是绿肥红瘦。']
    : poet.verse.split(/(?<=[，。！？；])/u).filter(Boolean);
}

function PoemCalligraphy({ poet }: { poet: ScrollPoet }) {
  const { slug } = poet;
  const [panels, setPanels] = useState<{ front: string | null; back: string | null }>(() => ({
    front: slug,
    back: null,
  }));

  useEffect(() => {
    let superseded = false;
    const incoming = new window.Image();
    incoming.src = calligraphyImage(slug, window.matchMedia(COMPACT_CALLIGRAPHY).matches);
    void incoming.decode().then(
      () => {
        if (superseded) return;
        setPanels((shown) => (shown.front === slug ? shown : { front: slug, back: shown.front }));
      },
      () => {
        if (!superseded) setPanels({ front: null, back: null });
      },
    );
    return () => {
      superseded = true;
    };
  }, [slug]);

  return (
    <figure className={styles.poemBand} data-scroll-hanging data-poet={slug}>
      <div className={styles.poemSheets} aria-hidden="true">
        {[panels.back, panels.front].map(
          (panel, index) =>
            panel && (
              <picture
                key={panel}
                className={styles.poemPanel}
                data-entering={index === 1 && panels.back !== null}
              >
                <source media={COMPACT_CALLIGRAPHY} srcSet={calligraphyImage(panel, true)} />
                <Image
                  src={calligraphyImage(panel)}
                  alt=""
                  width={2160}
                  height={228}
                  unoptimized
                  loading="eager"
                  className={styles.poemPicture}
                  data-poem-panel={panel}
                  onError={() => {
                    if (index === 1) {
                      setPanels((shown) =>
                        shown.front === panel ? { front: null, back: null } : shown,
                      );
                    }
                  }}
                />
              </picture>
            ),
        )}
      </div>
      <figcaption className={panels.front ? styles.visuallyHidden : styles.verseFallback}>
        {verseLines(poet).map((line, index) => (
          <span key={index}>{line}</span>
        ))}
      </figcaption>
    </figure>
  );
}

interface MotionCrop {
  x: number;
  y: number;
  width: number;
  height: number;
  frames: number;
  columns: number;
  ms: number;
  replaceBase?: boolean;
}

const motionAnchors: Partial<Record<string, MotionCrop>> = generatedMotionAnchors;

interface SeparatedActorCrop extends MotionCrop {
  foreground?: boolean;
}

interface SeparatedScrollAssets {
  panels: Partial<Record<number, HTMLImageElement>>;
  actors: Partial<Record<string, { idle: HTMLImageElement; foreground?: HTMLImageElement }>>;
}

const separatedPanelNumbers: readonly number[] = layeredScrollManifest.panels;
const separatedActors: Partial<Record<string, SeparatedActorCrop>> = layeredScrollManifest.actors;
const separatedArtwork = '/poetry/scroll/ink/separated';

async function decodeBitmap(src: string, width: number, height: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const bitmap = new window.Image();
  const cancel = () => bitmap.removeAttribute('src');
  signal.addEventListener('abort', cancel, { once: true });
  try {
    bitmap.src = src;
    await bitmap.decode();
    signal.throwIfAborted();
    if (bitmap.naturalWidth !== width || bitmap.naturalHeight !== height) {
      throw new Error(`Unexpected bitmap size for ${src}`);
    }
    return bitmap;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

function useSeparatedScrollAssets() {
  const [assets, setAssets] = useState<SeparatedScrollAssets | null>(null);

  useEffect(() => {
    if (!separatedPanelNumbers.length) return;
    const request = new AbortController();
    const { signal } = request;
    const panelAssets = separatedPanelNumbers.map(async (number) => {
      const filename = `panel-${String(number).padStart(2, '0')}.webp`;
      return [
        number,
        await decodeBitmap(
          `${separatedArtwork}/${filename}`,
          SCROLL_PANEL_WIDTH,
          SCROLL_HEIGHT,
          signal,
        ),
      ] as const;
    });
    const actorAssets = Object.entries(layeredScrollManifest.actors).map(async ([slug, crop]) => {
      const { width, height, foreground } = crop as SeparatedActorCrop;
      const prefix = `${separatedArtwork}/${slug}`;
      const [idle, front] = await Promise.all([
        decodeBitmap(`${prefix}-idle.webp`, width, height, signal),
        foreground ? decodeBitmap(`${prefix}-front.webp`, width, height, signal) : undefined,
      ]);
      return [slug, { idle, foreground: front }] as const;
    });
    // Present the clean tiles and their complete idle figures in the same commit.
    void Promise.all([Promise.all(panelAssets), Promise.all(actorAssets)]).then(
      ([panels, actors]) => {
        if (!signal.aborted) {
          setAssets({ panels: Object.fromEntries(panels), actors: Object.fromEntries(actors) });
        }
      },
      () => request.abort(),
    );

    return () => request.abort();
  }, []);

  return assets;
}

function cropStyle({ x, y, width, height }: MotionCrop): CSSProperties {
  return {
    left: `${(100 * x) / SCROLL_WIDTH}%`,
    top: `${(100 * y) / SCROLL_HEIGHT}%`,
    width: `${(100 * width) / SCROLL_WIDTH}%`,
    height: `${(100 * height) / SCROLL_HEIGHT}%`,
  };
}

function drawStill(
  painter: CanvasRenderingContext2D,
  bitmap: HTMLImageElement,
  width: number,
  height: number,
) {
  painter.clearRect(0, 0, width, height);
  painter.drawImage(bitmap, 0, 0, width, height);
}

function PreparedScrollBitmap({
  bitmap,
  panel,
  foreground,
}: {
  bitmap: HTMLImageElement;
  panel?: number;
  foreground?: { slug: string; crop: MotionCrop };
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { naturalWidth: width, naturalHeight: height } = bitmap;
  useLayoutEffect(() => {
    const painter = canvas.current?.getContext('2d');
    if (painter) drawStill(painter, bitmap, width, height);
  }, [bitmap, width, height]);

  return (
    <canvas
      ref={canvas}
      className={foreground ? styles.motion : styles.panel}
      style={foreground ? cropStyle(foreground.crop) : undefined}
      width={width}
      height={height}
      data-scroll-panel={panel}
      data-layer-source={panel ? 'clean' : undefined}
      data-poet-foreground={foreground?.slug}
      aria-hidden="true"
    />
  );
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

function PoetMotion({
  poet,
  crop,
  index,
  reduced,
  idleFrame,
}: {
  poet: ScrollPoet;
  crop: MotionCrop;
  index: number;
  reduced: boolean;
  idleFrame?: HTMLImageElement;
}) {
  const overlay = useRef<HTMLCanvasElement>(null);
  const hasMoved = useRef(false);
  const [ready, setReady] = useState(false);
  const [running, setRunning] = useState(false);

  useLayoutEffect(() => {
    const painter = overlay.current?.getContext('2d');
    if (painter && idleFrame) drawStill(painter, idleFrame, crop.width, crop.height);
  }, [idleFrame, crop.width, crop.height, reduced]);

  useEffect(() => {
    const node = overlay.current;
    const context = node?.getContext('2d');
    if (!node || !context || (reduced && (!crop.replaceBase || idleFrame))) return;

    const request = new AbortController();
    let visible = false;
    let requested = false;
    let active = false;
    let timer = 0;
    let frameId = 0;
    let previousFrame = -1;
    let sprite: HTMLImageElement | null = null;
    const { width, height, columns, frames, ms } = crop;

    const draw = (frame: number) => {
      if (!sprite || frame === previousFrame) return;
      previousFrame = frame;
      context.clearRect(0, 0, width, height);
      context.drawImage(
        sprite,
        (frame % columns) * width,
        Math.floor(frame / columns) * height,
        width,
        height,
        0,
        0,
        width,
        height,
      );
    };

    const drawIdle = () => {
      if (idleFrame) {
        previousFrame = -1;
        drawStill(context, idleFrame, width, height);
      } else {
        draw(0);
      }
    };

    const clear = () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frameId);
      timer = 0;
      active = false;
      setRunning(false);
      drawIdle();
    };

    const schedule = () => {
      if (reduced || !visible || !sprite || document.hidden || active || timer) return;
      const delay = hasMoved.current ? 3000 + Math.random() * 2000 : 550 * (1 + (index % 4));
      timer = window.setTimeout(() => {
        timer = 0;
        active = true;
        hasMoved.current = true;
        setRunning(true);
        const start = performance.now();
        const tick = (now: number) => {
          const progress = Math.max(0, (now - start) / ms);
          if (progress >= 1) {
            drawIdle();
            active = false;
            setRunning(false);
            schedule();
            return;
          }
          draw(Math.min(frames - 1, Math.floor(progress * frames)));
          frameId = window.requestAnimationFrame(tick);
        };
        frameId = window.requestAnimationFrame(tick);
      }, delay);
    };

    const sync = () => {
      if (visible && !document.hidden) {
        if (sprite) {
          schedule();
        } else if (!requested) {
          requested = true;
          const src = idleFrame
            ? `${separatedArtwork}/${poet.slug}-motion.webp`
            : `/poetry/scroll/ink/gestures-v6/${poet.slug}.webp?v=3`;
          void decodeBitmap(
            src,
            columns * width,
            Math.ceil(frames / columns) * height,
            request.signal,
          ).then(
            (atlas) => {
              if (request.signal.aborted) return;
              sprite = atlas;
              drawIdle();
              setReady(true);
              schedule();
            },
            () => {},
          );
        }
      } else clear();
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        sync();
      },
      { threshold: 0.01 },
    );
    observer.observe(node);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clear();
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      request.abort();
    };
  }, [crop, idleFrame, index, poet.slug, reduced]);

  return (
    <canvas
      ref={overlay}
      className={styles.motion}
      width={crop.width}
      height={crop.height}
      style={cropStyle(crop)}
      data-poet-motion={poet.slug}
      data-frame-count={crop.frames}
      data-action={running && !reduced ? 'gesture' : 'idle'}
      data-ready={!!idleFrame || (ready && (!reduced || !!crop.replaceBase))}
      data-layer-source={idleFrame ? 'separated' : 'legacy'}
      aria-hidden="true"
    />
  );
}

function usePoetRecitation() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const request = useRef(0);
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'playing' | 'error'>('idle');

  const stopVoice = useCallback(() => {
    request.current += 1;
    const player = audioRef.current;
    if (player) {
      player.pause();
      player.onended = null;
      player.onerror = null;
    }
    if (utteranceRef.current) {
      utteranceRef.current = null;
      window.speechSynthesis?.cancel();
    }
  }, []);

  useEffect(() => stopVoice, [stopVoice]);

  const playVoice = useCallback(
    (poet: ScrollPoet) => {
      stopVoice();
      const playback = request.current;
      const player = audioRef.current;
      setVoiceStatus('playing');

      let triedSynthesis = false;
      const retryWithSpeech = () => {
        if (request.current !== playback || triedSynthesis) return;
        triedSynthesis = true;
        player?.pause();
        const synth = window.speechSynthesis;
        const voices = synth?.getVoices() ?? [];
        const voice =
          voices.find((entry) => /^zh[-_](?:cn|hans)(?:$|[-_])/i.test(entry.lang)) ??
          voices.find((entry) => /^zh(?:$|[-_]tw$)/i.test(entry.lang));
        if (!synth || !voice) {
          setVoiceStatus('error');
          return;
        }

        const speech = new SpeechSynthesisUtterance(poet.verse);
        speech.voice = voice;
        speech.lang = voice.lang;
        speech.rate = 0.86;
        speech.onend = () => {
          if (request.current === playback) {
            utteranceRef.current = null;
            setVoiceStatus('idle');
          }
        };
        speech.onerror = () => {
          if (request.current === playback) {
            utteranceRef.current = null;
            setVoiceStatus('error');
          }
        };
        utteranceRef.current = speech;
        try {
          synth.speak(speech);
        } catch {
          utteranceRef.current = null;
          setVoiceStatus('error');
        }
      };

      if (!player) {
        retryWithSpeech();
        return;
      }

      player.onended = () => {
        if (!triedSynthesis && request.current === playback) setVoiceStatus('idle');
      };
      player.onerror = retryWithSpeech;
      player.src = localRecitationSource(poet.slug);
      void player.play().catch(retryWithSpeech);
    },
    [stopVoice],
  );

  const clearVoice = useCallback(() => {
    stopVoice();
    setVoiceStatus('idle');
  }, [stopVoice]);

  return { audioRef, voiceStatus, playVoice, clearVoice };
}

interface ScrollView {
  left: number;
  width: number;
  height: number;
  end: number;
}

export interface ScrollHeroProps {
  onNavigate?: (href: string, verse?: string) => void;
}

export function ScrollHero({ onNavigate }: ScrollHeroProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const verseBubble = useRef<HTMLElement>(null);
  const [view, setView] = useState<ScrollView>({ left: 0, width: 0, height: 0, end: 0 });
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const separatedAssets = useSeparatedScrollAssets();
  const { audioRef, voiceStatus, playVoice, clearVoice } = usePoetRecitation();
  const { setEnabled: setGlobalMusicEnabled } = useShijingBgm();
  useShijingBgmDuck('scroll-recitation', voiceStatus === 'playing');
  const nameplates = useRef<Record<string, HTMLButtonElement | null>>({});
  const saveTimeout = useRef(0);
  const hold = useRef({ delay: 0, frame: 0, repeated: false });
  const drag = useRef<{ pointer: number; start: number; left: number; moved: boolean } | null>(
    null,
  );

  const savePosition = useCallback(() => {
    const viewport = scroller.current;
    if (!viewport?.clientHeight) return;
    try {
      sessionStorage.setItem(
        SCROLL_KEY,
        String((viewport.scrollLeft * SCROLL_HEIGHT) / viewport.clientHeight),
      );
    } catch {
      // Storage access is optional, for example in privacy-restricted frames.
    }
  }, []);

  const readScrollView = useCallback(() => {
    const viewport = scroller.current;
    if (!viewport) return;
    setView({
      left: viewport.scrollLeft,
      width: viewport.clientWidth,
      height: viewport.clientHeight,
      end: viewport.scrollWidth - viewport.clientWidth,
    });
  }, []);

  useEffect(() => {
    const viewport = scroller.current;
    if (!viewport) return;

    try {
      const remembered = Number(sessionStorage.getItem(SCROLL_KEY));
      if (Number.isFinite(remembered) && remembered > 0) {
        viewport.scrollLeft = (remembered * viewport.clientHeight) / SCROLL_HEIGHT;
      }
    } catch {
      // Start at the first painting if a position cannot be restored.
    }
    readScrollView();
    const observer = new ResizeObserver(readScrollView);
    observer.observe(viewport);
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        clearVoice();
      }
    });
    visibility.observe(viewport);
    window.addEventListener('pagehide', savePosition);
    return () => {
      observer.disconnect();
      visibility.disconnect();
      window.removeEventListener('pagehide', savePosition);
      window.clearTimeout(saveTimeout.current);
    };
  }, [clearVoice, readScrollView, savePosition]);

  const stopHold = useCallback(() => {
    window.clearTimeout(hold.current.delay);
    window.cancelAnimationFrame(hold.current.frame);
  }, []);

  useEffect(() => {
    window.addEventListener('blur', stopHold);
    return () => {
      window.removeEventListener('blur', stopHold);
      stopHold();
    };
  }, [stopHold]);

  const move = (direction: number) => {
    const viewport = scroller.current;
    if (!viewport) return;
    viewport.scrollBy({
      left: direction * Math.max(128, Math.min(320, viewport.clientWidth * 0.23)),
      behavior: reduced ? 'instant' : 'smooth',
    });
  };

  const beginHold = (event: PointerEvent<HTMLButtonElement>, direction: number) => {
    if (event.button !== 0 || !event.isPrimary) return;
    stopHold();
    event.currentTarget.setPointerCapture(event.pointerId);
    hold.current.repeated = false;
    hold.current.delay = window.setTimeout(() => {
      hold.current.repeated = true;
      let lastFrame = 0;
      const tick = (now: number) => {
        const viewport = scroller.current;
        if (!viewport) return;
        if (lastFrame) {
          viewport.scrollLeft += direction * Math.min(now - lastFrame, 32) * 0.55;
        }
        lastFrame = now;
        hold.current.frame = window.requestAnimationFrame(tick);
      };
      hold.current.frame = window.requestAnimationFrame(tick);
    }, 180);
  };

  const tapArrow = (event: MouseEvent<HTMLButtonElement>, direction: number) => {
    if (!hold.current.repeated || event.detail === 0) move(direction);
    hold.current.repeated = false;
  };

  const routeToPoet = (event: MouseEvent<HTMLAnchorElement>, poet: ScrollPoet) => {
    savePosition();
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    clearVoice();
    if (!onNavigate) return;
    event.preventDefault();
    onNavigate(`/poets/chat/${poet.slug}`, poet.verse);
  };

  const clearHover = () => {
    setPreview(null);
  };

  const close = (restoreFocus = false) => {
    if (restoreFocus && selected) nameplates.current[selected]?.focus({ preventScroll: true });
    setSelected(null);
    clearHover();
    clearVoice();
  };

  const previewPoet = (event: PointerEvent<HTMLButtonElement>, poet: ScrollPoet) => {
    if (selected || event.pointerType !== 'mouse' || drag.current) return;
    setPreview(poet.slug);
  };

  const selectPoet = (poet: ScrollPoet) => {
    if (selected === poet.slug) {
      close();
      return;
    }
    clearHover();
    clearVoice();
    setSelected(poet.slug);
  };

  const handleKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      close(true);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      move(event.key === 'ArrowLeft' ? -1 : 1);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      scroller.current?.scrollTo({
        left: event.key === 'Home' ? 0 : view.end,
        behavior: reduced ? 'instant' : 'smooth',
      });
    }
  };

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (
      event.pointerType !== 'mouse' ||
      event.button !== 0 ||
      (event.target as Element).closest('button, a, aside')
    )
      return;
    drag.current = {
      pointer: event.pointerId,
      start: event.clientX,
      left: event.currentTarget.scrollLeft,
      moved: false,
    };
  };

  const dragScroll = (event: PointerEvent<HTMLDivElement>) => {
    const gesture = drag.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const distance = gesture.start - event.clientX;
    if (!gesture.moved && Math.abs(distance) < 8) return;
    if (!gesture.moved) {
      gesture.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      clearHover();
    }
    event.currentTarget.scrollLeft = gesture.left + distance;
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId === drag.current?.pointer) drag.current = null;
  };

  const activePoet = getScrollPoet(selected ?? preview ?? '');
  const scale = view.height / SCROLL_HEIGHT;
  const relativeX = activePoet ? activePoet.x * scale - view.left : -100;
  const bubbleWidth = Math.min(selected ? 304 : 268, view.width - 24);
  const roomOnRight = view.width - relativeX;
  const bubbleSide =
    roomOnRight >= bubbleWidth + 56 ? 'right' : relativeX >= bubbleWidth + 56 ? 'left' : 'above';
  const centeredBubbleLeft = Math.max(
    12,
    Math.min(view.width - bubbleWidth - 12, relativeX - bubbleWidth / 2),
  );
  const bubbleX =
    view.left +
    (bubbleSide === 'right'
      ? relativeX + 45
      : bubbleSide === 'left'
        ? relativeX - bubbleWidth - 45
        : centeredBubbleLeft);
  const bubbleVisible = activePoet && relativeX >= -12 && relativeX < view.width + 12;
  let versePoet: ScrollPoet = scrollPoets[0];
  if (selected && bubbleVisible) {
    versePoet = activePoet;
  } else if (view.left > 1 && scale > 0) {
    const centerX = (view.left + view.width / 2) / scale;
    versePoet = scrollPoets.reduce<ScrollPoet>(
      (nearest, poet) =>
        Math.abs(poet.x - centerX) < Math.abs(nearest.x - centerX) ? poet : nearest,
      versePoet,
    );
  }
  const anchorY = activePoet ? activePoet.y * scale : 0;
  const activeReference = activePoet && recitationReferences[activePoet.slug];
  const pinnedBubbleHeight = activeReference ? 250 : 210;
  const placeBelow = bubbleSide === 'above' && anchorY < (selected ? pinnedBubbleHeight : 105);
  const bubbleY =
    bubbleSide === 'above'
      ? placeBelow
        ? anchorY + 30
        : anchorY - 30
      : Math.max(84, Math.min(view.height - 86, anchorY));

  useLayoutEffect(() => {
    const bubble = verseBubble.current;
    if (!bubble || !bubbleVisible) return;

    const contain = () => {
      const height = bubble.offsetHeight;
      const anchorOffset = bubbleSide === 'above' ? (placeBelow ? 0 : height) : height / 2;
      const top = bubbleY - anchorOffset;
      const containedTop = Math.max(12, Math.min(view.height - height - 12, top));
      bubble.style.setProperty('--bubble-offset-y', `${containedTop - top}px`);
    };
    contain();
    const observer = new ResizeObserver(contain);
    observer.observe(bubble);
    return () => observer.disconnect();
  }, [bubbleVisible, bubbleSide, bubbleY, placeBelow, selected, view.height]);

  const poemBubble = bubbleVisible && activePoet && (
    <aside
      ref={verseBubble}
      id="scroll-poet-verse"
      className={styles.bubble}
      aria-label={`${activePoet.name}的诗文`}
      data-side={placeBelow ? 'below' : bubbleSide}
      data-pinned={Boolean(selected)}
      style={
        {
          width: bubbleWidth,
          left: bubbleX,
          top: bubbleY,
          '--poet-accent': activePoet.accent,
          '--bubble-pointer-x': `${relativeX + view.left - bubbleX}px`,
        } as CSSProperties
      }
    >
      <p className={styles.work}>《{activePoet.work}》</p>
      <p className={styles.verse}>
        {verseLines(activePoet).map((line, lineIndex) => (
          <span key={lineIndex}>{line}</span>
        ))}
      </p>
      <p className={styles.source}>
        {activePoet.dynasty} · {activePoet.name}
      </p>
      {selected && (
        <>
          <button
            type="button"
            className={styles.dismiss}
            aria-label="收起诗文"
            onClick={() => close(true)}
          >
            <X aria-hidden="true" size={16} />
          </button>
          <div className={styles.actions}>
            {activeReference ? (
              <a
                href={activeReference.url}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  clearVoice();
                  setGlobalMusicEnabled(false);
                }}
              >
                <Volume2 aria-hidden="true" size={16} /> 听{activeReference.reader}
                {activeReference.format ?? '朗诵'}
                <ArrowUpRight aria-hidden="true" size={13} />
              </a>
            ) : (
              <button type="button" onClick={() => playVoice(activePoet)}>
                <Volume2 aria-hidden="true" size={16} /> 听本地短句
              </button>
            )}
            <Link
              href={`/poets/chat/${activePoet.slug}`}
              onClick={(event) => routeToPoet(event, activePoet)}
            >
              与{activePoet.name}对话 <ArrowUpRight aria-hidden="true" size={15} />
            </Link>
          </div>
          {activeReference && (
            <button
              className={styles.localVoice}
              type="button"
              onClick={() => playVoice(activePoet)}
            >
              听本地短句
            </button>
          )}
          {voiceStatus === 'error' && (
            <p role="status" className={styles.voiceStatus}>
              暂时无法播放本地短句，请重试。
            </p>
          )}
          {voiceStatus === 'playing' && (
            <p role="status" className={styles.visuallyHidden}>
              正在朗诵
            </p>
          )}
        </>
      )}
    </aside>
  );

  return (
    <section className={styles.hero} aria-label="诗境十人长卷">
      <h1 className={styles.visuallyHidden}>诗境十人长卷</h1>
      <a className={styles.skip} href="#discover">
        跳到诗词入口
      </a>
      <audio ref={audioRef} preload="none" data-poetry-audio="recitation" hidden />
      <div className={styles.captionRow}>
        <p className={styles.verseBand} data-scroll-caption data-poet={versePoet.slug}>
          {versePoet.dynasty} · {versePoet.name}《{versePoet.work}》
        </p>
        <ScrollMusic reciting={voiceStatus === 'playing'} />
      </div>
      <div
        className={styles.viewport}
        ref={scroller}
        role="region"
        aria-label="诗人画卷，按左右方向键游览"
        tabIndex={0}
        onKeyDown={handleKeys}
        onPointerDown={startDrag}
        onPointerMove={dragScroll}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onPointerLeave={(event) => {
          if (!drag.current?.moved) endDrag(event);
        }}
        onScroll={() => {
          readScrollView();
          window.clearTimeout(saveTimeout.current);
          saveTimeout.current = window.setTimeout(savePosition, 120);
        }}
      >
        <div
          className={styles.artwork}
          style={artworkStyle}
          data-layered-scroll={separatedAssets ? 'ready' : 'fallback'}
        >
          <div className={styles.panels} aria-hidden="true">
            {panels.map((src, index) => {
              const panel = index + 1;
              const clean = separatedAssets?.panels[panel];
              return clean ? (
                <PreparedScrollBitmap key={src} bitmap={clean} panel={panel} />
              ) : (
                <Image
                  key={src}
                  src={src}
                  alt=""
                  className={styles.panel}
                  width={SCROLL_PANEL_WIDTH}
                  height={SCROLL_HEIGHT}
                  unoptimized
                  draggable={false}
                  loading={index < 2 ? 'eager' : 'lazy'}
                  fetchPriority={index === 0 ? 'high' : 'auto'}
                  data-scroll-panel={panel}
                  data-layer-source="original"
                />
              );
            })}
          </div>
          {scrollPoets.map((poet, index) => {
            const separatedCrop = separatedActors[poet.slug];
            if (separatedCrop) {
              const actor = separatedAssets?.actors[poet.slug];
              return actor ? (
                <Fragment key={poet.slug}>
                  <PoetMotion
                    poet={poet}
                    crop={separatedCrop}
                    index={index}
                    reduced={reduced}
                    idleFrame={actor.idle}
                  />
                  {actor.foreground && (
                    <PreparedScrollBitmap
                      bitmap={actor.foreground}
                      foreground={{ slug: poet.slug, crop: separatedCrop }}
                    />
                  )}
                </Fragment>
              ) : null;
            }
            const crop = motionAnchors[poet.slug];
            return crop ? (
              <PoetMotion key={poet.slug} poet={poet} crop={crop} index={index} reduced={reduced} />
            ) : null;
          })}
          {scrollPoets.map((poet) => (
            <Fragment key={poet.slug}>
              <button
                ref={(node) => {
                  nameplates.current[poet.slug] = node;
                }}
                className={styles.nameplate}
                style={
                  {
                    left: `${(100 * poet.x) / SCROLL_WIDTH}%`,
                    top: `${(100 * poet.y) / SCROLL_HEIGHT}%`,
                    '--poet-accent': poet.accent,
                  } as CSSProperties
                }
                type="button"
                aria-expanded={selected === poet.slug}
                aria-controls={selected === poet.slug ? 'scroll-poet-verse' : undefined}
                onClick={() => selectPoet(poet)}
                onPointerEnter={(event) => previewPoet(event, poet)}
                onPointerLeave={clearHover}
              >
                {poet.name}
              </button>
              {activePoet?.slug === poet.slug && poemBubble}
            </Fragment>
          ))}
        </div>
      </div>
      <PoemCalligraphy poet={versePoet} />
      {([-1, 1] as const).map((direction) => {
        const left = direction === -1;
        const Icon = left ? ChevronLeft : ChevronRight;
        return (
          <button
            key={direction}
            type="button"
            className={styles.arrow}
            data-direction={left ? 'left' : 'right'}
            aria-label={left ? '向左卷动' : '向右卷动'}
            aria-disabled={left ? view.left <= 1 : view.left >= view.end - 1}
            onPointerDown={(event) => beginHold(event, direction)}
            onPointerUp={stopHold}
            onPointerCancel={stopHold}
            onLostPointerCapture={stopHold}
            onClick={(event) => tapArrow(event, direction)}
          >
            <Icon aria-hidden="true" />
          </button>
        );
      })}
    </section>
  );
}

export default ScrollHero;
