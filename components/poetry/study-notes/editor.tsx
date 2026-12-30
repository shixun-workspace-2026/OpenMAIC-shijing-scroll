'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { StudyNote, StudyNoteTag, StudyPoemContext } from '@/lib/poetry/study-note-types';
import { STUDY_NOTE_TAGS } from '@/lib/poetry/study-note-types';
import {
  draftKey,
  noteRequest,
  notesChanged,
  studyIdentity,
  validDraft,
  type StudyNoteDraft,
  StudyNoteRequestError,
} from '@/lib/poetry/study-note-client';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { safeRandomUUID } from '@/lib/utils/random-uuid';
import styles from './study-notes.module.css';

interface Props {
  context?: StudyPoemContext;
  note?: StudyNote;
  verseIndex?: number | null;
  request?: { index: number | null; nonce: number };
  onSaved: () => void;
  onCancel?: () => void;
  onDirty?: (dirty: boolean) => void;
}
export function StudyNoteEditor({
  context,
  note,
  verseIndex = null,
  request,
  onSaved,
  onCancel,
  onDirty,
}: Props) {
  const ownerId = useShijingAuth((s) => s.ownerId);
  const identity = studyIdentity();
  const poemKey = note?.poemKey ?? context!.poemKey;
  const key = draftKey(ownerId!, poemKey, note?.id ?? 'new');
  const fieldId = useId();
  const initial = (): StudyNoteDraft => ({
    id: note?.id ?? safeRandomUUID(),
    content: note?.content ?? '',
    tag: note?.tag ?? null,
    revision: note?.revision ?? 0,
    verseIndex: note?.verseIndex ?? verseIndex,
  });
  const [draft, setDraft] = useState<StudyNoteDraft>(initial);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const [conflict, setConflict] = useState(false);
  const dirty =
    draft.content !== (note?.content ?? '') ||
    draft.tag !== (note?.tag ?? null) ||
    (!note && draft.verseIndex !== null);
  const latest = useRef(draft);
  latest.current = draft;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const lastRequest = useRef(0);
  useEffect(() => {
    if (!ready || !request || request.nonce === lastRequest.current) return;
    lastRequest.current = request.nonce;
    if (dirtyRef.current && !window.confirm('保留当前文字，将引文切换为所选诗句？')) return;
    setDraft((d) => ({ ...d, verseIndex: request.index }));
  }, [request, ready]);
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const raw = sessionStorage.getItem(key);
        const saved = raw ? JSON.parse(raw) : null;
        if (validDraft(saved)) {
          setDraft(saved);
          setDraftStatus('已恢复此设备草稿');
          if (note && saved.revision !== note.revision) {
            setConflict(true);
            setError('草稿基于旧版札记，请保留正文并核对最新内容。');
          }
        }
      } catch {
        setDraftStatus('草稿无法暂存，请及时保存');
      }
      setReady(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [key, note]);
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      try {
        if (dirty) {
          sessionStorage.setItem(key, JSON.stringify(draft));
          setDraftStatus('草稿暂存在此设备');
        }
      } catch {
        setDraftStatus('草稿无法暂存，请及时保存');
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [ready, draft, dirty, key]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const navigate = (event: MouseEvent) => {
      if (
        !dirtyRef.current ||
        !(event.target instanceof Element) ||
        !event.target.closest('a[href]')
      )
        return;
      if (!window.confirm('札记尚未保存。离开前请确认草稿已暂存，仍要离开吗？')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', leave);
    document.addEventListener('click', navigate, true);
    return () => {
      window.removeEventListener('beforeunload', leave);
      document.removeEventListener('click', navigate, true);
      if (dirtyRef.current)
        try {
          sessionStorage.setItem(key, JSON.stringify(latest.current));
        } catch {
          /* visible warning above */
        }
    };
  }, [key]);
  const quote =
    note?.verseText ?? (draft.verseIndex === null ? null : context?.verses[draft.verseIndex]?.text);
  async function save() {
    if (busy || conflict || identity !== studyIdentity()) return;
    if (!draft.content.trim()) {
      setError('请先写下札记正文。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await noteRequest('', {
        method: note ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          note
            ? {
                id: note.id,
                expectedRevision: draft.revision,
                content: draft.content,
                tag: draft.tag,
              }
            : {
                id: draft.id,
                stageId: context!.stageId,
                contextHash: context!.contextHash,
                verseIndex: draft.verseIndex,
                content: draft.content,
                tag: draft.tag,
              },
        ),
      });
      if (identity !== studyIdentity()) return;
      dirtyRef.current = false;
      try {
        sessionStorage.removeItem(key);
      } catch {
        /* already on server */
      }
      setDraft(initial());
      setDraftStatus('已保存');
      onDirty?.(false);
      notesChanged();
      onSaved();
    } catch (cause) {
      if (identity === studyIdentity()) {
        setError(cause instanceof Error ? cause.message : '保存失败，请重试。');
        if (cause instanceof StudyNoteRequestError && cause.status === 409) setConflict(true);
      }
    } finally {
      if (identity === studyIdentity()) setBusy(false);
    }
  }
  return (
    <form
      className={styles.editor}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (
          event.key === 'Enter' &&
          (event.ctrlKey || event.metaKey) &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          void save();
        }
        event.stopPropagation();
      }}
    >
      <p className={styles.hint}>我的札记，仅自己可见</p>
      {quote ? (
        <blockquote className={styles.quote}>
          {quote}
          {!note && (
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setDraft((d) => ({ ...d, verseIndex: null }))}
            >
              取消引用
            </button>
          )}
        </blockquote>
      ) : (
        <p className={styles.hint}>整诗随笔</p>
      )}
      <label htmlFor={fieldId}>札记正文</label>
      <textarea
        id={fieldId}
        rows={5}
        maxLength={5000}
        value={draft.content}
        disabled={busy || !ready}
        onChange={(event) => {
          setDraft((d) => ({ ...d, content: event.target.value }));
          if (!conflict) setError('');
        }}
        placeholder="记下此刻的理解、意象或疑问……"
        aria-describedby={error ? `${fieldId}-error` : undefined}
      />
      <div className={styles.tags} aria-label="札记标签，可选一项">
        {Object.entries(STUDY_NOTE_TAGS).map(([value, label]) => (
          <button
            type="button"
            key={value}
            aria-pressed={draft.tag === value}
            disabled={busy}
            onClick={() =>
              setDraft((d) => ({ ...d, tag: d.tag === value ? null : (value as StudyNoteTag) }))
            }
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p id={`${fieldId}-error`} className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.editorFooter}>
        <span className={styles.hint} aria-live="polite">
          {draftStatus || '点击保存收入书斋'} · {draft.content.length}/5000
        </span>
        <div className={styles.actions}>
          {onCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (dirty && !window.confirm('放弃当前编辑？')) return;
                dirtyRef.current = false;
                try {
                  sessionStorage.removeItem(key);
                } catch {
                  /* unavailable */
                }
                onDirty?.(false);
                onCancel();
              }}
            >
              取消
            </button>
          )}
          <button type="submit" className={styles.primary} disabled={busy || !ready || conflict}>
            {busy ? '保存中…' : '保存札记'}
          </button>
        </div>
      </div>
      {conflict && (
        <div>
          <p className={styles.hint}>当前文字已保留，可复制后核对最新札记。</p>
          {!note && (
            <button
              type="button"
              onClick={() => {
                if (!window.confirm('请先确认原札记是否已保存。仍要将当前文字另存为一条新札记吗？'))
                  return;
                setDraft((d) => ({ ...d, id: safeRandomUUID() }));
                setConflict(false);
                setError('');
              }}
            >
              另存为新札记
            </button>
          )}
        </div>
      )}
    </form>
  );
}
