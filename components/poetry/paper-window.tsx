'use client';

import {
  createContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import styles from './paper-window.module.css';
import { paintings } from './window-paintings';

const storageKey = 'shijing:paper-window:current-v1';
const change = 'shijing:paper-window-changed';
let memory = -1;

function current() {
  if (memory !== -1) return memory;
  try {
    const value = Number(sessionStorage.getItem(storageKey) ?? -1);
    if (Number.isInteger(value) && value >= -1 && value < paintings.length) return value;
  } catch {
    // Private browsing may disallow storage. The in-memory cursor still works.
  }
  return memory;
}

function subscribe(notify: () => void) {
  window.addEventListener(change, notify);
  return () => window.removeEventListener(change, notify);
}

function first() {
  return 0;
}
function snapshot() {
  return Math.max(0, current());
}

// Reserve once per navigation, not per mount: the pending indicator and
// the streamed route fallback share the same print, including in Strict Mode.
export function advancePaperWindow() {
  memory = (current() + 1) % paintings.length;
  try {
    sessionStorage.setItem(storageKey, String(memory));
  } catch {
    /* session memory only */
  }
  window.dispatchEvent(new Event(change));
}

export const WindowCover = createContext<'covered' | 'dismissed' | null>(null);

type WindowProps = {
  compact?: boolean;
  preview?: boolean;
  paused?: boolean;
  onEntryEnd?: () => void;
  entryDone?: boolean;
};

export function PaperWindow({
  compact = false,
  preview = false,
  paused = false,
  onEntryEnd,
  entryDone,
}: WindowProps) {
  const cursor = useSyncExternalStore(subscribe, snapshot, first);
  const [frame, setFrame] = useState(0);
  const [closing, setClosing] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [visible, setVisible] = useState(true);
  const index = preview ? frame : cursor;
  const scene = paintings[index];
  const stopped = !visible || reduced || compact || paused || frame >= paintings.length - 1;

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReduced(preference.matches);
    const syncVisibility = () => setVisible(!document.hidden);
    syncMotion();
    syncVisibility();
    preference.addEventListener('change', syncMotion);
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      preference.removeEventListener('change', syncMotion);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  useEffect(() => {
    if (stopped || closing) return;
    // Skip speculative requests on fast transitions. Never fetch the entire collection.
    const preload = window.setTimeout(() => {
      const next = new Image();
      next.decoding = 'async';
      next.fetchPriority = 'low';
      next.src = paintings[(index + 1) % paintings.length].file;
    }, 1100);
    const timer = window.setTimeout(() => setClosing(true), 4400);
    return () => {
      window.clearTimeout(preload);
      window.clearTimeout(timer);
    };
  }, [index, closing, stopped]);

  useEffect(() => {
    if (!closing || stopped) return;
    const timer = window.setTimeout(() => {
      // A route boundary may replace the pending card during this interval.
      if (!preview && snapshot() === index) advancePaperWindow();
      setFrame((value) => value + 1);
      setClosing(false);
    }, 580);
    return () => window.clearTimeout(timer);
  }, [closing, index, preview, stopped]);

  return (
    <figure
      className={styles.figure}
      data-compact={compact}
      data-closing={closing && !stopped}
      data-entry={onEntryEnd && frame === 0 ? (entryDone ? 'done' : 'true') : undefined}
      data-print={index + 1}
      style={{ '--print': 'url("' + scene.file + '")', '--focus': scene.focus } as CSSProperties}
    >
      <div className={styles.rim} aria-hidden="true">
        <div className={styles.opening}>
          <div key={scene.file} className={styles.painting} />
          <div className={styles.leaf}>
            <i />
          </div>
          <div
            className={styles.leaf}
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget && frame === 0 && !entryDone) onEntryEnd?.();
            }}
          >
            <i />
          </div>
        </div>
      </div>
      <figcaption>
        <span>{scene.verse}</span>
        <cite>配诗 · {scene.poem}</cite>
        <small>
          {scene.title} · {scene.artist}
        </small>
        {preview && (
          <small>
            {String(index + 1).padStart(2, '0')} / {paintings.length}
          </small>
        )}
      </figcaption>
    </figure>
  );
}
