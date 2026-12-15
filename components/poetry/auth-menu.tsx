'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  FolderCheck,
  KeyRound,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { AccountSecurity } from './account-security';
import { toast } from 'sonner';
import { SCHOLAR_USER_AVATAR } from '@/lib/poetry/yunjian';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import styles from './auth-menu.module.css';

export interface ShijingAuthMenuProps {
  readonly compact?: boolean;
  readonly triggerLabel?: string;
}

export function ShijingAuthMenu({ compact = false, triggerLabel }: ShijingAuthMenuProps) {
  const {
    loaded,
    mode,
    user,
    courseCount,
    pendingClaim,
    refresh,
    login,
    register,
    logout,
    claimGuestWork,
  } = useShijingAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [step, setStep] = useState<'form' | 'claim'>('form');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState('');

  const wrapRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const opener = wrapRef.current?.querySelector('button');
    const element = dialogRef.current;
    const target = element?.querySelector('input') ?? element?.querySelector('button');
    target?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, [modalOpen]);

  useEffect(() => {
    if (!loaded) {
      void refresh();
    }
  }, [loaded, refresh]);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

  const openModal = (initialTab: 'login' | 'register' = 'login') => {
    setMenuOpen(false);
    setTab(initialTab);
    setStep('form');
    setError('');
    setPassword('');
    setModalOpen(true);
  };

  const redirectHomeIfPrivateRoute = () => {
    if (typeof window === 'undefined') return;
    const path = window.location.pathname;
    if (path.startsWith('/classroom/') || path.startsWith('/generation-preview')) {
      window.location.assign('/');
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const previousOwnerId = useShijingAuth.getState().ownerId;
    const wasSignedIn = mode === 'user' && !!user;
    setError('');
    setSubmitting(true);
    try {
      const snapshot =
        tab === 'login'
          ? await login({ username, password })
          : await register({ username, password, displayName });
      setPassword('');
      if (snapshot.pendingClaim && snapshot.pendingClaim.courseCount > 0) {
        setStep('claim');
      } else {
        setModalOpen(false);
        toast.success(
          tab === 'login'
            ? `欢迎回到诗境，${snapshot.user?.displayName || username}`
            : `已注册并登录，欢迎 ${snapshot.user?.displayName || username}`,
        );
        if (wasSignedIn && previousOwnerId && snapshot.ownerId !== previousOwnerId) {
          redirectHomeIfPrivateRoute();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaim = async () => {
    if (claiming) return;
    setClaiming(true);
    setError('');
    try {
      await claimGuestWork();
      setModalOpen(false);
      setMenuOpen(false);
      toast.success('游客创作已全部归入你的个人账号！');
    } catch (err) {
      setError(err instanceof Error ? err.message : '认领失败，请稍后重试。');
    } finally {
      setClaiming(false);
    }
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    try {
      await logout();
      toast.success('已切换回游客访问模式');
      redirectHomeIfPrivateRoute();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : '退出失败，请重试。');
    }
  };

  const isSignedIn = mode === 'user' && !!user;
  const avatarSrc = user?.avatar || SCHOLAR_USER_AVATAR;

  return (
    <div ref={wrapRef} className={styles.wrap} lang="zh-CN">
      {isSignedIn && !triggerLabel ? (
        <button
          type="button"
          className={styles.pill}
          data-compact={compact ? 'true' : 'false'}
          data-testid="shijing-auth-pill"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <img src={avatarSrc} alt="" className={styles.avatar} />
          <span className={styles.pillLabel}>{user.displayName}</span>
          {pendingClaim && pendingClaim.courseCount > 0 && (
            <span className={styles.claimDot} title="有游客创作可并入当前账号" />
          )}
        </button>
      ) : (
        <button
          type="button"
          className={styles.pill}
          data-compact={compact ? 'true' : 'false'}
          data-testid="shijing-auth-pill"
          onClick={() => openModal('login')}
        >
          <img src={SCHOLAR_USER_AVATAR} alt="" className={styles.avatar} />
          {!triggerLabel && <span className={styles.guestTag}>游客</span>}
          <span>{triggerLabel || '登录'}</span>
        </button>
      )}

      {menuOpen && isSignedIn && (
        <div className={styles.menu} role="menu" aria-label="学子账号菜单">
          <div className={styles.profileHeader}>
            <img src={avatarSrc} alt="" className={styles.profileAvatar} />
            <div className={styles.profileMeta}>
              <span className={styles.profileName}>{user.displayName}</span>
              <span className={styles.profileSub}>
                @{user.username} · {courseCount} 节创作
              </span>
            </div>
          </div>

          {pendingClaim && pendingClaim.courseCount > 0 && (
            <div className={styles.claimCard}>
              <span>
                检测到当前浏览器有 <strong>{pendingClaim.courseCount}</strong>{' '}
                节游客创作，可一键并入你的账号。
              </span>
              <button
                type="button"
                className={styles.claimBtn}
                disabled={claiming}
                onClick={() => void handleClaim()}
              >
                <FolderCheck size={14} />
                {claiming ? '正在并入…' : '一键并入我的账号'}
              </button>
            </div>
          )}

          <div className={styles.menuList}>
            <Link href="/plaza" className={styles.menuItem} onClick={() => setMenuOpen(false)}>
              <BookOpen size={14} />
              作品广场
            </Link>
            {user.role === 'admin' && (
              <Link
                href="/admin/users"
                className={styles.menuItem}
                onClick={() => setMenuOpen(false)}
              >
                <ShieldCheck size={14} />
                用户管理
              </Link>
            )}
            {user.role === 'admin' && (
              <Link
                href="/admin/publications"
                className={styles.menuItem}
                onClick={() => setMenuOpen(false)}
              >
                <ShieldCheck size={14} />
                公开作品管理
              </Link>
            )}
            {user.role === 'admin' && (
              <Link href="/admin/geography" className={styles.menuItem} onClick={() => setMenuOpen(false)}>
                <ShieldCheck size={14} />
                舆图配图管理
              </Link>
            )}
            {user.role === 'admin' && (
              <Link href="/admin/ai-logs" className={styles.menuItem} onClick={() => setMenuOpen(false)}>
                <ShieldCheck size={14} />
                AI 对话日志
              </Link>
            )}
            <Link href="/mine" className={styles.menuItem} onClick={() => setMenuOpen(false)}>
              <BookOpen size={14} />
              我的书斋（个人作品）
            </Link>
            <Link href="/poems" className={styles.menuItem} onClick={() => setMenuOpen(false)}>
              <Sparkles size={14} />
              挑选古诗新创作
            </Link>
            <button type="button" className={styles.menuItem} onClick={() => openModal('login')}>
              <UserRound size={14} />
              切换其他账号
            </button>
            <button
              type="button"
              className={styles.menuItem}
              onClick={() => {
                setMenuOpen(false);
                setSecurityOpen(true);
              }}
            >
              <KeyRound size={14} />
              修改密码
            </button>
            <button
              type="button"
              className={`${styles.menuItem} ${styles.menuItemDanger}`}
              onClick={() => void handleLogout()}
            >
              <LogOut size={14} />
              退出（切回游客模式）
            </button>
          </div>
        </div>
      )}

      {securityOpen &&
        isSignedIn &&
        typeof document !== 'undefined' &&
        createPortal(
          <AccountSecurity
            key={user.id}
            onClose={() => setSecurityOpen(false)}
            onSuccess={() => {
              setSecurityOpen(false);
              openModal('login');
            }}
          />,
          document.body,
        )}

      {modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={styles.backdrop}
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget && !submitting && !claiming) {
                setModalOpen(false);
              }
            }}
          >
            <section
              ref={dialogRef}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape' && !submitting && !claiming) {
                  event.stopPropagation();
                  setModalOpen(false);
                }
                if (event.key !== 'Tab') return;
                const nodes = event.currentTarget.querySelectorAll<HTMLElement>(
                  'input:not(:disabled), button:not(:disabled), a[href]',
                );
                const first = nodes[0];
                const last = nodes[nodes.length - 1];
                if (event.target === (event.shiftKey ? first : last)) {
                  event.preventDefault();
                  (event.shiftKey ? last : first)?.focus();
                }
              }}
              className={styles.modal}
              role="dialog"
              aria-modal="true"
              aria-label="诗境学子登录与注册"
              lang="zh-CN"
            >
              <header className={styles.modalHeader}>
                <div className={styles.modalBrand}>
                  <span className={styles.seal} aria-hidden="true">
                    诗
                  </span>
                  <div>
                    <h2 className={styles.modalTitle}>诗境书斋</h2>
                    <p className={styles.modalSub}>登录后你的古诗创作、成片与问诗记录专属归档</p>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.closeBtn}
                  aria-label="关闭登录窗口"
                  onClick={() => setModalOpen(false)}
                >
                  <X size={17} />
                </button>
              </header>

              <div className={styles.modalBody}>
                {step === 'claim' && pendingClaim ? (
                  <div className={styles.claimStep}>
                    <div className={styles.claimHero}>
                      <h3 className={styles.claimHeroTitle}>
                        欢迎你，{user?.displayName || username}
                      </h3>
                      <p className={styles.claimHeroDesc}>
                        检测到当前浏览器在游客模式下已有 <strong>{pendingClaim.courseCount}</strong>{' '}
                        节古诗创作，是否一键归入你的个人账号？并入后其他账号将无法看到，仅归你专属管理。
                      </p>
                    </div>
                    {error && <p className={styles.errorBox}>{error}</p>}
                    <button
                      type="button"
                      className={styles.submitBtn}
                      disabled={claiming}
                      onClick={() => void handleClaim()}
                    >
                      <FolderCheck size={16} />
                      {claiming ? '正在归档到你的账号…' : '一键并入我的账号'}
                    </button>
                    <button
                      type="button"
                      className={styles.guestBtn}
                      disabled={claiming}
                      onClick={() => {
                        setModalOpen(false);
                        redirectHomeIfPrivateRoute();
                      }}
                    >
                      暂不并入，直接进入
                    </button>
                  </div>
                ) : (
                  <>
                    <div className={styles.tabs} role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'login'}
                        data-active={tab === 'login'}
                        className={styles.tabBtn}
                        onClick={() => {
                          setTab('login');
                          setError('');
                        }}
                      >
                        账号登录
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'register'}
                        data-active={tab === 'register'}
                        className={styles.tabBtn}
                        onClick={() => {
                          setTab('register');
                          setError('');
                        }}
                      >
                        注册新账号
                      </button>
                    </div>

                    <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>用户名</span>
                        <input
                          type="text"
                          className={styles.input}
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="中英文、数字或下划线（2–32 位）"
                          autoComplete="username"
                          required
                        />
                      </label>

                      {tab === 'register' && (
                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>昵称（选填）</span>
                          <input
                            type="text"
                            className={styles.input}
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="如：青衫客、苏子瞻（默认同用户名）"
                          />
                        </label>
                      )}

                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>密码</span>
                        <input
                          type="password"
                          className={styles.input}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={tab === 'register' ? '请设置至少 6 位密码' : '请输入密码'}
                          autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                          required
                        />
                      </label>

                      {error && <p className={styles.errorBox}>{error}</p>}

                      <button type="submit" className={styles.submitBtn} disabled={submitting}>
                        {submitting
                          ? '请稍候…'
                          : tab === 'login'
                            ? '登录诗境书斋'
                            : '注册并进入书斋'}
                      </button>
                    </form>

                    <button
                      type="button"
                      className={styles.guestBtn}
                      onClick={() => setModalOpen(false)}
                    >
                      暂不登录，继续以游客模式体验
                    </button>
                  </>
                )}
              </div>
            </section>
          </div>,
          document.body,
        )}
    </div>
  );
}

