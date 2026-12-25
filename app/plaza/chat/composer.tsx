'use client';
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import dynamic from 'next/dynamic';
import { AtSign, BookOpen, CircleAlert, Compass, RefreshCw, ScrollText, Send, Smile, SquarePlay, X } from 'lucide-react';
import { CHAT_FUNCTIONS, chatMentionAt, chatSharePreview, readChatShare, writeChatShare, type ChatShareCard, type ChatShareKind } from '@/lib/poetry/chat-share';
import { InkMessage, stickers, token } from './ink-stickers';
import type { useRoomDelivery } from './use-room-delivery';
import { SharedContentCard } from './shared-content-card';
import styles from './chat.module.css';
import sharing from './content-sharing.module.css';

const ContentPicker = dynamic(() => import('./content-picker').then(module => module.ContentPicker), {
  ssr: false, loading: () => <div className={sharing.picker} role="status">正在打开内容选择…</div>,
});
const icons = { poem: BookOpen, map: Compass, biography: ScrollText, work: SquarePlay };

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
  const [mention, setMention] = useState<ReturnType<typeof chatMentionAt>>(null);
  const [active, setActive] = useState(0);
  const [picker, setPicker] = useState<{ kind: ChatShareKind; query: string; range: ReturnType<typeof chatMentionAt> } | null>(null);
  const [shareError, setShareError] = useState('');
  const composing = useRef(false);
  const composerRef = useRef<HTMLFormElement>(null);
  const focusRequest = useRef<number | null>(null);
  const menuId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const { draft, setDraft, pending } = delivery;
  const parts = readChatShare(draft);
  const blocked = locked || muted || !!pending;
  const matches = CHAT_FUNCTIONS.filter(item => !mention?.query || item.name.includes(mention.query));
  const choices = matches.length ? matches : CHAT_FUNCTIONS;
  const menu = !blocked && !!mention && !picker;
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!composerRef.current?.contains(event.target as Node)) {
        if (focusRequest.current !== null) { cancelAnimationFrame(focusRequest.current); focusRequest.current = null; }
        setMention(null); setPicker(null); setOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      if (focusRequest.current !== null) cancelAnimationFrame(focusRequest.current);
    };
  }, []);
  const focusEditor = () => {
    if (focusRequest.current !== null) cancelAnimationFrame(focusRequest.current);
    focusRequest.current = requestAnimationFrame(() => {
      focusRequest.current = null;
      editorRef.current?.focus({ preventScroll: true });
    });
  };
  function openPicker(kind: ChatShareKind) {
    if (focusRequest.current !== null) { cancelAnimationFrame(focusRequest.current); focusRequest.current = null; }
    const name = CHAT_FUNCTIONS.find(item => item.kind === kind)!.name;
    setPicker({ kind, query: mention?.query === name ? '' : mention?.query || '', range: mention });
    setMention(null); setOpen(false); setShareError('');
  }
  function pick(card: ChatShareCard): string | null {
    if (blocked) return '当前无法发送，请先恢复会话。';
    const range = picker?.range;
    const text = range ? parts.text.slice(0, range.start) + parts.text.slice(range.end) : parts.text;
    const next = writeChatShare(text, card);
    if (next.length > 1000) return '这条消息过长，请缩短附言或引用内容后再添加卡片。';
    setDraft(next); setPicker(null); setMention(null); setShareError(''); focusEditor();
    return null;
  }
  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight + 2, 120) + 'px';
  }, [parts.text, editorRef]);
  function send(sticker?: string) {
    if (!sticker && (menu || picker)) return;
    if (locked || muted || pending || !delivery.send(sticker)) return;
    setOpen(false);
    setMention(null); setPicker(null); setShareError('');
    onSent(!!sticker);
    if (!matchMedia('(pointer: coarse)').matches) editorRef.current?.focus({ preventScroll: true });
  }
  return (
    <form
      ref={composerRef}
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
      {menu && <div className={sharing.menu} id={menuId} role="listbox" aria-label="诗境功能菜单">
        <div className={sharing.heading}><strong>选择诗境功能</strong><span className={sharing.hint}>↑↓ 选择 · Enter 确认 · Esc 关闭</span></div>
        {choices.map((item, index) => {
          const Icon = icons[item.kind];
          return <button type="button" key={item.kind} id={`${menuId}-${index}`} role="option" aria-selected={active % choices.length === index}
            className={sharing.menuItem} onMouseDown={event => event.preventDefault()} onClick={() => openPicker(item.kind)}>
            <Icon size={20} aria-hidden="true" /><span><strong>@{item.name}</strong><small>{matches.length ? item.description : `在${item.name}中查找“${mention.query}”`}</small></span>
          </button>;
        })}
      </div>}
      {picker && !blocked && <ContentPicker key={picker.kind} kind={picker.kind} initialQuery={picker.query}
        replace={!!parts.card} onClose={() => { setPicker(null); setMention(null); focusEditor(); }} onPick={pick} />}
      {parts.card && <div className={sharing.attachment}>
        <SharedContentCard key={parts.card.href} card={parts.card} preview />
        <button type="button" className={`${sharing.iconButton} ${sharing.remove}`} aria-label="移除分享卡片"
          disabled={blocked} onClick={() => { setDraft(parts.text); setShareError(''); }}><X size={17} /></button>
      </div>}
      {shareError && <p className={sharing.error} role="alert">{shareError}</p>}
      {pending && (
        <div
          role={pending.error ? 'alert' : 'status'}
          className={styles.delivery}
          data-failed={!!pending.error}
        >
          {pending.error ? <CircleAlert size={15} /> : <span className={styles.pulse} />}
          <span>
            {pending.error || '发送中…'} <em>{chatSharePreview(pending.text).slice(0, 42)}</em>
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
          onClick={() => { setOpen(!open); setMention(null); setPicker(null); }}
        >
          <Smile size={24} />
        </button>
        <button type="button" className={sharing.iconButton} disabled={blocked} aria-label="打开诗境功能菜单"
          aria-expanded={menu} title="诗境功能（@）" onClick={() => {
            setOpen(false); setPicker(null); setActive(0);
            setMention(mention ? null : { start: editorRef.current?.selectionStart ?? parts.text.length, end: editorRef.current?.selectionStart ?? parts.text.length, query: '' });
            focusEditor();
          }}><AtSign size={22} aria-hidden="true" /></button>
        <textarea
          ref={editorRef}
          role="combobox"
          aria-label="聊天消息"
          rows={1}
          maxLength={1000 - (parts.card ? writeChatShare('', parts.card).length + 1 : 0)}
          placeholder={muted ? '当前已被禁言' : group ? '发送到公开群聊…' : '给好友发消息…'}
          onFocus={() => { setOpen(false); if (picker) { setPicker(null); setMention(null); } }}
          value={parts.text}
          aria-controls={menu ? menuId : undefined}
          aria-expanded={menu}
          aria-autocomplete="list"
          aria-activedescendant={menu ? `${menuId}-${active % choices.length}` : undefined}
          onCompositionStart={() => { composing.current = true; setMention(null); }}
          onCompositionEnd={event => { composing.current = false; setMention(chatMentionAt(event.currentTarget.value, event.currentTarget.selectionStart)); setActive(0); }}
          onChange={event => {
            setDraft(writeChatShare(event.target.value, parts.card)); setShareError('');
            if (!composing.current) { setMention(chatMentionAt(event.target.value, event.target.selectionStart)); setActive(0); }
          }}
          onClick={event => { if (!picker && !composing.current) { setMention(chatMentionAt(event.currentTarget.value, event.currentTarget.selectionStart)); setActive(0); } }}
          onKeyUp={event => {
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) && !picker && !composing.current) {
              setMention(chatMentionAt(event.currentTarget.value, event.currentTarget.selectionStart)); setActive(0);
            }
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || composing.current || e.keyCode === 229) return;
            if (menu) {
              if (e.key === 'Escape') { e.preventDefault(); setMention(null); return; }
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault(); setActive(value => (value + (e.key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length); return;
              }
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); openPicker(choices[active % choices.length].kind); return; }
            }
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229)
              return;
            if (matchMedia('(pointer: coarse)').matches && !e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            send();
          }}
        />
        <button className={styles.primary} disabled={blocked || menu || !!picker || !draft.trim() || draft.length > 1000}>
          <Send size={16} /> 发送
        </button>
      </div>
      <div className={styles.keyGuide}>
        <span>{group ? '公开群聊 · 登录诗友可见' : '仅你和好友可见'}</span>
        <span>@ 选内容　Enter 发送　Shift + Enter 换行</span>
        {draft.length > 800 && <output>{draft.length} / 1000</output>}
      </div>
    </form>
  );
}
