'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

export interface DragOffset {
  readonly x: number;
  readonly y: number;
}

export interface UseDraggableOffsetOptions {
  readonly containerRef: RefObject<HTMLElement | null>;
  readonly targetRef: RefObject<HTMLElement | null>;
  readonly storageKey?: string;
  readonly margin?: number;
  /** Invoked only after an actual drag is released, not when it is cancelled. */
  readonly onDragRelease?: (event: PointerEvent) => void;
  /** Skip starting a drag when pointerdown hits a matching descendant selector. */
  readonly ignoreSelector?: string;
  /** Suspend interaction and resize clamping while the target uses a fixed layout. */
  readonly disabled?: boolean;
}

function readStoredOffset(storageKey?: string): DragOffset {
  if (!storageKey || typeof window === 'undefined') return { x: 0, y: 0 };
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (Number.isFinite(raw?.x) && Number.isFinite(raw?.y)) {
      return { x: raw.x, y: raw.y };
    }
  } catch {
    // Ignore storage read errors
  }
  return { x: 0, y: 0 };
}

function saveStoredOffset(storageKey: string | undefined, offset: DragOffset): void {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    if (offset.x === 0 && offset.y === 0) {
      localStorage.removeItem(storageKey);
    } else {
      localStorage.setItem(storageKey, JSON.stringify(offset));
    }
  } catch {
    // Ignore storage write errors
  }
}

function clamp(value: number, min: number, max: number): number {
  if (min > max) return 0;
  return Math.min(max, Math.max(min, value));
}

export interface AttachedPanelRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Computes a viewport-clamped position for a companion dialog anchored beside
 * its character standee (or above/below when docked), automatically flipping
 * horizontally when the dragged character approaches a screen edge.
 */
export function computeAttachedPanelPosition(params: {
  readonly container: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  };
  readonly anchor: AttachedPanelRect;
  readonly panel: { readonly width: number; readonly height: number };
  readonly preferSide: 'left' | 'right';
  readonly compact?: boolean;
  readonly gap?: number;
  readonly margin?: number;
}): { readonly left: number; readonly top: number } {
  const { container, anchor, panel, preferSide, compact = false, gap = 12, margin = 12 } = params;
  const relLeft = anchor.left - container.left;
  const relRight = anchor.right - container.left;
  const relTop = anchor.top - container.top;
  const relBottom = anchor.bottom - container.top;

  const maxLeft = Math.max(margin, container.width - panel.width - margin);
  const maxTop = Math.max(margin, container.height - panel.height - margin);

  if (compact) {
    const rawLeft = preferSide === 'left' ? relRight - panel.width : relLeft;
    const left = Math.round(clamp(rawLeft, margin, maxLeft));
    const aboveTop = relTop - gap - panel.height;
    const belowTop = relBottom + gap;
    const rawTop = aboveTop >= margin ? aboveTop : belowTop;
    const top = Math.round(clamp(rawTop, margin, maxTop));
    return { left, top };
  }

  const spaceLeft = relLeft - gap - margin;
  const spaceRight = container.width - relRight - gap - margin;
  const leftX = relLeft - gap - panel.width;
  const rightX = relRight + gap;

  let rawLeft: number;
  if (preferSide === 'left') {
    if (spaceLeft >= panel.width) rawLeft = leftX;
    else if (spaceRight >= panel.width) rawLeft = rightX;
    else rawLeft = spaceRight > spaceLeft ? rightX : leftX;
  } else {
    if (spaceRight >= panel.width) rawLeft = rightX;
    else if (spaceLeft >= panel.width) rawLeft = leftX;
    else rawLeft = spaceLeft > spaceRight ? leftX : rightX;
  }

  const left = Math.round(clamp(rawLeft, margin, maxLeft));
  const rawTop = relBottom - panel.height;
  const top = Math.round(clamp(rawTop, margin, maxTop));
  return { left, top };
}

/**
 * Smooth, container-clamped pointer dragging for floating drawers and companions.
 * Works regardless of CSS anchor corner (top/right, bottom/right, etc.) and cleanly
 * separates clicks (<= 5px movement) from drags (> 5px movement).
 */
export function useDraggableOffset({
  containerRef,
  targetRef,
  storageKey,
  margin = 8,
  onDragRelease,
  ignoreSelector,
  disabled = false,
}: UseDraggableOffsetOptions) {
  const [offset, setOffset] = useState<DragOffset>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const offsetRef = useRef<DragOffset>({ x: 0, y: 0 });
  const didDragRef = useRef(false);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanupDragRef.current?.(), []);

  // Hydrate persisted offset on next animation frame (SSR-safe & clamped to current viewport)
  useEffect(() => {
    if (!storageKey) return;
    const saved = readStoredOffset(storageKey);
    if (saved.x === 0 && saved.y === 0) return;
    const raf = window.requestAnimationFrame(() => {
      offsetRef.current = saved;
      setOffset(saved);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [storageKey]);

  const clampToContainer = useCallback(
    (candidate: DragOffset): DragOffset => {
      const container = containerRef.current;
      const target = targetRef.current;
      if (!container || !target) return candidate;
      const cRect = container.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      if (cRect.width <= 0 || cRect.height <= 0 || tRect.width <= 0 || tRect.height <= 0) {
        return candidate;
      }
      const cur = offsetRef.current;
      const baseLeft = tRect.left - cur.x;
      const baseTop = tRect.top - cur.y;
      const baseRight = tRect.right - cur.x;
      const baseBottom = tRect.bottom - cur.y;

      const minX = cRect.left + margin - baseLeft;
      const maxX = cRect.right - margin - baseRight;
      const minY = cRect.top + margin - baseTop;
      const maxY = cRect.bottom - margin - baseBottom;
      return {
        x: Math.round(clamp(candidate.x, minX, maxX)),
        y: Math.round(clamp(candidate.y, minY, maxY)),
      };
    },
    [containerRef, targetRef, margin],
  );

  // Re-clamp cleanly whenever the window resizes
  useEffect(() => {
    const onResize = () => {
      if (disabled) return;
      const cur = offsetRef.current;
      if (cur.x === 0 && cur.y === 0) return;
      const next = clampToContainer(cur);
      if (next.x !== cur.x || next.y !== cur.y) {
        offsetRef.current = next;
        setOffset(next);
        saveStoredOffset(storageKey, next);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [clampToContainer, storageKey, disabled]);

  const reset = useCallback(() => {
    const zero = { x: 0, y: 0 };
    offsetRef.current = zero;
    setOffset(zero);
    saveStoredOffset(storageKey, zero);
  }, [storageKey]);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (disabled || event.button !== 0) return;
      if (ignoreSelector && (event.target as HTMLElement | null)?.closest(ignoreSelector)) {
        return;
      }
      const container = containerRef.current;
      const target = targetRef.current;
      if (!container || !target) return;

      const cRect = container.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      const origin = offsetRef.current;
      const baseLeft = tRect.left - origin.x;
      const baseTop = tRect.top - origin.y;
      const baseRight = tRect.right - origin.x;
      const baseBottom = tRect.bottom - origin.y;
      const minX = cRect.left + margin - baseLeft;
      const maxX = cRect.right - margin - baseRight;
      const minY = cRect.top + margin - baseTop;
      const maxY = cRect.bottom - margin - baseBottom;

      didDragRef.current = false;
      let active = false;

      const handleMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (!active) {
          if (Math.hypot(dx, dy) <= 5) return;
          active = true;
          didDragRef.current = true;
          setDragging(true);
        }
        moveEvent.preventDefault();
        const next: DragOffset = {
          x: Math.round(clamp(origin.x + dx, minX, maxX)),
          y: Math.round(clamp(origin.y + dy, minY, maxY)),
        };
        offsetRef.current = next;
        setOffset(next);
      };

      const handleEnd = (endEvent: PointerEvent) => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleEnd);
        window.removeEventListener('pointercancel', handleEnd);
        cleanupDragRef.current = null;
        if (active) {
          setDragging(false);
          saveStoredOffset(storageKey, offsetRef.current);
          if (endEvent.type === 'pointerup') onDragRelease?.(endEvent);
        }
      };

      cleanupDragRef.current?.();
      cleanupDragRef.current = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleEnd);
        window.removeEventListener('pointercancel', handleEnd);
      };
      window.addEventListener('pointermove', handleMove, { passive: false });
      window.addEventListener('pointerup', handleEnd);
      window.addEventListener('pointercancel', handleEnd);
    },
    [containerRef, targetRef, ignoreSelector, margin, storageKey, onDragRelease, disabled],
  );

  const consumeDragClick = useCallback(() => {
    if (!didDragRef.current) return false;
    didDragRef.current = false;
    return true;
  }, []);

  return {
    offset,
    dragging,
    onPointerDown,
    reset,
    consumeDragClick,
  };
}
