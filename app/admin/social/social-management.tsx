'use client';

import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { AdminNavigation } from '../admin-navigation';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { InkMessage } from '@/app/plaza/chat/ink-stickers';
import type { ChatModeration, ChatMessage } from '@/lib/poetry/social-types';
import { socialPost, socialRequest } from '@/app/plaza/chat/social-client';
import styles from '../users/user-management.module.css';
import admin from './social-management.module.css';

export function SocialManagement() {
  const { loaded, user, refresh } = useShijingAuth();
  const gateOpen = useAccessCodeGateOpen();
  useEffect(() => {
    if (!loaded && gateOpen) void refresh();
  }, [gateOpen, loaded, refresh]);
  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <span>诗</span>诗境
        </Link>
        <nav aria-label="后台快捷导航">
          <Link href="/plaza/chat">诗友雅集</Link>
          <Link href="/admin/users">用户管理</Link>
          <ShijingAuthMenu compact />
        </nav>
      </header>
      {loaded && user?.role === 'admin' && <AdminNavigation />}
      <div className={admin.intro}>
        <h1>聊天管理</h1>
        <p>查看公开消息、处理聊天举报与管理禁言，点击栏目标题可展开或收起。</p>
      </div>
      {!loaded ? (
        <p>正在检查身份…</p>
      ) : user?.role === 'admin' ? (
        <ModerationQueue key={user.id} />
      ) : (
        <section className={styles.empty}>
          <p>请使用管理员账号登录。</p>
          <ShijingAuthMenu triggerLabel="管理员登录" />
        </section>
      )}
    </main>
  );
}

function ModerationSection({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <section className={admin.block} aria-label={title}>
      <h2 className={admin.sectionHeading}>
        <button
          type="button"
          className={admin.sectionToggle}
          id={`${id}-heading`}
          aria-expanded={open}
          aria-controls={`${id}-content`}
          onClick={() => setOpen((previous) => !previous)}
        >
          <span className={admin.sectionTitle}>
            {title}
            {count !== undefined && <span className={admin.count}>{count}</span>}
          </span>
          <span className={admin.toggleLabel}>
            {open ? '收起' : '展开'}
            <ChevronDown size={18} aria-hidden="true" className={admin.chevron} data-open={open} />
          </span>
        </button>
      </h2>
      <div
        id={`${id}-content`}
        className={admin.sectionContent}
        data-open={open}
        aria-labelledby={`${id}-heading`}
        aria-hidden={!open}
        inert={!open}
      >
        <div className={admin.sectionInner}>{children}</div>
      </div>
    </section>
  );
}

function ModerationQueue() {
  const [data, setData] = useState<ChatModeration | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await socialRequest<ChatModeration>('/api/admin/social'));
    } catch (error) {
      setError(error instanceof Error ? error.message : '管理页面暂不可用。');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function handle(action: Record<string, unknown>, confirmText?: string) {
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    setBusy(true);
    try {
      await socialPost(action, '/api/admin/social');
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : '操作未完成。');
    } finally {
      setBusy(false);
    }
  }
  function tools(message: ChatMessage, reportId?: string) {
    return (
      <div className={admin.actions}>
        <button
          disabled={busy}
          onClick={() =>
            void handle({ action: 'hide', messageId: message.id, reportId }, '确定隐藏这条消息吗？')
          }
        >
          隐藏消息
        </button>
        <button
          disabled={busy}
          onClick={() =>
            void handle(
              { action: 'mute', target: message.author.id },
              `确定禁言 ${message.author.displayName} 一小时吗？`,
            )
          }
        >
          禁言一小时
        </button>
      </div>
    );
  }
  return (
    <>
      <div className={admin.toolbar}>
        <button className={styles.secondary} disabled={busy} onClick={() => void load()}>
          刷新管理列表
        </button>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <ModerationSection title="待处理举报" count={data?.reports.length}>
        {data?.reports.length === 0 && <p>暂无举报。</p>}
        {data?.reports.map((report) => (
          <article key={report.id}>
            <header>
              {report.private ? '私聊举报' : '广场举报'} · {report.reporter.displayName} ·{' '}
              {report.reason}
            </header>
            <div className={admin.messageBody}>
              <strong>{report.message.author.displayName}</strong>{' '}
              <InkMessage text={report.message.text} />
            </div>
            {tools(report.message, report.id)}
            <button
              type="button"
              className={admin.dismiss}
              disabled={busy}
              onClick={() => void handle({ action: 'dismiss', reportId: report.id })}
            >
              关闭举报
            </button>
          </article>
        ))}
      </ModerationSection>
      <ModerationSection title="广场公开消息" count={data?.publicMessages.length}>
        {data?.publicMessages.length === 0 && <p>暂无公开消息。</p>}
        {data?.publicMessages.map((message) => (
          <article key={message.id}>
            <header>
              {message.author.displayName} · {new Date(message.createdAt).toLocaleString('zh-CN')}
            </header>
            <div className={admin.messageBody}>
              <InkMessage text={message.text} />
            </div>
            {tools(message)}
          </article>
        ))}
      </ModerationSection>
      <ModerationSection title="禁言管理" count={data?.mutes.length}>
        {data?.mutes.length === 0 && <p>暂无禁言用户。</p>}
        {data?.mutes.map((mute) => (
          <article key={mute.person.id}>
            <p>
              {mute.person.displayName} · {new Date(mute.until).toLocaleString('zh-CN')} 到期
            </p>
            <div className={admin.actions}>
              <button
                disabled={busy}
                onClick={() => void handle({ action: 'unmute', target: mute.person.id })}
              >
                解除禁言
              </button>
            </div>
          </article>
        ))}
      </ModerationSection>
    </>
  );
}
