'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, ChevronLeft, ChevronRight, Volume2, X } from 'lucide-react';
import {
  Fragment,
  memo,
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
import sceneClips from '@/lib/poetry/scroll-scene-clips.json';
import { localRecitationSource, recitationReferences } from '@/lib/poetry/scroll-audio';
import { useShijingBgm, useShijingBgmDuck } from './shijing-bgm-provider';
import styles from './scroll-hero.module.css';

const SCROLL_KEY = 'shijing:scroll:ink:source-x';
const sceneArtwork = '/poetry/scroll/ink/restored-scenes';
const redrawnScenes = new Set(['nalan-xingde', 'qu-yuan']);
const panelSuffixes: Partial<Record<number, string>> = {
  2: '-qu-redrawn',
  3: '-qu-redrawn',
  7: '-nalan-redrawn',
};
const panelCount = SCROLL_WIDTH / SCROLL_PANEL_WIDTH;
const panels = Array.from(
  { length: panelCount },
  (_, index) => {
    const panel = String(index + 1).padStart(2, '0');
    const suffix = panelSuffixes[index + 1] ?? '';
    return `${sceneArtwork}/panel-${panel}${suffix}.webp`;
  },
);
const artworkStyle = {
  '--scroll-aspect': SCROLL_WIDTH / SCROLL_HEIGHT,
  '--scroll-panel-share': `${100 / panelCount}%`,
} as CSSProperties;

const PRELOAD_ROOT_MARGIN = '0px 1800px 0px 1800px';
const decodedScrollAssets = new Set<string>();
const scrollAssetListeners = new Map<string, Set<() => void>>();

function markScrollAssetReady(src: string) {
  if (decodedScrollAssets.has(src)) return;
  decodedScrollAssets.add(src);
  const listeners = scrollAssetListeners.get(src);
  if (!listeners) return;
  listeners.forEach((notify) => notify());
  scrollAssetListeners.delete(src);
}

function subscribeScrollAssetReady(src: string, onReady: () => void) {
  if (decodedScrollAssets.has(src)) {
    onReady();
    return () => {};
  }
  let set = scrollAssetListeners.get(src);
  if (!set) {
    set = new Set();
    scrollAssetListeners.set(src, set);
  }
  set.add(onReady);
  return () => {
    set?.delete(onReady);
    if (set && set.size === 0) scrollAssetListeners.delete(src);
  };
}

function preloadScrollImage(src: string): Promise<void> {
  if (decodedScrollAssets.has(src) || typeof window === 'undefined') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const img = new window.Image();
    img.decoding = 'async';
    const done = () => {
      markScrollAssetReady(src);
      resolve();
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        void img.decode().catch(() => undefined).finally(done);
      } else {
        done();
      }
    };
    img.onerror = () => resolve();
    img.src = src;
  });
}

function poetSceneSrc(slug: string) {
  const clipName = redrawnScenes.has(slug) ? `${slug}-redrawn` : slug;
  return `${sceneArtwork}/${clipName}.webp`;
}

const ScrollPanel = memo(function ScrollPanel({ src, index }: { src: string; index: number }) {
  const slot = useRef<HTMLDivElement>(null);
  const [requested, request] = useState(() => index <= 1 || decodedScrollAssets.has(src));

  useEffect(() => {
    if (requested) return;
    const unsubscribe = subscribeScrollAssetReady(src, () => request(true));
    const node = slot.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      return unsubscribe;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        request(true);
        observer.disconnect();
      },
      { rootMargin: PRELOAD_ROOT_MARGIN, threshold: 0 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      unsubscribe();
    };
  }, [requested, src]);

  return (
    <div ref={slot} className={styles.panel}>
      {requested && (
        <Image
          src={src}
          alt=""
          width={SCROLL_PANEL_WIDTH * 2}
          height={SCROLL_HEIGHT * 2}
          unoptimized
          draggable={false}
          decoding="async"
          fetchPriority={index === 0 ? 'high' : undefined}
          onLoad={() => markScrollAssetReady(src)}
          onError={(event) => {
            const image = event.currentTarget;
            const original = '/poetry/scroll/ink/panel-' + String(index + 1).padStart(2, '0') + '.webp';
            if (image.getAttribute('src') !== original) image.src = original;
          }}
          loading="eager"
          data-scroll-panel={index + 1}
        />
      )}
    </div>
  );
});

function verseLines(poet: ScrollPoet) {
  return poet.slug === 'li-qingzhao'
    ? ['知否，知否，', '应是绿肥红瘦。']
    : poet.verse.split(/(?<=[，。！？；])/u).filter(Boolean);
}

interface SceneCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

const scenes: Partial<Record<string, SceneCrop>> = sceneClips;

function cropStyle({ x, y, width, height }: SceneCrop): CSSProperties {
  return {
    left: `${(100 * x) / SCROLL_WIDTH}%`,
    top: `${(100 * y) / SCROLL_HEIGHT}%`,
    width: `${(100 * width) / SCROLL_WIDTH}%`,
    height: `${(100 * height) / SCROLL_HEIGHT}%`,
  };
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

const PoetScene = memo(function PoetScene({
  slug,
  crop,
  reduced,
}: {
  slug: string;
  crop: SceneCrop;
  reduced: boolean;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const src = poetSceneSrc(slug);
  const [requested, setRequested] = useState(() => decodedScrollAssets.has(src));
  const [loaded, setLoaded] = useState(() => decodedScrollAssets.has(src));

  useEffect(() => {
    if (reduced || requested) return;
    const unsubscribe = subscribeScrollAssetReady(src, () => {
      setRequested(true);
      setLoaded(true);
    });
    const node = layer.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      return unsubscribe;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setRequested(true);
        observer.disconnect();
      },
      { rootMargin: PRELOAD_ROOT_MARGIN, threshold: 0 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      unsubscribe();
    };
  }, [reduced, requested, src]);

  const playing = !reduced && requested;
  const showingClip = playing && loaded;
  const width = crop.width * 2;
  const height = crop.height * 2;

  return (
    <div
      ref={layer}
      className={styles.scene}
      style={cropStyle(crop)}
      data-poet-motion={slug}
      data-motion-engine="scene"
      data-action={showingClip ? 'gesture' : 'idle'}
      aria-hidden="true"
    >
      {playing && (
        <Image
          src={src}
          alt=""
          width={width}
          height={height}
          className={styles.sceneImage}
          style={{ opacity: loaded ? 1 : 0 }}
          draggable={false}
          loading="eager"
          decoding="async"
          unoptimized
          onLoad={() => {
            markScrollAssetReady(src);
            setLoaded(true);
          }}
          onError={() => setLoaded(false)}
        />
      )}
    </div>
  );
});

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
  const { audioRef, voiceStatus, playVoice, clearVoice } = usePoetRecitation();
  const { setEnabled: setGlobalMusicEnabled } = useShijingBgm();
  useShijingBgmDuck('scroll-recitation', voiceStatus === 'playing');
  const nameplates = useRef<Record<string, HTMLButtonElement | null>>({});
  const saveTimeout = useRef(0);
  const scrollRaf = useRef(0);
  const activePoetRef = useRef(false);
  activePoetRef.current = Boolean(selected || preview);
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

  const readScrollView = useCallback((force = false) => {
    const viewport = scroller.current;
    if (!viewport) return;
    const nextLeft = viewport.scrollLeft;
    const nextWidth = viewport.clientWidth;
    const nextHeight = viewport.clientHeight;
    const nextEnd = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    setView((prev) => {
      const sizeChanged =
        prev.width !== nextWidth || prev.height !== nextHeight || prev.end !== nextEnd;
      const edgeChanged =
        (prev.left <= 1) !== (nextLeft <= 1) ||
        (prev.left >= prev.end - 1) !== (nextLeft >= nextEnd - 1);
      if (!force && !activePoetRef.current && !sizeChanged && !edgeChanged) {
        return prev;
      }
      if (!sizeChanged && Math.abs(prev.left - nextLeft) < 0.5 && !edgeChanged) {
        return prev;
      }
      return { left: nextLeft, width: nextWidth, height: nextHeight, end: nextEnd };
    });
  }, []);

  const scheduleScrollView = useCallback(() => {
    if (scrollRaf.current) return;
    scrollRaf.current = window.requestAnimationFrame(() => {
      scrollRaf.current = 0;
      readScrollView(false);
    });
  }, [readScrollView]);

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
    readScrollView(true);
    const onResize = () => readScrollView(true);
    const observer = new ResizeObserver(onResize);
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
      if (scrollRaf.current) {
        window.cancelAnimationFrame(scrollRaf.current);
        scrollRaf.current = 0;
      }
    };
  }, [clearVoice, readScrollView, savePosition]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const viewport = scroller.current;
      const centerSourceX =
        viewport && viewport.clientHeight > 0
          ? ((viewport.scrollLeft + viewport.clientWidth / 2) * SCROLL_HEIGHT) /
            viewport.clientHeight
          : SCROLL_PANEL_WIDTH / 2;

      const queue: Array<{ src: string; dist: number; priority: number }> = [];
      panels.forEach((src, index) => {
        if (decodedScrollAssets.has(src)) return;
        const centerX = (index + 0.5) * SCROLL_PANEL_WIDTH;
        queue.push({ src, dist: Math.abs(centerX - centerSourceX), priority: 0 });
      });
      if (!reduced) {
        scrollPoets.forEach(({ slug }) => {
          const crop = scenes[slug];
          if (!crop) return;
          const src = poetSceneSrc(slug);
          if (decodedScrollAssets.has(src)) return;
          const centerX = crop.x + crop.width / 2;
          queue.push({ src, dist: Math.abs(centerX - centerSourceX), priority: 1 });
        });
      }
      queue.sort((a, b) => a.dist - b.dist || a.priority - b.priority);

      let cursor = 0;
      const runWorker = async () => {
        while (!cancelled && cursor < queue.length) {
          const next = queue[cursor++];
          if (!next || decodedScrollAssets.has(next.src)) continue;
          await preloadScrollImage(next.src);
        }
      };
      void Promise.all([runWorker(), runWorker()]);
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [reduced]);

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
    readScrollView(true);
    setPreview(poet.slug);
  };

  const selectPoet = (poet: ScrollPoet) => {
    if (selected === poet.slug) {
      close();
      return;
    }
    clearHover();
    clearVoice();
    readScrollView(true);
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
  const bubbleWidth = Math.min(selected ? 304 : 268, Math.max(220, view.width - 136));
  const edgeGutter = view.width >= 640 ? 68 : 16;
  const roomOnRight = view.width - edgeGutter - relativeX;
  const roomOnLeft = relativeX - edgeGutter;
  const bubbleSide =
    roomOnRight >= bubbleWidth + 48 ? 'right' : roomOnLeft >= bubbleWidth + 48 ? 'left' : 'above';
  const centeredBubbleLeft = Math.max(
    edgeGutter,
    Math.min(view.width - bubbleWidth - edgeGutter, relativeX - bubbleWidth / 2),
  );
  const clampedRightX = Math.min(view.width - bubbleWidth - edgeGutter, relativeX + 45);
  const clampedLeftX = Math.max(edgeGutter, relativeX - bubbleWidth - 45);
  const bubbleX =
    view.left +
    (bubbleSide === 'right'
      ? clampedRightX
      : bubbleSide === 'left'
        ? clampedLeftX
        : centeredBubbleLeft);
  const bubbleVisible = activePoet && relativeX >= -12 && relativeX < view.width + 12;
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
    <section id="long-scroll" className={styles.hero} aria-label="诗境十人长卷">
      <h2 className={styles.visuallyHidden}>诗境十人长卷</h2>
      <a className={styles.skip} href="#study">
        跳到诗词入口
      </a>
      <audio ref={audioRef} preload="none" data-poetry-audio="recitation" hidden />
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
          scheduleScrollView();
          window.clearTimeout(saveTimeout.current);
          saveTimeout.current = window.setTimeout(savePosition, 120);
        }}
      >
        <div className={styles.artwork} style={artworkStyle} data-scroll-motion="scenes">
          <div className={styles.panels} aria-hidden="true">
            {panels.map((src, index) => (
              <ScrollPanel key={src} src={src} index={index} />
            ))}
          </div>
          {scrollPoets.map(({ slug }) => {
            const crop = scenes[slug];
            return crop ? <PoetScene key={slug} slug={slug} crop={crop} reduced={reduced} /> : null;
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
