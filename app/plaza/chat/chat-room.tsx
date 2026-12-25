'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, MessageCircle, Phone, Search, UserPlus, Video, X } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { RoomFeed } from './room-feed';
import { Composer } from './composer';
import { ShareDraft } from './share-draft';
import { useRoomDelivery } from './use-room-delivery';
import { ShijingState } from '@/components/poetry/shijing-state';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { ChatMessage, ChatPerson, SocialSnapshot } from '@/lib/poetry/social-types';
import { CallCard } from './call-card';
import { socialPost, socialRequest } from './social-client';
import { usePeerCall } from './use-peer-call';
import { chatSharePreview } from '@/lib/poetry/chat-share';
import styles from './chat.module.css';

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
          <div>
            <h2>海内存知己，天涯若比邻。</h2>
            <p>在群聊中共赏一首诗，或加一位诗友，私下文字、语音或视频交流。</p>
            <div className={styles.guestActions}>
              <ShijingAuthMenu triggerLabel="登录诗境" />
              <ShijingLink href="/poems">先去选诗 →</ShijingLink>
            </div>
          </div>
          <figure>
            <span>元 · 黄公望《富春山居图》局部</span>
          </figure>
        </section>
      )}
    </main>
  );
}

function ChatWorkspace({ id }: { id: string }) {
  const params = useSearchParams();
  const rawPoem = params.get('poem'),
    rawWork = params.get('work');
  const poem = rawPoem && /^cp-[a-f0-9]{24}$/.test(rawPoem) ? rawPoem : null;
  const work = rawWork && /^pub_[a-f0-9]{24}$/.test(rawWork) ? rawWork : null;
  const share = poem ?? work;
  const startingView = params.get('view');
  const [room, setRoom] = useState<string | null>(null);
  const roomRef = useRef<string | null>(null);
  const latest = useRef(0);
  const [reading, setReading] = useState(true);
  const [network, setNetwork] = useState('');
  const editor = useRef<HTMLTextAreaElement>(null);
  const finder = useRef<HTMLInputElement>(null);
  const pin = useRef(true);
  const [searching, setSearching] = useState(false);
  const [finding, setFinding] = useState(false);
  const [person, setPerson] = useState<ChatPerson | null>(null);
  const limit = useRef(100);
  const [historyLimit, setHistoryLimit] = useState(100);
  const [directory, setDirectory] = useState(!share && startingView !== 'group');
  const [seen, setSeen] = useState<Map<string, string>>(() => {
    try {
      return new Map(JSON.parse(localStorage.getItem('shijing.read.v1.' + id) ?? '[]'));
    } catch {
      return new Map();
    }
  });
  const [snapshot, setSnapshot] = useState<SocialSnapshot>(empty);
  const [error, setError] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [found, setFound] = useState<ChatPerson[] | null>(null);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const searchSeq = useRef(0);
  const busy = useRef(false);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const refresh = useCallback(async () => {
    const sequence = ++latest.current;
    const selected = roomRef.current;
    const query = new URLSearchParams({ limit: String(limit.current) });
    if (selected) query.set('room', selected);
    try {
      const data = await socialRequest('/api/poetry/social?' + query.toString());
      if (sequence !== latest.current) return;
      if (data.viewerId && data.viewerId !== id) {
        setSnapshot(empty);
        setNetwork('当前账号已更换，请刷新页面。');
        void useShijingAuth.getState().refresh();
        return;
      }
      setNetwork('');
      setSnapshot(data);
    } catch (error) {
      if (sequence === latest.current)
        setNetwork(error instanceof Error ? error.message : '暂时无法读取聊天。');
    } finally {
      if (sequence === latest.current) setReading(false);
    }
  }, [id]);
  useEffect(() => {
    const cursor = latest;
    let scheduled = 0;
    const schedule = () => {
      if (scheduled) return;
      scheduled = window.setTimeout(() => {
        scheduled = 0;
        void refresh();
      }, 70);
    };
    const events =
      typeof EventSource === 'function' ? new EventSource('/api/poetry/social/events') : null;
    if (events) events.onmessage = schedule;
    const poll = window.setInterval(() => {
      if (!events || events.readyState !== EventSource.OPEN) schedule();
    }, 3500);
    window.addEventListener('online', schedule);
    window.addEventListener('focus', schedule);
    void refresh();
    return () => {
      cursor.current++;
      window.clearInterval(poll);
      window.clearTimeout(scheduled);
      events?.close();
      window.removeEventListener('online', schedule);
      window.removeEventListener('focus', schedule);
    };
  }, [refresh]);
  const delivery = useRoomDelivery(id, room, refresh);
  const preview = (target: string | null, base: string) => {
    const box = delivery.boxes.get(target);
    if (box?.pending?.error) return '[待重试] ' + chatSharePreview(box.pending.text);
    if (box?.pending) return '[发送中] ' + chatSharePreview(box.pending.text);
    if (box?.draft) return '[草稿] ' + chatSharePreview(box.draft);
    return chatSharePreview(base);
  };
  useEffect(() => {
    if (startingView === 'friends') finder.current?.focus();
  }, [startingView]);

  function choose(next: string | null) {
    setDirectory(false);
    setFound(null);
    searchSeq.current++;
    setFinding(false);
    setPeopleQuery('');
    setNotice('');
    setPerson(null);
    setSearching(false);
    setReporting(null);
    if (room === next) return;
    setReading(true);
    roomRef.current = next;
    limit.current = 100;
    pin.current = true;
    setHistoryLimit(100);
    setRoom(next);
    setError('');
    setSnapshot((previous) => ({ ...previous, messages: [], hasMore: false }));
    void refresh();
  }
  const contact = snapshot.contacts.find((item) => item.id === room);
  const personContact = snapshot.contacts.find((c) => c.id === person?.id);
  const group = snapshot.groupLatest;
  const groupPreview = group
    ? (group.author.id === id ? '我' : group.author.displayName) + '：' + chatSharePreview(group.text)
    : '所有诗友可见';
  const read = useCallback(() => {
    if (
      document.hidden ||
      searching ||
      !pin.current ||
      (directory && window.matchMedia('(max-width: 44rem)').matches)
    )
      return;
    const last = snapshot.messages.at(-1)?.id;
    if (!last) return;
    const key = room ?? ':group';
    setSeen((previous) => {
      if (previous.get(key) === last) return previous;
      const next = new Map(previous).set(key, last);
      try {
        localStorage.setItem('shijing.read.v1.' + id, JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  }, [directory, id, room, searching, snapshot.messages, pin]);
  useEffect(() => {
    const timer = requestAnimationFrame(read);
    document.addEventListener('visibilitychange', read);
    return () => {
      cancelAnimationFrame(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [read]);

  const previousCall = useRef<SocialSnapshot['call']>(null);
  useEffect(() => {
    const previous = previousCall.current;
    previousCall.current = snapshot.call;
    if (previous && !snapshot.call)
      setNotice(previous.status === 'accepted' ? '通话已结束。' : '通话未接通。');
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
    const seq = ++searchSeq.current;
    setFinding(true);
    try {
      const results = await socialRequest<ChatPerson[]>(
        `/api/poetry/social?user=${encodeURIComponent(q)}`,
      );
      if (seq === searchSeq.current) setFound(results);
    } catch (error) {
      if (seq === searchSeq.current)
        setError(error instanceof Error ? error.message : '无法查找诗友。');
    } finally {
      if (seq === searchSeq.current) setFinding(false);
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
          <span className={styles.summary}>
            广场群聊<small>{preview(null, groupPreview)}</small>
          </span>
          {group && <time>{clock(group.createdAt)}</time>}
          {group && group.author.id !== id && group.id !== seen.get(':group') && (
            <i aria-label="新消息" />
          )}
        </button>
        <form onSubmit={(event) => void searchPeople(event)} className={styles.find}>
          <input
            ref={finder}
            type="search"
            aria-label="按用户名或昵称找好友"
            placeholder="用户名或昵称"
            maxLength={32}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                searchSeq.current++;
                setFinding(false);
                setFound(null);
                setPeopleQuery('');
              }
            }}
            value={peopleQuery}
            onChange={(event) => {
              searchSeq.current++;
              setFinding(false);
              setFound(null);
              setPeopleQuery(event.target.value);
            }}
          />
          <button type="submit" title="查找好友" disabled={finding}>
            <UserPlus size={17} />
            <span>{finding ? '查找中' : '找好友'}</span>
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
            <button
              type="button"
              aria-label="关闭好友搜索"
              className={styles.reset}
              onClick={() => {
                setPeopleQuery('');
                setFound(null);
                finder.current?.focus();
              }}
            >
              <X size={15} />
            </button>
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
                  ) : related?.state === 'incoming' ? (
                    <button
                      type="button"
                      onClick={() =>
                        void change({ action: 'accept', target: person.id }, '已成为好友。')
                      }
                    >
                      同意申请
                    </button>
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
        {snapshot.contacts.some((c) => c.state !== 'accepted') && <h2>好友申请</h2>}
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
                <small>{preview(person.id, person.preview ?? '@' + person.username)}</small>
              </span>
              {person.activity && <time>{clock(person.activity)}</time>}
              {person.lastSender === person.id && person.lastId !== seen.get(person.id) && (
                <i aria-label="新消息" />
              )}
            </button>
          ))}
      </aside>
      <section className={styles.conversation} aria-label="聊天会话">
        <div className={styles.topbar}>
          <button
            className={styles.back}
            onClick={() => {
              setSearching(false);
              setPerson(null);
              setReporting(null);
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
          <button
            type="button"
            className={styles.searchToggle}
            aria-label="查找聊天记录"
            aria-expanded={searching}
            title="查找聊天记录"
            onClick={() => setSearching(!searching)}
          >
            <Search size={18} />
          </button>
          {contact && (
            <div className={styles.actions}>
              <button
                aria-label="语音通话"
                disabled={call.busy || !!snapshot.call || !!snapshot.mutedUntil}
                onClick={() => void call.dial(contact.id, 'audio')}
              >
                <Phone size={17} />
                语音通话
              </button>
              <button
                aria-label="视频通话"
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
        {person && (
          <div className={styles.personCard}>
            <span>
              {person.displayName}
              <small>@{person.username}</small>
            </span>
            {personContact?.state === 'accepted' ? (
              <button className={styles.primary} onClick={() => choose(person.id)}>
                私聊
              </button>
            ) : personContact?.state === 'incoming' ? (
              <button
                className={styles.primary}
                onClick={() => void change({ action: 'accept', target: person.id }, '已成为好友。')}
              >
                同意申请
              </button>
            ) : personContact ? (
              <span>申请中</span>
            ) : (
              <button
                className={styles.primary}
                disabled={!!snapshot.mutedUntil}
                onClick={() =>
                  void change({ action: 'invite', target: person.id }, '好友申请已发送。')
                }
              >
                加好友
              </button>
            )}
            <button aria-label="关闭诗友资料" onClick={() => setPerson(null)}>
              <X size={16} />
            </button>
          </div>
        )}
        <RoomFeed
          key={room ?? ':group'}
          id={id}
          group={!room}
          messages={snapshot.messages}
          directory={directory}
          hasMore={!!snapshot.hasMore}
          limit={historyLimit}
          reading={reading}
          searching={searching}
          onCloseSearch={() => setSearching(false)}
          onReport={(message) => {
            setReporting(message);
            setReason('');
            setPerson(null);
          }}
          onPerson={setPerson}
          pin={pin}
          onRead={read}
          onQuote={(text) => {
            if (delivery.insert(room, text, true)) {
              editor.current?.focus();
            } else setError('草稿过长，删减后再引用。');
          }}
          onOlder={() => {
            limit.current = Math.min(500, limit.current + 100);
            setHistoryLimit(limit.current);
            setReading(true);
            void refresh();
          }}
        />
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
              举报原因 · 管理员将查看这条消息及原因
              <input
                autoFocus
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
        {!room && share && (
          <ShareDraft key={share} poem={poem} work={work} insert={delivery.insert} />
        )}
        <Composer
          key={(room ?? ':group') + String(directory)}
          delivery={delivery}
          editor={editor}
          muted={!!snapshot.mutedUntil}
          group={!room}
          locked={(!!snapshot.viewerId && snapshot.viewerId !== id) || (!!room && !contact)}
          onSent={(sticker) => {
            pin.current = true;
            setSearching(false);
            if (!room && !sticker && share)
              history.replaceState(null, '', '/plaza/chat?view=group');
          }}
        />
      </section>
    </div>
  );
}
