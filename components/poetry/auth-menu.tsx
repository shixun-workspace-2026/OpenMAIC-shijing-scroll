'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Eye,
  EyeOff,
  FolderCheck,
  MessagesSquare,
  KeyRound,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { AccountSecurity } from './account-security';
import { toast } from 'sonner';
import { safeCopyText } from '@/lib/utils/clipboard';
import { normalizeLearnerAvatar, SCHOLAR_USER_AVATAR } from '@/lib/poetry/yunjian';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { SHIJING_SUPPORT_EMAIL, SHIJING_PASSWORD_RESET_MAILTO } from '@/lib/poetry/support';
import styles from './auth-menu.module.css';

export interface ShijingAuthMenuProps {
  readonly compact?: boolean;
  readonly hideAvatar?: boolean;
  readonly triggerLabel?: string;
  readonly triggerClassName?: string;
  readonly onRoute?: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
}

export function ShijingAuthMenu({
  compact = false,
  hideAvatar = false,
  triggerLabel,
  triggerClassName,
  onRoute,
}: ShijingAuthMenuProps) {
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
  const [showPassword, setShowPassword] = useState(false);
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

  // Disclosure stays reachable with Tab; outside focus and Escape also close it.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: Event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      wrapRef.current?.querySelector('button')?.focus({ preventScroll: true });
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('focusin', onPointerDown);
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('focusin', onPointerDown);
      window.removeEventListener('keydown', onEscape);
    };
  }, [menuOpen]);

  const openModal = (initialTab: 'login' | 'register' = 'login') => {
    setMenuOpen(false);
    setShowPassword(false);
    setTab(initialTab);
    setStep('form');
    setError('');
    setPassword('');
    setModalOpen(true);
  };

  const closeModal = () => {
    if (submitting || claiming) return;
    setShowPassword(false);
    setPassword('');
    setModalOpen(false);
  };

  const changeTab = (next: 'login' | 'register') => {
    if (submitting || tab === next) return;
    setTab(next);
    setPassword('');
    setShowPassword(false);
    setError('');
  };

  const selectPage = (event: MouseEvent<HTMLAnchorElement>) => {
    setMenuOpen(false);
    onRoute?.(event, event.currentTarget.pathname);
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
  const avatarSrc = normalizeLearnerAvatar(user?.avatar);

  return (
    <div ref={wrapRef} className={styles.wrap} lang="zh-CN">
      {isSignedIn && !triggerLabel ? (
        <button
          type="button"
          className={triggerClassName || styles.pill}
          data-compact={compact ? 'true' : 'false'}
          data-testid="shijing-auth-pill"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          {!hideAvatar && <img src={avatarSrc} alt="" className={styles.avatar} />}
          <span className={styles.pillLabel}>{user.displayName}</span>
          {pendingClaim && pendingClaim.courseCount > 0 && (
            <span className={styles.claimDot} title="有游客创作可并入当前账号" />
          )}
        </button>
      ) : (
        <button
          type="button"
          className={triggerClassName || styles.pill}
          data-compact={compact ? 'true' : 'false'}
          data-testid="shijing-auth-pill"
          onClick={() => openModal('login')}
        >
          {!hideAvatar && <img src={SCHOLAR_USER_AVATAR} alt="" className={styles.avatar} />}
          {!triggerLabel && <span className={styles.guestTag}>游客</span>}
          <span>{triggerLabel || '登录'}</span>
        </button>
      )}

      {menuOpen && isSignedIn && (
        <div className={styles.menu} role="group" aria-label="学子账号菜单">
          <div className={styles.profileHeader}>
            <img src={avatarSrc} alt="" className={styles.profileAvatar} />
            <div className={styles.profileMeta}>
              <span className={styles.profileName}>{user.displayName}</span>
              <span className={styles.profileSub}>
                {user.poetryCode ? `${user.poetryCode} · ` : ''}@{user.username} · {courseCount}{' '}
                节创作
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
            <Link href="/mine" className={styles.menuItem} onClick={selectPage}>
              <BookOpen size={16} />
              我的书斋
            </Link>
            <Link href="/plaza/chat" className={styles.menuItem} onClick={selectPage}>
              <MessagesSquare size={16} />
              好友与会话
            </Link>
            <Link href="/plaza" className={styles.menuItem} onClick={selectPage}>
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
            {user.role === 'admin' && (
              <Link
                href="/admin/observability"
                className={styles.menuItem}
                onClick={() => setMenuOpen(false)}
              >
                <ShieldCheck size={14} />
                系统监控与告警
              </Link>
            )}
            {user.role === 'admin' && (
              <Link href="/admin/social" className={styles.menuItem} onClick={() => setMenuOpen(false)}>
                <ShieldCheck size={14} />
                聊天与举报管理
              </Link>
            )}
            <Link href="/poems" className={styles.menuItem} onClick={selectPage}>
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
              if (e.target === e.currentTarget) closeModal();
            }}
          >
            <section
              ref={dialogRef}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape' && !submitting && !claiming) {
                  event.stopPropagation();
                  closeModal();
                }
                if (event.key !== 'Tab') return;
                const nodes = event.currentTarget.querySelectorAll<HTMLElement>(
                  'input:not(:disabled), button:not(:disabled):not([tabindex="-1"]), a[href]',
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
                    <p className={styles.modalSub}>保存创作与札记，和诗友相聚。</p>
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.closeBtn}
                  aria-label="关闭登录窗口"
                  disabled={submitting || claiming}
                  onClick={closeModal}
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
                    {error && <p role="alert" className={styles.errorBox}>{error}</p>}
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
                    <div
                      className={styles.tabs}
                      role="tablist"
                      aria-label="账号操作"
                      onKeyDown={(event) => {
                        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key) || submitting) return;
                        event.preventDefault();
                        const next = event.key === 'Home' ? 'login' : event.key === 'End' ? 'register' : tab === 'login' ? 'register' : 'login';
                        changeTab(next);
                        event.currentTarget.querySelectorAll('button')[next === 'login' ? 0 : 1]?.focus();
                      }}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'login'}
                        data-active={tab === 'login'}
                        className={styles.tabBtn}
                        tabIndex={tab === 'login' ? 0 : -1}
                        disabled={submitting}
                        onClick={() => changeTab('login')}
                      >
                        账号登录
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'register'}
                        data-active={tab === 'register'}
                        className={styles.tabBtn}
                        tabIndex={tab === 'register' ? 0 : -1}
                        disabled={submitting}
                        onClick={() => changeTab('register')}
                      >
                        注册新账号
                      </button>
                    </div>

                    <form className={styles.form} aria-busy={submitting} onSubmit={(e) => void handleSubmit(e)}>
                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>用户名</span>
                        <input
                          type="text"
                          className={styles.input}
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder={tab === 'register' ? '2–32 位，中英文、数字、_ 或 -' : '请输入用户名'}
                          maxLength={32}
                          minLength={tab === 'register' ? 2 : 1}
                          autoCapitalize="none"
                          spellCheck={false}
                          readOnly={submitting}
                          autoComplete="username"
                          required
                        />
                      </label>

                      {tab === 'register' && (
                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>昵称（选填 · 全站唯一）</span>
                          <input
                            type="text"
                            className={styles.input}
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="不填写时使用用户名，注册后可改；诗号由系统自动分配"
                            maxLength={32}
                            autoComplete="nickname"
                            readOnly={submitting}
                          />
                        </label>
                      )}

                      <div className={styles.passwordField}>
                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>密码</span>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            className={styles.input}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder={tab === 'register' ? '请设置至少 6 位密码' : '请输入密码'}
                            autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                            minLength={tab === 'register' ? 6 : 1}
                            maxLength={72}
                            autoCapitalize="none"
                            spellCheck={false}
                            readOnly={submitting}
                            required
                          />
                        </label>
                        <button type="button" className={styles.reveal} aria-label={showPassword ? '隐藏密码' : '显示密码'}
                          onClick={() => setShowPassword((visible) => !visible)}>
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>

                      {tab === 'login' && (
                        <details className={styles.passwordHelp}>
                          <summary>忘记密码？</summary>
                          <p>忘记密码后，请联系管理员协助重置。</p>
                          <a href={SHIJING_PASSWORD_RESET_MAILTO}>{SHIJING_SUPPORT_EMAIL}</a>
                          <button
                            type="button"
                            onClick={async () => {
                              if (await safeCopyText(SHIJING_SUPPORT_EMAIL)) {
                                toast.success('管理员邮箱已复制');
                              } else {
                                toast.error('复制未成功，请选中上方邮箱手动复制。');
                              }
                            }}
                          >
                            复制邮箱
                          </button>
                          <p className={styles.passwordHelpHint}>
                            请提供用户名或诗号，管理员核实账号归属后协助处理。请勿发送密码或验证码。
                          </p>
                        </details>
                      )}

                      {error && <p role="alert" className={styles.errorBox}>{error}</p>}

                      <button type="submit" className={styles.submitBtn} disabled={submitting}>
                        {submitting
                          ? '请稍候…'
                          : tab === 'login'
                            ? '登录诗境书斋'
                            : '注册并登录'}
                      </button>
                    </form>

                    <button
                      type="button"
                      className={styles.guestBtn}
                      disabled={submitting}
                      onClick={closeModal}
                    >
                      {isSignedIn ? '取消切换，使用当前账号' : '暂不登录，继续浏览'}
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

