'use client';
import { NotebookWorkspace } from './notebook-workspace';
import { useNotesResource } from './use-study-notes';
import type { NotebookPage } from '@/lib/poetry/notebook-types';
import styles from './study-notes.module.css';
export function StudyNoteCount() {
  const r = useNotesResource<NotebookPage>('', '/api/poetry/notebooks');
  if (!r.signedIn) return <>—</>;
  return r.error ? (
    <button
      type="button"
      className={styles.textButton}
      aria-label="重新加载札记条数"
      onClick={r.reload}
    >
      重试
    </button>
  ) : (
    <>{r.data?.total ?? '—'}</>
  );
}
export function PersonalStudyNotes() {
  return <NotebookWorkspace />;
}
