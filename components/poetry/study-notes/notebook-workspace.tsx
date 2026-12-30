'use client';
import { useEffect, useRef, useState } from 'react';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { ShijingAuthMenu } from '../auth-menu';
import {
  emptyNotebook,
  validateNotebookDocument,
  notebookMarkdown,
} from '@/lib/poetry/notebook-document';
import {
  notebookDraftKey,
  notebookRequest,
  downloadNotebooks,
  downloadMarkdown,
} from '@/lib/poetry/notebook-client';
import { notesChanged, studyIdentity, StudyNoteRequestError } from '@/lib/poetry/study-note-client';
import type {
  Notebook,
  NotebookDocument,
  NotebookPage,
  NotebookSource,
} from '@/lib/poetry/notebook-types';
import { useNotesResource } from './use-study-notes';
import { NotebookEditor } from './notebook-editor';
import { safeRandomUUID } from '@/lib/utils/random-uuid';
import styles from './study-notes.module.css';

type ClassroomSource = Omit<NotebookSource, 'id'>;
type Draft = Notebook & { dirty: boolean };
let draftWriteClock = 0;
function readDrafts(key: string): Record<string, Draft> {
  try {
    const copies = [() => localStorage.getItem(key), () => sessionStorage.getItem(key)].flatMap(read => {
      try {
        const value = JSON.parse(read() ?? '{}');
        return [{ savedAt: value.version === 3 ? Number(value.savedAt) || 0 : 0,
          drafts: value.version === 3 ? value.drafts : value }];
      } catch { return []; }
    }).sort((a, b) => b.savedAt - a.savedAt);
    const latest = copies[0];
    draftWriteClock = Math.max(draftWriteClock, latest?.savedAt ?? 0);
    const raw = latest?.drafts ?? {};
    const out: Record<string, Draft> = {};
    for (const [id, v] of Object.entries(raw)) {
      const d = v as Draft;
      if (
        d.id === id &&
        /^[a-f0-9-]{36}$/i.test(id) &&
        typeof d.title === 'string' &&
        d.title.length <= 120 &&
        Number.isInteger(d.revision) &&
        d.revision >= 0 &&
        d.dirty === true
      ) {
        validateNotebookDocument(d.document);
        out[id] = d;
      }
    }
    return out;
  } catch {
    return {};
  }
}
function storeDrafts(key: string, drafts: Record<string, Draft>) {
  draftWriteClock = Math.max(Date.now(), draftWriteClock + 1);
  const value = JSON.stringify({ version: 3, savedAt: draftWriteClock, drafts });
  let stored = false;
  try { localStorage.setItem(key, value); stored = true; } catch { /* session fallback */ }
  try { sessionStorage.setItem(key, value); stored = true; } catch { /* durable local copy may exist */ }
  return stored;
}
export function NotebookWorkspace({
  pending,
  onInserted,
  classroomSource,
}: {
  pending?: NotebookSource | null;
  onInserted?: (id: string) => void;
  classroomSource?: ClassroomSource;
}) {
  const auth = useShijingAuth();
  const identity = `${auth.authVersion}:${auth.ownerId}`;
  return (
    <Workspace
      key={identity}
      owner={auth.ownerId ?? 'guest'}
      identity={identity}
      pending={pending}
      onInserted={onInserted}
      classroomSource={classroomSource}
    />
  );
}
function Workspace({
  owner,
  identity,
  pending,
  onInserted,
  classroomSource,
}: {
  owner: string;
  identity: string;
  pending?: NotebookSource | null;
  onInserted?: (id: string) => void;
  classroomSource?: ClassroomSource;
}) {
  const [q, setQ] = useState(''),
    [page, setPage] = useState(1),
    [book, setBook] = useState<Draft | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [epoch, setEpoch] = useState(0),
    [confirmDelete, setConfirmDelete] = useState(false),
    [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null),
    [conflict, setConflict] = useState(false),
    [confirmCloudReplace, setConfirmCloudReplace] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailures, setSaveFailures] = useState<Record<string, string>>({});
  const savingRef = useRef(false);
  const savedLocally = useRef(true);
  const bookRef = useRef(book);
  bookRef.current = book;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const uploadingRef = useRef(false);
  uploadingRef.current = uploading;
  const key = notebookDraftKey(owner),
    [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const draftRef = useRef(drafts);
  draftRef.current = drafts;
  const busyRef = useRef(false);
  const list = useNotesResource<NotebookPage>(
    `?q=${encodeURIComponent(q)}&page=${page}`,
    '/api/poetry/notebooks',
  );
  useEffect(() => {
    const refresh = () => {
      const next = readDrafts(key);
      draftRef.current = next;
      setDrafts(next);
    };
    refresh();
    window.addEventListener('shijing-notebook-drafts', refresh);
    return () => window.removeEventListener('shijing-notebook-drafts', refresh);
  }, [key]);
  const remember = (next: Draft | null, removeId?: string) => {
    const all = { ...readDrafts(key), ...draftRef.current };
    if (removeId) delete all[removeId];
    if (next?.dirty) all[next.id] = next;
    draftRef.current = all;
    setDrafts(all);
    savedLocally.current = storeDrafts(key, all);
    if (!savedLocally.current) {
      setError('本地草稿空间不足，请及时保存或导出当前笔记。');
    }
    if (savedLocally.current) window.dispatchEvent(new Event('shijing-notebook-drafts'));
  };
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if ((!savedLocally.current && Object.keys(draftRef.current).length) || uploadingRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const update = (patch: Partial<Draft>) => {
    const current = bookRef.current;
    if (!current) return;
    const next = { ...current, ...patch, dirty: true, updatedAt: new Date().toISOString() };
    bookRef.current = next;
    setBook(next);
    remember(next);
    setSaveFailures(previous => {
      if (previous[next.id] !== 'retry') return previous;
      const remaining = { ...previous }; delete remaining[next.id]; return remaining;
    });
    setNotice('已在本机保存，稍后自动同步到书斋');
  };
  const open = async (id: string, cloud = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setConfirmDelete(false);
    setPendingDeleteId(null);
    try {
      const local = draftRef.current[id];
      if (local && !cloud) {
        setBook(local);
        setConflict(saveFailures[id] === 'conflict');
        setConfirmCloudReplace(false);
        setEpoch((n) => n + 1);
        setNotice('已恢复本地草稿，将自动同步到书斋。');
        return;
      }
      const result = await notebookRequest<{ notebook: Notebook }>(`?id=${id}`);
      if (studyIdentity() !== identity) return;
      if (cloud) remember(null, id);
      setSaveFailures(previous => { const next = { ...previous }; delete next[id]; return next; });
      setBook({ ...result.notebook, dirty: false });
      setEpoch((n) => n + 1);
      setConflict(false);
      setConfirmCloudReplace(false);
      setNotice('已打开云端札记');
    } catch (e) {
      if (studyIdentity() === identity) setError(e instanceof Error ? e.message : '打开失败。');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const create = () => {
    if (busy) return;
    const id = safeRandomUUID(),
      now = new Date().toISOString();
    const document = emptyNotebook();
    const source =
      !pending && classroomSource ? { ...classroomSource, id: safeRandomUUID() } : null;
    if (source) document.content.unshift({ type: 'excerpt', attrs: { source } });
    const next: Draft = {
      id,
      title: '未题名札记',
      document,
      revision: 0,
      preview: '',
      poemCount: 0,
      createdAt: now,
      updatedAt: now,
      dirty: true,
      availableSourceIds: source ? [source.id] : [],
    };
    setBook(next);
    remember(next);
    setEpoch((n) => n + 1);
    setError('');
    setConfirmDelete(false);
    setPendingDeleteId(null);
    setConflict(false);
    setConfirmCloudReplace(false);
    setNotice('给札记起个名字，再写下第一段感悟。');
  };
  const save = async (automatic = false, id = bookRef.current?.id) => {
    const snapshot = id ? draftRef.current[id] : undefined;
    if (!snapshot?.dirty || !snapshot.title.trim() || savingRef.current || busyRef.current || uploadingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    if (bookRef.current?.id === id) setNotice(automatic ? '正在自动保存…' : '正在保存…');
    try {
      const result = await notebookRequest<{ notebook: Notebook }>('', {
        method: snapshot.revision ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: snapshot.id,
          title: snapshot.title,
          document: snapshot.document,
          ...(snapshot.revision ? { expectedRevision: snapshot.revision } : {}),
        }),
      });
      if (studyIdentity() !== identity) return;
      const stored = readDrafts(key)[snapshot.id];
      const current = draftRef.current[snapshot.id];
      const latest = !stored || (current && current.updatedAt >= stored.updatedAt) ? current : stored;
      // Typing remains enabled during saving. Keep newer edits and advance their
      // revision, so the next PATCH follows this snapshot rather than replacing it.
      const changed = latest && (latest.title !== snapshot.title || JSON.stringify(latest.document) !== JSON.stringify(snapshot.document));
      const next: Draft = changed
        ? { ...latest, revision: result.notebook.revision, availableSourceIds: result.notebook.availableSourceIds }
        : { ...result.notebook, dirty: false };
      if (!mounted.current) {
        const all = readDrafts(key);
        if (next.dirty) all[snapshot.id] = next;
        else delete all[snapshot.id];
        storeDrafts(key, all);
        window.dispatchEvent(new Event('shijing-notebook-drafts'));
        notesChanged();
        return;
      }
      if (next.dirty) remember(next);
      else remember(null, snapshot.id);
      if (bookRef.current?.id === snapshot.id) {
        bookRef.current = next;
        setBook(next);
        setConflict(false);
        setConfirmCloudReplace(false);
        setNotice(changed ? '已在本机保存，正在同步最新内容…' : automatic ? '已自动保存到我的书斋' : '已保存到我的书斋');
      }
      setSaveFailures(previous => { const next = { ...previous }; delete next[snapshot.id]; return next; });
      notesChanged();
    } catch (e) {
      if (mounted.current && studyIdentity() === identity) {
        setSaveFailures(previous => ({ ...previous, [snapshot.id]: e instanceof StudyNoteRequestError && e.status === 409 ? 'conflict' : 'retry' }));
        setError(e instanceof Error ? e.message : '保存失败，草稿仍保留。');
        setNotice('同步未成功，最新内容已保留在本机，可点击保存重试');
        if (e instanceof StudyNoteRequestError && e.status === 409) {
          if (bookRef.current?.id === snapshot.id) setConflict(true);
          setConfirmCloudReplace(false);
          setNotice('云端已有更新版本，可先导出当前草稿或载入云端版本核对。');
        }
      }
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  const saveLatest = useRef(save);
  saveLatest.current = save;
  useEffect(() => {
    if (!list.signedIn || busy || saving || uploading) return;
    const next = Object.values(drafts).find(draft => draft.dirty && draft.title.trim() && !saveFailures[draft.id]);
    if (!next) return;
    const timer = setTimeout(() => void saveLatest.current(true, next.id), 800);
    return () => clearTimeout(timer);
  }, [drafts, list.signedIn, busy, saving, uploading, saveFailures]);
  useEffect(() => {
    const retry = () => setSaveFailures(previous => Object.fromEntries(Object.entries(previous).filter(([, reason]) => reason === 'conflict')));
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);
  const deleteNotebook = async (target: { id: string; revision: number }, fromEditor: boolean) => {
    if (busyRef.current || savingRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await notebookRequest('', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: target.id, expectedRevision: target.revision }),
      });
      if (studyIdentity() !== identity) return;
      remember(null, target.id);
      setSaveFailures(previous => {
        if (!(target.id in previous)) return previous;
        const next = { ...previous };
        delete next[target.id];
        return next;
      });
      if (fromEditor) {
        setBook(null);
        setConfirmDelete(false);
      } else {
        setPendingDeleteId(null);
        if ((list.data?.notebooks.length ?? 0) <= 1 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
        }
      }
      notesChanged();
    } catch (e) {
      if (studyIdentity() === identity) {
        setError(e instanceof Error ? e.message : '删除失败。');
        if (e instanceof StudyNoteRequestError && e.status === 409) {
          setPendingDeleteId(null);
          list.reload();
        }
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const exportBook = async () => {
    if (!book) return;
    try {
      if (book.dirty || !book.revision)
        downloadMarkdown(
          new Blob(
            [`# ${book.title.replace(/[\r\n<>]/g, ' ')}\n\n${notebookMarkdown(book.document)}`],
            { type: 'text/markdown;charset=utf-8' },
          ),
          '诗境-札记草稿.md',
        );
      else await downloadNotebooks(book.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : '导出失败。');
    }
  };
  if (!list.signedIn)
    return (
      <div className={styles.scope}>
        <p className={styles.hint}>登录后，新建札记，可把多首诗、赏析与课堂讲解收入同一篇笔记。</p>
        {pending && <p className={styles.hint}>请先登录，再重新选择要收入的摘录。</p>}
        <ShijingAuthMenu triggerLabel="登录后保存札记" />
      </div>
    );
  return (
    <section className={styles.scope} aria-label="我的札记本">
      {pending && !book && (
        <div className={styles.pending} role="status">
          已选中摘录：{pending.text.slice(0, 70)}
          {pending.text.length > 70 ? '…' : ''}
          <br />
          请打开一本札记，或新建札记收入。
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {book ? (
        <>
          <div className={styles.actions}>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBook(null);
                setError('');
                setNotice('');
              }}
            >
              返回札记目录
            </button>
            <button type="button" disabled={busy} onClick={create}>
              新建札记
            </button>
          </div>
          <label className={styles.search}>
            札记名称
            <input
              aria-label="札记名称"
              value={book.title}
              maxLength={120}
              disabled={busy}
              onChange={(e) => update({ title: e.target.value })}
            />
          </label>
          <p className={styles.hint}>可收入多首诗的引文，并在引文之间书写、粘贴截图或插入图片。</p>
          <NotebookEditor
            key={`${book.id}:${epoch}`}
            document={book.document}
            notebookId={book.id}
            onUploadingChange={setUploading}
            availableSourceIds={book.availableSourceIds}
            pending={pending ?? null}
            onInserted={onInserted ?? (() => {})}
            onChange={(document: NotebookDocument) => update({ document })}
            disabled={busy}
          />
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              aria-busy={busy || saving || uploading}
              disabled={busy || saving || uploading || !book.title.trim() || !book.dirty}
              onClick={() => void save()}
            >
              {busy
                ? '处理中…'
                : saving
                  ? '正在保存…'
                  : uploading
                    ? '图片上传中…'
                    : book.dirty
                      ? '保存札记'
                      : '已保存'}
            </button>
            <button type="button" disabled={busy} onClick={() => void exportBook()}>
              导出文稿
            </button>
          </div>
          <p className={styles.hint} role="status" aria-live="polite">
            {notice || (book.dirty ? '未保存' : '已保存')}
          </p>
          {conflict && (
            <div className={styles.pending}>
              {!confirmCloudReplace ? (
                <button type="button" disabled={busy || saving} onClick={() => setConfirmCloudReplace(true)}>
                  载入云端版本
                </button>
              ) : (
                <>
                  <p>载入云端版本将覆盖当前未保存草稿，是否继续？</p>
                  <button type="button" disabled={busy || saving} onClick={() => void open(book.id, true)}>
                    确认替换当前草稿
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmCloudReplace(false)}
                  >
                    取消
                  </button>
                </>
              )}
            </div>
          )}
          {book.revision > 0 && (
            <div className={styles.actions}>
              <button type="button" disabled={busy || saving} onClick={() => setConfirmDelete(true)}>
                删除札记
              </button>
            </div>
          )}
          {confirmDelete && (
            <div className={styles.pending}>
              <p>确认删除《{book.title}》？</p>
              <button
                type="button"
                disabled={busy || saving}
                onClick={() => void deleteNotebook(book, true)}
              >
                确认删除
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)}>
                取消
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className={styles.groupHeader}>
            <h3>我的札记</h3>
            <button type="button" disabled={busy} className={styles.primary} onClick={create}>
              新建札记
            </button>
          </div>
          <label className={styles.search}>
            搜索札记
            <input
              type="search"
              value={q}
              maxLength={100}
              placeholder="札记名、诗题、作者或正文"
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
                setPendingDeleteId(null);
              }}
            />
          </label>
          {Object.values(drafts).length > 0 && (
            <div className={styles.draftShelf}>
              <p className={styles.hint}>本机草稿 · 联网后自动同步</p>
              {Object.values(drafts).map((d) => (
                <div key={d.id} className={styles.actions}>
                  <button type="button" disabled={busy} onClick={() => void open(d.id)}>
                    {d.title || '未题名札记'} · 恢复草稿
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('丢弃这份本地草稿？')) remember(null, d.id);
                    }}
                  >
                    丢弃草稿
                  </button>
                </div>
              ))}
            </div>
          )}
          {list.error ? (
            <p role="alert" className={styles.error}>
              {list.error}
              <button type="button" onClick={list.reload}>
                重试
              </button>
            </p>
          ) : list.loading ? (
            <p role="status">正在翻阅札记…</p>
          ) : list.data?.notebooks.length ? (
            list.data.notebooks.map((n) => (
              <article className={styles.notebookCard} key={n.id}>
                <button
                  type="button"
                  className={styles.notebookCardOpen}
                  disabled={busy}
                  onClick={() => void open(n.id)}
                >
                  <strong>{n.title}</strong>
                  <span>{n.preview.slice(0, 110) || '尚未落笔'}</span>
                  <small>
                    关联 {n.poemCount} 首诗 · {new Date(n.updatedAt).toLocaleDateString('zh-CN')}
                  </small>
                </button>
                <div className={styles.notebookCardActions}>
                  {pendingDeleteId === n.id ? (
                    <>
                      <button
                        type="button"
                        className={styles.notebookCardDeleteConfirm}
                        disabled={busy || saving}
                        onClick={() => void deleteNotebook(n, false)}
                      >
                        确认删除
                      </button>
                      <button
                        type="button"
                        className={styles.notebookCardDeleteCancel}
                        disabled={busy}
                        onClick={() => setPendingDeleteId(null)}
                      >
                        取消
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={styles.notebookCardDelete}
                      disabled={busy || saving}
                      aria-label={`删除札记《${n.title}》`}
                      title="删除札记"
                      onClick={() => {
                        setError('');
                        setPendingDeleteId(n.id);
                      }}
                    >
                      删除
                    </button>
                  )}
                </div>
              </article>
            ))
          ) : (
            <p className={styles.empty}>
              {q ? '没有找到匹配的札记。' : '新建一本札记，收集沿途读到的诗意。'}
            </p>
          )}
          {list.data && list.data.total > 12 && (
            <nav className={styles.pagination} aria-label="札记分页">
              <button
                disabled={page <= 1}
                onClick={() => {
                  setPage((p) => p - 1);
                  setPendingDeleteId(null);
                }}
              >
                上一页
              </button>
              {page} / {Math.ceil(list.data.total / 12)}
              <button
                disabled={page * 12 >= list.data.total}
                onClick={() => {
                  setPage((p) => p + 1);
                  setPendingDeleteId(null);
                }}
              >
                下一页
              </button>
            </nav>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setError('');
              try {
                await downloadNotebooks();
              } catch (e) {
                setError(e instanceof Error ? e.message : '导出失败。');
              }
            }}
          >
            导出全部札记
          </button>
        </>
      )}
    </section>
  );
}
