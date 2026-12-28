'use client';

import Link from 'next/link';
import { Dialog } from 'radix-ui';
import {
  ArrowRight,
  BookOpen,
  CircleHelp,
  Compass,
  Feather,
  GripVertical,
  House,
  Maximize2,
  MessageCircle,
  Minus,
  Sparkles,
  X,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { SHIJING_GUIDE, type GuideSectionId } from '@/lib/poetry/usage-guide';
import styles from './shijing-usage-guide.module.css';

const GuideContext = createContext<{
  openGuide: (section: GuideSectionId, trigger: HTMLElement) => void;
} | null>(null);

const icons = {
  start: Sparkles,
  map: Compass,
  classroom: BookOpen,
  study: House,
  notes: Feather,
  chat: MessageCircle,
};

const resizeDirections = ['n', 'e', 's', 'w', 'nw', 'ne', 'sw', 'se'] as const;
type ResizeDirection = (typeof resizeDirections)[number];

export function ShijingGuideTrigger({
  section = 'start',
  label = '使用指南',
  className = '',
  showLabel = false,
}: {
  section?: GuideSectionId;
  label?: string;
  className?: string;
  showLabel?: boolean;
}) {
  const guide = useContext(GuideContext);
  if (!guide) return null;
  return (
    <button
      type="button"
      className={`${styles.trigger} ${className}`}
      aria-label={label}
      title={label}
      aria-haspopup="dialog"
      onClick={(event) => guide.openGuide(section, event.currentTarget)}
    >
      <CircleHelp size={19} aria-hidden="true" />
      {showLabel && <span>{label}</span>}
    </button>
  );
}

export function ShijingGuideProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<GuideSectionId>('start');
  const [minimized, setMinimized] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerId: number; x: number; y: number; left: number; top: number } | null>(null);
  const resize = useRef<{
    pointerId: number; direction: ResizeDirection; x: number; y: number; rect: DOMRect;
  } | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const article = useRef<HTMLDivElement>(null);
  const openGuide = useCallback((next: GuideSectionId, trigger: HTMLElement) => {
    returnFocus.current = trigger;
    setSection(next);
    setMinimized(false);
    setOpen(true);
  }, []);
  const context = useMemo(() => ({ openGuide }), [openGuide]);
  const chapter = SHIJING_GUIDE.find((item) => item.id === section)!;
  const movePanel = useCallback((x: number, y: number) => {
    const rect = panel.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({
      x: Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)),
    });
  }, []);
  const resizePanel = (rect: DOMRect, direction: ResizeDirection, dx: number, dy: number) => {
    const minWidth = Math.min(320, window.innerWidth - 16);
    const minHeight = Math.min(340, window.innerHeight - 16);
    const right = rect.left + rect.width;
    const bottom = rect.top + rect.height;
    const clamp = (value: number, min: number, max: number) =>
      Math.min(max, Math.max(Math.min(min, max), value));
    let { left, top, width, height } = rect;
    if (direction.includes('e')) width = clamp(rect.width + dx, minWidth, window.innerWidth - rect.left - 8);
    if (direction.includes('s')) height = clamp(rect.height + dy, minHeight, window.innerHeight - rect.top - 8);
    if (direction.includes('w')) {
      width = clamp(rect.width - dx, minWidth, right - 8);
      left = right - width;
    }
    if (direction.includes('n')) {
      height = clamp(rect.height - dy, minHeight, bottom - 8);
      top = bottom - height;
    }
    setPosition({ x: left, y: top });
    setSize({ width, height });
  };
  const startResize = (direction: ResizeDirection, event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || minimized || !panel.current) return;
    event.preventDefault();
    event.stopPropagation();
    resize.current = {
      pointerId: event.pointerId, direction, x: event.clientX, y: event.clientY,
      rect: panel.current.getBoundingClientRect(),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const stopResize = (event: ReactPointerEvent<HTMLElement>) => {
    resize.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  useEffect(() => {
    if (!open) return;
    const keepInView = () => {
      const rect = panel.current?.getBoundingClientRect();
      if (rect) movePanel(rect.left, rect.top);
    };
    // Expanding a title bar near the bottom must bring the whole guide back into view.
    keepInView();
    window.addEventListener('resize', keepInView);
    return () => window.removeEventListener('resize', keepInView);
  }, [open, minimized, movePanel]);

  return (
    <GuideContext.Provider value={context}>
      <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
        {children}
        <Dialog.Portal>
          <Dialog.Content
            ref={panel}
            className={styles.panel}
            data-minimized={minimized}
            style={{
              ...(position ? { left: position.x, top: position.y, right: 'auto', bottom: 'auto' } : {}),
              ...(!minimized && size ? size : {}),
            }}
            onKeyDown={(event) => event.stopPropagation()}
            aria-modal="false"
            onInteractOutside={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (returnFocus.current?.isConnected)
                returnFocus.current.focus({ preventScroll: true });
            }}
          >
            <header className={styles.header}>
              <div className={styles.titleRow}>
                <button
                  type="button"
                  className={styles.dragHandle}
                  aria-label="移动使用指南（可拖动或用方向键移动）"
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    const rect = panel.current!.getBoundingClientRect();
                    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    const start = drag.current;
                    if (start?.pointerId === event.pointerId)
                      movePanel(start.left + event.clientX - start.x, start.top + event.clientY - start.y);
                  }}
                  onPointerUp={(event) => {
                    drag.current = null;
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                  }}
                  onPointerCancel={() => { drag.current = null; }}
                  onLostPointerCapture={() => { drag.current = null; }}
                  onKeyDown={(event) => {
                    const offset = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
                    const rect = panel.current?.getBoundingClientRect();
                    if (!offset || !rect) return;
                    event.preventDefault();
                    movePanel(rect.left + offset[0], rect.top + offset[1]);
                  }}
                >
                  <GripVertical size={18} aria-hidden="true" />
                  <Dialog.Title asChild><span className={styles.title}>诗境使用指南</span></Dialog.Title>
                </button>
                <button type="button" className={styles.close}
                  aria-label={minimized ? '展开使用指南' : '收起使用指南'}
                  title={minimized ? '展开使用指南' : '收起使用指南'}
                  aria-expanded={!minimized}
                  onClick={() => setMinimized(value => !value)}>
                  {minimized ? <Maximize2 size={18} aria-hidden="true" /> : <Minus size={18} aria-hidden="true" />}
                </button>
                <Dialog.Close
                  className={styles.close}
                  aria-label="关闭使用指南"
                  title="关闭使用指南"
                >
                  <X size={20} aria-hidden="true" />
                </Dialog.Close>
              </div>
              <Dialog.Description className={styles.description}>
                可拖动位置和边框调整大小，收起指南，边看边操作网页。
              </Dialog.Description>
              <nav className={styles.chapters} aria-label="使用指南章节">
                {SHIJING_GUIDE.map((item) => {
                  const Icon = icons[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={section === item.id}
                      onClick={() => {
                        setSection(item.id);
                        if (article.current) article.current.scrollTop = 0;
                      }}
                    >
                      <Icon size={16} aria-hidden="true" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </header>
            <div ref={article} className={styles.body}>
              <article key={section} className={styles.article} aria-label={chapter.label}>
                <p className={styles.chapterLabel}>{chapter.label}</p>
                <h2>{chapter.title}</h2>
                <p className={styles.intro}>{chapter.intro}</p>
                {section === 'start' && (
                  <div className={styles.flow} aria-label="入境三步">
                    <span>
                      <BookOpen size={18} aria-hidden="true" />
                      选一首诗
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                    <span>
                      <Compass size={18} aria-hidden="true" />
                      走入诗境
                    </span>
                    <ArrowRight size={15} aria-hidden="true" />
                    <span>
                      <Feather size={18} aria-hidden="true" />
                      留一页札记
                    </span>
                  </div>
                )}
                {section === 'map' && (
                  <section className={styles.shortcuts} aria-labelledby="guide-map-controls">
                    <h3 id="guide-map-controls">地图操作小抄</h3>
                    <dl>
                      <div>
                        <dt>
                          <kbd>左键拖动</kbd>
                        </dt>
                        <dd>旋转视角（默认）</dd>
                      </div>
                      <div>
                        <dt>
                          <kbd>Shift</kbd> ＋ <kbd>左键拖动</kbd>
                        </dt>
                        <dd>上下左右平移</dd>
                      </div>
                      <div>
                        <dt>
                          <kbd>滚轮</kbd>
                        </dt>
                        <dd>拉近或拉远</dd>
                      </div>
                      <div>
                        <dt>
                          <kbd>双击省份</kbd>
                        </dt>
                        <dd>查看省内诗词与景点</dd>
                      </div>
                    </dl>
                  </section>
                )}
                <ol className={styles.steps}>
                  {chapter.steps.map((step, index) => (
                    <li key={step.title}>
                      <span className={styles.stepNumber} aria-hidden="true">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div>
                        <h3>{step.title}</h3>
                        <p>{step.text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <aside className={styles.tip}>
                  <CircleHelp size={17} aria-hidden="true" />
                  <p>{chapter.tip}</p>
                </aside>
                <nav className={styles.destinations} aria-label={`${chapter.label}相关入口`}>
                  {chapter.links.map((link, index) => (
                    <Link
                      href={link.href}
                      key={link.href}
                      prefetch={false}
                      className={index === 0 ? styles.primaryLink : styles.secondaryLink}
                    >
                      {link.label}
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  ))}
                </nav>
              </article>
            </div>
            {!minimized && resizeDirections.map((direction) => (
              <button
                key={direction}
                type="button"
                className={styles.resizeHandle}
                data-resize={direction}
                aria-label={direction === 'se' ? '调整使用指南大小（可拖动或用方向键调整）' : undefined}
                aria-hidden={direction !== 'se' || undefined}
                tabIndex={direction === 'se' ? 0 : -1}
                title={direction === 'se' ? '拖动调整大小' : undefined}
                onPointerDown={(event) => startResize(direction, event)}
                onPointerMove={(event) => {
                  const start = resize.current;
                  if (start?.pointerId === event.pointerId)
                    resizePanel(start.rect, start.direction, event.clientX - start.x, event.clientY - start.y);
                }}
                onPointerUp={stopResize}
                onPointerCancel={stopResize}
                onLostPointerCapture={() => { resize.current = null; }}
                onKeyDown={(event) => {
                  const offset = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
                  const rect = panel.current?.getBoundingClientRect();
                  if (!offset || !rect) return;
                  event.preventDefault();
                  resizePanel(rect, 'se', offset[0], offset[1]);
                }}
              />
            ))}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </GuideContext.Provider>
  );
}
