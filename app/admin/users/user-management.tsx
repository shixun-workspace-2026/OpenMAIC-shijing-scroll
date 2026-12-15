'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  KeyRound,
  LoaderCircle,
  LogOut,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { AdminNavigation } from '@/app/admin/admin-navigation';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type {
  AccountUser,
  AdminUserDetail,
  AdminUserList,
  AdminWorkPreview,
} from '@/lib/shijing-account-types';
import styles from './user-management.module.css';

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/admin/users${path}`, { cache: 'no-store', ...init });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new RequestError(
      typeof data?.error === 'string' ? data.error : '加载失败，请稍后重试。',
      response.status,
    );
  return data as T;
}
const date = (value: string | number | null) =>
  value == null ? '暂无记录' : new Date(value).toLocaleString('zh-CN', { hour12: false });
const runNames: Record<string, string> = {
  preparing: '准备中',
  outlining: '拟定大纲',
  awaiting_outline_confirmation: '待确认大纲',
  generating: '生成中',
  paused: '已暂停',
  completed: '已完成',
  ended: '已结束',
};
type Action = { kind: 'edit' | 'reset-password' | 'revoke-sessions' | 'toggle'; user: AccountUser };

function Pager({
  page,
  total,
  size,
  onChange,
}: {
  page: number;
  total: number;
  size: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className={styles.pager}>
      <span>
        共 {total} 条 · 第 {page} / {pages} 页
      </span>
      <button
        type="button"
        aria-label="上一页"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft size={16} />
        上一页
      </button>
      <button
        type="button"
        aria-label="下一页"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        下一页
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

function Modal({
  title,
  children,
  onClose,
  busy = false,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`${styles.dialog} ${wide ? styles.wide : ''}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className={styles.dialogHeader}>
        <h2>{title}</h2>
        <button type="button" aria-label="关闭弹窗" disabled={busy} onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

function PreviewMedia({
  kind,
  reference,
  baseUrl,
  compact = false,
}: {
  kind: 'image' | 'video' | 'audio';
  reference: string;
  baseUrl: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const direct = /^(https?:\/\/|\/(?:poetry|classroom-media)\/)/.test(reference);
  const url = direct ? reference : `${baseUrl}/media?ref=${encodeURIComponent(reference)}`;
  if (failed) return <p className={styles.mediaFallback}>媒体暂未就绪</p>;
  if (kind === 'video')
    return (
      <video
        src={url}
        controls
        preload="metadata"
        className={compact ? styles.visualMedia : styles.media}
        onError={() => setFailed(true)}
      />
    );
  if (kind === 'audio')
    return (
      <audio
        src={url}
        controls
        preload="none"
        className={compact ? styles.speechAudio : styles.media}
        onError={() => setFailed(true)}
      />
    );
  return (
    <img
      src={url}
      alt="用户创作画面"
      loading="lazy"
      className={compact ? styles.visualMedia : styles.media}
      onError={() => setFailed(true)}
    />
  );
}

export function UserManagement() {
  const { ownerId, authVersion } = useShijingAuth();
  return <UserManagementContent key={`${authVersion}:${ownerId}`} />;
}

function UserManagementContent() {
  const { loaded, user, ownerId, authVersion, refresh } = useShijingAuth();
  const gateOpen = useAccessCodeGateOpen();
  const scope = `${authVersion}:${ownerId}`;
  const allowed = loaded && user?.role === 'admin';
  const current = () =>
    `${useShijingAuth.getState().authVersion}:${useShijingAuth.getState().ownerId}` === scope;
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState({ q: '', status: '', page: 1 });
  const [revision, setRevision] = useState(0);
  const [listState, setListState] = useState<{
    scope: string;
    queryKey: string;
    data: AdminUserList;
  } | null>(null);
  const [selection, setSelection] = useState<{
    scope: string;
    id: string;
    worksPage: number;
    runsPage: number;
  } | null>(null);
  const [detailState, setDetailState] = useState<{ key: string; data: AdminUserDetail } | null>(
    null,
  );
  const [actionState, setActionState] = useState<{ scope: string; action: Action } | null>(null);
  const [preview, setPreview] = useState<{ scope: string; data: AdminWorkPreview } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewRequest = useRef(0);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [loadError, setLoadError] = useState<{
    scope: string;
    message: string;
    denied?: boolean;
  } | null>(null);
  const queryKey = JSON.stringify(filters);
  const denied = loadError?.scope === scope && loadError.denied;
  const list =
    listState?.scope === scope && listState.queryKey === queryKey && allowed && !denied
      ? listState.data
      : null;
  const selected = selection?.scope === scope && allowed && !denied ? selection : null;
  const detailKey = selected
    ? `${scope}:${selected.id}:${selected.worksPage}:${selected.runsPage}`
    : '';
  const detail = detailState?.key === detailKey && allowed && !denied ? detailState.data : null;
  const action = actionState?.scope === scope && allowed && !denied ? actionState.action : null;
  const error = loadError?.scope === scope ? loadError.message : '';

  const handleError = (error: unknown) => {
    if (!current()) return;
    const accessDenied =
      error instanceof RequestError && (error.status === 401 || error.status === 403);
    setLoadError({
      scope,
      message: error instanceof Error ? error.message : '操作失败，请重试。',
      denied: accessDenied,
    });
    if (accessDenied) {
      setListState(null);
      setDetailState(null);
      setPreview(null);
      void refresh();
    }
  };

  useEffect(() => {
    if (!loaded && gateOpen) void refresh();
  }, [loaded, gateOpen, refresh]);
  useEffect(() => {
    if (!gateOpen) return;
    const update = () => {
      void refresh();
    };
    window.addEventListener('focus', update);
    const interval = window.setInterval(update, 30000);
    return () => {
      window.removeEventListener('focus', update);
      clearInterval(interval);
    };
  }, [gateOpen, refresh]);

  useEffect(() => {
    if (!allowed || !gateOpen) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      q: filters.q,
      status: filters.status,
      page: String(filters.page),
    });
    api<AdminUserList>(`?${params}`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted && current()) {
          setListState({ scope, queryKey, data });
          setLoadError(null);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) handleError(error);
      });
    return () => controller.abort();
    // Each response is bound to the immutable request identity and query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, gateOpen, scope, queryKey, revision]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    api<AdminUserDetail>(
      `/${encodeURIComponent(selected.id)}?worksPage=${selected.worksPage}&runsPage=${selected.runsPage}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted && current()) setDetailState({ key: detailKey, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) handleError(error);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailKey, revision]);

  const openAction = (next: Action) => {
    setActionState({ scope, action: next });
    setName(next.user.displayName);
    setPassword('');
    setConfirmPassword('');
    setActionError('');
  };
  const openPreview = async (userId: string, stageId: string) => {
    const request = ++previewRequest.current;
    setPreview(null);
    setPreviewLoading(true);
    try {
      const data = await api<AdminWorkPreview>(
        `/${encodeURIComponent(userId)}/works/${encodeURIComponent(stageId)}`,
      );
      if (current() && request === previewRequest.current) setPreview({ scope, data });
    } catch (error) {
      handleError(error);
    } finally {
      if (current() && request === previewRequest.current) setPreviewLoading(false);
    }
  };
  const submitAction = async (event: FormEvent) => {
    event.preventDefault();
    if (!action || busy) return;
    if (action.kind === 'reset-password' && password !== confirmPassword) {
      setActionError('两次输入的密码不一致。');
      return;
    }
    setBusy(true);
    setActionError('');
    const path = `/${encodeURIComponent(action.user.id)}`;
    const suffix = action.kind === 'edit' || action.kind === 'toggle' ? '' : `/${action.kind}`;
    const body =
      action.kind === 'edit'
        ? { displayName: name }
        : action.kind === 'toggle'
          ? { status: action.user.status === 'active' ? 'disabled' : 'active' }
          : action.kind === 'reset-password'
            ? { password }
            : {};
    try {
      await api(path + suffix, {
        method: suffix ? 'POST' : 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (current()) {
        setActionState(null);
        setPassword('');
        setConfirmPassword('');
        setRevision((value) => value + 1);
        toast.success('操作已保存');
        if (action.user.id === user?.id) await refresh();
      }
    } catch (error) {
      if (current()) {
        setActionError(error instanceof Error ? error.message : '操作失败。');
        if (error instanceof RequestError && [401, 403].includes(error.status)) handleError(error);
      }
    } finally {
      if (current()) setBusy(false);
    }
  };

  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <span>诗</span>诗境
        </Link>
        <nav>
          <Link href="/admin/publications">公开作品管理</Link>
          <Link href="/mine">我的书斋</Link>
          <ShijingAuthMenu />
        </nav>
      </header>
      {allowed && <AdminNavigation />}
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>诗境 · 管理书案</p>
          <h1>
            <ShieldCheck size={29} />
            用户管理
          </h1>
          <p className={styles.muted}>管理学子账号，查阅每一份诗境创作。</p>
        </div>
        {allowed && (
          <button
            className={styles.secondary}
            onClick={() => {
              setLoadError(null);
              setRevision((value) => value + 1);
            }}
          >
            <RefreshCw size={16} />
            刷新
          </button>
        )}
      </div>

      {!loaded ? (
        <p className={styles.empty}>
          <LoaderCircle className={styles.spin} />
          正在确认登录状态…
        </p>
      ) : !allowed || denied ? (
        <section className={styles.empty}>
          <ShieldCheck size={36} />
          <h2>{user ? '需要管理员权限' : '请先登录管理员账号'}</h2>
          <p className={styles.muted}>{error || '登录管理员账号后，即可管理用户与查看创作。'}</p>
          <ShijingAuthMenu triggerLabel="登录 / 切换账号" />
          <Link href="/">返回首页</Link>
        </section>
      ) : (
        <>
          {error && (
            <div className={styles.error} role="alert">
              {error}
              <button onClick={() => setRevision((value) => value + 1)}>重试</button>
            </div>
          )}
          <section className={styles.stats} aria-label="用户概况">
            {[
              ['全部学子', list?.stats.total],
              ['正常启用', list?.stats.active],
              ['已停用', list?.stats.disabled],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value ?? '—'}</strong>
              </div>
            ))}
          </section>

          {selected ? (
            <section className={styles.panel}>
              <button
                className={styles.back}
                onClick={() => {
                  setSelection(null);
                  setDetailState(null);
                  setPreview(null);
                  setPreviewLoading(false);
                  previewRequest.current++;
                }}
              >
                <ArrowLeft size={16} />
                返回用户列表
              </button>
              {!detail ? (
                <p className={styles.empty}>正在加载用户资料与创作…</p>
              ) : (
                <>
                  <div className={styles.profile}>
                    <div className={styles.profileMark}>
                      <Users size={30} />
                    </div>
                    <div>
                      <h2>
                        {detail.user.displayName}
                        <span className={styles.badge} data-status={detail.user.status}>
                          {detail.user.status === 'active' ? '启用' : '停用'}
                        </span>
                      </h2>
                      <p>
                        @{detail.user.username} · {detail.user.role === 'admin' ? '管理员' : '学子'}
                      </p>
                      <p className={styles.muted}>
                        注册于 {date(detail.user.createdAt)} · 最近登录{' '}
                        {date(detail.user.lastLoginAt)}
                      </p>
                    </div>
                    <button
                      className={styles.secondary}
                      onClick={() => openAction({ kind: 'edit', user: detail.user })}
                    >
                      <Pencil size={15} />
                      修改昵称
                    </button>
                    <Link
                      href={`/admin/ai-logs?${new URLSearchParams({ ownerId: `user:${detail.user.id}`, ownerName: `${detail.user.displayName} (@${detail.user.username})` })}`}
                      className={styles.secondary}
                    >
                      查看 AI 对话日志
                    </Link>
                  </div>
                  <div className={styles.sectionTitle}>
                    <h2>
                      <BookOpen size={20} />
                      诗境创作 <small>{detail.works.total}</small>
                    </h2>
                    <Link
                      href={`/admin/publications?ownerId=${encodeURIComponent(`user:${detail.user.id}`)}`}
                      className={styles.secondary}
                    >
                      管理该用户公开作品
                    </Link>
                  </div>
                  {detail.works.items.length ? (
                    <div className={styles.works}>
                      {detail.works.items.map((work) => (
                        <article key={work.id} className={styles.work}>
                          <div className={styles.workCover}>
                            <span>诗境 · {work.generationComplete ? '成卷' : '创作中'}</span>
                            <h3>{work.name}</h3>
                            <span className={styles.workSeal}>诗</span>
                          </div>
                          <div className={styles.workBody}>
                            <p>
                              {work.sceneCount} 幕课件 · {work.isPublic ? '已公开' : '私藏'}
                            </p>
                            <p className={styles.muted}>
                              创建 {date(work.createdAt)}
                              <br />
                              更新 {date(work.updatedAt)}
                            </p>
                            <button
                              className={styles.secondary}
                              disabled={previewLoading}
                              onClick={() => void openPreview(detail.user.id, work.id)}
                            >
                              <Eye size={15} />
                              查看作品
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className={styles.empty}>该用户暂未创建作品。</p>
                  )}
                  <Pager
                    page={detail.works.page}
                    total={detail.works.total}
                    size={detail.works.pageSize}
                    onChange={(page) => setSelection({ ...selected, worksPage: page })}
                  />
                  <div className={styles.sectionTitle}>
                    <h2>
                      生成记录 <small>{detail.runs.total}</small>
                    </h2>
                  </div>
                  {detail.runs.items.length ? (
                    <div className={styles.tableWrap}>
                      <table>
                        <thead>
                          <tr>
                            <th>创作内容</th>
                            <th>状态</th>
                            <th>课件进度</th>
                            <th>创建时间</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.runs.items.map((run) => (
                            <tr key={run.id}>
                              <td>
                                <strong>{run.title}</strong>
                                <small>{run.id}</small>
                              </td>
                              <td>{runNames[run.state] || run.state}</td>
                              <td>
                                {run.scenesCompleted} / {run.scenesTotal}
                              </td>
                              <td>{date(run.createdAt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className={styles.empty}>暂无生成记录。</p>
                  )}
                  <Pager
                    page={detail.runs.page}
                    total={detail.runs.total}
                    size={detail.runs.pageSize}
                    onChange={(page) => setSelection({ ...selected, runsPage: page })}
                  />
                </>
              )}
            </section>
          ) : (
            <section className={styles.panel}>
              <form
                className={styles.filters}
                onSubmit={(event) => {
                  event.preventDefault();
                  setFilters({ ...filters, q: query.trim(), page: 1 });
                }}
              >
                <label className={styles.search}>
                  <Search size={17} />
                  <input
                    aria-label="搜索用户名或昵称"
                    placeholder="搜索用户名或昵称"
                    value={query}
                    maxLength={100}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                <select
                  aria-label="按账号状态筛选"
                  value={filters.status}
                  onChange={(event) =>
                    setFilters({ ...filters, status: event.target.value, page: 1 })
                  }
                >
                  <option value="">全部状态</option>
                  <option value="active">启用</option>
                  <option value="disabled">停用</option>
                </select>
                <button type="submit" className={styles.primary}>
                  搜索
                </button>
              </form>
              {!list ? (
                <p className={styles.empty}>正在加载用户…</p>
              ) : (
                <>
                  <div className={styles.tableWrap}>
                    <table>
                      <thead>
                        <tr>
                          <th>学子账号</th>
                          <th>角色 / 状态</th>
                          <th>创作</th>
                          <th>注册 / 最近登录</th>
                          <th>账号操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.users.map((account) => (
                          <tr key={account.id}>
                            <td>
                              <button
                                className={styles.userLink}
                                onClick={() =>
                                  setSelection({ scope, id: account.id, worksPage: 1, runsPage: 1 })
                                }
                              >
                                {account.displayName}
                              </button>
                              <small>@{account.username}</small>
                            </td>
                            <td>
                              <span>{account.role === 'admin' ? '管理员' : '学子'}</span>
                              <br />
                              <span className={styles.badge} data-status={account.status}>
                                {account.status === 'active' ? '启用' : '停用'}
                              </span>
                            </td>
                            <td>
                              <button
                                className={styles.userLink}
                                onClick={() =>
                                  setSelection({ scope, id: account.id, worksPage: 1, runsPage: 1 })
                                }
                              >
                                {account.courseCount} 份作品 <ChevronRight size={13} />
                              </button>
                            </td>
                            <td>
                              <small>{date(account.createdAt)}</small>
                              <small>{date(account.lastLoginAt)}</small>
                            </td>
                            <td>
                              <div className={styles.actions}>
                                <button
                                  title="修改昵称"
                                  onClick={() => openAction({ kind: 'edit', user: account })}
                                >
                                  <Pencil size={14} />
                                  编辑
                                </button>
                                {account.role !== 'admin' && (
                                  <>
                                    <button
                                      onClick={() =>
                                        openAction({ kind: 'reset-password', user: account })
                                      }
                                    >
                                      <KeyRound size={14} />
                                      重置密码
                                    </button>
                                    <button
                                      onClick={() =>
                                        openAction({ kind: 'revoke-sessions', user: account })
                                      }
                                    >
                                      <LogOut size={14} />
                                      下线
                                    </button>
                                    <button
                                      className={
                                        account.status === 'active' ? styles.dangerText : ''
                                      }
                                      onClick={() => openAction({ kind: 'toggle', user: account })}
                                    >
                                      {account.status === 'active' ? '停用' : '启用'}
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!list.users.length && <p className={styles.empty}>没有匹配的用户。</p>}
                  </div>
                  <Pager
                    page={list.page}
                    total={list.total}
                    size={list.pageSize}
                    onChange={(page) => setFilters({ ...filters, page })}
                  />
                </>
              )}
            </section>
          )}

          {action && (
            <Modal
              title={
                action.kind === 'edit'
                  ? '修改用户昵称'
                  : action.kind === 'reset-password'
                    ? '重置用户密码'
                    : action.kind === 'revoke-sessions'
                      ? '强制用户下线'
                      : `${action.user.status === 'active' ? '停用' : '启用'}账号`
              }
              busy={busy}
              onClose={() => setActionState(null)}
            >
              <form onSubmit={submitAction}>
                <p className={styles.muted}>
                  {action.user.displayName} · @{action.user.username}
                </p>
                {action.kind === 'edit' && (
                  <label className={styles.field}>
                    昵称
                    <input
                      autoFocus
                      value={name}
                      required
                      maxLength={32}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </label>
                )}
                {action.kind === 'reset-password' && (
                  <>
                    <p>保存后，该用户在所有设备上需要重新登录。</p>
                    <label className={styles.field}>
                      新密码
                      <input
                        autoFocus
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        maxLength={72}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                    </label>
                    <label className={styles.field}>
                      确认新密码
                      <input
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        maxLength={72}
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                      />
                    </label>
                  </>
                )}
                {action.kind === 'revoke-sessions' && (
                  <p>将结束该用户在所有设备上的登录。用户仍可使用原密码重新登录。</p>
                )}
                {action.kind === 'toggle' && (
                  <p>
                    {action.user.status === 'active'
                      ? '停用后，该用户会退出登录，并暂停使用此账号；已创建的作品将保留。'
                      : '启用后，该用户可以使用原账号和密码登录。'}
                  </p>
                )}
                {actionError && (
                  <p role="alert" className={styles.error}>
                    {actionError}
                  </p>
                )}
                <div className={styles.dialogActions}>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={() => setActionState(null)}
                  >
                    取消
                  </button>
                  <button className={styles.primary} disabled={busy}>
                    {busy ? '正在保存…' : '确认操作'}
                  </button>
                </div>
              </form>
            </Modal>
          )}
          {preview?.scope === scope && (
            <Modal
              title={preview.data.work.name}
              wide
              onClose={() => {
                setPreview(null);
                previewRequest.current++;
              }}
            >
              <div className={styles.previewHeaderBar}>
                <div className={styles.previewMeta}>
                  {preview.data.work.description && (
                    <span className={styles.previewAuthor}>{preview.data.work.description}</span>
                  )}
                  <span
                    className={
                      preview.data.work.generationComplete
                        ? styles.previewTagDone
                        : styles.previewTagDraft
                    }
                  >
                    {preview.data.work.generationComplete ? '已成卷' : '创作中'}
                  </span>
                  <span className={styles.previewTag}>
                    {preview.data.work.isPublic ? '已公开广场' : '仅个人可见'}
                  </span>
                  <span className={styles.previewTag}>
                    {preview.data.work.sceneCount} 幕课件
                  </span>
                </div>
                <a
                  href={`/classroom/${encodeURIComponent(preview.data.work.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.openClassroomBtn}
                >
                  打开完整课堂
                  <ExternalLink size={14} />
                </a>
              </div>

              {!preview.data.scenes.length && (
                <p className={styles.empty}>作品尚未生成课件内容。</p>
              )}

              {preview.data.scenes.map((scene, index) => {
                const mediaBaseUrl = `/api/admin/users/${encodeURIComponent(selected!.id)}/works/${encodeURIComponent(preview.data.work.id)}`;
                const visuals = scene.media.filter(
                  (item): item is { kind: 'image' | 'video'; ref: string } =>
                    item.kind === 'image' || item.kind === 'video',
                );
                const slideLines = scene.slideTexts ?? scene.texts;
                const speeches = scene.speeches ?? [];
                const standaloneAudios =
                  speeches.length === 0
                    ? scene.media.filter((item) => item.kind === 'audio')
                    : [];
                const speechAudioCount =
                  speeches.filter((item) => Boolean(item.audioRef)).length +
                  standaloneAudios.length;

                return (
                  <article className={styles.scene} key={scene.id}>
                    <div className={styles.sceneHeader}>
                      <h3>
                        <span>{String(index + 1).padStart(2, '0')}</span>
                        {scene.title}
                      </h3>
                      {visuals.length > 0 && (
                        <span className={styles.sceneBadge}>
                          {visuals.filter((v) => v.kind === 'video').length > 0
                            ? `${visuals.filter((v) => v.kind === 'video').length} 段分镜视频`
                            : `${visuals.length} 张分镜画面`}
                        </span>
                      )}
                    </div>

                    {visuals.length > 0 && (
                      <div
                        className={styles.visualGrid}
                        data-single={visuals.length === 1 ? 'true' : 'false'}
                      >
                        {visuals.map((media, mediaIdx) => (
                          <div className={styles.visualCard} key={`${media.ref}:${mediaIdx}`}>
                            <span className={styles.visualKind}>
                              {media.kind === 'video' ? '分镜视频' : '分镜图'}
                            </span>
                            <PreviewMedia
                              kind={media.kind}
                              reference={media.ref}
                              baseUrl={mediaBaseUrl}
                              compact
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {slideLines.length > 0 && (
                      <div className={styles.slideSummary}>
                        {slideLines.slice(0, 5).map((text, line) => (
                          <p key={line}>{text}</p>
                        ))}
                      </div>
                    )}

                    {(speeches.length > 0 || standaloneAudios.length > 0) && (
                      <details className={styles.speechDetails}>
                        <summary>
                          展开讲解词与原始音频（{speeches.length} 条讲解
                          {speechAudioCount > 0 ? ` · ${speechAudioCount} 段配音` : ''}）
                        </summary>
                        <div className={styles.speechList}>
                          {speeches.map((speech, sIdx) => (
                            <div className={styles.speechItem} key={sIdx}>
                              {speech.text && (
                                <p>
                                  <span className={styles.speechIndex}>
                                    {String(sIdx + 1).padStart(2, '0')}
                                  </span>
                                  {speech.text}
                                </p>
                              )}
                              {speech.audioRef && (
                                <PreviewMedia
                                  kind="audio"
                                  reference={speech.audioRef}
                                  baseUrl={mediaBaseUrl}
                                  compact
                                />
                              )}
                            </div>
                          ))}
                          {standaloneAudios.map((audio, aIdx) => (
                            <div className={styles.speechItem} key={`audio-${aIdx}`}>
                              <PreviewMedia
                                kind="audio"
                                reference={audio.ref}
                                baseUrl={mediaBaseUrl}
                                compact
                              />
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                    {!slideLines.length &&
                      !visuals.length &&
                      !speeches.length &&
                      !standaloneAudios.length && (
                        <p className={styles.muted}>此页暂无可展示的文字或媒体。</p>
                      )}
                  </article>
                );
              })}

              <div className={styles.dialogActions}>
                <a
                  href={`/classroom/${encodeURIComponent(preview.data.work.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.secondary}
                  style={{ textDecoration: 'none' }}
                >
                  打开完整课堂
                  <ExternalLink size={14} />
                </a>
                <button className={styles.primary} onClick={() => setPreview(null)}>
                  关闭阅览
                </button>
              </div>
            </Modal>
          )}
        </>
      )}
      <footer className={styles.footer}>诗境 · 一诗一境，珍藏每一份创作</footer>
    </main>
  );
}
