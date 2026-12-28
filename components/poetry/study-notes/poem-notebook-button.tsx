'use client';
import { useEffect, useRef, useState } from 'react';
import type { LibraryPoem } from '@/lib/poetry/library-types';
import type { NotebookSource } from '@/lib/poetry/notebook-types';
import { requestReadingNotebookExcerpt } from '@/lib/poetry/notebook-client';
import { studyIdentity } from '@/lib/poetry/study-note-client';
import styles from './study-notes.module.css';

type Poem = Pick<LibraryPoem, 'id' | 'title' | 'author'> & { paragraphs?: readonly string[] };

/** Keep full long poems as consecutive snapshots within the excerpt size limit. */
export function poemNotebookSources(poem: Poem & { paragraphs: readonly string[] }, source: Omit<NotebookSource, 'id'>) {
  let remaining = poem.paragraphs.join('\n');
  const chunks: string[] = [];
  while (remaining.length) {
    let end = Math.min(20000, remaining.length);
    if (end < remaining.length && /[\uD800-\uDBFF]/u.test(remaining[end - 1])) end--;
    chunks.push(remaining.slice(0, end));
    remaining = remaining.slice(end);
  }
  return chunks.map((text, index): Omit<NotebookSource, 'id'> => ({
    ...source, kind: 'poem', poemKey: `library:${poem.id}`, poemTitle: poem.title.slice(0, 200),
    poemAuthor: poem.author.slice(0, 200), verseKey: null, text,
    label: `诗人作品 · 全诗${chunks.length > 1 ? `（${index + 1}/${chunks.length}）` : ''}`,
  }));
}

export function PoemNotebookButton({ poem, source }: { poem: Poem; source: Omit<NotebookSource, 'id'> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const cached = useRef<LibraryPoem | null>(null);
  const currentSource = useRef(source);
  currentSource.current = source;
  useEffect(() => () => request.current?.abort(), []);
  const excerpt = async () => {
    if (request.current) return;
    const identity = studyIdentity();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      let full = poem.paragraphs?.length ? { ...poem, paragraphs: poem.paragraphs } : cached.current;
      if (!full) {
        const response = await fetch('/api/poetry?' + new URLSearchParams({ id: poem.id }), { signal: controller.signal });
        if (!response.ok) throw new Error('读取诗词正文失败，请重试。');
        const data = await response.json() as { poem: LibraryPoem };
        if (data.poem?.id !== poem.id || !data.poem.paragraphs?.some(line => line.trim()))
          throw new Error('暂未取得完整正文，请稍后重试。');
        cached.current = data.poem;
        full = data.poem;
      }
      if (controller.signal.aborted || identity !== studyIdentity()) return;
      for (const quote of poemNotebookSources(full, currentSource.current)) requestReadingNotebookExcerpt(quote);
    } catch (e) {
      if (!controller.signal.aborted && identity === studyIdentity())
        setError(e instanceof Error ? e.message : '读取诗词正文失败，请重试。');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current = null;
    }
  };
  return <span className={styles.poemExcerptAction}>
    <button type="button" className={styles.excerptButton} onClick={() => void excerpt()} disabled={busy}
      aria-label={`全诗收入札记：《${poem.title}》`}>
      {busy ? '正在读取全文…' : '全诗收入札记'}
    </button>
    {error && <span role="alert" className={styles.error}>{error}</span>}
  </span>;
}
