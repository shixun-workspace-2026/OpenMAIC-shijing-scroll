'use client';

import { ShijingState } from '@/components/poetry/shijing-state';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { SampleClassroomButton } from '@/components/poetry/sample-classroom-button';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ReadingShelf } from './reading-shelf';
import { safeCopyText } from '@/lib/utils/clipboard';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  Clapperboard,
  Copy,
  Eye,
  EyeOff,
  FolderCheck,
  KeyRound,
  LoaderCircle,
  LogOut,
  MessagesSquare,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPen,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { AccountSecurity } from '@/components/poetry/account-security';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ProfileEditorModal } from '@/components/poetry/profile-editor-modal';
import {
  PublicationControls,
  PublicationControlsProvider,
} from '@/components/poetry/publication-controls';
import { subscribeRunsChanged } from '@/lib/generation-run-client/runs-changed';
import type { RunSnapshot } from '@/lib/generation-run-client/types';
import { buildProfileTraits } from '@/lib/poetry/user-profile';
import type { SocialSnapshot } from '@/lib/poetry/social-types';
import { normalizeLearnerAvatar } from '@/lib/poetry/yunjian';
import {
  readShelf,
  recentPoems,
  shelfChanged,
  useReader,
  type ShelfPoem,
} from '@/lib/poetry/reading-shelf';
import type { NotebookPage } from '@/lib/poetry/notebook-types';
import {
  invalidatePersonalStudyCache,
  loadPersonalStudy,
  readCachedPersonalStudy,
  readCachedStudyShelf,
  writeCachedPersonalStudy,
  writeCachedStudyShelf,
  type StudyData,
} from '@/lib/poetry/study-cache';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { StageListItem } from '@/lib/utils/stage-storage';
import { STAGE_NAME_MAX_LENGTH } from '@/lib/server/agent-runtime/stage-limits';
import { PersonalStudyNotes } from '@/components/poetry/study-notes/personal-notes';
import { useNotesResource } from '@/components/poetry/study-notes/use-study-notes';
import styles from './personal-study.module.css';

const loadedCoverUrls = new Set<string>();

function stageCoverUrl(ref: string): string {
  return /^https?:\/\//i.test(ref) || /^\/poetry\//.test(ref) || /^data:image\//i.test(ref)
    ? ref
    : `/api/poetry/cover/${encodeURIComponent(ref)}`;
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

const DESK_ARTWORKS = [
  '/poetry/fengqiao-night.webp',
  '/poetry/classical-gallery/rain-clearing.webp',
  '/poetry/classical-gallery/fuchun.webp',
  '/poetry/classical-gallery/mountains.webp',
  '/poetry/classical-gallery/qianli.webp',
] as const;

function pickArtworkForTitle(title: string): string {
  if (title.includes('枫桥夜泊')) return DESK_ARTWORKS[0];
  let hash = 0;
  for (let i = 0; i < title.length; i++) hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  return DESK_ARTWORKS[1 + (hash % (DESK_ARTWORKS.length - 1))];
}

const THREAD_BOUND_COLLECTIONS = [
  {
    title: '唐诗',
    caption: '盛唐气象 · 绝句律诗',
    href: '/poems?collection=%E5%94%90%E8%AF%97',
    art: '/poetry/classical-gallery/sparrows.webp',
    position: 'center 42%',
  },
  {
    title: '宋词',
    caption: '婉约豪放 · 长短句谱',
    href: '/poems?collection=%E5%AE%8B%E8%AF%8D',
    art: '/poetry/classical-gallery/lotus.webp',
    position: 'center 35%',
  },
  {
    title: '诗人',
    caption: '飞天总卷 · 历代列传',
    href: '/poets',
    art: '/poetry/poet-gallery/chapter.webp',
    position: 'center 45%',
  },
] as const;

const studyViews = [
  ['shelf', '诗藏'],
  ['notes', '札记'],
  ['works', '我的作品'],
] as const;
type StudyView = (typeof studyViews)[number][0];

export function PersonalStudy({
  initialTab = 'shelf',
  initialData = null,
  initialOwnerId = null,
}: {
  initialTab?: StudyView;
  initialData?: StudyData | null;
  initialOwnerId?: string | null;
}) {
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
  const reader = useReader();
  const readerKey = reader?.key ?? '';
  const readerUserId = reader?.userId ?? null;

  const params = useSearchParams();
  const tabParam = params ? params.get('tab') : initialTab;
  const activeStudyTab: StudyView =
    tabParam === 'works' || tabParam === 'notes' || tabParam === 'shelf' ? tabParam : initialTab;

  const changeTab = (tab: StudyView, scroll = false) => {
    const next = new URL(location.href);
    next.searchParams.set('tab', tab);
    if (scroll) next.hash = 'study-tabs';
    else next.hash = '';
    if (tab !== activeStudyTab) window.history.pushState(null, '', next);
    if (scroll) {
      document.getElementById('study-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const [library, setLibrary] = useState<(StudyData & { ownerKey: string }) | null>(() => {
    if (!loaded || !ownerId) return null;
    const cached = readCachedPersonalStudy(ownerKey);
    return cached ? { ...cached, ownerKey } : null;
  });
  const [loadError, setLoadError] = useState<{ ownerKey: string; message: string } | null>(null);
  const [shelfSnapshot, setShelfSnapshot] = useState<{
    ownerKey: string;
    saved: ShelfPoem[];
    recent: ShelfPoem[];
  } | null>(null);
  const [noteRevealedKey, setNoteRevealedKey] = useState('');
  const [revision, setRevision] = useState(0);
  const [queryState, setQueryState] = useState({ ownerKey, value: '' });
  const [failedCovers, setFailedCovers] = useState<Record<string, true>>({});
  const [loadedCovers, setLoadedCovers] = useState<Record<string, true>>({});
  const [dialogState, setDialogState] = useState<{ ownerKey: string; value: EditDialog } | null>(
    null,
  );
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [socialBadge, setSocialBadge] = useState<{
    ownerKey: string;
    friends: number;
    incoming: number;
    unread: number;
  } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const notesResource = useNotesResource<NotebookPage>('?page=1', '/api/poetry/notebooks');

  const currentIdentity = () =>
    `${useShijingAuth.getState().authVersion}:${useShijingAuth.getState().ownerId}` === ownerKey;

  // Owner-scoped view data: never display a previous owner's cards, shelf, or dialogs.
  const ssrMatchesOwner = Boolean(
    initialData && initialOwnerId && (!loaded || ownerId === initialOwnerId),
  );
  const ssrFallback = ssrMatchesOwner && initialData ? { ...initialData, ownerKey } : null;
  const cachedLibrary = loaded && ownerId ? readCachedPersonalStudy(ownerKey) : null;
  const data =
    library?.ownerKey === ownerKey
      ? library
      : cachedLibrary
        ? { ...cachedLibrary, ownerKey }
        : ssrFallback;
  const ssrSeededKeyRef = useRef<string>('');
  const cachedShelfSaved = loaded && ownerId ? readCachedStudyShelf(ownerKey) : null;
  const shelf =
    shelfSnapshot?.ownerKey === ownerKey
      ? shelfSnapshot
      : cachedShelfSaved && readerKey
        ? { ownerKey, saved: cachedShelfSaved, recent: recentPoems(readerKey) }
        : null;
  const error = loadError?.ownerKey === ownerKey ? loadError.message : '';
  const query = queryState.ownerKey === ownerKey ? queryState.value : '';
  const dialog = dialogState?.ownerKey === ownerKey ? dialogState.value : null;
  const signedIn = mode === 'user' && !!user;

  useEffect(() => {
    if (!loaded && gateOpen) void refresh();
  }, [loaded, gateOpen, refresh]);

  // Load owner-scoped works & active generation runs (SWR: show cached snapshot immediately, silently revalidate)
  useEffect(() => {
    if (!gateOpen || !loaded) return;
    let active = true;
    let inflight = false;
    async function load(force: boolean) {
      if (inflight || !active) return;
      inflight = true;
      try {
        const result = await loadPersonalStudy(ownerKey, {
          force,
          isStillCurrent: currentIdentity,
        });
        if (active && currentIdentity()) {
          setLibrary({
            ...result,
            ownerKey,
          });
          setLoadError(null);
        }
      } catch (cause) {
        if (active && currentIdentity() && !readCachedPersonalStudy(ownerKey))
          setLoadError({
            ownerKey,
            message: cause instanceof Error ? cause.message : '书斋加载失败。',
          });
      } finally {
        inflight = false;
      }
    }
    const seededFromSsr =
      revision === 0 &&
      Boolean(initialData && initialOwnerId && ownerId === initialOwnerId) &&
      ssrSeededKeyRef.current !== ownerKey;
    if (seededFromSsr && initialData) {
      ssrSeededKeyRef.current = ownerKey;
      writeCachedPersonalStudy(ownerKey, initialData);
    } else {
      void load(revision > 0);
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load(true);
    };
    const interval = window.setInterval(onVisible, 10000);
    const unsubscribe = subscribeRunsChanged(onVisible);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      clearInterval(interval);
      unsubscribe();
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // The identity key is the immutable scope of each load cycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateOpen, loaded, ownerKey, revision]);

  // Load owner-scoped reading shelf & recent history for the first-screen "继续读" desk card & stats
  useEffect(() => {
    if (!gateOpen || !readerKey) return;
    let active = true;
    const identity = { key: readerKey, userId: readerUserId };
    async function syncShelf() {
      const recent = recentPoems(identity.key);
      try {
        const saved = await readShelf(identity);
        if (active && currentIdentity()) {
          writeCachedStudyShelf(ownerKey, saved);
          setShelfSnapshot({ ownerKey, saved, recent });
        }
      } catch {
        if (active && currentIdentity()) {
          setShelfSnapshot((prev) =>
            prev?.ownerKey === ownerKey
              ? { ...prev, recent }
              : { ownerKey, saved: readCachedStudyShelf(ownerKey) ?? [], recent },
          );
        }
      }
    }
    void syncShelf();
    window.addEventListener(shelfChanged, syncShelf);
    window.addEventListener('focus', syncShelf);
    return () => {
      active = false;
      window.removeEventListener(shelfChanged, syncShelf);
      window.removeEventListener('focus', syncShelf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateOpen, readerKey, readerUserId, ownerKey]);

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

  // Resolve the primary "继续读" hero card from real owner-scoped activity, falling back gracefully to《枫桥夜泊》
  const latestRecentPoem = shelf?.recent[0] ?? null;
  const latestSavedPoem = shelf?.saved[0] ?? null;
  const latestRun = data?.runs[0] ?? null;
  const latestWork = works[0] ?? null;
  const latestNote = notesResource.data?.notebooks[0] ?? null;
  const noteRevealId = latestNote ? `${ownerKey}:${latestNote.id}` : '';
  const noteRevealed = noteRevealId !== '' && noteRevealedKey === noteRevealId;

  const deskResume = (() => {
    const poem = latestRecentPoem ?? latestSavedPoem;
    if (poem) {
      const fromRecent = Boolean(latestRecentPoem);
      return {
        kind: 'poem' as const,
        kicker: fromRecent ? '最近读到' : '案头诗藏',
        meta: [poem.dynasty, poem.author, poem.collection].filter(Boolean).join(' · '),
        title: poem.title,
        excerpt: poem.preview || '展卷再读原诗，拾起上次停驻之处。',
        artwork: pickArtworkForTitle(poem.title),
        primaryHref: '/poems/' + poem.id + '?catalog=' + encodeURIComponent('/mine?tab=shelf'),
        primaryLabel: '继续读',
        secondaryHref:
          '/poems?' + new URLSearchParams({ poemId: poem.id, q: poem.title }) + '#picker-reading',
        secondaryLabel: '以此诗开课',
      };
    }
    if (latestRun) {
      const runTitle =
        latestRun.input.customPoem?.title || latestRun.outline?.courseTitle || '新的诗境创作';
      const total = latestRun.progress.scenesTotal;
      const completed = Math.min(total, Math.max(0, latestRun.progress.scenesCompleted));
      return {
        kind: 'run' as const,
        kicker: runLabels[latestRun.state],
        meta: total > 0 ? `课件已成 ${completed} / ${total} 页` : '创作进行中',
        title: runTitle,
        excerpt: '灵感未尽，回到案头继续打磨这一课。',
        artwork: pickArtworkForTitle(runTitle),
        primaryHref: `/generation-preview?run=${encodeURIComponent(latestRun.id)}`,
        primaryLabel: '继续创作',
        secondaryHref: '',
        secondaryLabel: '',
      };
    }
    if (latestWork) {
      return {
        kind: 'work' as const,
        kicker: '上次课堂',
        meta: `${latestWork.sceneCount} 页课件 · 更新于 ${formatDate(latestWork.updatedAt)}`,
        title: latestWork.name,
        excerpt: latestWork.description?.trim() || '重返诗境课堂，听诵读、看画境、记札记。',
        artwork: pickArtworkForTitle(latestWork.name),
        primaryHref: `/classroom/${encodeURIComponent(latestWork.id)}`,
        primaryLabel: '继续读',
        secondaryHref: '/poems',
        secondaryLabel: '再选一首',
      };
    }
    return {
      kind: 'sample' as const,
      kicker: '案头样课 · 唐 · 张继',
      meta: '完整沉浸导读 · 原诗、画境与札记',
      title: '枫桥夜泊',
      excerpt: '夜半钟声到客船',
      artwork: '/poetry/fengqiao-night.webp',
      primaryHref: '',
      primaryLabel: '继续读',
      secondaryHref: '/seek?q=' + encodeURIComponent('枫桥夜泊'),
      secondaryLabel: '先读原诗',
    };
  })();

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
        setLibrary((previous) => {
          const base = previous?.ownerKey === ownerKey ? previous : readCachedPersonalStudy(ownerKey);
          if (!base) return previous;
          const next = writeCachedPersonalStudy(ownerKey, {
            ...base,
            stages: base.stages.filter((stage) => stage.id !== dialog.stage.id),
          });
          return { ...next, ownerKey };
        });
      } else if (dialog.kind === 'delete-run') {
        setLibrary((previous) => {
          const base = previous?.ownerKey === ownerKey ? previous : readCachedPersonalStudy(ownerKey);
          if (!base) return previous;
          const next = writeCachedPersonalStudy(ownerKey, {
            ...base,
            runs: base.runs.filter((item) => item.id !== dialog.run.id),
            stages: dialog.run.stageId
              ? base.stages.filter((stage) => stage.id !== dialog.run.stageId)
              : base.stages,
          });
          return { ...next, ownerKey };
        });
      } else if (dialog.kind === 'rename') {
        invalidatePersonalStudyCache(ownerKey);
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
      invalidatePersonalStudyCache();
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
      invalidatePersonalStudyCache();
      await logout();
      toast.success('已切换为游客模式');
    } catch {
      toast.error('退出失败，请重试。');
    } finally {
      setLoggingOut(false);
    }
  }

  async function copyPoetryCode() {
    if (!user?.poetryCode) return;
    if (await safeCopyText(user.poetryCode)) {
      setCopiedCode(true);
      toast.success(`已复制唯一诗号 ${user.poetryCode}`);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } else {
      toast.info(`你的唯一诗号：${user.poetryCode}`);
    }
  }

  const profileTraits = signedIn ? buildProfileTraits(user) : [];

  // Sync live social summary (friends count, incoming friend requests, unread messages) for Personal Center
  useEffect(() => {
    if (!gateOpen || !signedIn) return;
    let active = true;
    const controller = new AbortController();
    async function syncSocial() {
      try {
        const res = await fetch('/api/poetry/social?limit=1', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) return;
        const snap = (await res.json()) as SocialSnapshot;
        if (!active || !currentIdentity()) return;
        const accepted = snap.contacts.filter((c) => c.state === 'accepted');
        const incoming = snap.contacts.filter((c) => c.state === 'incoming').length;
        const unread =
          accepted.reduce((sum, c) => sum + (c.unreadCount ?? 0), 0) +
          (snap.groupUnreadCount ?? 0);
        setSocialBadge({ ownerKey, friends: accepted.length, incoming, unread });
      } catch {
        // Ignore transient network errors
      }
    }
    void syncSocial();
    const onFocus = () => {
      if (document.visibilityState === 'visible') void syncSocial();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateOpen, signedIn, ownerKey]);

  const activeSocialBadge = socialBadge?.ownerKey === ownerKey ? socialBadge : null;
  const socialAlerts = (activeSocialBadge?.incoming ?? 0) + (activeSocialBadge?.unread ?? 0);

  const shelfCount = shelf ? shelf.saved.length : null;
  const notesCount = notesResource.signedIn ? (notesResource.data?.total ?? null) : null;
  const worksCount = data ? works.length : null;

  return (
    <PublicationControlsProvider key={ownerKey} active={signedIn && gateOpen}>
      <main className={`${styles.page} shijingTokens`} lang="zh-CN">
        {/* 1. Artistic Calligraphy Masthead with faded pavilion-and-water ink wash */}
        <header className={styles.masthead}>
          <div className={styles.mastheadArt} aria-hidden="true" />
          <div className={styles.mastheadInner}>
            <div className={styles.titleBlock}>
              <p className={styles.eyebrow}>诗境 · 案头清供</p>
              <div className={styles.calligraphyRow}>
                <h1 className={styles.calligraphyTitle}>我的书斋</h1>
                <span className={styles.carvedSeal} aria-hidden="true">
                  书斋
                </span>
              </div>
              <svg
                className={styles.brushRule}
                viewBox="0 0 220 12"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M2 7.5C44 4.2 126 3.2 218 6.4"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  opacity="0.34"
                />
                <path
                  d="M14 9.5C68 7.5 142 6.8 194 8.2"
                  stroke="#8b4236"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  opacity="0.45"
                />
              </svg>
              <p className={styles.tagline}>一卷清茶案头坐，藏诗录笺续前篇。</p>
            </div>

            {/* Integrated translucent scholar ribbon */}
            <section className={styles.scholarRibbon} aria-label="学子名片">
              <div className={styles.scholarIdentity}>
                {signedIn ? (
                  <button
                    type="button"
                    className={styles.avatarButton}
                    onClick={() => setProfileEditorOpen(true)}
                    title="更换头像或编辑个人资料"
                    aria-label="更换头像或编辑个人资料"
                  >
                    <img
                      className={styles.avatar}
                      src={normalizeLearnerAvatar(user.avatar)}
                      alt="学子头像"
                    />
                    <span className={styles.avatarEditBadge} aria-hidden="true">
                      <Camera size={11} />
                    </span>
                  </button>
                ) : (
                  <img
                    className={styles.avatar}
                    src={normalizeLearnerAvatar(user?.avatar)}
                    alt="学子头像"
                  />
                )}
                <div className={styles.identityMeta}>
                  <div className={styles.nameRow}>
                    <h2>{signedIn ? user.displayName : '远游学子'}</h2>
                    <span className={styles.roleBadge} data-signed-in={signedIn}>
                      {signedIn ? '学子' : '游客'}
                    </span>
                    {signedIn && user.poetryCode && (
                      <button
                        type="button"
                        className={styles.poetryCodePill}
                        onClick={() => void copyPoetryCode()}
                        title="唯一诗号（永久不可修改），点击复制"
                      >
                        <span>诗号 {user.poetryCode}</span>
                        {copiedCode ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                  <p className={styles.identitySub}>
                    {signedIn ? (
                      user.signature?.trim() ? (
                        user.signature.trim()
                      ) : (
                        <button
                          type="button"
                          className={styles.emptySignatureBtn}
                          onClick={() => setProfileEditorOpen(true)}
                        >
                          尚未题写个性签名，点击完善个人信息与头像 →
                        </button>
                      )
                    ) : (
                      '游客数据仅存于本浏览器，登录后将获颁唯一诗号，可跨设备同步诗藏、札记与诗友对话。'
                    )}
                  </p>
                  {signedIn && (
                    <div className={styles.traitStrip}>
                      <span className={styles.usernameChip}>@{user.username}</span>
                      {profileTraits.map((trait) => (
                        <span key={trait.key} className={styles.traitChip}>
                          {trait.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <dl className={styles.ribbonStats}>
                <div>
                  <dt>诗藏</dt>
                  <dd>{shelfCount ?? '—'}</dd>
                </div>
                <div>
                  <dt>札记</dt>
                  <dd>
                    {notesResource.error ? (
                      <button
                        type="button"
                        className={styles.inlineRetry}
                        onClick={notesResource.reload}
                      >
                        重试
                      </button>
                    ) : (
                      (notesCount ?? '—')
                    )}
                  </dd>
                </div>
                <div>
                  <dt>作品</dt>
                  <dd>{worksCount ?? '—'}</dd>
                </div>
                {signedIn && (
                  <div>
                    <dt>诗友</dt>
                    <dd>
                      <ShijingLink href="/plaza/chat?view=friends" className={styles.statLink}>
                        {activeSocialBadge ? activeSocialBadge.friends : '—'}
                      </ShijingLink>
                    </dd>
                  </div>
                )}
                {!!data?.runs.length && (
                  <div>
                    <dt>创作中</dt>
                    <dd>{data.runs.length}</dd>
                  </div>
                )}
              </dl>

              <div className={styles.ribbonActions}>
                {signedIn ? (
                  <>
                    <ShijingLink
                      href={
                        activeSocialBadge && activeSocialBadge.incoming > 0
                          ? '/plaza/chat?view=friends'
                          : '/plaza/chat'
                      }
                      className={styles.quietAction}
                      title={
                        activeSocialBadge?.incoming
                          ? `有 ${activeSocialBadge.incoming} 条新的好友申请`
                          : activeSocialBadge?.unread
                            ? `有 ${activeSocialBadge.unread} 条未读聊天消息`
                            : '进入诗友雅集聊天与通讯录'
                      }
                    >
                      <MessagesSquare size={14} />
                      诗友雅集
                      {socialAlerts > 0 && (
                        <span className={styles.socialAlertDot}>
                          {socialAlerts > 99 ? '99+' : socialAlerts}
                        </span>
                      )}
                    </ShijingLink>
                    <button
                      type="button"
                      className={styles.quietAction}
                      onClick={() => setProfileEditorOpen(true)}
                    >
                      <UserPen size={14} />
                      个人信息
                    </button>
                    <button
                      type="button"
                      className={styles.quietAction}
                      onClick={() => setSecurityOpen(true)}
                    >
                      <KeyRound size={14} />
                      修改密码
                    </button>
                    <ShijingAuthMenu
                      compact
                      hideAvatar
                      triggerLabel="切换账号"
                      triggerClassName={styles.quietAction}
                    />
                    <button
                      type="button"
                      className={styles.quietAction}
                      onClick={() => void signOut()}
                      disabled={loggingOut}
                    >
                      <LogOut size={14} />
                      {loggingOut ? '退出中…' : '退出'}
                    </button>
                  </>
                ) : (
                  <ShijingAuthMenu compact hideAvatar triggerLabel="登录 / 注册" />
                )}
              </div>
              {profileEditorOpen &&
                signedIn &&
                typeof document !== 'undefined' &&
                createPortal(
                  <ProfileEditorModal
                    key={user.id}
                    user={user}
                    onClose={() => setProfileEditorOpen(false)}
                    onSaved={async () => {
                      await refresh();
                    }}
                  />,
                  document.body,
                )}
              {securityOpen &&
                signedIn &&
                typeof document !== 'undefined' &&
                createPortal(
                  <AccountSecurity
                    key={user.id}
                    onClose={() => setSecurityOpen(false)}
                    onSuccess={() => {
                      setSecurityOpen(false);
                      void refresh();
                    }}
                  />,
                  document.body,
                )}
            </section>
          </div>
        </header>

        <div className={styles.container}>
          {signedIn && pendingClaim && pendingClaim.courseCount > 0 && (
            <aside className={styles.claim} aria-label="游客作品认领">
              <FolderCheck size={20} aria-hidden="true" />
              <p>
                尚有 <strong>{pendingClaim.courseCount}</strong> 节游客创作，可一键并入当前书斋。
              </p>
              <button
                type="button"
                className={styles.secondary}
                disabled={claiming}
                onClick={() => void claim()}
              >
                {claiming ? '正在并入…' : '并入我的账号'}
              </button>
            </aside>
          )}

          {/* 2. First-Screen Desk Stage: "继续读" Album-Leaf Card + "最近札记" Stacked Paper-Slip */}
          <section className={styles.deskStage} aria-label="案头续读与最近札记">
            <article className={styles.resumeCard}>
              <div className={styles.resumeArt} aria-hidden="true">
                <img src={deskResume.artwork} alt="" />
              </div>
              <div className={styles.resumeCopy}>
                <p className={styles.resumeKicker}>{deskResume.kicker}</p>
                <h2 className={styles.resumeTitle}>{deskResume.title}</h2>
                <p className={styles.resumeExcerpt}>{deskResume.excerpt}</p>
                <p className={styles.resumeMeta}>{deskResume.meta}</p>
                <div className={styles.resumeActions}>
                  {deskResume.kind === 'sample' ? (
                    <SampleClassroomButton
                      label={deskResume.primaryLabel}
                      className={styles.sealCta}
                    />
                  ) : deskResume.kind === 'poem' ? (
                    <ShijingLink href={deskResume.primaryHref} className={styles.sealCta}>
                      <BookOpen size={16} aria-hidden="true" />
                      {deskResume.primaryLabel}
                    </ShijingLink>
                  ) : (
                    <Link href={deskResume.primaryHref} className={styles.sealCta}>
                      <BookOpen size={16} aria-hidden="true" />
                      {deskResume.primaryLabel}
                    </Link>
                  )}
                  {deskResume.secondaryHref && (
                    <ShijingLink href={deskResume.secondaryHref} className={styles.deskQuietLink}>
                      {deskResume.secondaryLabel} <ArrowRight size={14} aria-hidden="true" />
                    </ShijingLink>
                  )}
                </div>
              </div>
            </article>

            <aside className={styles.noteSlip} aria-label="最近札记">
              <div className={styles.noteSlipHead}>
                <h2>最近札记</h2>
                <span className={styles.miniSeal} aria-hidden="true">
                  记
                </span>
              </div>

              {!notesResource.signedIn ? (
                <div className={styles.noteSlipBody}>
                  <p className={styles.notePrompt}>
                    案头一笺尚虚。登录后可把读诗摘句与当下感悟收成私家札记，随时翻阅温习。
                  </p>
                  <div className={styles.noteSlipFoot}>
                    <ShijingAuthMenu compact triggerLabel="登录开启札记" />
                  </div>
                </div>
              ) : notesResource.loading ? (
                <div className={styles.noteSlipBody}>
                  <p className={styles.notePrompt}>正在展开案头诗笺…</p>
                </div>
              ) : latestNote ? (
                <div className={styles.noteSlipBody}>
                  <p className={styles.noteTitle}>{latestNote.title}</p>
                  <p className={styles.noteMeta}>
                    关联 {latestNote.poemCount} 首诗 · {formatDate(latestNote.updatedAt)}
                  </p>
                  {noteRevealed ? (
                    <blockquote className={styles.noteExcerpt}>
                      {latestNote.preview.trim() || '这篇札记尚未落笔，打开札记本继续书写吧。'}
                    </blockquote>
                  ) : (
                    <div className={styles.recallBox}>
                      <p className={styles.recallCue}>
                        <Sparkles size={14} aria-hidden="true" />
                        先停片刻回想：读到这篇时，最令你停驻的诗句或心境是什么？
                      </p>
                    </div>
                  )}
                  <div className={styles.noteSlipFoot}>
                    <button
                      type="button"
                      className={styles.recallToggle}
                      onClick={() => setNoteRevealedKey(noteRevealed ? '' : noteRevealId)}
                    >
                      {noteRevealed ? (
                        <>
                          <EyeOff size={14} aria-hidden="true" /> 收起原文
                        </>
                      ) : (
                        <>
                          <Eye size={14} aria-hidden="true" /> 展看当日札记
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className={styles.noteOpenLink}
                      onClick={() => changeTab('notes', true)}
                    >
                      打开札记本 <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className={styles.noteSlipBody}>
                  <p className={styles.notePrompt}>
                    读至动人处，不妨落笔留痕。新建第一篇札记，让每次重逢都有回响。
                  </p>
                  <div className={styles.noteSlipFoot}>
                    <button
                      type="button"
                      className={styles.recallToggle}
                      onClick={() => changeTab('notes', true)}
                    >
                      写第一篇札记 <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </aside>
          </section>

          {/* 3. Lower Study Workspace: Brush-Underline Tabs + Calm Creation Links */}
          <div className={styles.workspaceBar} id="study-tabs">
            <div className={styles.studyTabs} role="tablist" aria-label="书斋内容">
              {studyViews.map(([tab, label], idx) => {
                const count =
                  tab === 'shelf' ? shelfCount : tab === 'notes' ? notesCount : worksCount;
                return (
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
                    <span>{label}</span>
                    {count !== null && <small className={styles.tabCount}>{count}</small>}
                  </button>
                );
              })}
            </div>

            <nav className={styles.workspaceActions} aria-label="创作与广场">
              <ShijingLink href="/poems" className={styles.primary}>
                <Plus size={16} aria-hidden="true" />
                开启新创作
              </ShijingLink>
              <ShijingLink href="/plaza" className={styles.secondary}>
                作品广场
              </ShijingLink>
            </nav>
          </div>

          {/* Tab 1: 我的诗藏 + 线装册页雅集 */}
          <div
            hidden={activeStudyTab !== 'shelf'}
            role="tabpanel"
            id="pane-shelf"
            aria-label="我的诗藏"
            className={styles.tabPane}
          >
            <nav className={styles.bookletStrip} aria-label="书斋雅集快捷入口">
              {THREAD_BOUND_COLLECTIONS.map((book) => (
                <ShijingLink key={book.title} href={book.href} className={styles.booklet}>
                  <span className={styles.bookletSpine} aria-hidden="true" />
                  <span className={styles.bookletArt} aria-hidden="true">
                    <img src={book.art} alt="" style={{ objectPosition: book.position }} />
                  </span>
                  <span className={styles.bookletCopy}>
                    <strong>{book.title}</strong>
                    <small>{book.caption}</small>
                  </span>
                </ShijingLink>
              ))}
            </nav>
            {gateOpen && activeStudyTab === 'shelf' && <ReadingShelf key={ownerKey} />}
          </div>

          {/* Tab 2: 我的札记 */}
          <div
            hidden={activeStudyTab !== 'notes'}
            role="tabpanel"
            id="pane-notes"
            aria-label="我的札记"
            className={`${styles.tabPane} ${styles.notesSurface}`}
          >
            {gateOpen && <PersonalStudyNotes key={ownerKey} />}
          </div>

          {/* Tab 3: 我的作品 */}
          <div
            hidden={activeStudyTab !== 'works'}
            role="tabpanel"
            id="pane-works"
            aria-label="我的作品"
            className={styles.tabPane}
          >
            {error && (
              <ShijingState
                kind="error"
                title="暂时无法更新书斋"
                detail={error}
                action={
                  <button
                    type="button"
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
                  <div>
                    <h2 id="active-title">
                      进行中的创作 <small>{data.runs.length}</small>
                    </h2>
                    <p className={styles.muted}>灵感未完，随时回来续写。</p>
                  </div>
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
                  <Search size={16} aria-hidden="true" />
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
                    const coverRef = data.stageCovers?.[stage.id];
                    const hasCoverImage = Boolean(coverRef && !failedCovers[stage.id]);
                    const coverUrl = hasCoverImage && coverRef ? stageCoverUrl(coverRef) : null;
                    const coverLoaded = Boolean(
                      coverUrl && (loadedCovers[coverUrl] || loadedCoverUrls.has(coverUrl)),
                    );
                    const markCoverLoaded = (url: string) => {
                      loadedCoverUrls.add(url);
                      setLoadedCovers((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
                    };
                    return (
                      <article className={styles.work} key={stage.id}>
                        <Link
                          className={styles.cover}
                          href={`/classroom/${encodeURIComponent(stage.id)}`}
                          tabIndex={-1}
                          aria-hidden="true"
                          data-tone={index % 3}
                          data-has-image={hasCoverImage ? 'true' : undefined}
                          data-image-loaded={coverLoaded ? 'true' : undefined}
                        >
                          {coverUrl && (
                            <img
                              className={styles.coverImage}
                              src={coverUrl}
                              alt=""
                              loading={index < 6 ? 'eager' : 'lazy'}
                              decoding="async"
                              ref={(el) => {
                                if (el && el.complete && el.naturalWidth > 0 && !coverLoaded) {
                                  markCoverLoaded(coverUrl);
                                }
                              }}
                              onLoad={() => markCoverLoaded(coverUrl)}
                              onError={() =>
                                setFailedCovers((prev) =>
                                  prev[stage.id] ? prev : { ...prev, [stage.id]: true },
                                )
                              }
                            />
                          )}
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
                            {mediaInfo?.runId && !incompleteMedia && (
                              <Link
                                className={styles.workPlanLink}
                                href={`/generation-preview?run=${encodeURIComponent(mediaInfo.runId)}`}
                                title="回看完整视频策划方案、逐句分镜首帧与独立视频"
                              >
                                <Clapperboard size={14} aria-hidden="true" />
                                制作方案
                              </Link>
                            )}
                            <button
                              type="button"
                              title="重命名作品"
                              aria-label={`重命名 ${stage.name}`}
                              onClick={() => openDialog({ kind: 'rename', stage })}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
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
                  title={
                    query.trim()
                      ? '没有找到相关作品'
                      : loaded && !signedIn
                        ? '登录后开启专属诗境创作'
                        : '还没有完成的作品'
                  }
                  detail={
                    query.trim()
                      ? '换个关键词，或查看全部作品。'
                      : loaded && !signedIn
                        ? '未登录账号暂不能创作新作品，可先体验《枫桥夜泊》样课，或登录 / 注册后创作并永久保存你的诗课。'
                        : '挑一首喜欢的诗，开始创作。'
                  }
                  action={
                    query.trim() ? (
                      <button
                        type="button"
                        className={styles.secondary}
                        onClick={() => setQueryState({ ownerKey, value: '' })}
                      >
                        查看全部作品
                      </button>
                    ) : loaded && !signedIn ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', justifyContent: 'center' }}>
                        <ShijingAuthMenu
                          compact
                          hideAvatar
                          triggerLabel="登录 / 注册后创作"
                          triggerClassName={styles.primary}
                        />
                        <SampleClassroomButton
                          label="体验《枫桥夜泊》样课"
                          className={styles.secondary}
                        />
                      </div>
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
                    ? '/poems'
                    : '/poets'
              }
            >
              {activeStudyTab === 'works'
                ? '去广场看诗友的作品'
                : activeStudyTab === 'shelf'
                  ? '再寻一首好诗'
                  : '去飞天列传读诗'}{' '}
              <ArrowRight size={16} aria-hidden="true" />
            </ShijingLink>
          </footer>
        </div>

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
