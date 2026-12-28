'use client';
import type { ReactElement } from 'react';
import type { ExcerptKind, NotebookSource } from '@/lib/poetry/notebook-types';
import { requestReadingNotebookExcerpt } from '@/lib/poetry/notebook-client';
import { SentenceActions } from './sentence-actions';
import styles from './sentence-actions.module.css';

export function ReadingExcerpt({ source, text, kind, label, heading, children, jump, onActivate }: {
  source: Omit<NotebookSource, 'id'>;
  text: string;
  kind: ExcerptKind;
  label: string;
  heading?: string;
  children?: ReactElement;
  jump?: { label: string; onSelect: () => void };
  onActivate?: () => void;
}) {
  return <SentenceActions label={`${label}操作`} jump={jump} onActivate={onActivate}
    onExcerpt={() => requestReadingNotebookExcerpt({ ...source,
      text: heading ? `${heading}\n${text}` : text, kind, label })}>
    {children ?? <span role="button" tabIndex={0} className={styles.sentenceText}
      title="点击选择摘录到札记" aria-label={`${label}：${text}`}>
      {text}
    </span>}
  </SentenceActions>;
}
