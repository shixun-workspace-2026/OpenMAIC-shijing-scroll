'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, History, Plus, Send, X } from 'lucide-react';
import Link from 'next/link';
import remarkCjkFriendly from 'remark-cjk-friendly';
import { defaultRemarkPlugins, Streamdown } from 'streamdown';
import { AiEvidenceDrawer } from '@/components/poetry/ai-evidence-drawer';
import {
  POET_QUESTION_LIMIT,
  type PoetThread,
  type PoetThreadSummary,
} from '@/lib/poetry/poet-conversations';
import type { getScrollPoet } from '@/lib/poetry/scroll-poets';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import styles from './poet-chat.module.css';

type Poet = NonNullable<ReturnType<typeof getScrollPoet>>;
const markdownPlugins = [remarkCjkFriendly, ...Object.values(defaultRemarkPlugins)];
const blockedMarkdownElements = ['img', 'iframe', 'audio', 'video'];

async function requestChat<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, cache: 'no-store' });
  const data = await response.json().catch(() => null);
  if (response.ok && data) return data as T;
  const message =
    typeof data?.error === 'string'
      ? data.error
      : response.status === 401
        ? '登录状态已失效，请重新登录。'
        : '暂时无法连接对话服务，请稍后重试。';
  throw new Error(message);
}

function errorText(error: unknown) {
  if (error instanceof TypeError) return '暂时无法连接对话服务，请稍后重试。';
  return error instanceof Error ? error.message : '请求失败，请稍后重试。';
}

export function PoetChat({ poet }: { poet: Poet }) {
  const authVersion = useShijingAuth((state) => state.authVersion);
  return (
    <main className={styles.page} lang="zh-CN">
      <header className={styles.header}>
        <div className={styles.identity}>
          <Link
            href="/poets/chat"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              marginRight: '10px',
              padding: '4px 10px',
              borderRadius: '999px',
              border: '1px solid rgba(116, 94, 68, 0.25)',
              background: '#fcfaf4',
              color: '#203f39',
              fontSize: '0.82rem',
              textDecoration: 'none',
            }}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            全部诗人
          </Link>
          <h1>{poet.name}</h1>
          <span>{poet.dynasty} · AI 对谈</span>
        </div>
      </header>
      <PoetChatSurface key={`${poet.slug}:${authVersion}`} poet={poet} />
    </main>
  );
}

function PoetChatSurface({ poet }: { poet: Poet }) {
  const endpoint = `/api/poets/${poet.slug}`;
  const [threads, setThreads] = useState<PoetThreadSummary[]>([]);
  const [thread, setThread] = useState<PoetThread | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const historyButton = useRef<HTMLButtonElement>(null);
  const drawerClose = useRef<HTMLButtonElement>(null);
  const operation = useRef<AbortController | null>(null);
  const historyRequest = useRef<AbortController | null>(null);
  const busy = !!pending || openingId !== null;

  const loadHistory = useCallback(async () => {
    historyRequest.current?.abort();
    const controller = new AbortController();
    historyRequest.current = controller;
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const data = await requestChat<{ threads: PoetThreadSummary[] }>(endpoint, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setThreads(data.threads);
    } catch (failure) {
      if (!controller.signal.aborted) setHistoryError(errorText(failure));
    } finally {
      if (!controller.signal.aborted) setHistoryLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    void loadHistory();
    return () => {
      historyRequest.current?.abort();
      operation.current?.abort();
    };
  }, [loadHistory]);

  useEffect(() => {
    const node = transcript.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [thread, pending]);

  useEffect(() => {
    if (drawerOpen) drawerClose.current?.focus();
  }, [drawerOpen]);

  function closeDrawer() {
    setDrawerOpen(false);
    historyButton.current?.focus();
  }

  async function openThread(id: string) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setOpeningId(id);
    setError('');
    setDrawerOpen(false);
    try {
      const data = await requestChat<{ thread: PoetThread }>(`${endpoint}?thread=${id}`, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setThread(data.thread);
        setDraft('');
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorText(failure));
    } finally {
      if (operation.current === controller) operation.current = null;
      if (!controller.signal.aborted) setOpeningId(null);
    }
  }

  function newThread() {
    if (operation.current) return;
    setThread(null);
    setDraft('');
    setError('');
    setDrawerOpen(false);
    input.current?.focus();
  }

  async function sendQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || operation.current || historyLoading || historyError) return;

    const controller = new AbortController();
    operation.current = controller;
    setPending(content);
    setError('');
    try {
      const data = await requestChat<{ thread: PoetThread }>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, threadId: thread?.id }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const { id, title, updatedAt } = data.thread;
      setThread(data.thread);
      setThreads((previous) => [
        { id, title, updatedAt },
        ...previous.filter((entry) => entry.id !== id),
      ]);
      setDraft('');
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorText(failure));
    } finally {
      if (operation.current === controller) operation.current = null;
      if (!controller.signal.aborted) {
        setPending('');
        requestAnimationFrame(() => input.current?.focus());
      }
    }
  }

  const conversationStarted = !!thread?.messages.length || !!pending;
  const starterQuestions = [`《${poet.work}》这一句写了什么？`, '读这一句时，你会在哪里停顿？'];

  return (
    <div className={styles.layout}>
      {drawerOpen && (
        <button
          type="button"
          aria-label="关闭历史面板"
          className={styles.scrim}
          tabIndex={-1}
          onClick={closeDrawer}
        />
      )}
      <aside
        id="poet-history"
        aria-label="对话历史"
        className={`${styles.sidebar} ${drawerOpen ? styles.drawerOpen : ''}`}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && drawerOpen) closeDrawer();
        }}
      >
        <div className={styles.sidebarTitle}>
          <h2>对话历史</h2>
          <button
            type="button"
            className={styles.closeDrawer}
            aria-label="关闭历史"
            ref={drawerClose}
            onClick={closeDrawer}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        <button type="button" className={styles.newThread} onClick={newThread} disabled={busy}>
          <Plus size={17} aria-hidden="true" />
          新对话
        </button>
        <div className={styles.threadList}>
          {historyLoading && <p role="status">正在读取历史…</p>}
          {historyError && (
            <>
              <p role="alert">{historyError}</p>
              <button type="button" onClick={() => void loadHistory()}>
                重新读取
              </button>
            </>
          )}
          {!historyLoading && !historyError && threads.length === 0 && <p>暂无历史对话</p>}
          {threads.map((item) => (
            <button
              type="button"
              key={item.id}
              disabled={busy}
              aria-current={thread?.id === item.id ? 'true' : undefined}
              onClick={() => void openThread(item.id)}
            >
              <span>{item.title}</span>
              <time dateTime={item.updatedAt}>
                {new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(
                  new Date(item.updatedAt),
                )}
              </time>
            </button>
          ))}
        </div>
      </aside>

      <section className={styles.chat} aria-label={`与${poet.name}对谈`}>
        <div className={styles.mobileToolbar}>
          <button
            type="button"
            ref={historyButton}
            aria-expanded={drawerOpen}
            aria-controls="poet-history"
            onClick={() => setDrawerOpen(true)}
          >
            <History size={17} aria-hidden="true" /> 历史
          </button>
          <button type="button" disabled={busy} onClick={newThread}>
            <Plus size={17} aria-hidden="true" /> 新对话
          </button>
        </div>
        <div className={styles.messageStage}>
          <div
            aria-hidden="true"
            className={styles.art}
            style={{ backgroundImage: `url("/poetry/scroll/poets/${poet.slug}.webp")` }}
          />
          <div className={styles.transcript} ref={transcript} role="log" aria-live="polite">
            {openingId ? (
              <p className={styles.status} role="status">
                正在打开这段对话…
              </p>
            ) : (
              <>
                {!conversationStarted && (
                  <div className={styles.intro}>
                    <blockquote>{poet.verse}</blockquote>
                    <cite>《{poet.work}》</cite>
                    <div className={styles.starters}>
                      {starterQuestions.map((prompt) => (
                        <button
                          type="button"
                          key={prompt}
                          onClick={() => {
                            setDraft(prompt);
                            input.current?.focus();
                          }}
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {thread?.messages.map((message) => (
                  <div
                    className={`${styles.message} ${message.role === 'user' ? styles.question : ''}`}
                    key={message.id}
                  >
                    <span className={styles.speaker}>
                      {message.role === 'user' ? '我' : poet.name}
                    </span>
                    {message.role === 'user' ? (
                      <p className={styles.plain}>{message.content}</p>
                    ) : (
                      <>
                        <Streamdown
                          mode="static"
                          className={styles.markdown}
                          remarkPlugins={markdownPlugins}
                          skipHtml
                          disallowedElements={blockedMarkdownElements}
                          controls={false}
                        >
                          {message.content}
                        </Streamdown>
                        <AiEvidenceDrawer
                          traceId={message.traceId}
                          model={message.model}
                          evidence={message.evidence}
                        />
                      </>
                    )}
                  </div>
                ))}
                {pending && (
                  <>
                    <div className={`${styles.message} ${styles.question}`}>
                      <span className={styles.speaker}>我</span>
                      <p className={styles.plain}>{pending}</p>
                    </div>
                    <p className={styles.status} role="status">
                      {poet.name}正在作答…
                    </p>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        <form className={styles.composer} onSubmit={(event) => void sendQuestion(event)}>
          <div className={styles.composerRow}>
            <textarea
              ref={input}
              value={draft}
              maxLength={POET_QUESTION_LIMIT}
              rows={2}
              readOnly={!!pending}
              aria-label="输入问题"
              placeholder={`想问${poet.name}什么？`}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button
              type="submit"
              disabled={!draft.trim() || busy || historyLoading || !!historyError}
              aria-label="发送问题"
            >
              <Send size={18} aria-hidden="true" />
            </button>
          </div>
          {error ? (
            <p className={styles.error} role="alert">
              {error}{' '}
              <Link href={'/poets/' + encodeURIComponent(poet.name)}>读{poet.name}的小传与诗作</Link>
            </p>
          ) : (
            <p className={styles.note}>AI 角色演绎。诗句、典故与史实请以可靠资料为准。</p>
          )}
          {historyError && (
            <p className={styles.error} role="alert">
              {historyError}{' '}
              <button type="button" onClick={() => void loadHistory()}>
                重试
              </button>
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
