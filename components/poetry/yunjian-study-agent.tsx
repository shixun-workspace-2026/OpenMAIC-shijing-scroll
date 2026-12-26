'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Repeat2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { nanoid } from 'nanoid';
import remarkCjkFriendly from 'remark-cjk-friendly';
import { defaultRemarkPlugins, Streamdown } from 'streamdown';
import { AiEvidenceDrawer } from '@/components/poetry/ai-evidence-drawer';
import { computeAttachedPanelPosition, useDraggableOffset } from '@/lib/hooks/use-draggable-offset';
import type { AiChatEvidenceItem } from '@/lib/poetry/ai-chat-logs';
import {
  getYunjianPersona,
  readYunjianPersona,
  resolveYunjianVideoState,
  writeYunjianPersona,
  YUNJIAN_NAME,
  YUNJIAN_PERSONA_EVENT,
  type YunjianPersona,
  type YunjianVideoState,
} from '@/lib/poetry/yunjian';
import styles from './yunjian-study-agent.module.css';

const QUESTION_LIMIT = 1200;
const MAX_STORED_MESSAGES = 16;
const WIDE_BREAKPOINT = 1024;
const EDGE_THRESHOLD = 32;
type EdgeDock = { side: 'left' | 'right'; vertical: number };

function readEdgeDock(key: string): EdgeDock | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    if ((value?.side === 'left' || value?.side === 'right') && Number.isFinite(value.vertical)) {
      return { side: value.side, vertical: Math.max(0, Math.min(1, value.vertical)) };
    }
  } catch {
    // Position storage is optional.
  }
  return null;
}
const SESSION_KEY_PREFIX = 'shijing.yunjian.study:';
const DOCK_KEY_PREFIX = 'shijing.yunjian.studyDocked:';
const REMARK_PLUGINS = [remarkCjkFriendly, ...Object.values(defaultRemarkPlugins)];
const TEXT_ONLY_EXCLUSIONS = ['img'];
const VIDEO_STATES: YunjianVideoState[] = ['idle', 'lecturing', 'annotating'];

export type YunjianStudyScene = 'biography' | 'map' | 'classroom';

interface StudyMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly traceId?: string;
  readonly model?: string;
  readonly evidence?: readonly AiChatEvidenceItem[];
}

export interface YunjianQuotedExcerpt {
  readonly id: string;
  readonly text: string;
}

export interface YunjianStudyAgentProps {
  readonly open: boolean;
  readonly onOpen?: () => void;
  readonly onClose: () => void;
  readonly onOpenChange?: (open: boolean) => void;
  readonly scene: YunjianStudyScene;
  readonly scopeKey: string;
  readonly roleSubtitle: string;
  readonly subjectLabel: string;
  readonly contextText: string;
  readonly greeting: string;
  readonly quickPrompts: readonly string[];
  readonly quotedExcerpt?: YunjianQuotedExcerpt | null;
  readonly onClearQuote?: () => void;
  readonly defaultAnchor?: 'bottom-left' | 'bottom-right';
  readonly defaultBottomOffset?: number;
  readonly storageOffsetKey?: string;
  readonly renderReplyActions?: (replyText: string) => ReactNode;
}

function readScopeMessages(scopeKey: string): StudyMessage[] {
  try {
    const raw = JSON.parse(sessionStorage.getItem(`${SESSION_KEY_PREFIX}${scopeKey}`) ?? 'null');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (item): item is StudyMessage =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          (item.role === 'user' || item.role === 'assistant') &&
          typeof item.content === 'string' &&
          item.content.trim().length > 0,
      )
      .slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

function writeScopeMessages(scopeKey: string, list: readonly StudyMessage[]): void {
  try {
    const key = `${SESSION_KEY_PREFIX}${scopeKey}`;
    if (list.length === 0) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, JSON.stringify(list.slice(-MAX_STORED_MESSAGES)));
    }
  } catch {
    // Ignore storage quota errors in private browsing.
  }
}

function readDockedPreference(scene: YunjianStudyScene): boolean {
  try {
    return localStorage.getItem(`${DOCK_KEY_PREFIX}${scene}`) === '1';
  } catch {
    return false;
  }
}

function writeDockedPreference(scene: YunjianStudyScene, docked: boolean): void {
  try {
    localStorage.setItem(`${DOCK_KEY_PREFIX}${scene}`, docked ? '1' : '0');
  } catch {
    // Ignore storage quota errors in private browsing.
  }
}

export function YunjianStudyAgent({
  open,
  onOpen,
  onClose,
  onOpenChange,
  scene,
  scopeKey,
  roleSubtitle,
  subjectLabel,
  contextText,
  greeting,
  quickPrompts,
  quotedExcerpt,
  onClearQuote,
  defaultAnchor = 'bottom-right',
  defaultBottomOffset = 20,
  storageOffsetKey,
  renderReplyActions,
}: YunjianStudyAgentProps) {
  const setPanelOpen = (next: boolean) => {
    if (next) onOpen?.();
    else onClose();
    onOpenChange?.(next);
  };
  const [mounted, setMounted] = useState(false);
  const [isWide, setIsWide] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [userDocked, setUserDocked] = useState(false);
  const [edgeDock, setEdgeDock] = useState<EdgeDock | null>(null);
  const edgeDockKey = 'shijing.yunjian.edgeDock.' + scene;
  const [persona, setPersona] = useState<YunjianPersona>('female');
  const [messagesByScope, setMessagesByScope] = useState<Record<string, StudyMessage[]>>({});
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [speakingReply, setSpeakingReply] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [panelSize, setPanelSize] = useState({ width: 392, height: 520 });
  const resizedPanelPosition = useRef<{ left: number; top: number } | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => resizeCleanupRef.current?.(), [open]);
  const resizePanel = (axis: 'top' | 'bottom' | 'left' | 'right' | 'nw' | 'ne' | 'sw' | 'se', event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const panel = panelRef.current;
    if (!panel) return;
    resizeCleanupRef.current?.();
    const handle = event.currentTarget;
    handle.setPointerCapture?.(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const start = panel.getBoundingClientRect();
    const horizontal = ['left', 'right', 'nw', 'ne', 'sw', 'se'].includes(axis);
    const vertical = ['top', 'bottom', 'nw', 'ne', 'sw', 'se'].includes(axis);
    const shrinkX = ['left', 'nw', 'sw'].includes(axis);
    const shrinkY = ['top', 'nw', 'ne'].includes(axis);
    const move = (next: PointerEvent) => {
      const dx = next.clientX - startX;
      const dy = next.clientY - startY;
      const minWidth = Math.min(320, window.innerWidth - 24);
      const minHeight = Math.min(300, window.innerHeight - 24);
      let { left, right, top, bottom } = start;
      if (horizontal) {
        if (shrinkX) left = Math.max(12, Math.min(right - minWidth, left + dx));
        else right = Math.min(window.innerWidth - 12, Math.max(left + minWidth, right + dx));
      }
      if (vertical) {
        if (shrinkY) top = Math.max(12, Math.min(bottom - minHeight, top + dy));
        else bottom = Math.min(window.innerHeight - 12, Math.max(top + minHeight, bottom + dy));
      }
      resizedPanelPosition.current = { left, top };
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
      setPanelSize({ width: right - left, height: bottom - top });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      if (handle.hasPointerCapture?.(event.pointerId)) handle.releasePointerCapture?.(event.pointerId);
      resizeCleanupRef.current = null;
    };
    resizeCleanupRef.current = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop, { once: true });
    window.addEventListener('pointercancel', stop, { once: true });
  };

  const dialogId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const standeeRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const edgeRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const speakTimerRef = useRef<number | null>(null);
  const videoRefs = useRef<Partial<Record<YunjianVideoState, HTMLVideoElement | null>>>({});
  const idleIntroPlayedRef = useRef(false);

  const changeEdgeDock = (next: EdgeDock | null) => {
    setEdgeDock(next);
    try {
      if (next) localStorage.setItem(edgeDockKey, JSON.stringify(next));
      else localStorage.removeItem(edgeDockKey);
    } catch {
      // Keep the in-memory preference.
    }
  };

  const standeeDrag = useDraggableOffset({
    containerRef: rootRef,
    targetRef: standeeRef,
    storageKey: `${storageOffsetKey ?? `shijing.yunjian.studyOffset.${scene}`}.standee`,
    margin: 8,
    ignoreSelector: 'a, [data-no-drag="true"]',
    onDragRelease: (event) => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;
      const left = event.clientX - rect.left;
      const right = rect.right - event.clientX;
      if (Math.min(left, right) > EDGE_THRESHOLD) return;
      const vertical = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      changeEdgeDock({ side: left <= right ? 'left' : 'right', vertical });
      window.requestAnimationFrame(() => edgeRef.current?.focus({ preventScroll: true }));
    },
  });

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setMounted(true);
      setPersona(readYunjianPersona());
      setUserDocked(readDockedPreference(scene));
      setEdgeDock(readEdgeDock(edgeDockKey));
      setIsWide(window.innerWidth >= WIDE_BREAKPOINT);
    });
    const updateWidth = () => setIsWide(window.innerWidth >= WIDE_BREAKPOINT);
    window.addEventListener('resize', updateWidth);

    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReducedMotion(Boolean(media?.matches));
    updateMotion();
    media?.addEventListener?.('change', updateMotion);

    const onPersonaSync = () => {
      idleIntroPlayedRef.current = false;
      setPersona(readYunjianPersona());
    };
    window.addEventListener(YUNJIAN_PERSONA_EVENT, onPersonaSync);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateWidth);
      media?.removeEventListener?.('change', updateMotion);
      window.removeEventListener(YUNJIAN_PERSONA_EVENT, onPersonaSync);
    };
  }, [scene, edgeDockKey]);

  const messages = useMemo(
    () => (mounted ? (messagesByScope[scopeKey] ?? readScopeMessages(scopeKey)) : []),
    [mounted, messagesByScope, scopeKey],
  );
  const messagesRef = useRef<StudyMessage[]>(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const updateScopeMessages = (
    targetScope: string,
    updater: (prev: StudyMessage[]) => StudyMessage[],
  ) => {
    setMessagesByScope((prev) => {
      const current = prev[targetScope] ?? readScopeMessages(targetScope);
      const next = updater(current).slice(-MAX_STORED_MESSAGES);
      writeScopeMessages(targetScope, next);
      return { ...prev, [targetScope]: next };
    });
  };

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        onOpenChange?.(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [open, messages.length, pending]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (speakTimerRef.current) window.clearTimeout(speakTimerRef.current);
    };
  }, []);

  const compact = userDocked || !isWide;
  const profile = getYunjianPersona(persona);

  // Keep the study Q&A sheet smoothly attached beside the character standee or dock tab (with auto edge-flip).
  useLayoutEffect(() => {
    if (!mounted || !open) return;
    // Moving the character resumes attachment and automatic side switching.
    // A panel-only resize keeps the opposite edges stationary.
    resizedPanelPosition.current = null;
    const syncPosition = () => {
      const anchorEl = edgeDock ? edgeRef.current : standeeRef.current;
      const panelEl = panelRef.current;
      if (!anchorEl || !panelEl) return;
      const rawAnchor = anchorEl.getBoundingClientRect();
      const anchorRect =
        edgeDock || compact
          ? rawAnchor
          : {
              left: rawAnchor.left,
              top: rawAnchor.top,
              right: rawAnchor.right,
              bottom: rawAnchor.bottom + 34,
              width: rawAnchor.width,
              height: rawAnchor.height + 34,
            };
      const panelW = panelEl.offsetWidth || 392;
      const panelH = panelEl.offsetHeight || 460;
      const preferSide = edgeDock
        ? edgeDock.side === 'left'
          ? 'right'
          : 'left'
        : defaultAnchor === 'bottom-left'
          ? 'right'
          : 'left';
      const resized = resizedPanelPosition.current;
      const pos = resized ? {
        left: Math.max(12, Math.min(window.innerWidth - panelW - 12, resized.left)),
        top: Math.max(12, Math.min(window.innerHeight - panelH - 12, resized.top)),
      } : computeAttachedPanelPosition({
        container: { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight },
        anchor: anchorRect,
        panel: { width: panelW, height: panelH },
        preferSide,
        compact: !edgeDock && compact,
        gap: 14,
        margin: 12,
      });
      panelEl.style.left = `${pos.left}px`;
      panelEl.style.top = `${pos.top}px`;
      panelEl.style.right = 'auto';
      panelEl.style.bottom = 'auto';
    };

    syncPosition();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncPosition) : null;
    if (ro && panelRef.current) ro.observe(panelRef.current);
    window.addEventListener('resize', syncPosition);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncPosition);
    };
  }, [
    mounted,
    open,
    compact,
    edgeDock,
    defaultAnchor,
    defaultBottomOffset,
    standeeDrag.offset.x,
    standeeDrag.offset.y,
  ]);

  // Living-painting animation state:
  // - pending (thinking) -> annotating (执笔批注)
  // - just replied (10s window) -> lecturing (执扇娓娓讲解)
  // - Q&A panel open -> annotating (执笔批注)
  // - resting -> idle (执扇静候)
  const activeState: YunjianVideoState = pending
    ? 'annotating'
    : speakingReply
      ? 'lecturing'
      : resolveYunjianVideoState({
          panelOpen: open,
          pending: false,
          isLecturing: false,
        });

  useEffect(() => {
    if (!mounted) return;
    if (activeState !== 'idle') {
      idleIntroPlayedRef.current = true;
    }

    const loopStart = profile.idleLoopStartSec;
    for (const key of VIDEO_STATES) {
      const el = videoRefs.current[key];
      if (!el) continue;
      if (!compact && !reducedMotion && key === activeState) {
        if (
          key === 'idle' &&
          loopStart > 0 &&
          idleIntroPlayedRef.current &&
          el.currentTime < loopStart
        ) {
          try {
            el.currentTime = loopStart;
          } catch {
            // Seek ignored until metadata loads.
          }
        }
        void el.play().catch(() => undefined);
      } else {
        el.pause();
      }
    }
  }, [mounted, compact, reducedMotion, activeState, persona, profile.idleLoopStartSec, edgeDock]);

  const activeVideo = profile.videos[activeState];

  const togglePersona = () => {
    const next: YunjianPersona = persona === 'female' ? 'male' : 'female';
    idleIntroPlayedRef.current = false;
    setPersona(next);
    writeYunjianPersona(next);
  };

  const toggleDocked = (nextDocked: boolean) => {
    setUserDocked(nextDocked);
    writeDockedPreference(scene, nextDocked);
  };

  const triggerLecturingMotion = () => {
    setSpeakingReply(true);
    if (speakTimerRef.current) window.clearTimeout(speakTimerRef.current);
    speakTimerRef.current = window.setTimeout(() => {
      setSpeakingReply(false);
      speakTimerRef.current = null;
    }, 10500);
  };

  const askQuestion = async (rawText?: string) => {
    const base = (rawText ?? question).trim();
    if (!base || pending) return;

    const quotePrefix = quotedExcerpt?.text?.trim()
      ? `关于原文「${quotedExcerpt.text.trim().slice(0, 140)}」：\n`
      : '';
    const prompt = `${quotePrefix}${base}`.slice(0, QUESTION_LIMIT);
    const activeScope = scopeKey;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError('');
    setSpeakingReply(false);
    setPending(prompt);
    if (!rawText) setQuestion('');
    onClearQuote?.();

    const historyPayload = messagesRef.current.slice(-10).map((msg) => ({
      role: msg.role,
      content: msg.content,
    }));

    try {
      const response = await fetch('/api/poetry/companion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          scene,
          context: contextText.slice(0, 4100),
          messages: [...historyPayload, { role: 'user', content: prompt }],
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        text?: string;
        traceId?: string;
        model?: string;
        evidence?: AiChatEvidenceItem[];
        error?: string;
      } | null;

      const replyText = typeof payload?.text === 'string' ? payload.text.trim() : '';
      if (!response.ok || !replyText) {
        throw new Error(
          typeof payload?.error === 'string' && payload.error.trim()
            ? payload.error
            : '云间先生暂时未能回应，请稍后再试。',
        );
      }

      const userMsg: StudyMessage = { id: nanoid(8), role: 'user', content: prompt };
      const assistantMsg: StudyMessage = {
        id: nanoid(8),
        role: 'assistant',
        content: replyText,
        traceId: payload?.traceId,
        model: payload?.model,
        evidence: payload?.evidence,
      };
      updateScopeMessages(activeScope, (prev) => [...prev, userMsg, assistantMsg]);
      triggerLecturingMotion();
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : '云间先生暂时连不上模型，请稍后重试。');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setPending(null);
      }
    }
  };

  const handleCopy = async (msg: StudyMessage) => {
    const snippet = `【${YUNJIAN_NAME} · ${roleSubtitle}（${subjectLabel}）】\n${msg.content}`;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedId(msg.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === msg.id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  if (!mounted) return null;

  const isLeft = defaultAnchor === 'bottom-left';
  const horizontalStyle = isLeft
    ? { left: `${14 + standeeDrag.offset.x}px` }
    : { right: `${18 - standeeDrag.offset.x}px` };
  const standeeTransform =
    standeeDrag.offset.x !== 0 || standeeDrag.offset.y !== 0
      ? `translate3d(${standeeDrag.offset.x}px, ${standeeDrag.offset.y}px, 0)`
      : undefined;

  return createPortal(
    <div className={styles.portal} lang="zh-CN" data-study-scene={scene} data-yunjian-present="true">
      <div ref={rootRef} className={styles.viewportBounds} aria-hidden="true" />
      {edgeDock ? (
        <button
          ref={edgeRef}
          type="button"
          className={styles.edgeTab}
          data-edge={edgeDock.side}
          style={{ '--yj-edge-y': edgeDock.vertical * 100 + '%' } as CSSProperties}
          aria-label={'\u6062\u590d' + YUNJIAN_NAME}
          title={'\u6062\u590d' + YUNJIAN_NAME}
          onClick={() => {
            standeeDrag.consumeDragClick();
            standeeDrag.reset();
            changeEdgeDock(null);
            window.requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
          }}
        >
          {edgeDock.side === 'left' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      ) : !compact ? (
        <>
          {/* The figure blends into its own paper, not the map beneath it. */}
          <div
            ref={standeeRef}
            className={styles.figureLayer}
            data-anchor={defaultAnchor}
            data-dragging={standeeDrag.dragging ? 'true' : 'false'}
            style={{
              ...horizontalStyle,
              bottom: `${defaultBottomOffset + 34 - standeeDrag.offset.y}px`,
            }}
            onPointerDown={standeeDrag.onPointerDown}
            onDoubleClick={standeeDrag.reset}
          >
            <button
              ref={triggerRef}
              type="button"
              className={styles.figureButton}
              aria-label={`向${YUNJIAN_NAME}（${roleSubtitle}）请教：${activeVideo.alt}`}
              aria-expanded={open}
              aria-controls={open ? dialogId : undefined}
              title={
                open
                  ? '拖动移动云间先生 · 点击收起问诗笺 · 双击复位'
                  : `拖动移动云间先生 · 点击打开「${roleSubtitle}」· 双击复位`
              }
              onClick={() => {
                if (standeeDrag.consumeDragClick()) return;
                setPanelOpen(!open);
              }}
            >
              <span className={styles.videoFrame} aria-hidden="true">
                {VIDEO_STATES.map((stateKey) => {
                  const media = profile.videos[stateKey];
                  const isActive = stateKey === activeState;
                  const isIdle = stateKey === 'idle';
                  const loopStart = profile.idleLoopStartSec;
                  const useNativeLoop = !isIdle || loopStart === 0;
                  return (
                    <video
                      key={`${persona}-${stateKey}`}
                      ref={(node) => {
                        videoRefs.current[stateKey] = node;
                      }}
                      src={media.src}
                      poster={media.poster}
                      className={styles.videoLayer}
                      data-active={isActive ? 'true' : 'false'}
                      autoPlay={isActive && !reducedMotion}
                      loop={useNativeLoop}
                      muted
                      playsInline
                      preload="auto"
                      disablePictureInPicture
                      onTimeUpdate={
                        isIdle && loopStart > 0
                          ? (e) => {
                              if (e.currentTarget.currentTime >= loopStart) {
                                idleIntroPlayedRef.current = true;
                              }
                            }
                          : undefined
                      }
                      onEnded={
                        isIdle && loopStart > 0
                          ? (e) => {
                              idleIntroPlayedRef.current = true;
                              e.currentTarget.currentTime = loopStart;
                              void e.currentTarget.play().catch(() => undefined);
                            }
                          : undefined
                      }
                    />
                  );
                })}
              </span>
            </button>
          </div>

          {/* Crisp non-multiplied action bar tracking the figure */}
          <div
            className={styles.actionBarWrap}
            data-anchor={defaultAnchor}
            style={{
              ...horizontalStyle,
              bottom: `${defaultBottomOffset - standeeDrag.offset.y}px`,
            }}
            onPointerDown={standeeDrag.onPointerDown}
            onDoubleClick={standeeDrag.reset}
          >
            <div className={styles.actionBar}>
              <button
                type="button"
                data-no-drag="true"
                className={styles.askPill}
                data-open={open ? 'true' : 'false'}
                onClick={() => setPanelOpen(!open)}
              >
                <span>{YUNJIAN_NAME}</span>
              </button>
              <button
                type="button"
                data-no-drag="true"
                className={styles.collapseBtn}
                aria-label={profile.switchTitle}
                title={profile.switchTitle}
                onClick={togglePersona}
              >
                <Repeat2 size={13} />
              </button>
              <button
                type="button"
                data-no-drag="true"
                className={styles.collapseBtn}
                aria-label="收起云间先生立绘为小头像"
                title="收起立绘"
                onClick={() => toggleDocked(true)}
              >
                <ChevronDown size={15} />
              </button>
            </div>
          </div>
        </>
      ) : (
        <div
          ref={standeeRef}
          className={styles.dockedWrap}
          data-anchor={defaultAnchor}
          data-dragging={standeeDrag.dragging ? 'true' : 'false'}
          style={{
            bottom: `${defaultBottomOffset}px`,
            ...(standeeTransform ? { transform: standeeTransform } : {}),
          }}
          onPointerDown={standeeDrag.onPointerDown}
          onDoubleClick={standeeDrag.reset}
        >
          <button
            ref={triggerRef}
            type="button"
            className={styles.dockedButton}
            aria-label={`向${YUNJIAN_NAME}（${roleSubtitle}）请教`}
            aria-expanded={open}
            aria-controls={open ? dialogId : undefined}
            title="拖动移动位置 · 点击打开问诗笺 · 双击复位"
            onClick={() => {
              if (standeeDrag.consumeDragClick()) return;
              onOpenChange?.(!open);
            }}
          >
            <img src={profile.avatar} alt="" className={styles.dockedAvatar} />
            <span className={styles.dockedLabel}>
              {YUNJIAN_NAME} · {roleSubtitle}
            </span>
          </button>
          <button
            type="button"
            data-no-drag="true"
            className={styles.expandStandeeBtn}
            aria-label={profile.switchTitle}
            title={profile.switchTitle}
            onClick={togglePersona}
          >
            <Repeat2 size={13} />
          </button>
          {isWide && (
            <button
              type="button"
              data-no-drag="true"
              className={styles.expandStandeeBtn}
              aria-label="展开云间先生动态立绘"
              title="展开动态立绘"
              onClick={() => toggleDocked(false)}
            >
              {isLeft ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
            </button>
          )}
        </div>
      )}

      {open && (
        <section
          ref={panelRef}
          id={dialogId}
          role="dialog"
          aria-label={`${YUNJIAN_NAME} · ${roleSubtitle}`}
          className={styles.panel}
          style={{ width: panelSize.width, height: panelSize.height }}
          data-anchor={defaultAnchor}
          data-compact={compact ? 'true' : 'false'}
        >
          <header className={styles.header}>
            <div className={styles.headerLead}>
              <img src={profile.avatar} alt={YUNJIAN_NAME} className={styles.avatar} />
              <div className={styles.titleBlock}>
                <div className={styles.titleRow}>
                  <strong className={styles.name}>{YUNJIAN_NAME}</strong>
                  <span className={styles.sceneTag}>{roleSubtitle}</span>
                </div>
                <span className={styles.subject}>{subjectLabel}</span>
              </div>
            </div>

            <div className={styles.headerActions}>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={togglePersona}
                title={profile.switchTitle}
                aria-label={profile.switchTitle}
              >
                <Repeat2 size={14} />
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => {
                    abortRef.current?.abort();
                    setPending(null);
                    setSpeakingReply(false);
                    setError('');
                    updateScopeMessages(scopeKey, () => []);
                  }}
                  title="清空当前主题对话"
                  aria-label="清空当前主题对话"
                >
                  <Trash2 size={14} />
                </button>
              )}
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => setPanelOpen(false)}
                title="收起问诗笺 (Esc)"
                aria-label="收起问诗笺"
              >
                <X size={15} />
              </button>
            </div>
          </header>

          <div ref={listRef} className={styles.messages} role="log" aria-label="先生伴读记录">
            {messages.length === 0 && !pending && (
              <div className={styles.welcomeBox}>
                <p className={styles.greeting}>{greeting}</p>
                {quickPrompts.length > 0 && (
                  <div className={styles.quickPrompts}>
                    {quickPrompts.map((item) => (
                      <button
                        key={item}
                        type="button"
                        className={styles.quickChip}
                        onClick={() => void askQuestion(item)}
                      >
                        <Sparkles size={11} aria-hidden="true" />
                        <span>{item}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className={styles.msgRow} data-role={msg.role}>
                {msg.role === 'user' ? (
                  <div className={styles.userBubble}>{msg.content}</div>
                ) : (
                  <div className={styles.assistantBubble}>
                    <div className={styles.markdownBody}>
                      <Streamdown
                        remarkPlugins={REMARK_PLUGINS}
                        disallowedElements={TEXT_ONLY_EXCLUSIONS}
                        unwrapDisallowed
                      >
                        {msg.content}
                      </Streamdown>
                    </div>

                    {renderReplyActions && (
                      <div className={styles.replyActions}>{renderReplyActions(msg.content)}</div>
                    )}

                    <div className={styles.msgFoot}>
                      <button
                        type="button"
                        className={styles.copyBtn}
                        onClick={() => void handleCopy(msg)}
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check size={11} /> 已复制摘录
                          </>
                        ) : (
                          <>
                            <Copy size={11} /> 复制摘录
                          </>
                        )}
                      </button>
                    </div>

                    {msg.evidence && msg.evidence.length > 0 && (
                      <AiEvidenceDrawer
                        traceId={msg.traceId}
                        model={msg.model}
                        evidence={msg.evidence}
                      />
                    )}
                  </div>
                )}
              </div>
            ))}

            {pending && (
              <>
                <div className={styles.msgRow} data-role="user">
                  <div className={styles.userBubble}>{pending}</div>
                </div>
                <div className={styles.msgRow} data-role="assistant">
                  <div className={styles.thinkingBubble} role="status">
                    先生正执笔翻阅典籍、斟酌作答…
                  </div>
                </div>
              </>
            )}
          </div>

          {quotedExcerpt?.text && (
            <div className={styles.quoteBar}>
              <span className={styles.quoteLabel}>追问原句</span>
              <p className={styles.quoteText}>{quotedExcerpt.text}</p>
              {onClearQuote && (
                <button
                  type="button"
                  className={styles.quoteClearBtn}
                  onClick={onClearQuote}
                  aria-label="取消引用原句"
                >
                  <X size={12} />
                </button>
              )}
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
              void askQuestion();
            }}
          >
            <textarea
              ref={inputRef}
              className={styles.textarea}
              aria-label={`向${YUNJIAN_NAME}提问`}
              placeholder={
                quotedExcerpt?.text
                  ? '写下你想问这句的话（如：这里提到的官职或典故是什么意思？）'
                  : `向云间先生请教关于「${subjectLabel}」的问题…`
              }
              rows={2}
              maxLength={QUESTION_LIMIT}
              readOnly={Boolean(pending)}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                void askQuestion();
              }}
            />
            <button
              type="submit"
              className={styles.sendBtn}
              disabled={!question.trim() || Boolean(pending)}
            >
              请教
            </button>
          </form>
          <div data-yj-resize className={styles.resizeTop} onPointerDown={(event) => resizePanel('top', event)} />
          <div data-yj-resize className={styles.resizeBottom} onPointerDown={(event) => resizePanel('bottom', event)} />
          <div data-yj-resize className={styles.resizeLeft} onPointerDown={(event) => resizePanel('left', event)} />
          <div data-yj-resize className={styles.resizeRight} onPointerDown={(event) => resizePanel('right', event)} />
          <div data-yj-resize className={styles.resizeCornerNW} onPointerDown={(event) => resizePanel('nw', event)} />
          <div data-yj-resize className={styles.resizeCornerNE} onPointerDown={(event) => resizePanel('ne', event)} />
          <div data-yj-resize className={styles.resizeCornerSW} onPointerDown={(event) => resizePanel('sw', event)} />
          <div data-yj-resize className={styles.resizeCornerSE} onPointerDown={(event) => resizePanel('se', event)} />
        </section>
      )}
    </div>,
    document.body,
  );
}
