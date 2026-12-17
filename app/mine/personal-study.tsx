'use client';

import { ShijingState } from '@/components/poetry/shijing-state';
import { ShijingLink } from '@/components/poetry/shijing-link';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ReadingShelf } from './reading-shelf';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  FolderCheck,
  LoaderCircle,
  LogOut,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import {
  PublicationControls,
  PublicationControlsProvider,
} from '@/components/poetry/publication-controls';
import { subscribeRunsChanged } from '@/lib/generation-run-client/runs-changed';
import type { RunSnapshot } from '@/lib/generation-run-client/types';
import { SCHOLAR_USER_AVATAR } from '@/lib/poetry/yunjian';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { StageListItem } from '@/lib/utils/stage-storage';
import { STAGE_NAME_MAX_LENGTH } from '@/lib/server/agent-runtime/stage-limits';
import styles from './personal-study.module.css';
import { PersonalStudyNotes, StudyNoteCount } from '@/components/poetry/study-notes/personal-notes';
import noteStyles from '@/components/poetry/study-notes/study-notes.module.css';

interface StageMediaSummary {
  runId: string;
  failedCount: number;
  pendingCount: number;
  totalCount: number;
}

interface StudyData {
  stages: StageListItem[];
  runs: RunSnapshot[];
  stageRuns?: Record<string, StageMediaSummary>;
}
type EditDialog =
  | { kind: 'nickname' }
  | { kind: 'rename' | 'delete'; stage: StageListItem }
  | { kind: 'delete-run'; run: RunSnapshot; title: string };
const runLabels: Record<RunSnapshot['state'], string> = {
  preparing: '正在准备',
  outlining: '正在拟定大纲',
  awaiting_outline_confirmation: '待确认大纲',
  generating: '正在生成',
  paused: '已暂停，等待继续',
  completed: '已完成',
  ended: '已结束',
};
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});
function formatDate(value: number | string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '时间待同步' : dateFormat.format(date);
}

async function studyRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(typeof data?.error === 'string' ? data.error : '操作失败，请稍后重试。');
  return data as T;
}

const studyViews = [
  ['works', '我的作品'],
  ['shelf', '我的诗藏'],
  ['notes', '我的札记'],
] as const;
type StudyView = (typeof studyViews)[number][0];
export function PersonalStudy({ initialTab = 'works' }: { initialTab?: StudyView }) {
  const gateOpen = useAccessCodeGateOpen();
  const {
    loaded,
    mode,
    user,
    ownerId,
    authVersion,
    pendingClaim,
    refresh,
    logout,
    claimGuestWork,
  } = useShijingAuth();
  const ownerKey = `${authVersion}:${ownerId}`;
  const params = useSearchParams();
  const tabParam = params ? params.get('tab') : initialTab;
  const activeStudyTab: StudyView =
    tabParam === 'shelf' || tabParam === 'notes' ? tabParam : 'works';
  const changeTab = (tab: StudyView) => {
    if (tab === activeStudyTab) return;
    const next = new URL(location.href);
    next.searchParams.set('tab', tab);
    next.hash = 'study-tabs';
    window.history.pushState(null, '', next);
  };
  const [library, setLibrary] = useState<(StudyData & { ownerKey: string }) | null>(null);
  const [loadError, setLoadError] = useState<{ ownerKey: string; message: string } | null>(null);
  const [revision, setRevision] = useState(0);
  const [queryState, setQueryState] = useState({ ownerKey, value: '' });
  const [dialogState, setDialogState] = useState<{ ownerKey: string; value: EditDialog } | null>(
    null,
  );
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const currentIdentity = () =>
    `${useShijingAuth.getState().authVersion}:${useShijingAuth.getState().ownerId}` === ownerKey;

  // Even before effects run, an old owner's cards/dialogs are no longer rendered.
  const data = library?.ownerKey === ownerKey ? library : null;
  const error = loadError?.ownerKey === ownerKey ? loadError.message : '';
  const query = queryState.ownerKey === ownerKey ? queryState.value : '';
  const dialog = dialogState?.ownerKey === ownerKey ? dialogState.value : null;
  const signedIn = mode === 'user' && !!user;

  useEffect(() => {
    if (!loaded && gateOpen) void refresh();
  }, [loaded, gateOpen, refresh]);

  useEffect(() => {
    if (!gateOpen || !loaded) return;
    let active = true;
    let inflight = false;
    const controller = new AbortController();
    async function load() {
      if (inflight || !active) return;
      inflight = true;
      try {
        const result = await studyRequest<StudyData>('/api/poetry/mine', {
          signal: controller.signal,
        });
        if (active && currentIdentity()) {
          setLibrary({
            ...result,
            stages: [...result.stages].sort((a, b) => b.updatedAt - a.updatedAt),
            ownerKey,
          });
          setLoadError(null);
        }
      } catch (cause) {
        if (active && currentIdentity())
          setLoadError({
            ownerKey,
            message: cause instanceof Error ? cause.message : '书斋加载失败。',
          });
      } finally {
        inflight = false;
      }
    }
    void load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const interval = window.setInterval(onVisible, 10000);
    const unsubscribe = subscribeRunsChanged(onVisible);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      controller.abort();
      clearInterval(interval);
      unsubscribe();
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // The identity key is the immutable scope of each load cycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateOpen, loaded, ownerKey, revision]);

  useEffect(() => {
    setDialogState(null);
    setActionError('');
  }, [ownerKey]);

  useEffect(() => {
    const element = dialogRef.current;
    if (dialog && element && !element.open) element.showModal();
    if (!dialog && element?.open) element.close();
  }, [dialog]);

  const activeStageIds = new Set(
    data?.runs.flatMap((run) => (run.stageId ? [run.stageId] : [])) ?? [],
  );
  const works = data?.stages.filter((stage) => !activeStageIds.has(stage.id)) ?? [];
  const visibleWorks = works.filter((stage) =>
    `${stage.name} ${stage.description ?? ''}`
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );

  function openDialog(next: EditDialog) {
    setValue(
      next.kind === 'nickname'
        ? (user?.displayName ?? '')
        : next.kind === 'delete-run'
          ? ''
          : next.stage.name,
    );
    setActionError('');
    setDialogState({ ownerKey, value: next });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!dialog || busy || !currentIdentity()) return;
    setBusy(true);
    setActionError('');
    try {
      if (dialog.kind === 'nickname') {
        await studyRequest('/api/auth/me', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ displayName: value.trim() }),
        });
      } else if (dialog.kind === 'delete-run') {
        if (dialog.run.stageId) {
          await studyRequest(`/api/stages/${encodeURIComponent(dialog.run.stageId)}`, {
            method: 'DELETE',
          });
        } else {
          await studyRequest(`/api/generation-runs/${encodeURIComponent(dialog.run.id)}`, {
            method: 'DELETE',
          });
        }
      } else {
        await studyRequest(`/api/stages/${encodeURIComponent(dialog.stage.id)}`, {
          method: dialog.kind === 'delete' ? 'DELETE' : 'PATCH',
          ...(dialog.kind === 'rename'
            ? {
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ name: value.trim() }),
              }
            : {}),
        });
      }
      if (!currentIdentity()) return;
      if (dialog.kind === 'delete') {
        setLibrary((previous) =>
          previous?.ownerKey === ownerKey
            ? {
                ...previous,
                stages: previous.stages.filter((stage) => stage.id !== dialog.stage.id),
              }
            : previous,
        );
      } else if (dialog.kind === 'delete-run') {
        setLibrary((previous) =>
          previous?.ownerKey === ownerKey
            ? {
                ...previous,
                runs: previous.runs.filter((item) => item.id !== dialog.run.id),
                stages: dialog.run.stageId
                  ? previous.stages.filter((stage) => stage.id !== dialog.run.stageId)
                  : previous.stages,
              }
            : previous,
        );
      }
      setDialogState(null);
      toast.success(
        dialog.kind === 'delete'
          ? '作品已删除'
          : dialog.kind === 'delete-run'
            ? '已删除进行中的创作'
            : dialog.kind === 'nickname'
              ? '昵称已更新'
              : '作品已重命名',
      );
      setRevision((n) => n + 1);
      await refresh();
    } catch (cause) {
      if (currentIdentity())
        setActionError(cause instanceof Error ? cause.message : '保存失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  async function claim() {
    if (claiming) return;
    setClaiming(true);
    try {
      await claimGuestWork();
      toast.success('游客创作已并入我的账号');
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : '并入失败，请重试。');
    } finally {
      setClaiming(false);
    }
  }

  async function signOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      toast.success('已切换为游客模式');
    } catch {
      toast.error('退出失败，请重试。');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <PublicationControlsProvider key={ownerKey} active={signedIn && gateOpen}>
      <main className={`${styles.page} shijingTokens`} lang="zh-CN">
        <section className={styles.intro}>
          <div>
            <h1>
              我的书斋
              <span className={styles.titleSeal} aria-hidden="true">
                藏
              </span>
            </h1>
            <p className={styles.muted}>收藏诗作与札记，继续上次的创作。</p>
          </div>
          <nav className={styles.studyActions} aria-label="创作和浏览">
            <ShijingLink href="/poems" className={styles.primary}>
              <Plus size={17} />
              开启新创作
            </ShijingLink>
            <ShijingLink href="/plaza" className={styles.secondary}>
              浏览作品广场
            </ShijingLink>
          </nav>
        </section>

        <section className={styles.profile} aria-label="学子名片">
          <img className={styles.avatar} src={user?.avatar || SCHOLAR_USER_AVATAR} alt="学子头像" />
          <div className={styles.profileInfo}>
            <div className={styles.nameRow}>
              <h2>{signedIn ? user.displayName : '远游学子'}</h2>
              <span className={styles.badge}>{signedIn ? '学子' : '游客'}</span>
            </div>
            <p className={styles.muted}>
              {signedIn ? `@${user.username}` : '游客作品仅可在当前浏览器访问。'}
            </p>
            {signedIn ? (
              <button
                className={styles.textButton}
                onClick={() => openDialog({ kind: 'nickname' })}
              >
                <Pencil size={14} />
                修改昵称
              </button>
            ) : (
              <p className={styles.guestHint}>登录后可将作品并入账号。</p>
            )}
          </div>
          <div className={styles.profileActions}>
            {signedIn ? (
              <>
                <ShijingAuthMenu compact triggerLabel="切换账号" />
                <button
                  className={styles.textButton}
                  onClick={() => void signOut()}
                  disabled={loggingOut}
                >
                  <LogOut size={14} />
                  {loggingOut ? '正在退出…' : '退出登录'}
                </button>
              </>
            ) : (
              <ShijingAuthMenu triggerLabel="登录 / 注册以保存作品" />
            )}
          </div>
          <dl className={styles.stats} style={{ flexWrap: 'wrap' }}>
            <div>
              <dt>诗境作品</dt>
              <dd>{data ? works.length : '—'}</dd>
            </div>
            <div>
              <dt>进行中的创作</dt>
              <dd>{data ? data.runs.length : '—'}</dd>
            </div>
            <div>
              <dt>读书札记</dt>
              <dd>
                <StudyNoteCount key={ownerKey} />
              </dd>
            </div>
          </dl>
        </section>

        {signedIn && pendingClaim && pendingClaim.courseCount > 0 && (
          <aside className={styles.claim} aria-label="游客作品认领">
            <FolderCheck size={22} />
            <p>
              还有 <strong>{pendingClaim.courseCount}</strong> 节游客创作，等你收入书斋。
            </p>
            <button className={styles.secondary} disabled={claiming} onClick={() => void claim()}>
              {claiming ? '正在并入…' : '一键并入我的账号'}
            </button>
          </aside>
        )}

        <div
          className={noteStyles.studyTabs + ' ' + styles.studyNav}
          role="tablist"
          aria-label="书斋内容"
          id="study-tabs"
        >
          {studyViews.map(([tab, label], idx) => (
            <button
              key={tab}
              id={'study-' + tab}
              role="tab"
              type="button"
              aria-controls={'pane-' + tab}
              aria-selected={activeStudyTab === tab}
              tabIndex={activeStudyTab === tab ? 0 : -1}
              onClick={() => changeTab(tab)}
              onKeyDown={(e) => {
                const next =
                  e.key === 'ArrowRight'
                    ? (idx + 1) % studyViews.length
                    : e.key === 'ArrowLeft'
                      ? (idx + studyViews.length - 1) % studyViews.length
                      : e.key === 'Home'
                        ? 0
                        : e.key === 'End'
                          ? studyViews.length - 1
                          : -1;
                if (next < 0) return;
                e.preventDefault();
                const name = studyViews[next][0];
                changeTab(name);
                document.getElementById('study-' + name)?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          hidden={activeStudyTab !== 'shelf'}
          role="tabpanel"
          id="pane-shelf"
          aria-label="我的诗藏"
        >
          {gateOpen && activeStudyTab === 'shelf' && <ReadingShelf key={ownerKey} />}
        </div>
        <div
          hidden={activeStudyTab !== 'notes'}
          role="tabpanel"
          id="pane-notes"
          aria-label="我的札记"
        >
          {gateOpen && <PersonalStudyNotes key={ownerKey} />}
        </div>
        <div
          hidden={activeStudyTab !== 'works'}
          role="tabpanel"
          id="pane-works"
          aria-label="我的作品"
        >
          {error && (
            <ShijingState
              kind="error"
              title="暂时无法更新书斋"
              detail={error}
              action={
                <button
                  className={styles.secondary}
                  onClick={() => {
                    setLoadError(null);
                    setRevision((n) => n + 1);
                  }}
                >
                  重新加载
                </button>
              }
            />
          )}
          {!data && !error && <ShijingState kind="loading" title="正在加载作品…" />}
          {!!data?.runs.length && (
            <section className={styles.section} aria-labelledby="active-title">
              <div className={styles.sectionHeading}>
                <h2 id="active-title">
                  进行中的创作 <small>{data.runs.length}</small>
                </h2>
                <p className={styles.muted}>灵感未完，随时回来续写。</p>
              </div>
              <div className={styles.runs}>
                {data.runs.map((run) => {
                  const total = run.progress.scenesTotal;
                  const completed = Math.min(total, Math.max(0, run.progress.scenesCompleted));
                  const title =
                    run.input.customPoem?.title || run.outline?.courseTitle || '新的诗境创作';
                  return (
                    <article className={styles.run} key={run.id}>
                      <div className={styles.runTop}>
                        <span className={styles.runState} data-paused={run.state === 'paused'}>
                          {runLabels[run.state]}
                        </span>
                        <div className={styles.runControls}>
                          <button
                            type="button"
                            className={styles.runDeleteBtn}
                            title="删除这项创作"
                            aria-label={`删除进行中的创作 ${title}`}
                            onClick={() => openDialog({ kind: 'delete-run', run, title })}
                          >
                            <Trash2 size={15} />
                          </button>
                          <Link
                            className={styles.runContinueIcon}
                            href={`/generation-preview?run=${encodeURIComponent(run.id)}`}
                            title="继续查看"
                            aria-label={`继续查看 ${title}`}
                          >
                            <ArrowRight size={17} />
                          </Link>
                        </div>
                      </div>
                      <Link
                        className={styles.runBody}
                        href={`/generation-preview?run=${encodeURIComponent(run.id)}`}
                      >
                        <h3>{title}</h3>
                        {total > 0 ? (
                          <>
                            <progress
                              max={total}
                              value={completed}
                              aria-label={`${title}生成进度`}
                            />
                            <p className={styles.muted}>
                              课件 {completed} / {total} 页 · 继续查看
                            </p>
                          </>
                        ) : (
                          <p className={styles.muted}>
                            {run.state === 'awaiting_outline_confirmation'
                              ? '查看并确认大纲'
                              : run.state === 'paused'
                                ? '查看详情并继续创作'
                                : '正在铺陈诗意，点击查看进展'}
                          </p>
                        )}
                      </Link>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <section className={styles.section} aria-labelledby="works-title">
            <div className={styles.sectionHeading}>
              <div>
                <h2 id="works-title">
                  我的诗境作品 <small>{data ? works.length : '—'}</small>
                </h2>
                <p className={styles.muted}>每一次创作，都是与古诗的重逢。</p>
              </div>
              <label className={styles.search}>
                <Search size={17} />
                <input
                  type="search"
                  aria-label="搜索我的作品"
                  placeholder="搜索作品名称"
                  value={query}
                  onChange={(event) => setQueryState({ ownerKey, value: event.target.value })}
                />
              </label>
            </div>
            {data && visibleWorks.length > 0 && (
              <div className={styles.gallery}>
                {visibleWorks.map((stage, index) => {
                  const mediaInfo = data.stageRuns?.[stage.id];
                  const incompleteMedia =
                    mediaInfo && (mediaInfo.failedCount > 0 || mediaInfo.pendingCount > 0)
                      ? mediaInfo
                      : null;
                  return (
                    <article className={styles.work} key={stage.id}>
                      <Link
                        className={styles.cover}
                        href={`/classroom/${encodeURIComponent(stage.id)}`}
                        tabIndex={-1}
                        aria-hidden="true"
                        data-tone={index % 3}
                      >
                        <span className={styles.coverCaption}>
                          {incompleteMedia ? '诗境 · 待补素材' : '诗境 · 私藏'}
                        </span>
                        <span className={styles.coverTitle}>{stage.name}</span>
                        <span className={styles.coverSeal}>诗</span>
                      </Link>
                      <div className={styles.workInfo}>
                        <h3>
                          <Link href={`/classroom/${encodeURIComponent(stage.id)}`}>
                            {stage.name}
                          </Link>
                        </h3>
                        <p className={styles.muted}>
                          {stage.sceneCount} 页课件 · 更新于 {formatDate(stage.updatedAt)}
                        </p>
                        <p className={styles.created}>创作于 {formatDate(stage.createdAt)}</p>
                        {incompleteMedia && (
                          <Link
                            className={styles.mediaNotice}
                            href={`/generation-preview?run=${encodeURIComponent(incompleteMedia.runId)}`}
                          >
                            <span>
                              {incompleteMedia.failedCount > 0
                                ? `${incompleteMedia.failedCount} 项分镜素材未完成`
                                : `${incompleteMedia.pendingCount} 项分镜素材生成中`}
                            </span>
                            <span className={styles.mediaNoticeAction}>
                              补齐素材 <ArrowRight size={13} />
                            </span>
                          </Link>
                        )}
                        <div className={styles.workActions}>
                          <Link href={`/classroom/${encodeURIComponent(stage.id)}`}>
                            进入课堂
                            <ArrowRight size={15} />
                          </Link>
                          <button
                            title="重命名作品"
                            aria-label={`重命名 ${stage.name}`}
                            onClick={() => openDialog({ kind: 'rename', stage })}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            title="删除作品"
                            aria-label={`删除 ${stage.name}`}
                            onClick={() => openDialog({ kind: 'delete', stage })}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                        <PublicationControls stageId={stage.id} />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            {data && !visibleWorks.length && (
              <ShijingState
                kind="empty"
                title={query.trim() ? '没有找到相关作品' : '还没有完成的作品'}
                detail={
                  query.trim() ? '换个关键词，或查看全部作品。' : '挑一首喜欢的诗，开始创作。'
                }
                action={
                  query.trim() ? (
                    <button
                      className={styles.secondary}
                      onClick={() => setQueryState({ ownerKey, value: '' })}
                    >
                      查看全部作品
                    </button>
                  ) : (
                    <ShijingLink className={styles.primary} href="/poems">
                      选一首诗 <ArrowRight size={16} />
                    </ShijingLink>
                  )
                }
              />
            )}
          </section>
        </div>
        <footer className={styles.footer}>
          <ShijingLink
            className={styles.returnLink}
            href={
              activeStudyTab === 'works'
                ? '/plaza'
                : activeStudyTab === 'shelf'
                  ? '/poets?mode=works'
                  : '/poets'
            }
          >
            {activeStudyTab === 'works'
              ? '去广场看诗友的作品'
              : activeStudyTab === 'shelf'
                ? '再找一首诗'
                : '去列传读诗'}{' '}
            <ArrowRight size={16} />
          </ShijingLink>
        </footer>

        <dialog
          ref={dialogRef}
          className={styles.dialog}
          aria-labelledby="study-dialog-title"
          onCancel={(event) => {
            if (busy) event.preventDefault();
            else setDialogState(null);
          }}
          onClose={() => setDialogState(null)}
        >
          {dialog && (
            <form onSubmit={(event) => void save(event)}>
              <div className={styles.dialogHeader}>
                <h2 id="study-dialog-title">
                  {dialog.kind === 'nickname'
                    ? '修改学子昵称'
                    : dialog.kind === 'rename'
                      ? '为作品题名'
                      : dialog.kind === 'delete-run'
                        ? '删除这项进行中的创作？'
                        : '删除这份诗境？'}
                </h2>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label="关闭窗口"
                  disabled={busy}
                  onClick={() => setDialogState(null)}
                >
                  <X size={18} />
                </button>
              </div>
              {dialog.kind === 'delete' || dialog.kind === 'delete-run' ? (
                <p className={styles.deleteHint}>
                  {dialog.kind === 'delete-run'
                    ? `将终止并删除《${dialog.title}》的未完成进度，此操作无法撤销。`
                    : `将删除《${dialog.stage.name}》及其课堂内容，此操作无法撤销。`}
                </p>
              ) : (
                <label className={styles.field}>
                  {dialog.kind === 'nickname' ? '昵称' : '作品名称'}
                  <input
                    autoFocus
                    required
                    maxLength={dialog.kind === 'nickname' ? 32 : STAGE_NAME_MAX_LENGTH}
                    value={value}
                    disabled={busy}
                    onChange={(event) => setValue(event.target.value)}
                  />
                </label>
              )}
              {actionError && (
                <p className={styles.fieldError} role="alert">
                  {actionError}
                </p>
              )}
              <div className={styles.dialogActions}>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={busy}
                  onClick={() => setDialogState(null)}
                >
                  取消
                </button>
                <button
                  className={
                    dialog.kind === 'delete' || dialog.kind === 'delete-run'
                      ? styles.danger
                      : styles.primary
                  }
                  disabled={
                    busy ||
                    (dialog.kind !== 'delete' && dialog.kind !== 'delete-run' && !value.trim())
                  }
                >
                  {busy ? (
                    <LoaderCircle size={16} className={styles.spin} />
                  ) : dialog.kind === 'delete' || dialog.kind === 'delete-run' ? (
                    <Trash2 size={16} />
                  ) : (
                    <Check size={16} />
                  )}
                  {busy
                    ? '正在处理…'
                    : dialog.kind === 'delete' || dialog.kind === 'delete-run'
                      ? '确认删除'
                      : '保存'}
                </button>
              </div>
            </form>
          )}
        </dialog>
      </main>
    </PublicationControlsProvider>
  );
}
