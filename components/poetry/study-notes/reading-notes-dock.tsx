'use client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, NotebookPen } from 'lucide-react';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { NotebookSource } from '@/lib/poetry/notebook-types';
import { readingExcerptEvent } from '@/lib/poetry/notebook-client';
import { studyIdentity } from '@/lib/poetry/study-note-client';
import { safeRandomUUID } from '@/lib/utils/random-uuid';
import styles from './study-notes.module.css';
import { useResizablePanel } from '../use-resizable-panel';

const NotebookWorkspace = dynamic(() => import('./notebook-workspace').then(m => m.NotebookWorkspace), { ssr: false });
type Source = Omit<NotebookSource, 'id'>;

export function ReadingNotesDock({ source, side = 'right' }: { source: Source; side?: 'left' | 'right' }) {
  const auth = useShijingAuth();
  const bounded: Source = {
    ...source, poemKey: source.poemKey.slice(0, 300), poemTitle: source.poemTitle.slice(0, 200),
    poemAuthor: source.poemAuthor.slice(0, 200), label: source.label.slice(0, 300),
    text: source.text.slice(0, 20000).replace(/[\uD800-\uDBFF]$/u, ''),
    pageHref: source.pageHref && source.pageHref.length > 2000 ? source.pageHref.split('?')[0] : source.pageHref,
  };
  return <ReadingDock key={`${auth.authVersion}:${auth.ownerId}`} source={bounded} side={side} />;
}

function ReadingDock({ source, side }: { source: Source; side: 'left' | 'right' }) {
  const panelId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { anchorRef: resizeAnchorRef, panelRef: resizePanelRef, layout: resizeLayout, handles: resizeHandles, panelStyle: resizePanelStyle } = useResizablePanel('札记', open, 320);
  const [visited, setVisited] = useState(false);
  const [queue, setQueue] = useState<NotebookSource[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    const receive = (event: Event) => {
      const intent = (event as CustomEvent<{ source: Source; identity: string; requestId: string }>).detail;
      if (!intent?.source || intent.identity !== studyIdentity() ||
          intent.source?.pageHref !== source.pageHref || !intent.source.text.trim()) return;
      const quote: NotebookSource = { ...intent.source, id: intent.requestId,
        text: intent.source.text.slice(0, 20000).replace(/[\uD800-\uDBFF]$/u, '') };
      setQueue(items => items.some(item => item.id === quote.id) ? items : [...items, quote]);
      setError('');
      setVisited(true);
      setOpen(true);
    };
    window.addEventListener(readingExcerptEvent, receive);
    return () => window.removeEventListener(readingExcerptEvent, receive);
  }, [source.pageHref]);
  const show = () => { setVisited(true); setOpen(true); };
  const excerpt = (selectionOnly: boolean) => {
    const selection = window.getSelection();
    const selected = selection?.toString().trim() ?? '';
    const node = selection?.anchorNode;
    const element = node instanceof Element ? node : node?.parentElement;
    const text = selectionOnly ? (element?.closest('main') && !element.closest('[aria-label="阅读札记"]') ? selected : '') : source.text;
    if (!text) { setError('请先在正文中选中要摘录的文字。'); return; }
    setError('');
    setQueue(items => [...items, { ...source, id: safeRandomUUID(), text: text.slice(0, 20000) }]);
  };
  return (
    <aside ref={resizeAnchorRef} style={resizeLayout} className={`${styles.scope} ${styles.notebookAnchor} ${styles.readingAnchor}`} data-side={side} data-open={open} aria-label="阅读札记工具">
      <button ref={trigger} type="button" className={styles.notebookTrigger} aria-label="打开札记" aria-expanded={open} aria-controls={panelId} inert={open} aria-hidden={open} onClick={show}>
        <NotebookPen size={16} /><span className={styles.notebookTabLabel}>札记</span>{side === 'left' ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
      </button>
      <section ref={resizePanelRef} style={resizePanelStyle} id={panelId} className={styles.notebook} aria-label="阅读札记" inert={!open} aria-hidden={!open}>
        {resizeHandles}
        <header className={styles.notebookHeader}>
          <div><h2>读书札记</h2><p className={styles.hint}>{source.label}</p></div>
          <button type="button" aria-label="收起札记" onClick={() => { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()); }}>{side === 'left' ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}收起</button>
        </header>
        <div className={styles.notebookBody}>
          <div className={styles.actions}>
            <button type="button" onClick={() => excerpt(false)}>收入当前内容</button>
            <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => excerpt(true)}>摘录选中文字</button>
          </div>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          {queue.length > 0 && <div className={styles.actions}><span>{queue.length} 段待收入</span><button type="button" onClick={() => setQueue(items => items.slice(1))}>取消当前摘录</button></div>}
          {visited && <NotebookWorkspace pending={queue[0] ?? null} onInserted={id => setQueue(items => items.filter(item => item.id !== id))} classroomSource={source} />}
          <Link href="/mine?tab=notes" className={styles.excerptButton}>回书斋查看全部札记</Link>
        </div>
      </section>
    </aside>
  );
}
