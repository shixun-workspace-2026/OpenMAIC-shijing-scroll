'use client';

import { useState } from 'react';
import type { StudyNote } from '@/lib/poetry/study-note-types';
import { STUDY_NOTE_TAGS } from '@/lib/poetry/study-note-types';
import { noteRequest, notesChanged, studyIdentity } from '@/lib/poetry/study-note-client';
import { StudyNoteEditor } from './editor';
import styles from './study-notes.module.css';

export function StudyNoteList({ notes, onChanged }: { notes: StudyNote[]; onChanged: () => void }) {
  const [editing, setEditing] = useState<StudyNote | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const identity = studyIdentity();
  async function remove(note: StudyNote) {
    if (busy || identity !== studyIdentity()) return;
    setBusy(true);
    setError('');
    try {
      await noteRequest('', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: note.id, expectedRevision: note.revision }),
      });
      if (identity !== studyIdentity()) return;
      setDeleting(null);
      notesChanged();
      onChanged();
    } catch (e) {
      if (identity === studyIdentity()) setError(e instanceof Error ? e.message : '删除失败。');
    } finally {
      if (identity === studyIdentity()) setBusy(false);
    }
  }
  return (
    <div className={styles.list}>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {notes.map((note) => (
        <article className={styles.note} key={note.id}>
          {editing?.id === note.id ? (
            <StudyNoteEditor
              key={note.id}
              note={editing}
              onSaved={() => {
                setEditing(null);
                onChanged();
              }}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <>
              <div className={styles.noteMeta}>
                <span>
                  {note.tag ? STUDY_NOTE_TAGS[note.tag] : '未分类'} ·{' '}
                  {note.verseText ? '逐句批注' : '整诗随笔'}
                </span>
                <time dateTime={note.updatedAt}>
                  {new Date(note.updatedAt).toLocaleDateString('zh-CN')}
                </time>
              </div>
              {note.verseText && <blockquote className={styles.quote}>{note.verseText}</blockquote>}
              <p className={styles.content}>{note.content}</p>
              <div className={styles.actions}>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(note);
                    setDeleting(null);
                    setError('');
                  }}
                >
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleting(note.id);
                    setError('');
                  }}
                >
                  删除
                </button>
              </div>
              {deleting === note.id && (
                <div className={styles.confirm} role="group" aria-label="确认删除札记">
                  <span>删除这条札记？此操作无法撤销。</span>
                  <button disabled={busy} type="button" onClick={() => setDeleting(null)}>
                    保留
                  </button>
                  <button disabled={busy} type="button" onClick={() => void remove(note)}>
                    {busy ? '删除中…' : '确认删除'}
                  </button>
                </div>
              )}
            </>
          )}
        </article>
      ))}
    </div>
  );
}
