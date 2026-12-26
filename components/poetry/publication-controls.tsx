'use client';
import Link from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Globe, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { createPortal } from 'react-dom';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { publicationRequest } from '@/lib/poetry/publication-client';
import type { OwnedPublication, PublicationDraft } from '@/lib/poetry/publication-types';
import styles from './publication-styles.module.css';

const Context = createContext<{
  active: boolean;
  items: OwnedPublication[];
  loaded: boolean;
  error: string;
  refresh: () => Promise<void>;
}>({ active: false, items: [], loaded: false, error: '', refresh: async () => {} });
export function PublicationControlsProvider({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  const [items, setItems] = useState<OwnedPublication[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const identity = useRef(
    `${useShijingAuth.getState().authVersion}:${useShijingAuth.getState().ownerId}`,
  );
  const current = () =>
    mounted.current &&
    identity.current ===
      `${useShijingAuth.getState().authVersion}:${useShijingAuth.getState().ownerId}`;
  const refresh = useCallback(async () => {
    if (!active) return;
    try {
      const data = await publicationRequest<{ items: OwnedPublication[] }>(
        '/api/poetry/publications',
      );
      if (current()) {
        setItems(data.items);
        setLoaded(true);
        setError('');
      }
    } catch (error) {
      if (current()) {
        setLoaded(true);
        setError(error instanceof Error ? error.message : '发布状态暂不可用。');
      }
    }
  }, [active]);
  useEffect(() => {
    mounted.current = true;
    if (active) void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      mounted.current = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [active, refresh]);
  return (
    <Context.Provider value={{ active, items, loaded, error, refresh }}>
      {children}
    </Context.Provider>
  );
}

function sourceImage(ref: string) {
  return /^https?:\/\//i.test(ref) || /^\/poetry\//.test(ref)
    ? ref
    : `/api/persistence/assets/${encodeURIComponent(ref)}/content`;
}
export function PublicationControls({ stageId }: { stageId: string }) {
  const { active, items, loaded, error: statusError, refresh } = useContext(Context);
  const status = items.find((item) => item.stageId === stageId);
  const [dialog, setDialog] = useState<'publish' | 'withdraw' | null>(null);
  const [draft, setDraft] = useState<PublicationDraft | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverRef, setCoverRef] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const identity = useRef(
    `${useShijingAuth.getState().authVersion}:${useShijingAuth.getState().ownerId}`,
  );
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = () =>
    mounted.current &&
    identity.current ===
      `${useShijingAuth.getState().authVersion}:${useShijingAuth.getState().ownerId}`;
  useEffect(() => {
    const element = dialogRef.current;
    if (dialog && element && !element.open) element.showModal();
    return () => element?.close();
  }, [dialog]);
  async function open() {
    if (loading || busy) return;
    setDialog('publish');
    setLoading(true);
    setDraft(null);
    setError('');
    try {
      const data = await publicationRequest<PublicationDraft>(
        `/api/poetry/publications/${encodeURIComponent(stageId)}`,
      );
      if (!current()) return;
      setDraft(data);
      setTitle(data.publication?.title ?? data.name);
      setDescription(data.publication?.description ?? data.description.slice(0, 300));
      setCoverRef(data.publication?.coverSource ?? data.images[0]?.ref ?? '');
    } catch (error) {
      if (current()) setError(error instanceof Error ? error.message : '作品状态暂不可用。');
    } finally {
      if (current()) setLoading(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!dialog || busy || !current()) return;
    setBusy(true);
    setError('');
    try {
      await publicationRequest(`/api/poetry/publications/${encodeURIComponent(stageId)}`, {
        method: dialog === 'publish' ? 'POST' : 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          dialog === 'publish' ? { title, description, coverRef: coverRef || null } : {},
        ),
      });
      if (!current()) return;
      setDialog(null);
      toast.success(
        dialog === 'withdraw'
          ? '作品已从广场撤回'
          : status?.status === 'published'
            ? '公开版本已更新'
            : '作品已发布到广场',
      );
      await refresh();
    } catch (error) {
      if (current()) setError(error instanceof Error ? error.message : '操作失败，请重试。');
    } finally {
      if (current()) setBusy(false);
    }
  }
  if (!active) return null;
  return (
    <>
      <div className={styles.controls}>
        <span data-state={status?.status}>
          {!loaded
            ? '正在同步…'
            : statusError
              ? '状态暂不可用'
              : status?.status === 'published'
                ? '已公开'
                : status?.status === 'removed'
                  ? '已下架'
                  : '私藏'}
        </span>
        {statusError ? (
          <button type="button" onClick={() => void refresh()}>
            重试
          </button>
        ) : status?.status === 'removed' ? (
          <span>请联系管理员</span>
        ) : (
          <>
            <button type="button" disabled={!loaded || loading} onClick={() => void open()}>
              {status?.status === 'published' ? <RefreshCw size={13} /> : <Globe size={13} />}{' '}
              {status?.status === 'published' ? '更新公开版本' : '发布到广场'}
            </button>
            {status?.status === 'published' && (
              <>
                <Link href={`/plaza/${encodeURIComponent(status.id)}`}>查看公开版</Link>
                <button
                  type="button"
                  onClick={() => {
                    setDialog('withdraw');
                    setError('');
                  }}
                >
                  撤回
                </button>
              </>
            )}
          </>
        )}
      </div>
      {dialog &&
        typeof document !== 'undefined' &&
        createPortal(
          <dialog
            ref={dialogRef}
            className={styles.dialog}
            aria-labelledby={heading}
            onCancel={(event) => {
              event.preventDefault();
              if (!busy) setDialog(null);
            }}
          >
            <form onSubmit={submit}>
              <div className={styles.dialogHeader}>
                <h2 id={heading}>
                  {dialog === 'withdraw'
                    ? '撤回公开作品'
                    : status?.status === 'published'
                      ? '更新公开版本'
                      : '发布到作品广场'}
                </h2>
                <button
                  type="button"
                  aria-label="关闭发布窗口"
                  disabled={busy}
                  onClick={() => setDialog(null)}
                >
                  <X size={20} />
                </button>
              </div>
              {dialog === 'withdraw' ? (
                <p>撤回后，广场和公开作品页将停止展示。原作品继续保留在你的书斋。</p>
              ) : loading ? (
                <p>正在读取作品与封面…</p>
              ) : draft ? (
                <>
                  <p className={styles.muted}>
                    {status?.status === 'published'
                      ? '本次保存会将当前原稿同步到公开版本。'
                      : '发布后，所有访客都能在作品广场观看。'}
                  </p>
                  {!draft.generationComplete && (
                    <p className={styles.error}>作品仍在生成中，请完成后再发布。</p>
                  )}
                  {draft.publication?.status === 'removed' && (
                    <p className={styles.error}>该作品已由管理员下架，请联系管理员。</p>
                  )}
                  <label className={styles.field}>
                    作品标题
                    <input
                      value={title}
                      required
                      maxLength={80}
                      onChange={(event) => setTitle(event.target.value)}
                    />
                  </label>
                  <label className={styles.field}>
                    作品简介
                    <textarea
                      rows={3}
                      value={description}
                      maxLength={300}
                      onChange={(event) => setDescription(event.target.value)}
                    />
                    <small>{description.length} / 300 字</small>
                  </label>
                  <label className={styles.field}>
                    封面
                    <select value={coverRef} onChange={(event) => setCoverRef(event.target.value)}>
                      <option value="">使用题名封面</option>
                      {draft.images.map((image) => (
                        <option value={image.ref} key={image.ref}>
                          {image.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {coverRef && (
                    <img
                      className={styles.coverPreview}
                      src={sourceImage(coverRef)}
                      alt="作品封面预览"
                    />
                  )}
                </>
              ) : null}
              {error && (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              )}
              <div className={styles.dialogActions}>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={busy}
                  onClick={() => setDialog(null)}
                >
                  取消
                </button>
                <button
                  className={styles.primary}
                  disabled={
                    busy ||
                    loading ||
                    (dialog === 'publish' &&
                      (!draft?.generationComplete || draft.publication?.status === 'removed'))
                  }
                >
                  {busy
                    ? '正在保存…'
                    : dialog === 'withdraw'
                      ? '确认撤回'
                      : status?.status === 'published'
                        ? '更新公开版本'
                        : '确认公开发布'}
                </button>
              </div>
            </form>
          </dialog>,
          document.body,
        )}
    </>
  );
}
