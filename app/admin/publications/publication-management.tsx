'use client';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { AdminNavigation } from '@/app/admin/admin-navigation';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { publicationDate, publicationRequest } from '@/lib/poetry/publication-client';
import type { OwnedPublication, PublicationPage } from '@/lib/poetry/publication-types';
import styles from '../users/user-management.module.css';

const labels = { published: '已公开', withdrawn: '已撤回', removed: '已下架' };
export function PublicationManagement() {
  const { authVersion, ownerId } = useShijingAuth();
  return (
    <Suspense fallback={<p>正在打开管理书案…</p>}>
      <Content key={`${authVersion}:${ownerId}`} />
    </Suspense>
  );
}
function Content() {
  const { loaded, user, refresh, authVersion, ownerId } = useShijingAuth();
  const gateOpen = useAccessCodeGateOpen();
  const params = useSearchParams();
  const ownerFilter = params.get('ownerId') ?? '';
  const scope = `${authVersion}:${ownerId}`;
  const current = () =>
    `${useShijingAuth.getState().authVersion}:${useShijingAuth.getState().ownerId}` === scope;
  const allowed = loaded && user?.role === 'admin';
  const [input, setInput] = useState('');
  const [filters, setFilters] = useState({ q: '', status: '', page: 1 });
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify({ ...filters, ownerFilter });
  const [result, setResult] = useState<{
    key: string;
    data: PublicationPage<OwnedPublication>;
  } | null>(null);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [action, setAction] = useState<OwnedPublication | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const data = allowed && !denied && result?.key === key ? result.data : null;
  useEffect(() => {
    if (gateOpen && !loaded) void refresh();
  }, [gateOpen, loaded, refresh]);
  useEffect(() => {
    const element = dialog.current;
    if (action) element?.showModal();
    return () => element?.close();
  }, [action]);
  useEffect(() => {
    if (!allowed || !gateOpen) return;
    const controller = new AbortController();
    const query = new URLSearchParams({
      q: filters.q,
      status: filters.status,
      page: String(filters.page),
      ownerId: ownerFilter,
    });
    fetch(`/api/admin/publications?${query}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (controller.signal.aborted || !current()) return;
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            setResult(null);
            setDenied(true);
            void refresh();
          }
          throw new Error(typeof payload.error === 'string' ? payload.error : '加载失败。');
        }
        setResult({ key, data: payload });
        setError('');
        setDenied(false);
      })
      .catch((error) => {
        if (!controller.signal.aborted && current())
          setError(error instanceof Error ? error.message : '加载失败。');
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision, allowed, gateOpen]);
  async function act() {
    if (!action || busy) return;
    setBusy(true);
    setActionError('');
    try {
      await publicationRequest(`/api/admin/publications/${encodeURIComponent(action.id)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: action.status === 'removed' ? 'restore' : 'remove' }),
      });
      if (current()) {
        setAction(null);
        setRevision(revision + 1);
        toast.success('作品公开状态已更新');
      }
    } catch (error) {
      if (current()) setActionError(error instanceof Error ? error.message : '操作失败。');
    } finally {
      if (current()) setBusy(false);
    }
  }
  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <span>诗</span>诗境
        </Link>
        <nav>
          <Link href="/admin/users">用户管理</Link>
          <Link href="/plaza">作品广场</Link>
          <ShijingAuthMenu />
        </nav>
      </header>
      {allowed && <AdminNavigation />}
      <section className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>诗境 · 管理书案</p>
          <h1>
            <ShieldCheck size={28} />
            公开作品管理
          </h1>
          <p className={styles.muted}>查阅发布记录，管理广场中的公开内容。</p>
        </div>
        <button className={styles.secondary} onClick={() => setRevision(revision + 1)}>
          刷新
        </button>
      </section>
      {!loaded ? (
        <p className={styles.empty}>正在确认登录状态…</p>
      ) : !allowed || denied ? (
        <section className={styles.empty}>
          <h2>需要管理员权限</h2>
          <ShijingAuthMenu triggerLabel="登录 / 切换账号" />
        </section>
      ) : (
        <section className={styles.panel}>
          {ownerFilter && (
            <p className={styles.muted}>
              当前筛选：指定用户的发布记录 · <Link href="/admin/publications">查看全部用户</Link>
            </p>
          )}
          <form
            className={styles.filters}
            onSubmit={(event) => {
              event.preventDefault();
              setFilters({ ...filters, q: input.trim(), page: 1 });
            }}
          >
            <label className={styles.search}>
              <input
                type="search"
                aria-label="搜索公开作品或作者"
                placeholder="搜索作品或作者"
                maxLength={100}
                value={input}
                onChange={(event) => setInput(event.target.value)}
              />
            </label>
            <select
              aria-label="发布状态筛选"
              value={filters.status}
              onChange={(event) => setFilters({ ...filters, status: event.target.value, page: 1 })}
            >
              <option value="">全部状态</option>
              <option value="published">已公开</option>
              <option value="withdrawn">已撤回</option>
              <option value="removed">已下架</option>
            </select>
            <button className={styles.primary}>搜索</button>
          </form>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          {!data ? (
            <p className={styles.empty}>正在加载作品…</p>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table>
                  <thead>
                    <tr>
                      <th>作品 / 作者</th>
                      <th>公开状态</th>
                      <th>课件 / 版本</th>
                      <th>发布时间</th>
                      <th>管理操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((work) => (
                      <tr key={work.id}>
                        <td>
                          <strong>{work.title}</strong>
                          <small>{work.authorName}</small>
                        </td>
                        <td>{labels[work.status]}</td>
                        <td>
                          {work.sceneCount} 幕 · 第 {work.revision} 版
                        </td>
                        <td>{publicationDate(work.publishedAt)}</td>
                        <td>
                          <div className={styles.actions}>
                            {work.status === 'published' && (
                              <Link href={`/plaza/${encodeURIComponent(work.id)}`} target="_blank">
                                查看公开版
                              </Link>
                            )}
                            <button
                              className={work.status === 'removed' ? '' : styles.dangerText}
                              onClick={() => {
                                setAction(work);
                                setActionError('');
                              }}
                            >
                              {work.status === 'removed' ? '解除下架' : '下架作品'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!data.items.length && <p className={styles.empty}>暂无匹配的发布记录。</p>}
              </div>
              <div className={styles.pager}>
                <span>
                  共 {data.total} 份 · 第 {data.page} 页
                </span>
                <button
                  disabled={filters.page <= 1}
                  onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
                >
                  上一页
                </button>
                <button
                  disabled={filters.page * data.pageSize >= data.total}
                  onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
                >
                  下一页
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {action && allowed && !denied && (
        <dialog
          ref={dialog}
          className={styles.dialog}
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) setAction(null);
          }}
        >
          <div className={styles.dialogHeader}>
            <h2>{action.status === 'removed' ? '解除下架' : '下架公开作品'}</h2>
            <button aria-label="关闭确认" disabled={busy} onClick={() => setAction(null)}>
              <X size={19} />
            </button>
          </div>
          <p>
            <strong>{action.title}</strong> · {action.authorName}
          </p>
          <p>
            {action.status === 'removed'
              ? '解除后，作品回到私藏状态。作者可自行决定是否再次发布。'
              : '下架后，作品立即停止公开展示，作者暂时无法重新发布；原稿仍保留在作者书斋。'}
          </p>
          {actionError && (
            <p role="alert" className={styles.error}>
              {actionError}
            </p>
          )}
          <div className={styles.dialogActions}>
            <button className={styles.secondary} disabled={busy} onClick={() => setAction(null)}>
              取消
            </button>
            <button className={styles.primary} disabled={busy} onClick={() => void act()}>
              {busy ? '正在处理…' : '确认操作'}
            </button>
          </div>
        </dialog>
      )}
      <footer className={styles.footer}>诗境 · 共赏诗意，珍藏创作</footer>
    </main>
  );
}
