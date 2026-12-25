'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Search,
  UserMinus,
  UserPen,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { RoomFeed } from './room-feed';
import { Composer, type ActiveQuote } from './composer';
import { ShareDraft } from './share-draft';
import { useRoomDelivery } from './use-room-delivery';
import { ShijingState } from '@/components/poetry/shijing-state';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { ShijingLink } from '@/components/poetry/shijing-link';
import {
  displayNameWithRemark,
  parseImageToken,
  parseQuoteMessage,
  parseVoiceToken,
  summarizeSocialMessage,
} from '@/lib/poetry/social-message-format';
import { buildProfileTraits } from '@/lib/poetry/user-profile';
import { normalizeLearnerAvatar } from '@/lib/poetry/yunjian';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { ChatContact, ChatMessage, ChatPerson, SocialSnapshot } from '@/lib/poetry/social-types';
import { CallCard } from './call-card';
import { socialPost, socialRequest } from './social-client';
import { usePeerCall } from './use-peer-call';
import styles from './chat.module.css';

function clock(date: string) {
  const d = new Date(date);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

function badgeCount(n: number) {
  if (n <= 0) return '';
  return n > 99 ? '99+' : String(n);
}

const empty: SocialSnapshot = {
  contacts: [],
  messages: [],
  call: null,
  mutedUntil: null,
  groupUnreadCount: 0,
};

export function ChatRoom() {
  const { user, loaded, authVersion } = useShijingAuth();
  return (
    <main className={styles.page} data-signed={!!user}>
      <header className={styles.hero}>
        <ShijingLink href="/plaza">
          <ArrowLeft size={16} /> 作品广场
        </ShijingLink>
        <h1>诗友雅集</h1>
        {user && (
          <ShijingLink href="/mine" className={styles.heroStudyLink}>
            我的书斋
          </ShijingLink>
        )}
      </header>
      {!loaded ? (
        <ShijingState kind="loading" title="正在核对登录状态…" />
      ) : user ? (
        <ChatWorkspace key={`${user.id}:${authVersion}`} id={user.id} />
      ) : (
        <section className={styles.signedOut}>
          <div>
            <h2>海内存知己，天涯若比邻。</h2>
            <p>在群聊中共赏一首诗，或凭诗号结识同好，支持私聊、发图、语音条与实时音视频通话。</p>
            <div className={styles.guestSampleBox} aria-label="旁听雅集示例">
              <span className={styles.guestSampleTag}>旁听雅集 · 广场群聊一瞥</span>
              <p>
                <strong>青衫客</strong>：方才重读张继《枫桥夜泊》，「夜半钟声到客船」的「到」字最见寒夜寂静。
              </p>
              <p>
                <strong>松烟书生</strong>：推荐去「诗境舆图」看看寒山寺与姑苏城，再听一听云间先生的朗诵停顿！
              </p>
            </div>
            <div className={styles.guestActions}>
              <ShijingAuthMenu triggerLabel="登录加入雅集" />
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
  const { user: currentUser } = useShijingAuth();
  const params = useSearchParams();
  const rawPoem = params.get('poem'),
    rawWork = params.get('work');
  const poem = rawPoem && /^cp-[a-f0-9]{24}$/.test(rawPoem) ? rawPoem : null;
  const work = rawWork && /^pub_[a-f0-9]{24}$/.test(rawWork) ? rawWork : null;
  const share = poem ?? work;
  const startingView = params.get('view');

  const [navTab, setNavTab] = useState<'chats' | 'contacts'>(
    startingView === 'friends' ? 'contacts' : 'chats',
  );
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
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
  const [editingRemark, setEditingRemark] = useState(false);
  const [remarkDraft, setRemarkDraft] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [activeQuote, setActiveQuote] = useState<ActiveQuote | null>(null);
  const [recalledDrafts, setRecalledDrafts] = useState<Map<string, string>>(() => new Map());

  const limit = useRef(100);
  const [historyLimit, setHistoryLimit] = useState(100);
  const [directory, setDirectory] = useState(!share && startingView !== 'group');
  const [copiedId, setCopiedId] = useState('');
  const [snapshot, setSnapshot] = useState<SocialSnapshot>(empty);
  const [error, setError] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [chatFilter, setChatFilter] = useState('');
  const [found, setFound] = useState<ChatPerson[] | null>(null);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const searchSeq = useRef(0);
  const busy = useRef(false);
  const lastReadSentRef = useRef<Map<string, string>>(new Map());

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
    } catch (err) {
      if (sequence === latest.current) {
        // If current friend was removed, cleanly return to group chat
        if (selected && err instanceof Error && err.message.includes('先成为好友')) {
          roomRef.current = null;
          setRoom(null);
          setNotice('已不再是好友关系，已返回广场群聊。');
          void refresh();
          return;
        }
        setNetwork(err instanceof Error ? err.message : '暂时无法读取聊天。');
      }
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
    if (box?.pending?.error) return '[待重试] ' + summarizeSocialMessage(box.pending.text);
    if (box?.pending) return '[发送中] ' + summarizeSocialMessage(box.pending.text);
    if (box?.draft) return '[草稿] ' + box.draft;
    return base;
  };

  useEffect(() => {
    if (startingView === 'friends') finder.current?.focus();
  }, [startingView]);

  const acceptedContacts = useMemo(
    () => snapshot.contacts.filter((item) => item.state === 'accepted'),
    [snapshot.contacts],
  );
  const incomingContacts = useMemo(
    () => snapshot.contacts.filter((item) => item.state === 'incoming'),
    [snapshot.contacts],
  );
  const outgoingContacts = useMemo(
    () => snapshot.contacts.filter((item) => item.state === 'outgoing'),
    [snapshot.contacts],
  );
  const remarksMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of acceptedContacts) {
      if (c.remark?.trim()) map.set(c.id, c.remark.trim());
    }
    return map;
  }, [acceptedContacts]);

  const totalUnreadChats = useMemo(() => {
    const dmTotal = acceptedContacts.reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);
    return dmTotal + (snapshot.groupUnreadCount ?? 0);
  }, [acceptedContacts, snapshot.groupUnreadCount]);

  function choose(next: string | null) {
    setNavTab('chats');
    setSelectedContactId(null);
    setDirectory(false);
    setFound(null);
    searchSeq.current++;
    setFinding(false);
    setPeopleQuery('');
    setNotice('');
    setPerson(null);
    setEditingRemark(false);
    setConfirmRemoveId(null);
    setSearching(false);
    setReporting(null);
    setActiveQuote(null);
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

  const contact = acceptedContacts.find((item) => item.id === room) ?? null;
  const activePerson = person
    ? (snapshot.contacts.find((c) => c.id === person.id) ?? person)
    : null;
  const activePersonContact = activePerson
    ? snapshot.contacts.find((c) => c.id === activePerson.id) ?? null
    : null;
  const selectedDirectoryContact = selectedContactId
    ? acceptedContacts.find((c) => c.id === selectedContactId) ?? null
    : null;

  const group = snapshot.groupLatest;
  const groupPreview = group
    ? (group.author.id === id ? '我' : displayNameWithRemark({ ...group.author, remark: remarksMap.get(group.author.id) })) +
      '：' +
      summarizeSocialMessage(group.text, group.recalled)
    : '所有诗友可见';

  const markRead = useCallback(() => {
    if (
      document.hidden ||
      searching ||
      !pin.current ||
      navTab !== 'chats' ||
      (directory && window.matchMedia('(max-width: 44rem)').matches)
    )
      return;
    const last = snapshot.messages.at(-1)?.id;
    if (!last) return;
    const key = room ?? ':group';
    if (lastReadSentRef.current.get(key) === last) return;
    lastReadSentRef.current.set(key, last);
    // Optimistically clear local unread badge and persist to server
    setSnapshot((prev) =>
      room === null
        ? { ...prev, groupUnreadCount: 0 }
        : {
            ...prev,
            contacts: prev.contacts.map((c) => (c.id === room ? { ...c, unreadCount: 0 } : c)),
          },
    );
    void socialPost({ action: 'read', target: room, lastId: last }).catch(() => {
      lastReadSentRef.current.delete(key);
    });
  }, [directory, navTab, room, searching, snapshot.messages, pin]);

  useEffect(() => {
    const timer = requestAnimationFrame(markRead);
    document.addEventListener('visibilitychange', markRead);
    return () => {
      cancelAnimationFrame(timer);
      document.removeEventListener('visibilitychange', markRead);
    };
  }, [markRead]);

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
      if (
        data.action === 'invite' ||
        data.action === 'accept' ||
        data.action === 'decline' ||
        data.action === 'cancel'
      ) {
        setFound(null);
        setPeopleQuery('');
      }
      if (data.action === 'accept' && navTab === 'contacts' && typeof data.target === 'string') {
        setSelectedContactId(data.target);
      }
      if (data.action === 'remove') {
        const removedId = String(data.target ?? '');
        setConfirmRemoveId(null);
        setPerson(null);
        if (selectedContactId === removedId) setSelectedContactId(null);
        if (roomRef.current === removedId) {
          roomRef.current = null;
          setRoom(null);
        }
      }
      if (success) toast.success(success);
      await refresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : '暂时无法提交。');
      return false;
    } finally {
      busy.current = false;
    }
  }

  async function handleRecallMessage(message: ChatMessage) {
    const plainEditable =
      !parseImageToken(message.text) && !parseVoiceToken(message.text)
        ? (parseQuoteMessage(message.text)?.body ?? message.text)
        : '';
    const ok = await change({ action: 'recall', messageId: message.id }, '已撤回该条消息');
    if (ok && plainEditable) {
      setRecalledDrafts((prev) => new Map(prev).set(message.id, plainEditable));
    }
  }

  async function saveFriendRemark(targetId: string) {
    const ok = await change(
      { action: 'remark', target: targetId, remark: remarkDraft.trim() },
      remarkDraft.trim() ? '已更新好友备注' : '已清除好友备注',
    );
    if (ok) setEditingRemark(false);
  }

  async function copyCode(code: string, tag: string) {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(tag);
      toast.success(`已复制诗号 ${code}`);
      window.setTimeout(() => setCopiedId((prev) => (prev === tag ? '' : prev)), 1800);
    } catch {
      toast.info(`诗号：${code}`);
    }
  }

  async function searchPeople(event: FormEvent) {
    event.preventDefault();
    const q = peopleQuery.trim();
    if (!q) {
      setError('请先输入诗友的诗号、昵称或用户名。');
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
    } catch (err) {
      if (seq === searchSeq.current)
        setError(err instanceof Error ? err.message : '无法查找诗友。');
    } finally {
      if (seq === searchSeq.current) setFinding(false);
    }
  }

  const filteredChats = useMemo(() => {
    const q = chatFilter.trim().toLocaleLowerCase();
    if (!q) return acceptedContacts;
    return acceptedContacts.filter((c) =>
      [c.displayName, c.remark ?? '', c.username, c.poetryCode ?? '', c.region ?? ''].some((v) =>
        v.toLocaleLowerCase().includes(q),
      ),
    );
  }, [acceptedContacts, chatFilter]);

  const connectionWarning = network ? (
    <div className={styles.error} role="alert">
      {network}{' '}
      <button type="button" className={styles.primary} onClick={() => void refresh()}>
        重新连接
      </button>
    </div>
  ) : null;

  function renderFriendCardActions(target: ChatPerson, rel: ChatContact | null, inDirectory = false) {
    const isAccepted = rel?.state === 'accepted';
    const isIncoming = rel?.state === 'incoming';
    const isOutgoing = rel?.state === 'outgoing';
    const isPinned = Boolean(rel?.pinned);
    return (
      <div className={styles.cardActionStack}>
        <div className={styles.personCardActions}>
          {isAccepted ? (
            <>
              {(inDirectory || room !== target.id) && (
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => choose(target.id)}
                >
                  <MessageCircle size={14} /> 发消息
                </button>
              )}
              <button
                type="button"
                disabled={call.busy || !!snapshot.call || !!snapshot.mutedUntil}
                onClick={() => {
                  const targetId = target.id;
                  choose(targetId);
                  void call.dial(targetId, 'audio');
                }}
              >
                <Phone size={14} /> 语音
              </button>
              <button
                type="button"
                disabled={call.busy || !!snapshot.call || !!snapshot.mutedUntil}
                onClick={() => {
                  const targetId = target.id;
                  choose(targetId);
                  void call.dial(targetId, 'video');
                }}
              >
                <Video size={14} /> 视频
              </button>
              <button
                type="button"
                title={isPinned ? '取消置顶' : '置顶聊天'}
                onClick={() =>
                  void change(
                    { action: 'pin', target: target.id, pinned: !isPinned },
                    isPinned ? '已取消置顶' : '已置顶该会话',
                  )
                }
              >
                {isPinned ? <PinOff size={14} /> : <Pin size={14} />}
                {isPinned ? '取消置顶' : '置顶'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRemarkDraft(rel.remark ?? '');
                  setEditingRemark((prev) => !prev);
                }}
              >
                <Pencil size={13} /> 备注
              </button>
              {confirmRemoveId === target.id ? (
                <span className={styles.confirmRemoveGroup}>
                  <button
                    type="button"
                    className={styles.danger}
                    onClick={() => void change({ action: 'remove', target: target.id }, '已删除该好友')}
                  >
                    确认删除
                  </button>
                  <button type="button" onClick={() => setConfirmRemoveId(null)}>
                    取消
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className={styles.subtleDangerBtn}
                  onClick={() => setConfirmRemoveId(target.id)}
                >
                  <UserMinus size={14} /> 删好友
                </button>
              )}
            </>
          ) : isIncoming ? (
            <>
              <button
                type="button"
                className={styles.primary}
                onClick={() => void change({ action: 'accept', target: target.id }, '已通过好友申请')}
              >
                同意申请
              </button>
              <button
                type="button"
                onClick={() => void change({ action: 'decline', target: target.id }, '已拒绝好友申请')}
              >
                拒绝
              </button>
            </>
          ) : isOutgoing ? (
            <>
              <span className={styles.pendingTag}>好友申请中</span>
              <button
                type="button"
                onClick={() => void change({ action: 'cancel', target: target.id }, '已撤回好友申请')}
              >
                撤回申请
              </button>
            </>
          ) : (
            <button
              type="button"
              className={styles.primary}
              disabled={!!snapshot.mutedUntil}
              onClick={() =>
                void change({ action: 'invite', target: target.id }, '好友申请已发送')
              }
            >
              <UserPlus size={14} /> 加为诗友
            </button>
          )}
          {!inDirectory && (
            <button
              type="button"
              aria-label="关闭诗友资料"
              className={styles.closeCardBtn}
              onClick={() => {
                setPerson(null);
                setEditingRemark(false);
                setConfirmRemoveId(null);
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        {isAccepted && editingRemark && (
          <form
            className={styles.remarkForm}
            onSubmit={(e) => {
              e.preventDefault();
              void saveFriendRemark(target.id);
            }}
          >
            <input
              autoFocus
              type="text"
              maxLength={32}
              value={remarkDraft}
              onChange={(e) => setRemarkDraft(e.target.value)}
              placeholder="输入好友备注名（留空恢复原昵称）"
            />
            <button type="submit" className={styles.primary}>
              保存备注
            </button>
            <button type="button" onClick={() => setEditingRemark(false)}>
              取消
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className={styles.workspace} data-directory={directory && !snapshot.call && !call.busy}>
      <aside className={styles.contacts} aria-label="会话与通讯录">
        {/* Logged-in user mini card with immutable poetryCode */}
        {currentUser && (
          <div className={styles.myCard}>
            <img
              src={normalizeLearnerAvatar(currentUser.avatar)}
              alt={currentUser.displayName}
              className={styles.myCardAvatar}
            />
            <div className={styles.myCardMeta}>
              <strong>{currentUser.displayName}</strong>
              <button
                type="button"
                className={styles.myCodeBtn}
                onClick={() => void copyCode(currentUser.poetryCode, 'self')}
                title="点击复制我的唯一诗号"
              >
                <span>诗号 {currentUser.poetryCode}</span>
                {copiedId === 'self' ? <Check size={12} /> : <Copy size={12} />}
              </button>
            </div>
            <ShijingLink href="/mine" className={styles.myCardEdit} title="前往我的书斋编辑资料">
              <UserPen size={14} />
            </ShijingLink>
          </div>
        )}

        {/* WeChat-style Dual Tab Bar: 聊天 | 通讯录 */}
        <div className={styles.sidebarTabs} role="tablist" aria-label="微信式社交导航">
          <button
            type="button"
            role="tab"
            aria-selected={navTab === 'chats'}
            data-active={navTab === 'chats'}
            onClick={() => setNavTab('chats')}
          >
            <MessageCircle size={15} />
            <span>聊天</span>
            {totalUnreadChats > 0 && (
              <em className={styles.tabBadge}>{badgeCount(totalUnreadChats)}</em>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={navTab === 'contacts'}
            data-active={navTab === 'contacts'}
            onClick={() => setNavTab('contacts')}
          >
            <Users size={15} />
            <span>通讯录</span>
            {incomingContacts.length > 0 && (
              <em className={styles.tabBadge}>{badgeCount(incomingContacts.length)}</em>
            )}
          </button>
        </div>

        {/* Add Friend Search Bar (accessible from BOTH tabs for speed!) */}
        <form onSubmit={(event) => void searchPeople(event)} className={styles.find}>
          <input
            ref={finder}
            type="search"
            aria-label="按诗号、昵称或用户名找好友"
            placeholder="诗号、昵称或用户名"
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
          <button type="submit" title="查找诗友" disabled={finding}>
            <UserPlus size={16} />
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
            <div className={styles.foundHeader}>
              <span>搜索结果（{found.length}）</span>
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
            </div>
            {!found.length && <p>没有找到该诗友，试试输入完整诗号（如 SJ-123456）或昵称。</p>}
            {found.map((candidate) => {
              const related = snapshot.contacts.find((item) => item.id === candidate.id);
              return (
                <div className={styles.person} key={candidate.id}>
                  <button
                    type="button"
                    className={styles.personTrigger}
                    onClick={() => {
                      setNavTab('chats');
                      setPerson(candidate);
                      setDirectory(false);
                    }}
                  >
                    <img
                      src={normalizeLearnerAvatar(candidate.avatar)}
                      alt=""
                      className={styles.smallAvatar}
                    />
                    <span>
                      <strong>{candidate.displayName}</strong>
                      <small>
                        {candidate.poetryCode || `@${candidate.username}`}
                        {candidate.region ? ` · ${candidate.region}` : ''}
                      </small>
                    </span>
                  </button>
                  {related?.state === 'accepted' ? (
                    <button type="button" onClick={() => choose(candidate.id)}>
                      发消息
                    </button>
                  ) : related?.state === 'incoming' ? (
                    <button
                      type="button"
                      onClick={() =>
                        void change({ action: 'accept', target: candidate.id }, '已成为好友')
                      }
                    >
                      同意
                    </button>
                  ) : related ? (
                    <button
                      type="button"
                      onClick={() =>
                        void change({ action: 'cancel', target: candidate.id }, '已撤回好友申请')
                      }
                    >
                      撤回
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void change({ action: 'invite', target: candidate.id }, '好友申请已发送')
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

        {navTab === 'chats' ? (
          <>
            {/* Pending incoming friend requests banner right in Chat list so nothing is missed */}
            {incomingContacts.length > 0 && (
              <div className={styles.incomingBanner}>
                <h2>新的朋友（{incomingContacts.length}）</h2>
                {incomingContacts.map((item) => (
                  <div className={styles.person} key={item.id}>
                    <button
                      type="button"
                      className={styles.personTrigger}
                      onClick={() => {
                        setPerson(item);
                        setDirectory(false);
                      }}
                    >
                      <img
                        src={normalizeLearnerAvatar(item.avatar)}
                        alt=""
                        className={styles.smallAvatar}
                      />
                      <span>
                        <strong>{item.displayName}</strong>
                        <small>{item.poetryCode || '请求添加你为诗友'}</small>
                      </span>
                    </button>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        onClick={() => void change({ action: 'accept', target: item.id }, '已成为好友')}
                      >
                        同意
                      </button>
                      <button
                        type="button"
                        onClick={() => void change({ action: 'decline', target: item.id }, '已拒绝申请')}
                      >
                        拒绝
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <h2>最近会话</h2>
            {acceptedContacts.length >= 4 && (
              <label className={styles.quickFilter}>
                <Search size={13} />
                <input
                  type="search"
                  value={chatFilter}
                  onChange={(e) => setChatFilter(e.target.value)}
                  placeholder="快速筛选好友会话"
                />
              </label>
            )}
            <button
              type="button"
              className={styles.roomButton}
              data-room="group"
              data-current={room === null}
              onClick={() => choose(null)}
            >
              <span className={`${styles.avatar} ${styles.groupAvatar}`}>
                <MessageCircle size={20} />
              </span>
              <span className={styles.summary}>
                <span className={styles.summaryTop}>
                  <strong>广场群聊</strong>
                  {group && <time>{clock(group.createdAt)}</time>}
                </span>
                <small>{preview(null, groupPreview)}</small>
              </span>
              {(snapshot.groupUnreadCount ?? 0) > 0 && room !== null && (
                <em className={styles.unreadBadge} aria-label={`${snapshot.groupUnreadCount} 条未读`}>
                  {badgeCount(snapshot.groupUnreadCount!)}
                </em>
              )}
            </button>

            {filteredChats.length === 0 && acceptedContacts.length === 0 && (
              <p className={styles.empty}>
                输入诗号、昵称或用户名添加诗友，互为好友后即可私聊、发图、发语音条和音视频通话。
              </p>
            )}
            {filteredChats.map((item) => {
              const name = displayNameWithRemark(item);
              const unread = room === item.id ? 0 : (item.unreadCount ?? 0);
              const baseSummary = item.preview
                ? summarizeSocialMessage(item.preview)
                : item.signature || item.poetryCode || '@' + item.username;
              return (
                <button
                  type="button"
                  className={styles.roomButton}
                  key={item.id}
                  data-room={item.id}
                  data-pinned={Boolean(item.pinned)}
                  data-current={room === item.id}
                  onClick={() => choose(item.id)}
                >
                  <span className={styles.avatar} aria-hidden="true">
                    <img
                      src={normalizeLearnerAvatar(item.avatar)}
                      alt=""
                      className={styles.avatarImg}
                    />
                  </span>
                  <span className={styles.summary}>
                    <span className={styles.summaryTop}>
                      <strong>
                        {item.pinned && <Pin size={11} className={styles.pinMiniIcon} />}
                        {name}
                      </strong>
                      {item.activity && <time>{clock(item.activity)}</time>}
                    </span>
                    <small>{preview(item.id, baseSummary)}</small>
                  </span>
                  {unread > 0 && (
                    <em className={styles.unreadBadge} aria-label={`${unread} 条未读`}>
                      {badgeCount(unread)}
                    </em>
                  )}
                </button>
              );
            })}
          </>
        ) : (
          /* WeChat-style 通讯录 Tab */
          <>
            {(incomingContacts.length > 0 || outgoingContacts.length > 0) && (
              <>
                <h2>新的朋友</h2>
                {incomingContacts.map((item) => (
                  <div className={styles.person} key={item.id}>
                    <button
                      type="button"
                      className={styles.personTrigger}
                      onClick={() => {
                        setPerson(item);
                        setNavTab('chats');
                        setDirectory(false);
                      }}
                    >
                      <img
                        src={normalizeLearnerAvatar(item.avatar)}
                        alt=""
                        className={styles.smallAvatar}
                      />
                      <span>
                        <strong>{item.displayName}</strong>
                        <small>请求成为好友</small>
                      </span>
                    </button>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        onClick={() => void change({ action: 'accept', target: item.id }, '已成为好友')}
                      >
                        同意
                      </button>
                      <button
                        type="button"
                        onClick={() => void change({ action: 'decline', target: item.id }, '已拒绝')}
                      >
                        拒绝
                      </button>
                    </div>
                  </div>
                ))}
                {outgoingContacts.map((item) => (
                  <div className={styles.person} key={item.id}>
                    <div className={styles.personTrigger}>
                      <img
                        src={normalizeLearnerAvatar(item.avatar)}
                        alt=""
                        className={styles.smallAvatar}
                      />
                      <span>
                        <strong>{item.displayName}</strong>
                        <small>已发送申请 · 等待验证</small>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void change({ action: 'cancel', target: item.id }, '已撤回好友申请')}
                    >
                      撤回
                    </button>
                  </div>
                ))}
              </>
            )}

            <h2>我的诗友（{acceptedContacts.length}）</h2>
            {acceptedContacts.length === 0 ? (
              <p className={styles.empty}>暂无诗友，在上方输入对方诗号或昵称添加第一位诗友吧。</p>
            ) : (
              acceptedContacts.map((item) => {
                const name = displayNameWithRemark(item);
                return (
                  <button
                    type="button"
                    key={item.id}
                    data-contact-id={item.id}
                    className={styles.roomButton}
                    data-current={selectedContactId === item.id}
                    onClick={() => {
                      setSelectedContactId(item.id);
                      setEditingRemark(false);
                      setConfirmRemoveId(null);
                      setDirectory(false);
                    }}
                  >
                    <span className={styles.avatar}>
                      <img
                        src={normalizeLearnerAvatar(item.avatar)}
                        alt=""
                        className={styles.avatarImg}
                      />
                    </span>
                    <span className={styles.summary}>
                      <span className={styles.summaryTop}>
                        <strong>{name}</strong>
                      </span>
                      <small>
                        {item.remark ? `原昵称：${item.displayName} · ` : ''}
                        {item.poetryCode || '@' + item.username}
                      </small>
                    </span>
                  </button>
                );
              })
            )}
          </>
        )}
      </aside>

      {/* Right pane: either WeChat Contact Detail View (when browsing 通讯录) OR Active Chat Conversation */}
      {navTab === 'contacts' && selectedDirectoryContact ? (
        <section className={styles.contactProfilePane} aria-label="诗友详细资料">
          <div className={styles.topbar}>
            <button
              type="button"
              className={styles.back}
              onClick={() => {
                setSelectedContactId(null);
                setDirectory(true);
              }}
            >
              <ArrowLeft size={16} /> 通讯录
            </button>
            <h2>
              诗友资料
              <small>通讯录详情 · 支持设置备注、置顶与音视频通话</small>
            </h2>
          </div>
          <div className={styles.profileDetailBody}>
            <div className={styles.profileDetailCard}>
              <div className={styles.profileDetailHead}>
                <img
                  src={normalizeLearnerAvatar(selectedDirectoryContact.avatar)}
                  alt={selectedDirectoryContact.displayName}
                  className={styles.profileDetailAvatar}
                />
                <div className={styles.profileDetailMeta}>
                  <div className={styles.personCardTitleRow}>
                    <h3>{displayNameWithRemark(selectedDirectoryContact)}</h3>
                    {selectedDirectoryContact.poetryCode && (
                      <button
                        type="button"
                        className={styles.cardCodePill}
                        onClick={() =>
                          void copyCode(
                            selectedDirectoryContact.poetryCode!,
                            selectedDirectoryContact.id,
                          )
                        }
                      >
                        <span>诗号 {selectedDirectoryContact.poetryCode}</span>
                        {copiedId === selectedDirectoryContact.id ? (
                          <Check size={11} />
                        ) : (
                          <Copy size={11} />
                        )}
                      </button>
                    )}
                  </div>
                  {selectedDirectoryContact.remark && (
                    <p className={styles.profileDetailSub}>
                      昵称：{selectedDirectoryContact.displayName}
                    </p>
                  )}
                  <p className={styles.profileDetailSub}>
                    账号：@{selectedDirectoryContact.username}
                  </p>
                </div>
              </div>

              <dl className={styles.profileDetailRows}>
                <div>
                  <dt>个性签名</dt>
                  <dd>
                    {selectedDirectoryContact.signature?.trim() || '这位诗友暂未填写个性签名'}
                  </dd>
                </div>
                <div>
                  <dt>档案标签</dt>
                  <dd>
                    {buildProfileTraits(selectedDirectoryContact).length > 0 ? (
                      <div className={styles.personCardTraits}>
                        {buildProfileTraits(selectedDirectoryContact).map((trait) => (
                          <span key={trait.key} className={styles.personCardTrait}>
                            {trait.label}
                          </span>
                        ))}
                      </div>
                    ) : (
                      '暂未填写'
                    )}
                  </dd>
                </div>
              </dl>

              {renderFriendCardActions(selectedDirectoryContact, selectedDirectoryContact, true)}
            </div>
          </div>
        </section>
      ) : (
        <section className={styles.conversation} aria-label="聊天会话">
          <div className={styles.topbar}>
            <button
              type="button"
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
            {contact ? (
              <button
                type="button"
                className={styles.topbarPeerBtn}
                onClick={() => {
                  setEditingRemark(false);
                  setConfirmRemoveId(null);
                  setPerson((prev) => (prev?.id === contact.id ? null : contact));
                }}
                title="查看诗友名片与会话设置"
              >
                <img
                  src={normalizeLearnerAvatar(contact.avatar)}
                  alt=""
                  className={styles.topbarAvatar}
                />
                <span className={styles.topbarPeerText}>
                  <strong>{displayNameWithRemark(contact)}</strong>
                  <small>
                    {contact.remark ? `${contact.displayName} · ` : ''}
                    {contact.poetryCode || '@' + contact.username}
                    {contact.mbti ? ` · ${contact.mbti}` : ''}
                    {contact.region ? ` · ${contact.region}` : ''}
                  </small>
                </span>
              </button>
            ) : (
              <h2>
                广场群聊
                <small>公开讨论 · 支持图片、语音条与古诗卡片，点头像可看名片</small>
              </h2>
            )}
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
                  type="button"
                  aria-label="语音通话"
                  disabled={call.busy || !!snapshot.call || !!snapshot.mutedUntil}
                  onClick={() => void call.dial(contact.id, 'audio')}
                >
                  <Phone size={16} />
                  语音通话
                </button>
                <button
                  type="button"
                  aria-label="视频通话"
                  disabled={call.busy || !!snapshot.call || !!snapshot.mutedUntil}
                  onClick={() => void call.dial(contact.id, 'video')}
                >
                  <Video size={16} />
                  视频通话
                </button>
                <button
                  type="button"
                  aria-label="聊天设置与名片"
                  title="聊天设置与诗友名片"
                  onClick={() => {
                    setEditingRemark(false);
                    setConfirmRemoveId(null);
                    setPerson((prev) => (prev?.id === contact.id ? null : contact));
                  }}
                >
                  <MoreHorizontal size={17} />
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

          {activePerson && (
            <article className={styles.personCard} aria-label="诗友名片">
              <img
                src={normalizeLearnerAvatar(activePerson.avatar)}
                alt={activePerson.displayName}
                className={styles.personCardAvatar}
              />
              <div className={styles.personCardMain}>
                <div className={styles.personCardTitleRow}>
                  <strong>
                    {activePersonContact
                      ? displayNameWithRemark(activePersonContact)
                      : activePerson.displayName}
                  </strong>
                  {activePersonContact?.remark && (
                    <small>（原昵称：{activePerson.displayName}）</small>
                  )}
                  {activePerson.poetryCode && (
                    <button
                      type="button"
                      className={styles.cardCodePill}
                      onClick={() => void copyCode(activePerson.poetryCode!, activePerson.id)}
                      title="点击复制诗号"
                    >
                      <span>诗号 {activePerson.poetryCode}</span>
                      {copiedId === activePerson.id ? <Check size={11} /> : <Copy size={11} />}
                    </button>
                  )}
                  <small>@{activePerson.username}</small>
                </div>
                <p className={styles.personCardSignature}>
                  {activePerson.signature?.trim() || '这位诗友尚未留下个性签名。'}
                </p>
                {buildProfileTraits(activePerson).length > 0 && (
                  <div className={styles.personCardTraits}>
                    {buildProfileTraits(activePerson).map((trait) => (
                      <span key={trait.key} className={styles.personCardTrait}>
                        {trait.label}
                      </span>
                    ))}
                  </div>
                )}
                {renderFriendCardActions(activePerson, activePersonContact, false)}
              </div>
            </article>
          )}

          <RoomFeed
            key={room ?? ':group'}
            id={id}
            group={!room}
            messages={snapshot.messages}
            remarks={remarksMap}
            recalledDrafts={recalledDrafts}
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
            onRecall={(message) => void handleRecallMessage(message)}
            onReedit={(text) => {
              delivery.setDraft(text);
              editor.current?.focus();
            }}
            onPerson={(p) => {
              setEditingRemark(false);
              setConfirmRemoveId(null);
              setPerson(p);
            }}
            pin={pin}
            onRead={markRead}
            onQuote={(q) => {
              setActiveQuote(q);
              editor.current?.focus();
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
                    '举报已提交给管理员',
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
            room={room}
            muted={!!snapshot.mutedUntil}
            group={!room}
            quote={activeQuote}
            onClearQuote={() => setActiveQuote(null)}
            onError={setError}
            canCall={Boolean(contact) && !call.busy && !snapshot.call}
            onDial={contact ? (m) => void call.dial(contact.id, m) : undefined}
            locked={(!!snapshot.viewerId && snapshot.viewerId !== id) || (!!room && !contact)}
            onSent={(sticker) => {
              pin.current = true;
              setSearching(false);
              if (!room && !sticker && share)
                history.replaceState(null, '', '/plaza/chat?view=group');
            }}
          />
        </section>
      )}
    </div>
  );
}
