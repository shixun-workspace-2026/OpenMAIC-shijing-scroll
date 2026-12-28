'use client';
import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react';
import { ClassroomPoemDrawer, type ClassroomPoemDrawerProps } from '../classroom-poem-drawer';
import { useClassroomStudyNotes, type ClassroomStudyNotes } from './classroom-panel';
import { NotebookWorkspace } from './notebook-workspace';
import {
  excerptEvent,
  requestNotebookExcerpt,
  type ExcerptIntent,
} from '@/lib/poetry/notebook-client';
import { studyIdentity } from '@/lib/poetry/study-note-client';
import { EXCERPT_KINDS, type NotebookSource } from '@/lib/poetry/notebook-types';
import type { StudyPoemContext } from '@/lib/poetry/study-note-types';
import styles from './study-notes.module.css';
import { useResizablePanel } from '../use-resizable-panel';

export function ClassroomNotesDock({
  controller,
  stageId,
  stageTitle,
}: {
  controller: ClassroomStudyNotes;
  stageId: string;
  stageTitle?: string;
}) {
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const collapseButtonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false),
    [queue, setQueue] = useState<NotebookSource[]>([]);
  const { anchorRef: resizeAnchorRef, panelRef: resizePanelRef, layout: resizeLayout, handles: resizeHandles, panelStyle: resizePanelStyle } = useResizablePanel('札记', open, 320);
  useEffect(() => {
    const receive = (event: Event) => {
      const intent = (event as CustomEvent<ExcerptIntent & { identity: string; requestId: string }>)
        .detail;
      if (
        !intent ||
        intent.stageId !== stageId ||
        intent.identity !== studyIdentity() ||
        !intent.text.trim()
      )
        return;
      const source: NotebookSource = {
        id: intent.requestId,
        kind: intent.kind,
        stageId: intent.stageId,
        sceneId: intent.sceneId ?? null,
        poemKey: controller.context?.poemKey ?? `legacy-stage:v1:${stageId}`,
        poemTitle: intent.poemTitle ?? controller.context?.title ?? stageTitle ?? '当前课堂',
        poemAuthor: intent.poemAuthor ?? controller.context?.author ?? '',
        verseKey: intent.verseKey ?? null,
        text: intent.text,
        label: intent.label ?? EXCERPT_KINDS[intent.kind],
      };
      setQueue((prev) => (prev.some((s) => s.id === source.id) ? prev : [...prev, source]));
      setOpen(true);
    };
    window.addEventListener(excerptEvent, receive);
    return () => window.removeEventListener(excerptEvent, receive);
  }, [stageId, stageTitle, controller.context]);
  const inserted = useCallback(
    (id: string) => setQueue((prev) => prev.filter((s) => s.id !== id)),
    [],
  );
  return (
    <aside ref={resizeAnchorRef} style={resizeLayout} className={`${styles.scope} ${styles.notebookAnchor}`} data-open={open} aria-label="课堂札记工具">
      <button
        type="button"
        className={styles.notebookTrigger}
        ref={triggerRef}
        inert={open}
        aria-hidden={open}
        aria-label="打开札记"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen(true);
          requestAnimationFrame(() => collapseButtonRef.current?.focus({ preventScroll: true }));
        }}
      >
        <NotebookPen size={16} aria-hidden="true" />
        <span className={styles.notebookTabLabel}>札记</span>
        <ChevronLeft size={14} aria-hidden="true" />
      </button>
      <section ref={resizePanelRef} style={resizePanelStyle} id={panelId} className={styles.notebook} aria-label="课堂札记" data-classroom-notebook inert={!open} aria-hidden={!open}>
        {resizeHandles}
        <header className={styles.notebookHeader}>
          <div>
            <h2>读书札记</h2>
            <p className={styles.hint}>一册札记，收尽沿途诗意</p>
          </div>
          <button ref={collapseButtonRef} type="button" aria-label="收起札记" onClick={() => {
            setOpen(false);
            requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
          }}>
            <ChevronRight size={14} aria-hidden="true" />
            收起
          </button>
        </header>
        <div className={styles.notebookBody}>
          {queue.length > 0 && (
            <div className={styles.actions}>
              <span className={styles.hint}>{queue.length} 段待收入</span>
              <button type="button" onClick={() => setQueue((prev) => prev.slice(1))}>
                取消当前摘录
              </button>
            </div>
          )}
          <NotebookWorkspace
            pending={queue[0] ?? null}
            onInserted={inserted}
            classroomSource={controller.context ? {
              kind: "classroom",
              stageId,
              sceneId: null,
              poemKey: controller.context.poemKey,
              poemTitle: controller.context.title,
              poemAuthor: controller.context.author,
              verseKey: null,
              text: "课堂随笔",
              label: "本课 · " + controller.context.title,
            } : undefined}
          />
          {controller.signedIn && (
            <Link href="/mine?tab=notes" className={styles.excerptButton}>回书斋复习</Link>
          )}
        </div>
      </section>
    </aside>
  );
}
export function ClassroomStudyTools({
  localStudyContext,
  ...props
}: ClassroomPoemDrawerProps & { readonly localStudyContext?: StudyPoemContext | null }) {
  const controller = useClassroomStudyNotes(props.stageId, localStudyContext);
  const annotate = (index: number | null) => {
    const ctx = controller.context;
    if (!ctx) return;
    const verse = index === null ? null : ctx.verses[index];
    const text = verse?.text ?? ctx.verses.map((v) => v.text).join('\n');
    if (!text) return;
    requestNotebookExcerpt({
      stageId: props.stageId,
      kind: index === null ? 'poem' : 'verse',
      text,
      poemTitle: ctx.title,
      poemAuthor: ctx.author,
      verseKey: verse?.key,
      label: index === null ? '诗卷 · 全诗' : '诗卷 · 原诗',
    });
  };
  return (
    <>
      <ClassroomPoemDrawer {...props} studyNotes={{ ...controller, annotate }} />
      <ClassroomNotesDock
        key={controller.identity}
        controller={controller}
        stageId={props.stageId}
        stageTitle={props.stageTitle}
      />
    </>
  );
}
