'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Flag, MessageCircle, Phone, Send, Smile, UserPlus, Video } from 'lucide-react';
import { ShijingState } from '@/components/poetry/shijing-state';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { ChatMessage, ChatPerson, SocialSnapshot } from '@/lib/poetry/social-types';
import { CallCard } from './call-card';
import { socialPost, socialRequest } from './social-client';
import { usePeerCall } from './use-peer-call';
import styles from './chat.module.css';

import { stickers, InkMessage, token } from './ink-stickers';

function clock(date: string) {
  const d = new Date(date);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}
const empty: SocialSnapshot = { contacts: [], messages: [], call: null, mutedUntil: null };

export function ChatRoom() {
  const { user, loaded, authVersion } = useShijingAuth();
  return (
    <main className={styles.page} data-signed={!!user}>
      <header className={styles.hero}>
        <ShijingLink href="/plaza">
          <ArrowLeft size={16} /> 作品广场
        </ShijingLink>
        <h1>诗友雅集</h1>
      </header>
      {!loaded ? (
        <ShijingState kind="loading" title="正在核对登录状态…" />
      ) : user ? (
        <ChatWorkspace key={`${user.id}:${authVersion}`} id={user.id} />
      ) : (
        <section className={styles.signedOut}>
          <h2>与诗友相聚</h2>
          <p>登录后即可群聊、添加好友，或发起语音与视频通话。</p>
          <ShijingAuthMenu triggerLabel="登录诗境" />
        </section>
      )}
    </main>
  );
}

function ChatWorkspace({ id }: { id: string }) {
  const [room, setRoom] = useState<string | null>(null);
  const roomRef = useRef<string | null>(null);
  const latest = useRef(0);
  const [reading, setReading] = useState(true);
  const [network, setNetwork] = useState('');
  const stickerToggle = useRef<HTMLButtonElement>(null);
  const [snapshot, setSnapshot] = useState<SocialSnapshot>(empty);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [found, setFound] = useState<ChatPerson[] | null>(null);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [panel, setPanel] = useState(false);
  const [directory, setDirectory] = useState(true);
  const drafts = useRef(new Map<string | null, string>());
  const [seen, setSeen] = useState(new Map<string, string>());
  const searchSeq = useRef(0);
  const busy = useRef(false);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const messageList = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const sequence = ++latest.current;
    const selected = roomRef.current;
    try {
      const data = await socialRequest(
        `/api/poetry/social${selected ? `?room=${encodeURIComponent(selected)}` : ''}`,
      );
      if (sequence === latest.current) {
        setNetwork('');
        setSnapshot(data);
      }
    } catch (error) {
      if (sequence === latest.current)
        setNetwork(error instanceof Error ? error.message : '暂时无法读取聊天。');
    } finally {
      if (sequence === latest.current) setReading(false);
    }
  }, []);
  useEffect(() => {
    const cursor = latest;
    const events = new EventSource('/api/poetry/social/events');
    events.onmessage = () => {
      void refresh();
    };
    // Keep the selected room synchronized even if the connection is interrupted.
    const poll = window.setInterval(() => {
      if (events.readyState !== EventSource.OPEN) void refresh();
    }, 2500);
    void refresh();
    return () => {
      cursor.current++;
      window.clearInterval(poll);
      events.close();
    };
  }, [refresh]);

  function choose(next: string | null) {
    setDirectory(false);
    setFound(null);
    searchSeq.current++;
    setPeopleQuery('');
    setNotice('');
    setPanel(false);
    drafts.current.set(room, draft);
    if (room === next) return;
    setReading(true);
    roomRef.current = next;
    setRoom(next);
    setError('');
    setReporting(null);
    setDraft(drafts.current.get(next) ?? '');
    setSnapshot((previous) => ({ ...previous, messages: [] }));
    void refresh();
  }

  const contact = snapshot.contacts.find((item) => item.id === room);
  useEffect(() => {
    const last = contact?.lastId;
    if (contact && last && (!directory || !window.matchMedia('(max-width: 44rem)').matches))
      setSeen((prev) =>
        prev.get(contact.id) === last ? prev : new Map(prev).set(contact.id, last),
      );
  }, [contact, directory]);
  const lastMessage = snapshot.messages.at(-1)?.id;
  useEffect(() => {
    const list = messageList.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastMessage, room, directory]);

  const previousCall = useRef<SocialSnapshot['call']>(null);
  useEffect(() => {
    const previous = previousCall.current;
    previousCall.current = snapshot.call;
    if (previous && !snapshot.call)
      setNotice(previous.status === 'accepted' ? '通话已结束。' : '通话未接通。');
    if (snapshot.call && !previous) setPanel(false);
  }, [snapshot.call]);
  const call = usePeerCall(snapshot.call, refresh, setError);

  async function change(data: Record<string, unknown>, success?: string) {
    if (busy.current) return false;
    busy.current = true;
    setError('');
    setNotice('');
    try {
      await socialPost(data);
      if (success) setNotice(success);
      await refresh();
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : '暂时无法提交。');
      return false;
    } finally {
      busy.current = false;
    }
  }

  async function searchPeople(event: FormEvent) {
    event.preventDefault();
    const q = peopleQuery.trim();
    if (!q) {
      setError('请先输入诗友的用户名或昵称。');
      return;
    }
    setError('');
    try {
      const seq = ++searchSeq.current;
      const results = await socialRequest<ChatPerson[]>(
        `/api/poetry/social?user=${encodeURIComponent(q)}`,
      );
      if (seq === searchSeq.current) setFound(results);
    } catch (error) {
      setError(error instanceof Error ? error.message : '无法查找诗友。');
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (text && (await change({ action: 'message', target: room, text }))) {
      if (roomRef.current !== room) {
        if (drafts.current.get(room)?.trim() === text) drafts.current.delete(room);
        return;
      }
      setDraft((current) => (current.trim() === text ? '' : current));
    }
  }

  const connectionWarning = network ? (
    <div className={styles.error} role="alert">
      {network}{' '}
      <button type="button" className={styles.primary} onClick={() => void refresh()}>
        重新连接
      </button>
    </div>
  ) : null;
  return (
    <div className={styles.workspace} data-directory={directory && !snapshot.call && !call.busy}>
      <aside className={styles.contacts} aria-label="会话与好友">
        <h2>会话</h2>
        <button
          className={styles.roomButton}
          data-current={room === null}
          onClick={() => choose(null)}
        >
          <span className={styles.avatar}>
            <MessageCircle size={20} />
          </span>
          <span>
            广场群聊<small>所有诗友可见</small>
          </span>
        </button>
        <form onSubmit={(event) => void searchPeople(event)} className={styles.find}>
          <input
            aria-label="按用户名或昵称找好友"
            placeholder="用户名或昵称"
            maxLength={32}
            value={peopleQuery}
            onChange={(event) => {
              searchSeq.current++;
              setFound(null);
              setPeopleQuery(event.target.value);
            }}
          />
          <button type="submit" title="查找好友">
            <UserPlus size={17} />
            <span>找好友</span>
          </button>
        </form>
        <div className={styles.feedback}>
          {connectionWarning}
          {reading && !network && (
            <p role="status" className={styles.notice}>
              正在读取会话…
            </p>
          )}
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}
        </div>
        {found && (
          <div className={styles.found}>
            {!found.length && <p>没有找到该诗友。</p>}
            {found.map((person) => {
              const related = snapshot.contacts.find((contact) => contact.id === person.id);
              return (
                <div className={styles.person} key={person.id}>
                  <span>
                    {person.displayName}
                    <small>@{person.username}</small>
                  </span>
                  {related?.state === 'accepted' ? (
                    <button onClick={() => choose(person.id)}>私聊</button>
                  ) : related ? (
                    <small>申请中</small>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void change({ action: 'invite', target: person.id }, '好友申请已发送。')
                      }
                    >
                      加好友
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {snapshot.contacts
          .filter((item) => item.state !== 'accepted')
          .map((person) => (
            <div className={styles.person} key={person.id}>
              <span>
                {person.displayName}
                <small>{person.state === 'incoming' ? '请求成为好友' : '等待确认'}</small>
              </span>
              {person.state === 'incoming' && (
                <div className={styles.actions}>
                  <button onClick={() => void change({ action: 'accept', target: person.id })}>
                    同意
                  </button>
                  <button onClick={() => void change({ action: 'decline', target: person.id })}>
                    拒绝
                  </button>
                </div>
              )}
            </div>
          ))}
        <h2>好友私聊</h2>
        {!snapshot.contacts.some((c) => c.state === 'accepted') && (
          <p className={styles.empty}>查找诗友，互为好友后即可私聊和通话。</p>
        )}
        {snapshot.contacts
          .filter((item) => item.state === 'accepted')
          .map((person) => (
            <button
              type="button"
              className={styles.roomButton}
              key={person.id}
              data-current={room === person.id}
              onClick={() => choose(person.id)}
            >
              <span className={styles.avatar} aria-hidden="true">
                {Array.from(person.displayName)[0]}
              </span>
              <span className={styles.summary}>
                {person.displayName}
                <small>{person.preview ?? '@' + person.username}</small>
              </span>
              {person.activity && <time>{clock(person.activity)}</time>}
              {person.lastSender === person.id &&
                person.lastId !== seen.get(person.id) &&
                (room !== person.id || directory) && <i aria-label="新消息" />}
            </button>
          ))}
      </aside>
      <section className={styles.conversation} aria-label="聊天会话">
        <div className={styles.topbar}>
          <button
            className={styles.back}
            onClick={() => {
              setPanel(false);
              setDirectory(true);
            }}
            disabled={!!snapshot.call || call.busy}
          >
            <ArrowLeft size={16} />
            会话
          </button>
          <h2>
            {contact?.displayName ?? '广场群聊'}
            <small>{contact ? '私聊 · @' + contact.username : '公开讨论 · 请友善交流'}</small>
          </h2>
          {contact && (
            <div className={styles.actions}>
              <button
                disabled={call.busy || !!snapshot.call || !!snapshot.mutedUntil}
                onClick={() => void call.dial(contact.id, 'audio')}
              >
                <Phone size={17} />
                语音通话
              </button>
              <button
                disabled={call.busy || !!snapshot.call || !!snapshot.mutedUntil}
                onClick={() => void call.dial(contact.id, 'video')}
              >
                <Video size={17} />
                视频通话
              </button>
            </div>
          )}
        </div>
        {call.busy && !snapshot.call && (
          <p className={styles.notice} role="status">
            正在准备设备，请允许访问麦克风或摄像头…
          </p>
        )}
        {connectionWarning}
        {snapshot.call && <CallCard call={snapshot.call} controls={call} />}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
        {snapshot.mutedUntil && (
          <p className={styles.notice}>
            正在禁言，到 {new Date(snapshot.mutedUntil).toLocaleString('zh-CN')} 解除。
          </p>
        )}
        <div ref={messageList} className={styles.messages} role="log" aria-label="聊天消息">
          {!snapshot.messages.length &&
            !network &&
            (reading ? (
              <p className={styles.empty} role="status">
                正在读取消息…
              </p>
            ) : (
              <p className={styles.empty}>
                {contact ? '还没有消息，给好友打个招呼吧。' : '还没有群聊消息。'}
              </p>
            ))}
          {snapshot.messages.map((message) => (
            <article
              className={styles.message}
              data-mine={message.author.id === id}
              key={message.id}
            >
              <span className={styles.monogram} aria-hidden="true">
                {Array.from(message.author.displayName)[0]}
              </span>
              <header>
                <span>{message.author.id === id ? '我' : message.author.displayName}</span>
                <time dateTime={message.createdAt}>
                  {new Date(message.createdAt).toLocaleTimeString('zh-CN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
                {message.author.id !== id && (
                  <button
                    type="button"
                    aria-label={`举报 ${message.author.displayName} 的消息`}
                    title="举报"
                    onClick={() => {
                      setReporting(message);
                      setReason('');
                    }}
                  >
                    <Flag size={13} />
                  </button>
                )}
              </header>
              <p>
                <InkMessage text={message.text} />
              </p>
            </article>
          ))}
        </div>
        {reporting && (
          <form
            className={styles.compose}
            onSubmit={async (event) => {
              event.preventDefault();
              if (
                await change(
                  { action: 'report', messageId: reporting.id, reason },
                  '举报已交给管理员。',
                )
              )
                setReporting(null);
            }}
          >
            <label>
              举报原因
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
                maxLength={300}
              />
            </label>
            <div className={styles.actions}>
              <button className={styles.primary}>提交举报</button>
              <button type="button" onClick={() => setReporting(null)}>
                取消
              </button>
            </div>
          </form>
        )}
        <form
          className={styles.compose}
          onKeyDown={(event) => {
            if (panel && event.key === 'Escape') {
              event.preventDefault();
              setPanel(false);
              stickerToggle.current?.focus();
            }
          }}
          onSubmit={(event) => void send(event)}
        >
          {panel && (
            <div className={styles.stickers} aria-label="墨团表情包" role="group">
              {stickers.map((name) => (
                <button
                  key={name}
                  type="button"
                  disabled={!!snapshot.mutedUntil}
                  aria-label={'发送表情：' + name}
                  onClick={async () => {
                    if (await change({ action: 'message', target: room, text: token(name) }))
                      setPanel(false);
                  }}
                >
                  <InkMessage text={token(name)} />
                </button>
              ))}
            </div>
          )}
          <div className={styles.entry}>
            <button
              type="button"
              ref={stickerToggle}
              className={styles.smile}
              aria-label="表情包"
              title="表情包"
              aria-expanded={panel}
              onClick={() => setPanel(!panel)}
            >
              <Smile size={24} />
            </button>
            <input
              aria-label="聊天消息"
              placeholder={room ? '给好友发消息…' : '发送到公开群聊…'}
              onFocus={() => setPanel(false)}
              value={draft}
              maxLength={1000}
              onChange={(event) => setDraft(event.target.value)}
            />
            <button className={styles.primary} disabled={!draft.trim() || !!snapshot.mutedUntil}>
              <Send size={17} /> 发送
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
