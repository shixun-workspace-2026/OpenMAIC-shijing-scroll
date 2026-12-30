'use client';
import { createContext, useContext, type ReactNode } from 'react';
import type { LibraryPoem } from '@/lib/poetry/library-types';
import type { NotebookSource } from '@/lib/poetry/notebook-types';
import type { PoetryCompanionPanelProps } from '../poetry-companion-panel';
import { PoetryCompanionPanel } from '../poetry-companion-panel';
import { requestReadingNotebookExcerpt } from '@/lib/poetry/notebook-client';
import { canonicalPoemNoteKey } from '@/lib/poetry/poem-note-key';
import { ReadingNotesDock } from './reading-notes-dock';
import { ReadingExcerpt } from './reading-excerpt';
import styles from './poem-reading-notes.module.css';

type Source = Omit<NotebookSource, 'id'>;
const Context = createContext<Source | null>(null);
function useSource() {
  const source = useContext(Context);
  if (!source) throw new Error('Poem reading notes require a notebook provider');
  return source;
}

export function PoemReadingNotes({ poem, children }: {
  poem: Pick<LibraryPoem, 'id' | 'title' | 'author' | 'paragraphs'>;
  children?: ReactNode;
}) {
  const poemKey =
    poem.paragraphs.length > 0
      ? canonicalPoemNoteKey({ title: poem.title, author: poem.author, verses: poem.paragraphs })
      : `library:${poem.id}`;
  const source: Source = {
    kind: 'poem', stageId: null, sceneId: null, verseKey: null,
    poemKey, poemTitle: poem.title.slice(0, 200), poemAuthor: poem.author.slice(0, 200),
    text: poem.paragraphs.join('\n'), label: `读原诗 · ${poem.title}`.slice(0, 300),
    pageHref: '/poems/' + encodeURIComponent(poem.id),
  };
  return <Context.Provider value={source}>
    {children}
    <ReadingNotesDock side="left" source={source} />
  </Context.Provider>;
}

export function PoemReadingVerses({ paragraphs, original = false }: { paragraphs: readonly string[]; original?: boolean }) {
  const source = useSource();
  return paragraphs.map((line, index) => <p key={index}>
    <ReadingExcerpt source={source} text={line} kind="verse" label={original ? '读原诗 · 底本原文' : '读原诗 · 原诗'}>
      <button type="button" className={styles.verse} aria-label={`诗句操作：${line}`} title="点击摘录到札记">
        {/^(.{5}|.{7})，(.{5}|.{7})[。！？]$/u.test(line)
          ? line.split(/(?<=，)/u).map((half, i) => <span key={i}>{half}</span>) : line}
      </button>
    </ReadingExcerpt>
  </p>);
}

export function PoemReadingExcerptButton({ paragraphs }: { paragraphs?: readonly string[] }) {
  const source = useSource();
  return <div className={styles.actions}>
    <button type="button" onClick={() => requestReadingNotebookExcerpt({ ...source,
      text: paragraphs ? paragraphs.join('\n') : source.text,
      label: paragraphs ? '读原诗 · 底本全诗' : '读原诗 · 全诗' })}>
      {paragraphs ? '底本收入札记' : '全诗收入札记'}
    </button>
  </div>;
}

export function PoemReadingCompanion(props: Omit<PoetryCompanionPanelProps, 'onExcerpt'>) {
  const source = useSource();
  const labels = { annotation: '注释', translation: '译文', appreciation: '赏析', poet: '诗人资料' };
  return <PoetryCompanionPanel {...props} onExcerpt={(kind, text) => requestReadingNotebookExcerpt({
    ...source, kind, text, label: `读原诗 · ${labels[kind as keyof typeof labels] ?? '古籍伴读'}`,
  })} />;
}
