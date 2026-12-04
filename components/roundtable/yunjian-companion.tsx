'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { nanoid } from 'nanoid';
import remarkCjkFriendly from 'remark-cjk-friendly';
import { defaultRemarkPlugins, Streamdown } from 'streamdown';
import {
  resolveYunjianVideoState,
  YUNJIAN_AVATAR,
  YUNJIAN_IDLE_LOOP_START_SEC,
  YUNJIAN_NAME,
  YUNJIAN_QUICK_PROMPTS,
  YUNJIAN_VIDEOS,
  type YunjianVideoState,
} from '@/lib/poetry/yunjian';
import { useStageStore } from '@/lib/store';
import type { ChatSession } from '@/lib/types/chat';
import styles from './yunjian-companion.module.css';

const DOCK_KEY = 'openmaic.yunjian.docked';
const WIDE_BREAKPOINT = 1100;
const QUESTION_LIMIT = 1200;
const REMARK_PLUGINS = [remarkCjkFriendly, ...Object.values(defaultRemarkPlugins)];
const TEXT_ONLY_EXCLUSIONS = ['img'];
const VIDEO_STATES: YunjianVideoState[] = ['idle', 'lecturing', 'annotating'];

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
  const { stage, getCurrentScene } = useStageStore.getState();
  const scene = getCurrentScene();
  if (!scene) return stage?.name.slice(0, 4200) ?? '';
  const slide = scene.content.type === 'slide' ? scene.content.canvas : undefined;
  const slideText = slide?.elements
    .flatMap((element) =>
      element.type === 'text' ? [element.content.replace(/<[^>]*>/g, ' ')] : [],
    )
    .join('\n');
  const narration = scene.actions
    ?.flatMap((action) => (action.type === 'speech' ? [action.text] : []))
    .join('\n');
  return [stage?.name, scene.title, slideText, narration].filter(Boolean).join('\n').slice(0, 4200);
}

function textOf(message: Message): string {
  return message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
}

export interface YunjianStageContext {
  readonly mode: 'recitation' | 'lecture';
  readonly summary?: string;
  readonly focusLabel?: string;
}

export interface YunjianCompanionProps {
  readonly classroomId: string;
  readonly isLecturing: boolean;
  readonly openRequest?: number;
  readonly stageContext?: YunjianStageContext;
  readonly onOpen: () => void;
  readonly onTurn: (classroomId: string, turn: Message[]) => void;
}

export function YunjianCompanion({
  classroomId,
  isLecturing,
  openRequest = 0,
  stageContext,
  onOpen,
  onTurn,
}: YunjianCompanionProps) {
  const session = useStageStore((state) => state.chats.find((item) => item.type === 'companion'));
  const [mounted, setMounted] = useState(false);
  const [isWide, setIsWide] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [userDocked, setUserDocked] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const dialogId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const videoRefs = useRef<Partial<Record<YunjianVideoState, HTMLVideoElement | null>>>({});
  const idleIntroPlayedRef = useRef(false);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  useEffect(() => {
    setMounted(true);
    setUserDocked(readDockedPreference());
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
  const activeState = resolveYunjianVideoState({
    panelOpen,
    pending: !!pending,
    isLecturing,
  });

  // Play only the visible 30fps video layer:
  // - idle-serene.mp4 plays its graceful head-lift intro once (0 -> 2.60s), then flows
  //   seamlessly into the true-forward serene breeze + gentle blink loop (2.60s -> end).
  // - Returning from lecturing/annotating resumes right at the 2.60s forced I-frame.
  useEffect(() => {
    if (!mounted) return;
    if (activeState !== 'idle') {
      idleIntroPlayedRef.current = true;
    }

    for (const key of VIDEO_STATES) {
      const el = videoRefs.current[key];
      if (!el) continue;
      if (!compact && !reducedMotion && key === activeState) {
        if (
          key === 'idle' &&
          idleIntroPlayedRef.current &&
          el.currentTime < YUNJIAN_IDLE_LOOP_START_SEC
        ) {
          try {
            el.currentTime = YUNJIAN_IDLE_LOOP_START_SEC;
          } catch {
            // Seek ignored until metadata loads
          }
        }
        void el.play().catch(() => undefined);
      } else {
        el.pause();
      }
    }
  }, [mounted, compact, reducedMotion, activeState]);

  if (!mounted) return null;

  const activeVideo = YUNJIAN_VIDEOS[activeState];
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
    triggerRef.current?.focus();
  };

  const togglePanel = () => {
    if (panelOpen) closePanel();
    else openPanel();
  };

  const toggleDocked = (nextDocked: boolean) => {
    setUserDocked(nextDocked);
    writeDockedPreference(nextDocked);
  };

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
      onTurn(classroomId, [
        {
          id: nanoid(),
          role: 'user',
          parts: [{ type: 'text', text }],
          metadata: { originalRole: 'user', senderName: '你' },
        },
        {
          id: nanoid(),
          role: 'assistant',
          parts: [{ type: 'text', text: result.text }],
          metadata: {
            originalRole: 'teacher',
            senderName: YUNJIAN_NAME,
            senderAvatar: YUNJIAN_AVATAR,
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

  return (
    <div className={styles.root} lang="zh-CN">
      {!compact ? (
        <div className={styles.standee}>
          <button
            ref={triggerRef}
            type="button"
            className={styles.figureButton}
            aria-label={`向${YUNJIAN_NAME}问诗：${activeVideo.alt}`}
            aria-expanded={panelOpen}
            aria-controls={panelOpen ? dialogId : undefined}
            title={panelOpen ? '收起问诗笺' : '点击向云间先生问诗'}
            onClick={togglePanel}
          >
            <span className={styles.videoFrame} aria-hidden="true">
              {VIDEO_STATES.map((stateKey) => {
                const media = YUNJIAN_VIDEOS[stateKey];
                const isActive = stateKey === activeState;
                const isIdle = stateKey === 'idle';
                return (
                  <video
                    key={stateKey}
                    ref={(node) => {
                      videoRefs.current[stateKey] = node;
                    }}
                    src={media.src}
                    poster={media.poster}
                    className={styles.videoLayer}
                    data-active={isActive}
                    autoPlay={isActive && !reducedMotion}
                    loop={!isIdle}
                    muted
                    playsInline
                    preload="auto"
                    disablePictureInPicture
                    onTimeUpdate={
                      isIdle
                        ? (e) => {
                            if (e.currentTarget.currentTime >= YUNJIAN_IDLE_LOOP_START_SEC) {
                              idleIntroPlayedRef.current = true;
                            }
                          }
                        : undefined
                    }
                    onEnded={
                      isIdle
                        ? (e) => {
                            idleIntroPlayedRef.current = true;
                            e.currentTarget.currentTime = YUNJIAN_IDLE_LOOP_START_SEC;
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
            <button
              type="button"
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
        <div className={styles.dockedWrap}>
          {isWide && (
            <button
              type="button"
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
            aria-label={`向${YUNJIAN_NAME}问诗`}
            aria-expanded={panelOpen}
            aria-controls={panelOpen ? dialogId : undefined}
            onClick={togglePanel}
          >
            <img src={YUNJIAN_AVATAR} alt="" aria-hidden="true" className={styles.dockedAvatar} />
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
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            closePanel();
          }}
        >
          <header className={styles.panelHeader}>
            <div className={styles.panelIdentity}>
              <img
                src={YUNJIAN_AVATAR}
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

          <div ref={messagesRef} className={styles.messages} role="log" aria-label="问诗记录">
            {!session?.messages.length && !pending && (
              <div className={styles.emptyState}>
                <p className={styles.greeting}>
                  这一节的诗句里，若有想细品的意象、典故或朗读节奏，随时写下来问我即可。
                </p>
                <div className={styles.quickPrompts}>
                  {YUNJIAN_QUICK_PROMPTS.map((prompt) => (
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

            {session?.messages.map((message) =>
              message.role === 'assistant' ? (
                <div key={message.id} className={styles.message} data-role="assistant">
                  <Streamdown
                    mode="static"
                    className={styles.markdown}
                    remarkPlugins={REMARK_PLUGINS}
                    skipHtml
                    disallowedElements={TEXT_ONLY_EXCLUSIONS}
                    controls={false}
                  >
                    {textOf(message)}
                  </Streamdown>
                </div>
              ) : (
                <p key={message.id} className={styles.message} data-role={message.role}>
                  {textOf(message)}
                </p>
              ),
            )}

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
        </section>
      )}
    </div>
  );
}
