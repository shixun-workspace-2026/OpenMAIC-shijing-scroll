'use client';
import { NotebookExcerptButton } from '@/components/poetry/study-notes/excerpt-button';
import { AiEvidenceDrawer } from '@/components/poetry/ai-evidence-drawer';
import type { AiChatEvidenceItem } from '@/lib/poetry/ai-chat-logs';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Compass, Repeat2, X } from 'lucide-react';
import { nanoid } from 'nanoid';
import remarkCjkFriendly from 'remark-cjk-friendly';
import { defaultRemarkPlugins, Streamdown } from 'streamdown';
import {
  computeAttachedPanelPosition,
  useDraggableOffset,
} from '@/lib/hooks/use-draggable-offset';
import { findGeoLandmarksInText } from '@/lib/poetry/geo-gazetteer';
import { buildLectureMapHref, explicitLectureLandmarks } from '@/lib/poetry/classroom-geography';
import {
  getYunjianPersona,
  readYunjianPersona,
  resolveYunjianVideoState,
  writeYunjianPersona,
  YUNJIAN_NAME,
  YUNJIAN_QUICK_PROMPTS,
  type YunjianPersona,
  type YunjianVideoState,
} from '@/lib/poetry/yunjian';
import { useStageStore } from '@/lib/store';
import type { ChatSession } from '@/lib/types/chat';
import styles from './yunjian-companion.module.css';

const DOCK_KEY = 'openmaic.yunjian.docked';
const EDGE_DOCK_KEY = 'openmaic.yunjian.edgeDock';
const EDGE_THRESHOLD = 32;
type EdgeDock = { side: 'left' | 'right'; vertical: number };

function readEdgeDock(): EdgeDock | null {
  try {
    const value = JSON.parse(localStorage.getItem(EDGE_DOCK_KEY) ?? 'null');
    if ((value?.side === 'left' || value?.side === 'right') && Number.isFinite(value.vertical)) {
      return { side: value.side, vertical: Math.max(0, Math.min(1, value.vertical)) };
    }
  } catch {
    // Position storage is optional.
  }
  return null;
}
const WIDE_BREAKPOINT = 1100;
const QUESTION_LIMIT = 1200;
const REMARK_PLUGINS = [remarkCjkFriendly, ...Object.values(defaultRemarkPlugins)];
const TEXT_ONLY_EXCLUSIONS = ['img'];
const VIDEO_STATES: YunjianVideoState[] = ['idle', 'lecturing', 'annotating'];
/** Track personas whose secondary action loops have already been warmed in this tab. */
const warmedPersonaVideos = new Set<YunjianPersona>();

type Message = ChatSession['messages'][number];

function readDockedPreference(): boolean {
  try {
    return localStorage.getItem(DOCK_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDockedPreference(docked: boolean): void {
  try {
    localStorage.setItem(DOCK_KEY, docked ? '1' : '0');
  } catch {
    // Preference remains active for this session if storage is unavailable.
  }
}

function currentLessonReference(): string {
  const { stage, poetryPlan, getCurrentScene } = useStageStore.getState();
  const scene = getCurrentScene();
  const authorLine = stage?.description?.trim() ? `作者：${stage.description.trim()}` : '';
  const poemText = poetryPlan?.verses.map((verse) => verse.text).join('');
  const source = [stage?.name, authorLine, poemText ? '原诗：' + poemText : ''];
  if (!scene) return source.filter(Boolean).join('\n').slice(0, 4200);
  const slide = scene.content.type === 'slide' ? scene.content.canvas : undefined;
  const slideText = slide?.elements
    .flatMap((element) =>
      element.type === 'text' ? [element.content.replace(/<[^>]*>/g, ' ')] : [],
    )
    .join('\n');
  const narration = scene.actions
    ?.flatMap((action) => (action.type === 'speech' ? [action.text] : []))
    .join('\n');
  return [...source, scene.title, slideText, narration]
    .filter(Boolean)
    .join('\n')
    .slice(0, 4200);
}

function textOf(message: Message): string {
  return message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
}

function cleanPoemQuery(raw?: string): string {
  if (!raw) return '';
  const quoted = raw.match(/「([^」]{4,36})」/)?.[1];
  if (quoted) return quoted.trim();
  const titled = raw.match(/《([^》]{1,24})》/)?.[1];
  if (titled) return titled.trim();
  return raw
    .replace(/（节选）|\(节选\)/g, '')
    .replace(/(?:完整朗诵|声画成片|互动课堂|精讲|古诗词|课堂).*$/g, '')
    .trim()
    .slice(0, 48);
}

export interface YunjianStageContext {
  readonly mode: 'recitation' | 'lecture';
  readonly summary?: string;
  readonly focusLabel?: string;
  readonly poemTitle?: string;
  readonly poemAuthor?: string;
  readonly verses?: readonly string[];
  readonly lectureText?: string;
}

export interface YunjianCompanionProps {
  readonly classroomId: string;
  readonly returnPath?: string;
  readonly isLecturing: boolean;
  readonly openRequest?: number;
  readonly stageContext?: YunjianStageContext;
  readonly onOpen: () => void;
  readonly onTurn: (classroomId: string, turn: Message[]) => void;
}

export function YunjianCompanion({
  classroomId,
  returnPath,
  isLecturing,
  openRequest = 0,
  stageContext,
  onOpen,
  onTurn,
}: YunjianCompanionProps) {
  const session = useStageStore((state) => state.chats.find((item) => item.type === 'companion'));
  const stageName = useStageStore((state) => state.stage?.name ?? '');
  const currentScene = useStageStore((state) =>
    state.scenes.find((item) => item.id === state.currentSceneId),
  );
  const classroomBackPath = returnPath || `/classroom/${encodeURIComponent(classroomId)}`;
  const lessonMapQuery = cleanPoemQuery(stageContext?.focusLabel) || cleanPoemQuery(stageName);
  const quickPrompts = cleanPoemQuery(stageName) === '枫桥夜泊'
    ? ['结尾为什么要写「夜半钟声到客船」？', ...YUNJIAN_QUICK_PROMPTS.slice(0, 2)]
    : YUNJIAN_QUICK_PROMPTS;

  // Detect any classical/modern geographic place mentioned in the current lesson or paused verse
  const { landmarks: lessonGeoLandmarks, text: lessonGeoText } = useMemo(() => {
    const narration = currentScene?.actions
      ?.flatMap((action) => (action.type === 'speech' ? [action.text] : []))
      .join(' ');
    const combined = [
      stageContext?.focusLabel,
      stageContext?.summary,
      stageName,
      currentScene?.title,
      narration,
    ]
      .filter(Boolean)
      .join(' ');
    return { landmarks: explicitLectureLandmarks(combined).slice(0, 2), text: combined };
  }, [stageName, currentScene, stageContext?.focusLabel, stageContext?.summary]);
  const [mounted, setMounted] = useState(false);
  const [isWide, setIsWide] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [userDocked, setUserDocked] = useState(false);
  const [edgeDock, setEdgeDock] = useState<EdgeDock | null>(null);
  const [persona, setPersona] = useState<YunjianPersona>('female');
  const [secondaryVideosWarmed, setSecondaryVideosWarmed] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [evidenceByMsgId, setEvidenceByMsgId] = useState<
    Record<string, { traceId?: string; model?: string; evidence?: AiChatEvidenceItem[] }>
  >({});
  const dialogId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const standeeRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const edgeRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const videoRefs = useRef<Partial<Record<YunjianVideoState, HTMLVideoElement | null>>>({});
  const idleIntroPlayedRef = useRef(false);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  const changeEdgeDock = (next: EdgeDock | null) => {
    setEdgeDock(next);
    try {
      if (next) localStorage.setItem(EDGE_DOCK_KEY, JSON.stringify(next));
      else localStorage.removeItem(EDGE_DOCK_KEY);
    } catch {
      // Keep the in-memory preference when storage is unavailable.
    }
  };

  const standeeDrag = useDraggableOffset({
    containerRef: rootRef,
    targetRef: standeeRef,
    storageKey: 'openmaic.yunjian.standee.offset',
    margin: 12,
    ignoreSelector: 'a, [data-no-drag="true"]',
    onDragRelease: (event) => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const left = event.clientX - rect.left;
      const right = rect.right - event.clientX;
      if (Math.min(left, right) > EDGE_THRESHOLD) return;
      changeEdgeDock({
        side: left <= right ? 'left' : 'right',
        vertical: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
      });
      setPanelOpen(false);
      window.requestAnimationFrame(() => edgeRef.current?.focus({ preventScroll: true }));
    },
  });

  useEffect(() => {
    setMounted(true);
    setUserDocked(readDockedPreference());
    setEdgeDock(readEdgeDock());
    const initialPersona = readYunjianPersona();
    setPersona(initialPersona);
    setSecondaryVideosWarmed(warmedPersonaVideos.has(initialPersona));
    const updateWidth = () => setIsWide(window.innerWidth >= WIDE_BREAKPOINT);
    updateWidth();
    window.addEventListener('resize', updateWidth);

    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReducedMotion(!!media?.matches);
    updateMotion();
    media?.addEventListener?.('change', updateMotion);

    return () => {
      window.removeEventListener('resize', updateWidth);
      media?.removeEventListener?.('change', updateMotion);
      requestRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (openRequest <= 0) return;
    setPanelOpen(true);
    onOpenRef.current();
  }, [openRequest]);

  useEffect(() => {
    if (panelOpen) inputRef.current?.focus();
  }, [panelOpen]);

  useEffect(() => {
    const list = messagesRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [panelOpen, pending, session?.messages.length]);

  const compact = userDocked || !isWide;
  const personaProfile = getYunjianPersona(persona);
  const activeState = resolveYunjianVideoState({
    panelOpen,
    pending: !!pending,
    isLecturing,
  });

  // Play only the visible living-painting video layer for the active persona.
  useEffect(() => {
    if (!mounted) return;
    if (activeState !== 'idle') {
      idleIntroPlayedRef.current = true;
    }

    const loopStart = personaProfile.idleLoopStartSec;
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
            // Seek ignored until metadata loads
          }
        }
        void el.play().catch(() => undefined);
      } else {
        el.pause();
      }
    }
  }, [mounted, compact, reducedMotion, activeState, persona, personaProfile.idleLoopStartSec, edgeDock]);

  // Warm inactive pose videos (lecturing / annotating) only after the active pose is ready
  // or the page becomes idle, so first paint does not contend for ~11.8 MB at once.
  useEffect(() => {
    if (!mounted || compact || reducedMotion) return;
    if (warmedPersonaVideos.has(persona)) {
      setSecondaryVideosWarmed(true);
      return;
    }
    setSecondaryVideosWarmed(false);
    const warm = () => {
      warmedPersonaVideos.add(persona);
      setSecondaryVideosWarmed(true);
    };
    const timer = window.setTimeout(warm, 1800);
    return () => window.clearTimeout(timer);
  }, [mounted, compact, reducedMotion, persona]);

  const activeVideo = personaProfile.videos[activeState];
  const togglePersona = () => {
    const next: YunjianPersona = persona === 'female' ? 'male' : 'female';
    idleIntroPlayedRef.current = false;
    setPersona(next);
    setSecondaryVideosWarmed(warmedPersonaVideos.has(next));
    writeYunjianPersona(next);
  };
  const subtitle = pending
    ? '正执笔斟酌句意…'
    : panelOpen
      ? stageContext?.focusLabel
        ? `停在「${stageContext.focusLabel}」`
        : '静听问诗'
      : activeVideo.caption;

  const openPanel = () => {
    setPanelOpen(true);
    onOpen();
  };

  const closePanel = () => {
    setPanelOpen(false);
    (edgeDock ? edgeRef.current : triggerRef.current)?.focus();
  };

  const togglePanel = () => {
    if (panelOpen) closePanel();
    else openPanel();
  };

  const toggleDocked = (nextDocked: boolean) => {
    setUserDocked(nextDocked);
    writeDockedPreference(nextDocked);
  };
  const [panelPosition, setPanelPosition] = useState<{ left: number; top: number } | null>(null);
  const [panelSize, setPanelSize] = useState({ width: 376, height: 440 });
  const resizePanel = (
    axis: 'top' | 'bottom' | 'left' | 'right' | 'nw' | 'ne' | 'sw' | 'se',
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    handle.setPointerCapture?.(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const start = panelSize;
    const horizontal = ['left', 'right', 'nw', 'ne', 'sw', 'se'].includes(axis);
    const vertical = ['top', 'bottom', 'nw', 'ne', 'sw', 'se'].includes(axis);
    const shrinkX = ['left', 'nw', 'sw'].includes(axis);
    const shrinkY = ['top', 'nw', 'ne'].includes(axis);
    const move = (next: PointerEvent) => {
      const dx = next.clientX - startX;
      const dy = next.clientY - startY;
      setPanelSize({
        width: horizontal ? Math.max(320, Math.min(760, start.width + (shrinkX ? -dx : dx))) : start.width,
        height: vertical ? Math.max(300, Math.min(820, start.height + (shrinkY ? -dy : dy))) : start.height,
      });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      if (handle.hasPointerCapture?.(event.pointerId)) handle.releasePointerCapture?.(event.pointerId);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', stop, { once: true });
    window.addEventListener('pointercancel', stop, { once: true });
  };

  useEffect(() => {
    if (!panelOpen || !mounted) {
      setPanelPosition(null);
      return;
    }

    const updatePanelPosition = () => {
      const container = rootRef.current?.getBoundingClientRect();
      const anchor = (edgeDock ? edgeRef.current : standeeRef.current)?.getBoundingClientRect();
      const panel = panelRef.current?.getBoundingClientRect();
      if (!container || !anchor || !panel || container.width <= 0 || container.height <= 0) return;

      const preferSide =
        anchor.left + anchor.width / 2 < container.left + container.width / 2 ? 'right' : 'left';
      setPanelPosition(
        computeAttachedPanelPosition({
          container,
          anchor,
          panel,
          preferSide,
          compact: !edgeDock && compact,
          gap: 12,
          margin: 0,
        }),
      );
    };

    updatePanelPosition();
    window.addEventListener('resize', updatePanelPosition);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updatePanelPosition) : null;
    if (observer) {
      if (rootRef.current) observer.observe(rootRef.current);
      if (standeeRef.current) observer.observe(standeeRef.current);
      if (edgeRef.current) observer.observe(edgeRef.current);
      if (panelRef.current) observer.observe(panelRef.current);
    }
    return () => {
      window.removeEventListener('resize', updatePanelPosition);
      observer?.disconnect();
    };
  }, [panelOpen, mounted, compact, edgeDock, standeeDrag.offset.x, standeeDrag.offset.y]);

  const sendQuestion = async (overrideText?: string) => {
    const text = (overrideText ?? question).trim();
    if (!text || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setPending(text);
    if (!overrideText) setQuestion('');
    setError('');

    const messages = (session?.messages ?? []).slice(-12).map((message) => ({
      role: message.role,
      content: textOf(message).slice(0, 2400),
    }));

    try {
      const lessonContext = currentLessonReference();
      const combinedContext = stageContext?.summary
        ? [stageContext.summary, lessonContext].filter(Boolean).join('\n\n').slice(0, 4200)
        : lessonContext;
      const response = await fetch('/api/poetry/companion', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          context: combinedContext,
          messages: [...messages, { role: 'user', content: text }],
        }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || typeof result.text !== 'string' || !result.text.trim()) {
        throw new Error(result.error || '云间先生暂时未能作答，请稍后重试。');
      }
      if (controller.signal.aborted) return;
      const assistantId = nanoid();
      if (result.traceId || Array.isArray(result.evidence)) {
        setEvidenceByMsgId((prev) => ({
          ...prev,
          [assistantId]: {
            traceId: typeof result.traceId === 'string' ? result.traceId : undefined,
            model: typeof result.model === 'string' ? result.model : undefined,
            evidence: Array.isArray(result.evidence) ? result.evidence : undefined,
          },
        }));
      }
      onTurn(classroomId, [
        {
          id: nanoid(),
          role: 'user',
          parts: [{ type: 'text', text }],
          metadata: { originalRole: 'user', senderName: '你' },
        },
        {
          id: assistantId,
          role: 'assistant',
          parts: [{ type: 'text', text: result.text }],
          metadata: {
            originalRole: 'teacher',
            senderName: YUNJIAN_NAME,
            senderAvatar: personaProfile.avatar,
          },
        },
      ]);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (!overrideText) setQuestion(text);
      setError(err instanceof Error ? err.message : '云间先生暂时未能作答，请稍后重试。');
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      if (!controller.signal.aborted) setPending(null);
    }
  };

  if (!mounted) return null;

  return (
    <div ref={rootRef} className={styles.root} lang="zh-CN" data-yunjian-present="true">
      {edgeDock ? (
        <button
          ref={edgeRef}
          type="button"
          className={styles.edgeTab}
          data-edge={edgeDock.side}
          style={{ '--yj-edge-y': `${edgeDock.vertical * 100}%` } as CSSProperties}
          aria-label={`恢复${YUNJIAN_NAME}`}
          title={`恢复${YUNJIAN_NAME}`}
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
        <div
          ref={standeeRef}
          className={styles.standee}
          data-dragging={standeeDrag.dragging ? 'true' : 'false'}
          onPointerDown={standeeDrag.onPointerDown}
          onDragStart={(event) => event.preventDefault()}
          onDoubleClick={standeeDrag.reset}
          style={{
            right: `${16 - standeeDrag.offset.x}px`,
            bottom: `${44 - standeeDrag.offset.y}px`,
          }}
        >
          <button
            ref={triggerRef}
            type="button"
            className={styles.figureButton}
            aria-label={`向${YUNJIAN_NAME}问诗：${activeVideo.alt}`}
            aria-expanded={panelOpen}
            aria-controls={panelOpen ? dialogId : undefined}
            title={panelOpen ? '收起问诗笺；拖到左右边缘隐藏' : '点击向云间先生问诗；拖到左右边缘隐藏'}
            onClick={() => {
              if (standeeDrag.consumeDragClick()) return;
              togglePanel();
            }}
          >
            <span className={styles.videoFrame} aria-hidden="true">
              {VIDEO_STATES.map((stateKey) => {
                const media = personaProfile.videos[stateKey];
                const isActive = stateKey === activeState;
                const isIdle = stateKey === 'idle';
                const loopStart = personaProfile.idleLoopStartSec;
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
                    data-active={isActive}
                    autoPlay={isActive && !reducedMotion}
                    loop={useNativeLoop}
                    muted
                    playsInline
                    preload={isActive || secondaryVideosWarmed ? 'auto' : 'none'}
                    disablePictureInPicture
                    onCanPlay={
                      isActive && !secondaryVideosWarmed
                        ? () => {
                            warmedPersonaVideos.add(persona);
                            setSecondaryVideosWarmed(true);
                          }
                        : undefined
                    }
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

          <div className={styles.actionBar}>
            {lessonGeoLandmarks[0] && (
              <Link
                href={buildLectureMapHref({
                  landmark: lessonGeoLandmarks[0], text: lessonGeoText,
                  query: lessonMapQuery || undefined,
                  from: classroomBackPath,
                })}
                className={styles.geoQuickPill}
                data-no-drag="true"
                title={`在诗境舆图中查看「${lessonGeoLandmarks[0].name}」（今${lessonGeoLandmarks[0].modernName}）实景与地理`}
              >
                <Compass size={13} aria-hidden="true" />
                <span>{lessonGeoLandmarks[0].name}</span>
              </Link>
            )}
            <button
              type="button"
              data-no-drag="true"
              className={styles.askPill}
              data-open={panelOpen}
              onClick={togglePanel}
            >
              <span className={styles.sealDot} aria-hidden="true">
                诗
              </span>
              {panelOpen ? '收起问笺' : '问先生'}
            </button>
            <button
              type="button"
              data-no-drag="true"
              className={styles.collapseBtn}
              aria-label={personaProfile.switchTitle}
              title={personaProfile.switchTitle}
              onClick={togglePersona}
            >
              <Repeat2 size={13} />
            </button>
            <button
              type="button"
              data-no-drag="true"
              className={styles.collapseBtn}
              aria-label="收起先生立绘为头像"
              title="收起立绘"
              onClick={() => toggleDocked(true)}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={standeeRef}
          className={styles.dockedWrap}
          data-dragging={standeeDrag.dragging ? 'true' : 'false'}
          onPointerDown={standeeDrag.onPointerDown}
          onDragStart={(event) => event.preventDefault()}
          onDoubleClick={standeeDrag.reset}
          style={{
            right: `${16 - standeeDrag.offset.x}px`,
            bottom: `${44 - standeeDrag.offset.y}px`,
          }}
        >
          {isWide && (
            <button
              type="button"
              data-no-drag="true"
              className={styles.expandStandeeBtn}
              aria-label="展开先生立绘"
              title="展开先生立绘"
              onClick={() => toggleDocked(false)}
            >
              <ChevronLeft size={14} />
            </button>
          )}
          <button
            ref={triggerRef}
            type="button"
            className={styles.dockedButton}
            title="点击问诗；拖到左右边缘隐藏"
            aria-label={`向${YUNJIAN_NAME}问诗`}
            aria-expanded={panelOpen}
            aria-controls={panelOpen ? dialogId : undefined}
            onClick={() => {
              if (standeeDrag.consumeDragClick()) return;
              togglePanel();
            }}
          >
            <img
              src={personaProfile.avatar}
              draggable={false}
              alt=""
              aria-hidden="true"
              className={styles.dockedAvatar}
            />
            <span className={styles.dockedLabel}>{panelOpen ? '收起问笺' : '问先生'}</span>
          </button>
        </div>
      )}

      {panelOpen && (
        <section
          id={dialogId}
          role="dialog"
          aria-label={`${YUNJIAN_NAME}问诗笺`}
          className={styles.panel}
          data-compact={compact}
          ref={panelRef}
          style={
            {
              width: `${panelSize.width}px`,
              height: `${panelSize.height}px`,
              ...(panelPosition
                ? {
                    left: `${panelPosition.left}px`,
                    top: `${panelPosition.top}px`,
                    right: 'auto',
                    bottom: 'auto',
                  }
                : {}),
            }
          }
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            closePanel();
          }}
        >
          <header className={styles.panelHeader}>
            <div className={styles.panelIdentity}>
              <img
                src={personaProfile.avatar}
                alt={YUNJIAN_NAME}
                className={styles.headerAvatar}
                draggable={false}
              />
              <div className={styles.panelTitleWrap}>
                <h2 className={styles.panelTitle}>{YUNJIAN_NAME}</h2>
                <span className={styles.panelSubtitle}>{subtitle}</span>
              </div>
            </div>
            <div className={styles.headerActions}>
              <button
                type="button"
                className={styles.personaToggle}
                aria-label={personaProfile.switchTitle}
                title={personaProfile.switchTitle}
                onClick={togglePersona}
              >
                <Repeat2 size={12} aria-hidden="true" />
                <span>{persona === 'female' ? '换男版' : '换女版'}</span>
              </button>
              {isWide && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label={userDocked ? '展开先生立绘' : '收起先生立绘'}
                  title={userDocked ? '展开立绘' : '收起立绘'}
                  onClick={() => toggleDocked(!userDocked)}
                >
                  {userDocked ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
                </button>
              )}
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="关闭问诗笺"
                title="关闭"
                onClick={closePanel}
              >
                <X size={15} />
              </button>
            </div>
          </header>

          {lessonGeoLandmarks.length > 0 && (
            <div className={styles.lessonGeoBanner}>
              <Compass size={14} className={styles.lessonGeoIcon} aria-hidden="true" />
              <span className={styles.lessonGeoLabel}>本课提及地理：</span>
              <div className={styles.lessonGeoLinks}>
                {lessonGeoLandmarks.map((landmark) => (
                  <Link
                    key={landmark.id}
                    href={buildLectureMapHref({
                      landmark, text: lessonGeoText,
                      query: lessonMapQuery || undefined,
                      from: classroomBackPath,
                    })}
                    className={styles.geoChip}
                  >
                    {landmark.name} · 看实景 →
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div ref={messagesRef} className={styles.messages} role="log" aria-label="问诗记录">
            {!session?.messages.length && !pending && (
              <div className={styles.emptyState}>
                <p className={styles.greeting}>
                  这一节的诗句里，若有想细品的意象、典故或朗读节奏，随时写下来问我即可。
                </p>
                <div className={styles.quickPrompts}>
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className={styles.quickChip}
                      disabled={!!pending}
                      onClick={() => void sendQuestion(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {session?.messages.map((message) => {
              const contentText = textOf(message);
              const msgLandmarks =
                message.role === 'assistant' ? findGeoLandmarksInText(contentText, 3) : [];
              return message.role === 'assistant' ? (
                <div key={message.id} className={styles.message} data-role="assistant">
                  <Streamdown
                    mode="static"
                    className={styles.markdown}
                    remarkPlugins={REMARK_PLUGINS}
                    skipHtml
                    disallowedElements={TEXT_ONLY_EXCLUSIONS}
                    controls={false}
                  >
                    {contentText}
                  </Streamdown>
                  <NotebookExcerptButton
                    stageId={classroomId}
                    kind="answer"
                    text={contentText}
                    label="云间先生 · 问诗回答（AI）"
                    onAdded={closePanel}
                  />
                  {evidenceByMsgId[message.id] && (
                    <AiEvidenceDrawer
                      traceId={evidenceByMsgId[message.id].traceId}
                      model={evidenceByMsgId[message.id].model}
                      evidence={evidenceByMsgId[message.id].evidence}
                    />
                  )}
                  {msgLandmarks.length > 0 && (
                    <div className={styles.msgGeoBar} aria-label="前往诗境舆图查看地理实景">
                      {msgLandmarks.map((landmark) => (
                        <Link
                          key={landmark.id}
                          href={buildLectureMapHref({
                            landmark, text: `云间先生问诗回答：${contentText}`,
                            query: lessonMapQuery || undefined,
                            from: classroomBackPath,
                          })}
                          className={styles.geoChip}
                        >
                          <Compass size={12} aria-hidden="true" />
                          舆图实景 · {landmark.name} →
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p key={message.id} className={styles.message} data-role={message.role}>
                  {contentText}
                </p>
              );
            })}

            {pending && (
              <>
                <p className={styles.message} data-role="user">
                  {pending}
                </p>
                <p className={styles.statusRow} role="status">
                  <span className={styles.statusDot} aria-hidden="true" />
                  先生正执笔斟酌句意…
                </p>
              </>
            )}
          </div>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              void sendQuestion();
            }}
          >
            <textarea
              ref={inputRef}
              aria-label={`向${YUNJIAN_NAME}提问`}
              placeholder="写下想问的诗句或问题…"
              rows={2}
              maxLength={QUESTION_LIMIT}
              readOnly={!!pending}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                void sendQuestion();
              }}
            />
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={!question.trim() || !!pending}
            >
              问诗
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
    </div>
  );
}
