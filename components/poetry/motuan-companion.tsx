'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Trash2, X } from 'lucide-react';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import {
  clampAxis,
  computeMotuanStrollTarget,
  constrainMotuanPosition,
  detectMotuanDockSide,
  isMotuanCalmForIdleBehavior,
  MOTUAN_ANIMATIONS,
  MOTUAN_ATLAS,
  MOTUAN_IDLE_FALLBACK,
  MOTUAN_LABEL_HEIGHT,
  MOTUAN_MARGIN,
  MOTUAN_NAME,
  MOTUAN_QUICK_CHIPS,
  resolveMotuanState,
  type MotuanDockSide,
  type MotuanHostSignal,
  type MotuanIdleBehavior,
  type MotuanPlacement,
  type MotuanPoint,
  type MotuanViewport,
} from '@/lib/poetry/motuan';
import styles from './motuan-companion.module.css';
import {
  resizeMotuanPanel,
  type MotuanPanelRect,
  type PanelResizeEdge,
} from '@/lib/poetry/motuan-panel';

const POSITION_KEY = 'openmaic.motuan.position';
const MESSAGES_KEY_PREFIX = 'openmaic.motuan.messages:';
const MAX_STORED_MESSAGES = 20;
const QUESTION_LIMIT = 800;
const RESIZE_EDGES: readonly { edge: PanelResizeEdge; label: string }[] = [
  { edge: 'top', label: '上边' },
  { edge: 'bottom', label: '下边' },
  { edge: 'left', label: '左边' },
  { edge: 'right', label: '右边' },
  { edge: 'nw', label: '左上角' },
  { edge: 'ne', label: '右上角' },
  { edge: 'sw', label: '左下角' },
  { edge: 'se', label: '右下角' },
];

interface LightMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

function readStoredMessages(ownerKey: string): LightMessage[] {
  try {
    const raw = JSON.parse(localStorage.getItem(`${MESSAGES_KEY_PREFIX}${ownerKey}`) ?? 'null');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (item): item is LightMessage =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          (item.role === 'user' || item.role === 'assistant') &&
          typeof item.content === 'string' &&
          item.content.trim().length > 0,
      )
      .filter((item, idx, arr) => arr.findIndex((other) => other.id === item.id) === idx)
      .slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

function saveStoredMessages(ownerKey: string, list: LightMessage[]): void {
  try {
    const key = `${MESSAGES_KEY_PREFIX}${ownerKey}`;
    if (list.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(list.slice(-MAX_STORED_MESSAGES)));
    }
  } catch {
    // Keep messages in memory if storage is unavailable.
  }
}

function readPlacement(): MotuanPlacement | null {
  try {
    const stored = JSON.parse(localStorage.getItem(POSITION_KEY) ?? 'null');
    if (!Number.isFinite(stored?.x) || !Number.isFinite(stored?.y)) return null;
    const dockSide =
      stored.dockSide === 'left' || stored.dockSide === 'right' ? stored.dockSide : undefined;
    return { x: stored.x, y: stored.y, dockSide };
  } catch {
    return null;
  }
}

function savePlacement(placement: MotuanPlacement): void {
  try {
    localStorage.setItem(POSITION_KEY, JSON.stringify(placement));
  } catch {
    // Keep position in memory if storage is unavailable.
  }
}

export interface MotuanCompanionProps {
  /** Optional real page/course status signal (generation preview or classroom media). */
  readonly hostSignal?: MotuanHostSignal;
  /** Default anchor side when no saved position exists. */
  readonly suspended?: boolean;
  /** When Master Yunjian is present on screen, Motuan stays discreetly tucked on the viewport edge until clicked. */
  readonly yunjianPresent?: boolean;
  /** Keep Motuan discreetly tucked as an edge bookmark tab on first visit until clicked. */
  readonly defaultEdgeDocked?: boolean;
  readonly autoDockWithYunjian?: boolean;
  /** Preferred vertical ratio (0–1) for the discreet edge-docked bookmark tab. */
  readonly defaultDockTopRatio?: number;
  readonly defaultCorner?: 'bottom-left' | 'bottom-right';
  /** Extra bottom clearance (e.g. above the classroom roundtable bar). */
  readonly defaultBottomOffset?: number;
  /** Minimum distance from top edge so host top-left toolbars never get overlapped. */
  readonly minTopOffset?: number;
  readonly compactAnchor?: HTMLElement | null;
  /** Classroom or page handoff callback ("请先生讲解") to summon Master Yunjian. */
  readonly onRequestYunjian?: () => void;
  /** Optional custom handoff prompt text inside the Motuan dialog. */
  readonly handoffPrompt?: string;
  /** Optional custom handoff button label inside the Motuan dialog. */
  readonly handoffLabel?: string;
  /** Identifies the host page so Motuan only references real controls available here. */
  readonly pageRole?: 'home' | 'picker' | 'generation' | 'classroom' | 'general';
}

export function MotuanCompanion({
  hostSignal,
  suspended = false,
  yunjianPresent = false,
  defaultEdgeDocked = false,
  autoDockWithYunjian = true,
  defaultDockTopRatio = 0.44,
  defaultCorner = 'bottom-right',
  defaultBottomOffset = 20,
  minTopOffset = MOTUAN_MARGIN,
  compactAnchor,
  onRequestYunjian,
  handoffPrompt = '想精读本节诗句或看批注？',
  handoffLabel = '请先生讲解',
  pageRole = 'general',
}: MotuanCompanionProps) {
  const [viewport, setViewport] = useState<MotuanViewport | null>(null);
  const [placement, setPlacement] = useState<MotuanPlacement | null>(null);
  const [domYunjianPresent, setDomYunjianPresent] = useState(false);
  const [summonedOnEdgePage, setSummonedOnEdgePage] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelSize, setPanelSize] = useState<{ width: number; height: number } | null>(null);
  const [resizedPanel, setResizedPanel] = useState<
    (MotuanPanelRect & { anchorX: number; anchorY: number }) | null
  >(null);
  const panelRef = useRef<HTMLElement>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => resizeCleanupRef.current?.(), [panelOpen, suspended]);
  const [waving, setWaving] = useState(false);
  const [dragDirection, setDragDirection] = useState<'left' | 'right' | null>(null);
  const [hovered, setHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [idleAction, setIdleAction] = useState<MotuanIdleBehavior>('idle');
  const [strollOffsetX, setStrollOffsetX] = useState(0);
  const ownerKey = useShijingAuth((s) => s.ownerId || 'guest');
  const [messagesByOwner, setMessagesByOwner] = useState<Record<string, LightMessage[]>>({});
  const messages = viewport ? (messagesByOwner[ownerKey] ?? readStoredMessages(ownerKey)) : [];
  const messagesRef = useRef<LightMessage[]>(messages);
  messagesRef.current = messages;
  const updateMessages = (updater: (prev: LightMessage[]) => LightMessage[]) => {
    const next = updater(messagesRef.current).slice(-MAX_STORED_MESSAGES);
    messagesRef.current = next;
    saveStoredMessages(ownerKey, next);
    setMessagesByOwner((prev) => ({ ...prev, [ownerKey]: next }));
  };
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState(false);
  const [justReplied, setJustReplied] = useState(false);
  const [error, setError] = useState('');
  const dialogId = useId();
  const petRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const focusAfterDock = useRef(false);
  const suppressClick = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  const replyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastInteractionAtRef = useRef<number>(Date.now());
  const lastAutoActionRef = useRef<string>('idle');
  const strollOffsetRef = useRef(0);
  strollOffsetRef.current = strollOffsetX;
  const dragRef = useRef<{
    pointer: number;
    start: MotuanPoint;
    origin: MotuanPoint;
    last: MotuanPoint;
    moved: boolean;
    dockSide?: MotuanDockSide;
  } | null>(null);

  const compact = !!compactAnchor && !!viewport &&
    (viewport.width < 768 || (viewport.width < 1024 && viewport.height < 500));
  const effectiveYunjianPresent = autoDockWithYunjian && (yunjianPresent || domYunjianPresent);
  const mobileAutoDock = !!viewport && viewport.width < 768 && !compact;
  const shouldStartEdgeDocked = defaultEdgeDocked || effectiveYunjianPresent || mobileAutoDock;
  const preferredEdgeSide: MotuanDockSide =
    defaultCorner === 'bottom-left' ? 'left' : 'right';
  const dockSide: MotuanDockSide | undefined = compact
    ? undefined
    : shouldStartEdgeDocked && !summonedOnEdgePage
      ? defaultEdgeDocked
        ? preferredEdgeSide
        : (placement?.dockSide ?? preferredEdgeSide)
      : placement?.dockSide;
  const scopeKey = hostSignal?.scopeKey;

  useEffect(() => {
    if (yunjianPresent) return;
    const detect = () =>
      setDomYunjianPresent(Boolean(document.querySelector('[data-yunjian-present="true"]')));
    detect();
    const observer = new MutationObserver(detect);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [yunjianPresent]);

  useEffect(() => {
    setSummonedOnEdgePage(false);
    setPanelOpen(false);
  }, [scopeKey, effectiveYunjianPresent, defaultEdgeDocked]);

  useEffect(() => {
    const updateViewport = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    setPlacement(readPlacement());
    updateViewport();
    window.addEventListener('resize', updateViewport);

    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReducedMotion(!!media?.matches);
    updateMotion();
    media?.addEventListener?.('change', updateMotion);

    return () => {
      window.removeEventListener('resize', updateViewport);
      media?.removeEventListener?.('change', updateMotion);
      requestRef.current?.abort();
      if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setError('');
    setJustReplied(false);
    setIdleAction('idle');
    lastInteractionAtRef.current = Date.now();
  }, [scopeKey]);

  const calmHost = isMotuanCalmForIdleBehavior(hostSignal);
  const cellW = MOTUAN_ATLAS.displayWidth;
  const cellH = MOTUAN_ATLAS.displayHeight;
  const totalHeight = cellH + MOTUAN_LABEL_HEIGHT;

  const constrainWithTop = (
    point: MotuanPlacement | { x: number; y: number; dockSide?: MotuanDockSide },
  ) => {
    if (!viewport) return point;
    const base = constrainMotuanPosition(point, viewport);
    const maxAllowedY = Math.max(MOTUAN_MARGIN, viewport.height - totalHeight - MOTUAN_MARGIN);
    const minAllowedY = Math.min(Math.max(MOTUAN_MARGIN, minTopOffset), maxAllowedY);
    return {
      ...point,
      x: base.x,
      y: Math.max(minAllowedY, base.y),
    };
  };

  const anchorPet = viewport
    ? constrainWithTop(
        placement ?? {
          x:
            defaultCorner === 'bottom-left'
              ? MOTUAN_MARGIN + 8
              : viewport.width - cellW - (MOTUAN_MARGIN + 8),
          y: viewport.height - totalHeight - defaultBottomOffset,
        },
      )
    : null;
  const anchorXRef = useRef(0);
  const viewportWidthRef = useRef(1280);
  if (anchorPet) anchorXRef.current = anchorPet.x;
  if (viewport) viewportWidthRef.current = viewport.width;

  useEffect(() => {
    if (suspended) setPanelOpen(false);
  }, [suspended]);

  const canRunIdleRoutine =
    !suspended &&
    Boolean(viewport) &&
    !dockSide &&
    !panelOpen &&
    !dragDirection &&
    !hovered &&
    !pending &&
    !error &&
    !waving &&
    !justReplied &&
    !reducedMotion &&
    calmHost;

  // Spontaneous desktop-pet idle behavior machine: quiet breathing -> gentle stroll / wave / hop / ponder -> doze after 45s.
  useEffect(() => {
    if (!canRunIdleRoutine) {
      if (idleAction !== 'idle') setIdleAction('idle');
      return;
    }
    if (idleAction === 'doze') return;

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let rafId = 0;

    const scheduleNext = () => {
      const waitMs = 6500 + Math.floor(Math.random() * 4500);
      timerId = setTimeout(() => {
        if (cancelled) return;
        const quietForMs = Date.now() - lastInteractionAtRef.current;
        if (quietForMs >= 45_000) {
          setIdleAction('doze');
          return;
        }

        const pool: Array<'stroll' | 'ponder' | 'wave' | 'hop'> = [
          'stroll',
          'ponder',
          'wave',
          'hop',
        ].filter((candidate) => candidate !== lastAutoActionRef.current) as Array<
          'stroll' | 'ponder' | 'wave' | 'hop'
        >;
        const choice = pool[Math.floor(Math.random() * pool.length)] ?? 'wave';
        lastAutoActionRef.current = choice;

        if (choice === 'stroll') {
          const anchorX = anchorXRef.current;
          const currentOffset = strollOffsetRef.current;
          const currentX = anchorX + currentOffset;
          const preferredDir: 'left' | 'right' =
            currentOffset > 22
              ? 'left'
              : currentOffset < -22
                ? 'right'
                : Math.random() < 0.5
                  ? 'left'
                  : 'right';
          const stepPx = 38 + Math.floor(Math.random() * 28);
          let targetX = computeMotuanStrollTarget(
            currentX,
            anchorX,
            preferredDir,
            stepPx,
            viewportWidthRef.current,
          );
          let actualDir = preferredDir;
          if (Math.abs(targetX - currentX) < 12) {
            actualDir = preferredDir === 'left' ? 'right' : 'left';
            targetX = computeMotuanStrollTarget(
              currentX,
              anchorX,
              actualDir,
              stepPx,
              viewportWidthRef.current,
            );
          }
          const deltaX = targetX - currentX;
          if (Math.abs(deltaX) < 10) {
            setIdleAction('wave');
            timerId = setTimeout(() => {
              if (!cancelled) {
                setIdleAction('idle');
                scheduleNext();
              }
            }, 740);
            return;
          }

          setIdleAction(actualDir === 'right' ? 'stroll-right' : 'stroll-left');
          const durationMs = Math.max(
            900,
            Math.min(2000, Math.round((Math.abs(deltaX) / 36) * 1000)),
          );
          const startOffset = currentOffset;
          const endOffset = targetX - anchorX;
          const startedAt = performance.now();

          const step = (now: number) => {
            if (cancelled) return;
            const progress = Math.min(1, (now - startedAt) / durationMs);
            // Smooth ease-in-out waddle
            const eased =
              progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2;
            setStrollOffsetX(startOffset + (endOffset - startOffset) * eased);
            if (progress < 1) {
              rafId = requestAnimationFrame(step);
            } else {
              setIdleAction('idle');
              scheduleNext();
            }
          };
          rafId = requestAnimationFrame(step);
          return;
        }

        const durationByChoice: Record<'ponder' | 'wave' | 'hop', number> = {
          ponder: 2200,
          wave: 760,
          hop: 840,
        };
        setIdleAction(choice);
        timerId = setTimeout(() => {
          if (!cancelled) {
            setIdleAction('idle');
            scheduleNext();
          }
        }, durationByChoice[choice]);
      }, waitMs);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [canRunIdleRoutine, idleAction]);

  useEffect(() => {
    if (panelOpen) inputRef.current?.focus();
  }, [panelOpen]);

  useEffect(() => {
    if (!focusAfterDock.current) return;
    focusAfterDock.current = false;
    (dockSide ? restoreRef : petRef).current?.focus();
  }, [dockSide]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [panelOpen, pending, messages.length]);

  if (suspended || !viewport || !anchorPet) return null;

  const pet = constrainMotuanPosition({ x: anchorPet.x + strollOffsetX, y: anchorPet.y }, viewport);

  const state = resolveMotuanState({
    dragDirection,
    waving,
    chatPending: pending,
    chatError: !!error,
    justReplied,
    idleAction,
    hostSignal,
  });
  const anim = MOTUAN_ANIMATIONS[state.animation];
  const spriteStyle = {
    '--mt-cell-width': `${cellW}px`,
    '--mt-cell-height': `${cellH}px`,
    '--mt-cols': MOTUAN_ATLAS.columns,
    '--mt-rows': MOTUAN_ATLAS.rows,
    '--mt-row-y': `${-anim.row * cellH}px`,
    '--mt-last-frame': `${-(anim.frames - 1) * cellW}px`,
    '--mt-frames': anim.frames,
    '--mt-duration': `${anim.durationMs}ms`,
    '--mt-iterations': anim.loop ? 'infinite' : '1',
  } as CSSProperties;

  const panelWidth = Math.min(panelSize?.width ?? 336, viewport.width - 2 * MOTUAN_MARGIN);
  const fitsLeft = pet.x >= panelWidth + 2 * MOTUAN_MARGIN;
  const fitsRight = viewport.width - pet.x - cellW >= panelWidth + 2 * MOTUAN_MARGIN;
  const beside = fitsLeft || fitsRight;
  const roomAbove = pet.y - 2 * MOTUAN_MARGIN;
  const roomBelow = viewport.height - pet.y - totalHeight - 2 * MOTUAN_MARGIN;
  const panelHeight = Math.min(
    panelSize?.height ?? 380,
    !panelSize && !beside && Math.max(roomAbove, roomBelow) >= 200
      ? Math.max(roomAbove, roomBelow)
      : viewport.height - 2 * MOTUAN_MARGIN,
  );
  const panelX = clampAxis(
    fitsLeft ? pet.x - panelWidth - MOTUAN_MARGIN : pet.x + cellW + MOTUAN_MARGIN,
    viewport.width - panelWidth,
  );
  const panelY = clampAxis(
    beside
      ? pet.y + totalHeight - panelHeight
      : roomAbove >= roomBelow
        ? pet.y - panelHeight - MOTUAN_MARGIN
        : pet.y + totalHeight + MOTUAN_MARGIN,
    viewport.height - panelHeight,
  );
  const keepResizedPosition = resizedPanel?.anchorX === pet.x && resizedPanel?.anchorY === pet.y;
  const panelBounds = {
    left: keepResizedPosition ? clampAxis(resizedPanel.left, viewport.width - panelWidth) : panelX,
    top: keepResizedPosition ? clampAxis(resizedPanel.top, viewport.height - panelHeight) : panelY,
    width: panelWidth,
    height: panelHeight,
  };
  const applyPanelBounds = (bounds: MotuanPanelRect) => {
    setPanelSize({ width: bounds.width, height: bounds.height });
    setResizedPanel({ ...bounds, anchorX: pet.x, anchorY: pet.y });
  };
  const resizePanel = (edge: PanelResizeEdge, event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const panel = panelRef.current;
    if (!panel) return;
    resizeCleanupRef.current?.();
    const start = panel.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const handle = event.currentTarget;
    handle.setPointerCapture?.(pointerId);
    const move = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      next.preventDefault();
      applyPanelBounds(
        resizeMotuanPanel(start, edge, next.clientX - startX, next.clientY - startY, {
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      );
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
      resizeCleanupRef.current = null;
    };
    const finish = (next: globalThis.PointerEvent) => {
      if (next.pointerId === pointerId) stop();
    };
    resizeCleanupRef.current = stop;
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const dockPet = (point: MotuanPoint, side: MotuanDockSide) => {
    const next: MotuanPlacement = { ...point, dockSide: side };
    focusAfterDock.current = true;
    setStrollOffsetX(0);
    setIdleAction('idle');
    setPanelOpen(false);
    setSummonedOnEdgePage(false);
    setPlacement(next);
    if (!shouldStartEdgeDocked) savePlacement(next);
  };

  const restorePet = () => {
    const inset = MOTUAN_MARGIN + 16;
    const targetSide = dockSide ?? preferredEdgeSide;
    const next = constrainMotuanPosition(
      {
        x: targetSide === 'left' ? inset : viewport.width - cellW - inset,
        y: shouldStartEdgeDocked
          ? Math.round(viewport.height * defaultDockTopRatio)
          : pet.y,
      },
      viewport,
    );
    focusAfterDock.current = true;
    lastInteractionAtRef.current = Date.now();
    setStrollOffsetX(0);
    setIdleAction('idle');
    setWaving(true);
    if (shouldStartEdgeDocked) {
      setSummonedOnEdgePage(true);
      setPanelOpen(true);
      setPlacement({ x: next.x, y: next.y });
    } else {
      setPlacement(next);
      savePlacement(next);
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.start.x;
    const dy = event.clientY - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    suppressClick.current = true;
    lastInteractionAtRef.current = Date.now();
    if (strollOffsetRef.current !== 0) setStrollOffsetX(0);
    const intended = { x: drag.origin.x + dx, y: drag.origin.y + dy };
    const next = constrainMotuanPosition(intended, viewport);
    drag.dockSide = detectMotuanDockSide(intended.x, dx, viewport.width);
    if (next.x !== drag.last.x) setDragDirection(next.x > drag.last.x ? 'right' : 'left');
    drag.last = next;
    setPlacement(next);
  };

  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    dragRef.current = null;
    setDragDirection(null);
    if (!drag.moved) return;
    if (event.type === 'pointerup' && drag.dockSide) dockPet(drag.last, drag.dockSide);
    else savePlacement(drag.last);
  };

  const onPetKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = 24;
    let delta: MotuanPoint | null = null;
    if (event.key === 'ArrowLeft') delta = { x: -step, y: 0 };
    else if (event.key === 'ArrowRight') delta = { x: step, y: 0 };
    else if (event.key === 'ArrowUp') delta = { x: 0, y: -step };
    else if (event.key === 'ArrowDown') delta = { x: 0, y: step };
    if (!delta) return;
    event.preventDefault();
    const next = constrainMotuanPosition({ x: pet.x + delta.x, y: pet.y + delta.y }, viewport);
    lastInteractionAtRef.current = Date.now();
    setStrollOffsetX(0);
    setIdleAction('idle');
    setPlacement(next);
    savePlacement(next);
  };

  const closePanel = () => {
    setPanelOpen(false);
    if (shouldStartEdgeDocked) {
      setSummonedOnEdgePage(false);
      focusAfterDock.current = true;
    } else {
      petRef.current?.focus();
    }
  };

  const sendLightMessage = async (overrideText?: string) => {
    const text = (overrideText ?? question).trim();
    if (!text || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    const userMsg: LightMessage = { id: `u-${Date.now()}`, role: 'user', content: text };
    const nextHistory = [...messages, userMsg].slice(-10);
    updateMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setQuestion('');
    setPending(true);
    setError('');
    setJustReplied(false);
    if (replyTimerRef.current) {
      clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }

    try {
      const response = await fetch('/api/poetry/motuan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map(({ role, content }) => ({ role, content })),
          pageRole,
          hasYunjianHandoff: Boolean(onRequestYunjian),
        }),
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok || typeof data.text !== 'string' || !data.text.trim()) {
        throw new Error(data.error || '墨团暂时没连上，请稍后再试。');
      }
      if (controller.signal.aborted) return;
      updateMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', content: data.text.trim() },
      ]);
      setJustReplied(true);
      replyTimerRef.current = setTimeout(() => {
        setJustReplied(false);
        replyTimerRef.current = null;
      }, 1800);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : '墨团暂时没连上，请稍后再试。');
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  };

  return createPortal(
    <>
      {compact && compactAnchor ? createPortal(
        <button
          type="button"
          className={styles.compact}
          aria-label={(panelOpen ? "收起" : "打开") + MOTUAN_NAME + "对话"}
          aria-expanded={panelOpen}
          aria-controls={panelOpen ? dialogId : undefined}
          onClick={() => setPanelOpen((open) => !open)}
        >
          <img src={MOTUAN_IDLE_FALLBACK} alt="" />
        </button>,
        compactAnchor,
      ) : dockSide ? (
        <button
          ref={restoreRef}
          type="button"
          className={styles.restore}
          data-side={dockSide}
          data-tone={state.tone}
          style={{
            top: clampAxis(
              shouldStartEdgeDocked
                ? Math.round(viewport.height * defaultDockTopRatio)
                : pet.y + (totalHeight - 84) / 2,
              viewport.height - 96,
            ),
          }}
          aria-label={`轻点唤出${MOTUAN_NAME}`}
          title={`轻点唤出${MOTUAN_NAME}陪伴轻聊`}
          onClick={restorePet}
        >
          <img src={MOTUAN_IDLE_FALLBACK} alt="" aria-hidden="true" className={styles.restoreImg} />
          <span className={styles.restoreLabel}>{MOTUAN_NAME}</span>
          {(state.tone === 'error' || state.tone === 'review' || state.tone === 'working') && (
            <span className={styles.restoreDot} aria-hidden="true" />
          )}
        </button>
      ) : (
        <button
          ref={petRef}
          type="button"
          className={styles.pet}
          style={{ left: pet.x, top: pet.y }}
          aria-label={`${MOTUAN_NAME}：${(state.notice === '当前展示的素材已就绪，可继续学习本节内容。' ? '此刻卷帙已齐，可继续细读本节诗篇。' : state.notice) || anim.alt}`}
          aria-expanded={panelOpen}
          aria-controls={panelOpen ? dialogId : undefined}
          title="轻点挥手陪聊，拖动可小跑换位或贴边收起，方向键可微调位置"
          data-animation={state.animation}
          data-idle-behavior={idleAction}
          onMouseEnter={() => {
            setHovered(true);
            lastInteractionAtRef.current = Date.now();
            if (idleAction === 'doze') {
              setIdleAction('idle');
              setWaving(true);
            } else if (idleAction !== 'idle') {
              setIdleAction('idle');
            }
          }}
          onMouseLeave={() => setHovered(false)}
          onKeyDown={onPetKeyDown}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) return;
            lastInteractionAtRef.current = Date.now();
            suppressClick.current = false;
            dragRef.current = {
              pointer: event.pointerId,
              start: { x: event.clientX, y: event.clientY },
              origin: pet,
              last: pet,
              moved: false,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
          onClick={(event) => {
            if (suppressClick.current && event.detail !== 0) return;
            lastInteractionAtRef.current = Date.now();
            if (idleAction !== 'idle') setIdleAction('idle');
            if (!panelOpen) setWaving(true);
            setPanelOpen((open) => !open);
          }}
        >
          {idleAction === 'doze' && (
            <span className={styles.zzz} aria-hidden="true">
              zZ
            </span>
          )}
          <span
            key={state.animation}
            className={styles.sprite}
            style={spriteStyle}
            aria-hidden="true"
            onAnimationEnd={() => {
              if (state.animation === 'waving') setWaving(false);
              if (state.animation === 'jumping') setJustReplied(false);
            }}
          />
          <span className={styles.label} data-tone={state.badgeText === '素材就绪' ? 'neutral' : state.tone}>
            <span className={styles.labelDot} aria-hidden="true" />
            {state.badgeText === '素材就绪' ? MOTUAN_NAME : state.badgeText}
          </span>
        </button>
      )}

      {panelOpen && !dockSide && (
        <section
          ref={panelRef}
          id={dialogId}
          role="dialog"
          aria-label={`${MOTUAN_NAME}陪伴小笺`}
          className={styles.panel}
          style={{
            ...panelBounds,
            ...(compact ? {
              left: (viewport.width - panelWidth) / 2,
              top: (viewport.height - panelHeight) / 2,
            } : {}),
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            closePanel();
          }}
        >
          {RESIZE_EDGES.map(({ edge, label }) => (
            <button
              key={edge}
              type="button"
              className={styles.resizeHandle}
              data-edge={edge}
              aria-label={`调整墨团聊天框${label}`}
              title="拖动调整大小，方向键微调"
              onPointerDown={(event) => resizePanel(edge, event)}
              onKeyDown={(event) => {
                const steps: Record<string, [number, number]> = {
                  ArrowLeft: [-16, 0],
                  ArrowRight: [16, 0],
                  ArrowUp: [0, -16],
                  ArrowDown: [0, 16],
                };
                const delta = steps[event.key];
                if (!delta) return;
                event.preventDefault();
                event.stopPropagation();
                applyPanelBounds(
                  resizeMotuanPanel(panelBounds, edge, delta[0], delta[1], viewport),
                );
              }}
            />
          ))}
          <header className={styles.header}>
            <div className={styles.headerIdentity}>
              <img
                src={MOTUAN_IDLE_FALLBACK}
                alt={MOTUAN_NAME}
                className={styles.headerThumb}
                draggable={false}
              />
              <div>
                <h2 className={styles.headerTitle}>{MOTUAN_NAME}</h2>
                <span className={styles.headerSub}>书斋灵宠 · 不打断讲课</span>
              </div>
            </div>
            <div className={styles.headerActions}>
              {messages.length > 0 && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label="清空墨团对话记录"
                  title="清空对话"
                  disabled={pending}
                  onClick={() => {
                    updateMessages(() => []);
                    setError('');
                  }}
                >
                  <Trash2 size={14} />
                </button>
              )}
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="收起墨团到侧边"
                title="贴边收起"
                onClick={() =>
                  dockPet(pet, pet.x + cellW / 2 < viewport.width / 2 ? 'left' : 'right')
                }
              >
                <ArrowLeftRight size={14} />
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="关闭墨团小笺"
                title="关闭"
                onClick={closePanel}
              >
                <X size={15} />
              </button>
            </div>
          </header>

          {state.notice && (
            <div className={styles.statusBanner} data-tone={state.tone} role="status">
              {state.notice === '当前展示的素材已就绪，可继续学习本节内容。'
                ? '此刻卷帙已齐，可继续细读本节诗篇。'
                : state.notice}
            </div>
          )}

          <div ref={listRef} className={styles.messages} role="log" aria-label="墨团轻聊记录">
            {messages.length === 0 && !pending && (
              <div>
                <p className={styles.greeting}>
                  我是墨团，可以陪你挑一首合心意的诗，或者一边等制作一边随便聊聊。
                </p>
                <div className={styles.quickChips}>
                  {MOTUAN_QUICK_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className={styles.quickChip}
                      disabled={pending}
                      onClick={() => void sendLightMessage(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <p key={msg.id} className={styles.msg} data-role={msg.role}>
                {msg.content}
              </p>
            ))}

            {pending && (
              <p className={styles.greeting} role="status">
                墨团正在想…
              </p>
            )}
          </div>

          {onRequestYunjian && (
            <div className={styles.handoffBar}>
              <span>{handoffPrompt}</span>
              <button
                type="button"
                className={styles.handoffBtn}
                onClick={() => {
                  setPanelOpen(false);
                  onRequestYunjian();
                }}
              >
                {handoffLabel}
              </button>
            </div>
          )}

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              void sendLightMessage();
            }}
          >
            <textarea
              ref={inputRef}
              aria-label={`给${MOTUAN_NAME}留言`}
              placeholder="和墨团说点什么…"
              rows={2}
              maxLength={QUESTION_LIMIT}
              readOnly={pending}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                void sendLightMessage();
              }}
            />
            <button type="submit" className={styles.sendBtn} disabled={!question.trim() || pending}>
              发送
            </button>
          </form>
        </section>
      )}
    </>,
    document.body,
  );
}
