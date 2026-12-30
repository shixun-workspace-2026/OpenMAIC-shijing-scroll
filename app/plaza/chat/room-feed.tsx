'use client';

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ArrowDown, Copy, Flag, Quote, RotateCcw, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { safeCopyText } from '@/lib/utils/clipboard';
import type { ChatMessage, ChatPerson } from '@/lib/poetry/social-types';
import {
  parseImageToken,
  parseQuoteMessage,
  parseVoiceToken,
  summarizeSocialMessage,
} from '@/lib/poetry/social-message-format';
import { normalizeLearnerAvatar } from '@/lib/poetry/yunjian';
import { InkMessage, stickers, token } from './ink-stickers';
import type { ActiveQuote } from './composer';
import styles from './chat.module.css';

const TIME_GAP_MS = 5 * 60 * 1000;
const RECALL_WINDOW_MS = 2 * 60 * 1000;

function formatWechatDivider(dateStr: string) {
  const d = new Date(dateStr);
  const now = new Date();
  const hm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return hm;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `昨天 ${hm}`;
  const sameYear = d.getFullYear() === now.getFullYear();
  return sameYear
    ? `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
    : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}

function isMediaOrStickerMessage(text: string): boolean {
  if (parseImageToken(text) || parseVoiceToken(text)) return true;
  return stickers.some((name) => token(name) === text);
}

type Props = {
  id: string;
  messages: ChatMessage[];
  remarks: ReadonlyMap<string, string>;
  recalledDrafts: ReadonlyMap<string, string>;
  hasMore: boolean;
  group: boolean;
  reading: boolean;
  searching: boolean;
  directory: boolean;
  onCloseSearch: () => void;
  onReport: (m: ChatMessage) => void;
  onRecall: (m: ChatMessage) => void;
  onReedit: (text: string) => void;
  onPerson: (p: ChatPerson) => void;
  onQuote: (quote: ActiveQuote) => void;
  onOlder: () => void;
  limit: number;
  pin: RefObject<boolean>;
  onRead: () => void;
};

export function RoomFeed({
  id,
  messages,
  remarks,
  recalledDrafts,
  group,
  hasMore,
  reading,
  searching,
  directory,
  onCloseSearch,
  onReport,
  onRecall,
  onReedit,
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
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const previous = useRef<string | undefined>(undefined);
  const rememberedScroll = useRef<number | null>(null);
  const before = useRef<{ id: string; top: number } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!previewUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewUrl]);

  const search = searching ? query.trim().toLocaleLowerCase() : '';
  const shown = search
    ? messages.filter(
        (m) =>
          !m.recalled &&
          [
            m.text,
            m.author.displayName,
            remarks.get(m.author.id) ?? '',
            m.author.username,
            m.author.poetryCode ?? '',
          ].some((value) => value.toLocaleLowerCase().includes(search)),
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

  async function copyMessageText(message: ChatMessage) {
    const parsedQuote = parseQuoteMessage(message.text);
    const plain = parsedQuote ? parsedQuote.body : message.text;
    if (await safeCopyText(plain)) {
      toast.success('已复制消息内容');
    } else {
      toast.error('当前环境不支持一键复制');
    }
  }

  return (
    <div className={styles.feed}>
      {searching && (
        <div className={styles.history}>
          <Search size={16} />
          <input
            autoFocus
            type="search"
            placeholder="查发言人、备注或聊天内容"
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
            type="button"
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
                {reading ? '正在读取…' : '查看更多历史消息'}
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
                    : '给诗友写下第一句话'}
            </strong>
            {!reading && (
              <p>
                {search
                  ? '换个关键词试试。'
                  : group
                    ? '群聊对所有登录诗友可见，可发文字、图片、语音条或古诗卡片。'
                    : '此处消息仅你和好友可见，支持图片、语音条与古诗卡片。'}
              </p>
            )}
          </div>
        )}
        {shown.map((message, index) => {
          const mine = message.author.id === id;
          const prior = shown[index - 1];
          const curTs = new Date(message.createdAt).getTime();
          const priorTs = prior ? new Date(prior.createdAt).getTime() : 0;
          const showTimeDivider = !prior || curTs - priorTs > TIME_GAP_MS;
          const person = message.author;
          const labelName = mine ? '我' : remarks.get(person.id)?.trim() || person.displayName;
          const canRecall =
            mine && !message.recalled && nowTick - curTs < RECALL_WINDOW_MS;
          const recalledText = recalledDrafts.get(message.id);
          const snippet = summarizeSocialMessage(message.text, message.recalled).slice(0, 70);
          const isPlainCopyable = !isMediaOrStickerMessage(message.text);

          if (message.recalled) {
            return (
              <div key={message.id} data-message={message.id}>
                {showTimeDivider && (
                  <div className={styles.day}>
                    <time dateTime={message.createdAt}>{formatWechatDivider(message.createdAt)}</time>
                  </div>
                )}
                <div className={styles.recalledRow} role="status">
                  <span>{mine ? '你撤回了一条消息' : `${labelName} 撤回了一条消息`}</span>
                  {mine && recalledText && (
                    <button
                      type="button"
                      className={styles.reeditBtn}
                      onClick={() => onReedit(recalledText)}
                    >
                      重新编辑
                    </button>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div key={message.id} data-message={message.id}>
              {showTimeDivider && (
                <div className={styles.day}>
                  <time dateTime={message.createdAt}>{formatWechatDivider(message.createdAt)}</time>
                </div>
              )}
              <article className={styles.message} data-mine={mine}>
                {!mine ? (
                  <button
                    type="button"
                    className={styles.monogram}
                    title={'查看 ' + labelName + ' 的诗友名片'}
                    aria-label={'查看诗友 ' + labelName}
                    onClick={() => onPerson(person)}
                  >
                    <img
                      src={normalizeLearnerAvatar(person.avatar)}
                      alt={labelName}
                      className={styles.avatarImg}
                    />
                  </button>
                ) : (
                  <span className={styles.monogram} aria-hidden="true">
                    <img
                      src={normalizeLearnerAvatar(person.avatar)}
                      alt=""
                      className={styles.avatarImg}
                    />
                  </span>
                )}
                <header>
                  {group && !mine && (
                    <button
                      type="button"
                      className={styles.authorNameBtn}
                      onClick={() => onPerson(person)}
                    >
                      {labelName}
                    </button>
                  )}
                  <div className={styles.msgActionBar}>
                    {isPlainCopyable && (
                      <button
                        type="button"
                        title="复制"
                        aria-label={`复制 ${labelName} 的消息`}
                        onClick={() => void copyMessageText(message)}
                      >
                        <Copy size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      title="引用回复"
                      aria-label={`引用 ${labelName} 的消息`}
                      onClick={() => onQuote({ author: labelName, snippet })}
                    >
                      <Quote size={13} />
                    </button>
                    {canRecall && (
                      <button
                        type="button"
                        title="撤回消息（2分钟内）"
                        aria-label="撤回这条消息"
                        onClick={() => onRecall(message)}
                      >
                        <RotateCcw size={13} />
                      </button>
                    )}
                    {!mine && (
                      <button
                        type="button"
                        aria-label={`举报 ${labelName} 的消息`}
                        title="举报"
                        onClick={() => onReport(message)}
                      >
                        <Flag size={13} />
                      </button>
                    )}
                  </div>
                </header>
                <div className={styles.bubble} data-raw-media={isMediaOrStickerMessage(message.text)}>
                  <InkMessage text={message.text} onPreviewImage={setPreviewUrl} />
                </div>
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
      {previewUrl && (
        <div
          className={styles.lightbox}
          role="dialog"
          aria-modal="true"
          aria-label="查看原图"
          onClick={() => setPreviewUrl(null)}
        >
          <button
            type="button"
            className={styles.lightboxClose}
            aria-label="关闭大图预览"
            onClick={() => setPreviewUrl(null)}
          >
            <X size={22} />
          </button>
          <img
            src={previewUrl}
            alt="聊天大图"
            className={styles.lightboxImg}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
