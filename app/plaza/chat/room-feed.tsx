'use client';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ArrowDown, Flag, Quote, Search, X } from 'lucide-react';
import type { ChatMessage, ChatPerson } from '@/lib/poetry/social-types';
import { chatSharePreview } from '@/lib/poetry/chat-share';
import { InkMessage } from './ink-stickers';
import styles from './chat.module.css';

function day(date: string) {
  const d = new Date(date);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return '今天';
  today.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return '昨天';
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
}

type Props = {
  id: string;
  messages: ChatMessage[];
  hasMore: boolean;
  group: boolean;
  reading: boolean;
  searching: boolean;
  directory: boolean;
  onCloseSearch: () => void;
  onReport: (m: ChatMessage) => void;
  onPerson: (p: ChatPerson) => void;
  onQuote: (s: string) => void;
  onOlder: () => void;
  limit: number;
  pin: RefObject<boolean>;
  onRead: () => void;
};

export function RoomFeed({
  id,
  messages,
  group,
  hasMore,
  reading,
  searching,
  directory,
  onCloseSearch,
  onReport,
  onPerson,
  onQuote,
  onOlder,
  limit,
  pin: pinRef,
  onRead,
}: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [below, setBelow] = useState(false);
  const previous = useRef<string | undefined>(undefined);
  const rememberedScroll = useRef<number | null>(null);
  const before = useRef<{ id: string; top: number } | null>(null);
  const search = searching ? query.trim().toLocaleLowerCase() : '';
  const shown = search
    ? messages.filter((m) =>
        [m.text, m.author.displayName, m.author.username].some((value) =>
          value.toLocaleLowerCase().includes(search),
        ),
      )
    : messages;
  const newest = messages.at(-1)?.id;
  function bottom() {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
    pinRef.current = true;
    setBelow(false);
    onRead();
  }
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || !el.clientHeight || search) return;
    if (rememberedScroll.current !== null) {
      if (!pinRef.current) el.scrollTop = rememberedScroll.current;
      rememberedScroll.current = null;
    }
    const older = before.current;
    if (older && !reading) {
      const old = el.querySelector<HTMLElement>('[data-message="' + older.id + '"]');
      if (old) el.scrollTop += old.getBoundingClientRect().top - older.top;
      before.current = null;
    } else if (pinRef.current && !older) {
      el.scrollTop = el.scrollHeight;
    } else if (
      newest &&
      previous.current &&
      newest !== previous.current &&
      messages.some((item) => item.id === previous.current) &&
      !older
    ) {
      // Repeated SSE updates may replace a snapshot before the next frame.
      // Recheck pinning there instead of dropping the notification.
      requestAnimationFrame(() => {
        if (list.current && !pinRef.current) setBelow(true);
      });
    }
    previous.current = newest;
  }, [directory, newest, messages, reading, search, pinRef]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (pinRef.current && !search && el.clientHeight && !before.current)
        el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pinRef, search]);

  return (
    <div className={styles.feed}>
      {searching && (
        <div className={styles.history}>
          <Search size={16} />
          <input
            autoFocus
            type="search"
            placeholder="查发言人或聊天内容"
            aria-label="查找聊天记录"
            value={query}
            onChange={(e) => {
              if (!search && e.target.value.trim())
                rememberedScroll.current = list.current?.scrollTop ?? null;
              setQuery(e.target.value);
            }}
            maxLength={100}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('');
                onCloseSearch();
              }
            }}
          />
          <small role="status">
            {search ? shown.length + ' 条匹配' : '最近 ' + messages.length + ' 条'}
          </small>
          <button
            aria-label="关闭记录搜索"
            onClick={() => {
              setQuery('');
              onCloseSearch();
            }}
          >
            <X size={17} />
          </button>
        </div>
      )}
      <div
        ref={list}
        className={styles.messages}
        role="log"
        aria-label="聊天消息"
        aria-relevant="additions"
        onScroll={(e) => {
          if (search || before.current) return;
          const el = e.currentTarget;
          pinRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 52;
          if (pinRef.current) {
            setBelow(false);
            onRead();
          }
        }}
      >
        {hasMore && (
          <div className={styles.more}>
            {limit < 500 ? (
              <button
                type="button"
                disabled={reading}
                onClick={() => {
                  const first = list.current?.querySelector<HTMLElement>('[data-message]');
                  if (!search && first?.dataset.message) {
                    before.current = {
                      id: first.dataset.message,
                      top: first.getBoundingClientRect().top,
                    };
                    pinRef.current = false;
                  }
                  onOlder();
                }}
              >
                {reading ? '正在读取…' : '加载更早的消息'}
              </button>
            ) : (
              <small>已显示最近 500 条消息</small>
            )}
          </div>
        )}
        {!shown.length && (
          <div className={styles.quiet} role="status">
            <span aria-hidden="true">{search ? '寻' : '雅'}</span>
            <strong>
              {reading
                ? '正在读取消息…'
                : search
                  ? '当前记录没有匹配'
                  : group
                    ? '来聊一首诗吧'
                    : '给好友写下第一句话'}
            </strong>
            {!reading && (
              <p>
                {search
                  ? '换个关键词试试。'
                  : group
                    ? '群聊对所有登录的诗友可见。'
                    : '此处消息仅你和好友可见。'}
              </p>
            )}
          </div>
        )}
        {shown.map((message, index) => {
          const mine = message.author.id === id;
          const prior = shown[index - 1];
          const date = day(message.createdAt);
          const person = message.author;
          const quoteText = chatSharePreview(message.text).replace(/\s+/g, ' ');
          const quote = quoteText.slice(0, 70);
          return (
            <div key={message.id} data-message={message.id}>
              {(!prior || day(prior.createdAt) !== date) && (
                <div className={styles.day}>
                  <time dateTime={message.createdAt}>{date}</time>
                </div>
              )}
              <article className={styles.message} data-mine={mine}>
                {group && !mine ? (
                  <button
                    type="button"
                    className={styles.monogram}
                    title={'查看 ' + person.displayName}
                    aria-label={'查看诗友 ' + person.displayName}
                    onClick={() => onPerson(person)}
                  >
                    {Array.from(person.displayName)[0]}
                  </button>
                ) : (
                  <span className={styles.monogram} aria-hidden="true">
                    {Array.from(person.displayName)[0]}
                  </span>
                )}
                <header>
                  <span>{mine ? '我' : person.displayName}</span>
                  <time dateTime={message.createdAt}>
                    {new Date(message.createdAt).toLocaleTimeString('zh-CN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                  <button
                    type="button"
                    title="引用回复"
                    aria-label={'引用 ' + person.displayName + ' 的消息'}
                    onClick={() =>
                      onQuote(
                        '「' +
                          person.displayName +
                          '：' +
                          quote +
                          (quoteText.length > 70 ? '…' : '') +
                          '」\n',
                      )
                    }
                  >
                    <Quote size={14} />
                  </button>
                  {!mine && (
                    <button
                      type="button"
                      aria-label={'举报 ' + person.displayName + ' 的消息'}
                      title="举报"
                      onClick={() => onReport(message)}
                    >
                      <Flag size={13} />
                    </button>
                  )}
                </header>
                <p>
                  <InkMessage text={message.text} />
                </p>
              </article>
            </div>
          );
        })}
      </div>
      {below && !search && (
        <button type="button" className={styles.newest} onClick={bottom}>
          <ArrowDown size={15} />
          有新消息
        </button>
      )}
    </div>
  );
}
