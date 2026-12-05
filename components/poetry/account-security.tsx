'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import styles from './account-security.module.css';

export function AccountSecurity({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const identity = useRef({
    id: useShijingAuth.getState().user?.id,
    version: useShijingAuth.getState().authVersion,
  });
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = () =>
    identity.current.id === useShijingAuth.getState().user?.id &&
    identity.current.version === useShijingAuth.getState().authVersion;
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !current()) return;
    if (password !== confirmation) {
      setError('两次输入的新密码不一致。');
      return;
    }
    if (password === currentPassword) {
      setError('新密码需要与当前密码不同。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ currentPassword, password }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(typeof data?.error === 'string' ? data.error : '密码修改失败，请重试。');
      if (!current()) return;
      setCurrentPassword('');
      setPassword('');
      setConfirmation('');
      await useShijingAuth.getState().refresh();
      toast.success('密码已更新，请重新登录。');
      onSuccess();
    } catch (error) {
      if (current()) setError(error instanceof Error ? error.message : '密码修改失败。');
    } finally {
      if (current()) setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      aria-labelledby="account-password-title"
    >
      <form onSubmit={submit}>
        <header className={styles.header}>
          <h2 id="account-password-title">
            <KeyRound size={20} />
            修改密码
          </h2>
          <button type="button" aria-label="关闭修改密码" disabled={busy} onClick={onClose}>
            <X size={19} />
          </button>
        </header>
        <p className={styles.hint}>修改后，所有设备需要使用新密码重新登录。</p>
        <label className={styles.field}>
          当前密码
          <input
            autoFocus
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            required
            maxLength={72}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </label>
        <label className={styles.field}>
          新密码
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            required
            minLength={6}
            maxLength={72}
            placeholder="6–72 位"
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className={styles.field}>
          确认新密码
          <input
            type="password"
            autoComplete="new-password"
            value={confirmation}
            required
            minLength={6}
            maxLength={72}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </label>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <footer className={styles.actions}>
          <button type="button" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? '正在保存…' : '更新密码'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
