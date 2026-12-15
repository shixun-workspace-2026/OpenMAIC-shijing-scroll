'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { AdminNavigation } from '../admin-navigation';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { InkMessage } from '@/app/plaza/chat/ink-stickers';
import type { ChatModeration, ChatMessage } from '@/lib/poetry/social-types';
import { socialPost, socialRequest } from '@/app/plaza/chat/social-client';
import styles from '@/app/plaza/chat/chat.module.css';
import admin from './social-management.module.css';

export function SocialManagement() {
  const { loaded, user, refresh } = useShijingAuth();
  const gateOpen = useAccessCodeGateOpen();
  useEffect(() => {
    if (!loaded && gateOpen) void refresh();
  }, [gateOpen, loaded, refresh]);
  return (
    <main className={styles.page}>
      <div className={admin.container}>
        <AdminNavigation />
        <h1>聊天管理</h1>
        {!loaded ? <p>正在检查身份…</p> : user?.role === 'admin' ? <ModerationQueue key={user.id} /> : (
          <section className={styles.signedOut}><p>请使用管理员账号登录。</p><ShijingAuthMenu triggerLabel="管理员登录" /></section>
        )}
      </div>
    </main>
  );
}

function ModerationQueue() {
  const [data, setData] = useState<ChatModeration | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try { setData(await socialRequest<ChatModeration>('/api/admin/social')); }
    catch (error) { setError(error instanceof Error ? error.message : '管理页面暂不可用。'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function handle(action: Record<string, unknown>, confirmText?: string) {
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    setBusy(true);
    try {
      await socialPost(action, '/api/admin/social');
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : '操作未完成。');
    } finally { setBusy(false); }
  }
  function tools(message: ChatMessage, reportId?: string) {
    return (
      <div className={styles.actions}>
        <button disabled={busy} onClick={() => void handle({ action: 'hide', messageId: message.id, reportId }, '确定隐藏这条消息吗？')}>隐藏消息</button>
        <button disabled={busy} onClick={() => void handle({ action: 'mute', target: message.author.id }, `确定禁言 ${message.author.displayName} 一小时吗？`)}>禁言一小时</button>
      </div>
    );
  }
  return (
    <>
      <div className={styles.actions}><button disabled={busy} onClick={() => void load()}>刷新管理列表</button></div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <section className={admin.block} aria-label="待处理举报">
        <h2>待处理举报</h2>
        {data?.reports.length === 0 && <p>暂无举报。</p>}
        {data?.reports.map(report => (
          <article key={report.id}>
            <header>{report.private ? '私聊举报' : '广场举报'} · {report.reporter.displayName} · {report.reason}</header>
            <p><strong>{report.message.author.displayName}</strong> <InkMessage text={report.message.text} /></p>
            {tools(report.message, report.id)}
            <button type="button" className={admin.dismiss} disabled={busy} onClick={() => void handle({ action: 'dismiss', reportId: report.id })}>关闭举报</button>
          </article>
        ))}
      </section>
      <section className={admin.block} aria-label="广场公开消息">
        <h2>广场公开消息</h2>
        {data?.publicMessages.length === 0 && <p>暂无公开消息。</p>}
        {data?.publicMessages.map(message => (
          <article key={message.id}>
            <header>{message.author.displayName} · {new Date(message.createdAt).toLocaleString('zh-CN')}</header>
            <p><InkMessage text={message.text} /></p>{tools(message)}
          </article>
        ))}
      </section>
      <section className={admin.block} aria-label="禁言管理">
        <h2>禁言管理</h2>
        {data?.mutes.length === 0 && <p>暂无禁言用户。</p>}
        {data?.mutes.map(mute => (
          <article key={mute.person.id}>
            <p>{mute.person.displayName} · {new Date(mute.until).toLocaleString('zh-CN')} 到期</p>
            <div className={styles.actions}><button disabled={busy} onClick={() => void handle({ action: 'unmute', target: mute.person.id })}>解除禁言</button></div>
          </article>
        ))}
      </section>
    </>
  );
}
