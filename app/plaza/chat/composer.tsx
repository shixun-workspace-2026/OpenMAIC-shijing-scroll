'use client';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { CircleAlert, RefreshCw, Send, Smile, X } from 'lucide-react';
import { InkMessage, stickers, token } from './ink-stickers';
import type { useRoomDelivery } from './use-room-delivery';
import styles from './chat.module.css';

export function Composer({
  delivery,
  editor: editorRef,
  muted,
  group,
  onSent,
  locked,
}: {
  delivery: ReturnType<typeof useRoomDelivery>;
  editor: RefObject<HTMLTextAreaElement | null>;
  muted: boolean;
  locked: boolean;
  group: boolean;
  onSent: (sticker: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const { draft, setDraft, pending } = delivery;
  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight + 2, 120) + 'px';
  }, [draft, editorRef]);
  function send(sticker?: string) {
    if (locked || muted || pending || !delivery.send(sticker)) return;
    setOpen(false);
    onSent(!!sticker);
    if (!matchMedia('(pointer: coarse)').matches) editorRef.current?.focus({ preventScroll: true });
  }
  return (
    <form
      className={styles.compose}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          e.preventDefault();
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      {pending && (
        <div
          role={pending.error ? 'alert' : 'status'}
          className={styles.delivery}
          data-failed={!!pending.error}
        >
          {pending.error ? <CircleAlert size={15} /> : <span className={styles.pulse} />}
          <span>
            {pending.error || '发送中…'} <em>{pending.text.slice(0, 42)}</em>
          </span>
          {pending.error && (
            <>
              <button type="button" disabled={locked || muted} onClick={delivery.retry}>
                <RefreshCw size={14} />
                重试
              </button>
              <button
                type="button"
                aria-label="放弃这条未确认消息"
                title="放弃这条未确认消息"
                onClick={delivery.dismiss}
              >
                <X size={15} />
              </button>
            </>
          )}
        </div>
      )}
      {open && (
        <div className={styles.stickers} aria-label="墨团表情包" role="group">
          <div>
            <strong>墨团 · 诗友表情</strong>
            <button
              type="button"
              aria-label="关闭表情包"
              onClick={() => {
                setOpen(false);
                toggle.current?.focus();
              }}
            >
              <X size={17} />
            </button>
          </div>
          {stickers.map((name) => (
            <button
              key={name}
              type="button"
              disabled={locked || muted || !!pending}
              aria-label={'发送表情：' + name}
              onClick={() => send(token(name))}
            >
              <InkMessage text={token(name)} />
            </button>
          ))}
        </div>
      )}
      <div className={styles.entry}>
        <button
          type="button"
          ref={toggle}
          className={styles.smile}
          aria-label="表情包"
          title="表情包"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Smile size={24} />
        </button>
        <textarea
          ref={editorRef}
          aria-label="聊天消息"
          rows={1}
          maxLength={1000}
          placeholder={muted ? '当前已被禁言' : group ? '发送到公开群聊…' : '给好友发消息…'}
          onFocus={() => setOpen(false)}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229)
              return;
            if (matchMedia('(pointer: coarse)').matches && !e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            send();
          }}
        />
        <button className={styles.primary} disabled={locked || muted || !!pending || !draft.trim()}>
          <Send size={16} /> 发送
        </button>
      </div>
      <div className={styles.keyGuide}>
        <span>{group ? '公开群聊 · 登录诗友可见' : '仅你和好友可见'}</span>
        <span>Enter 发送　Shift + Enter 换行</span>
        {draft.length > 800 && <output>{draft.length} / 1000</output>}
      </div>
    </form>
  );
}
