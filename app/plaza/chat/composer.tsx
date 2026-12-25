'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type RefObject,
} from 'react';
import dynamic from 'next/dynamic';
import {
  AtSign, Compass, ScrollText, SquarePlay,
  BookOpen,
  CircleAlert,
  ImagePlus,
  LoaderCircle,
  Mic,
  Phone,
  RefreshCw,
  Send,
  Smile,
  Square,
  Video,
  X,
} from 'lucide-react';
import { CHAT_FUNCTIONS, chatMentionAt, readChatShare, writeChatShare, type ChatShareCard, type ChatShareKind } from '@/lib/poetry/chat-share';
import {
  buildImageToken,
  buildQuoteMessage,
  buildVoiceToken,
  summarizeSocialMessage,
} from '@/lib/poetry/social-message-format';
import { InkMessage, stickers, token } from './ink-stickers';
import type { useRoomDelivery } from './use-room-delivery';
import styles from './chat.module.css';
import sharing from './content-sharing.module.css';
import { SharedContentCard } from './shared-content-card';

const ContentPicker = dynamic(() => import('./content-picker').then(module => module.ContentPicker), {
  ssr: false, loading: () => <div className={sharing.picker} role="status">正在打开内容选择…</div>,
});
const icons = { poem: BookOpen, map: Compass, biography: ScrollText, work: SquarePlay };

export interface ActiveQuote {
  readonly author: string;
  readonly snippet: string;
}

export function Composer({
  delivery,
  editor: editorRef,
  room = null,
  muted,
  group,
  onSent,
  locked,
  quote = null,
  onClearQuote = () => {},
  onError = () => {},
  canCall,
  onDial,
}: {
  delivery: ReturnType<typeof useRoomDelivery>;
  editor: RefObject<HTMLTextAreaElement | null>;
  room?: string | null;
  muted: boolean;
  locked: boolean;
  group: boolean;
  onSent: (sticker: boolean) => void;
  quote?: ActiveQuote | null;
  onClearQuote?: () => void;
  onError?: (msg: string) => void;
  canCall?: boolean;
  onDial?: (mode: 'audio' | 'video') => void;
}) {
  const [panel, setPanel] = useState<'none' | 'stickers'>('none');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef(0);
  const recordCancelledRef = useRef(false);
  const recordTimerRef = useRef<number>(0);

  const [mention, setMention] = useState<ReturnType<typeof chatMentionAt>>(null);
  const [active, setActive] = useState(0);
  const [picker, setPicker] = useState<{ kind: ChatShareKind; query: string; range: ReturnType<typeof chatMentionAt> } | null>(null);
  const [shareError, setShareError] = useState('');
  const composing = useRef(false);
  const composerRef = useRef<HTMLFormElement>(null);
  const focusRequest = useRef<number | null>(null);
  const menuId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const { draft, setDraft, pending } = delivery;
  const parts = readChatShare(draft);
  const blocked = locked || muted || !!pending || uploadingMedia || recording;
  const matches = CHAT_FUNCTIONS.filter(item => !mention?.query || item.name.includes(mention.query));
  const choices = matches.length ? matches : CHAT_FUNCTIONS;
  const menu = !blocked && !!mention && !picker;
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!composerRef.current?.contains(event.target as Node)) {
        if (focusRequest.current !== null) { cancelAnimationFrame(focusRequest.current); focusRequest.current = null; }
        setMention(null); setPicker(null); setPanel('none');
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
    setMention(null); setPanel('none'); setShareError('');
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
    el.style.height = Math.min(el.scrollHeight + 2, 128) + 'px';
  }, [parts.text, editorRef]);

  // Cleanup active voice recorder on unmount or room change
  useEffect(() => {
    return () => {
      window.clearInterval(recordTimerRef.current);
      recordCancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {}
      }
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function send(rawOverride?: string) {
    if (!rawOverride && (menu || picker)) return;
    if (locked || muted || pending || uploadingMedia) return;
    let payload = rawOverride;
    if (!rawOverride && draft.length > 1000) { setShareError("这条消息过长，请缩短附言或引用内容。"); return; }
    if (!rawOverride && quote && draft.trim()) {
      payload = buildQuoteMessage(quote.author, quote.snippet, draft.trim());
    }
    const clearDraftToo = !rawOverride;
    if (!delivery.send(payload, clearDraftToo)) return;
    setPanel('none');
    setMention(null); setPicker(null); setShareError('');
    if (clearDraftToo) onClearQuote();
    onSent(Boolean(rawOverride));
    if (!matchMedia('(pointer: coarse)').matches) editorRef.current?.focus({ preventScroll: true });
  }

  async function uploadAndSendImage(file: File) {
    if (locked || muted || pending || uploadingMedia) return;
    if (file.size > 5 * 1024 * 1024) {
      onError('单张图片不能超过 5MB。');
      return;
    }
    setUploadingMedia(true);
    onError('');
    try {
      const form = new FormData();
      form.append('kind', 'image');
      if (room) form.append('target', room);
      form.append('file', file);
      const res = await fetch('/api/poetry/social/media', { method: 'POST', body: form });
      const data = (await res.json().catch(() => null)) as {
        url?: string;
        width?: number;
        height?: number;
        error?: string;
      } | null;
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || '图片上传失败，请稍后重试。');
      }
      const msg = buildImageToken(data.url, data.width || 480, data.height || 360);
      delivery.send(msg, false);
      onSent(true);
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : '图片发送失败。');
    } finally {
      setUploadingMedia(false);
    }
  }

  function handleImageInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void uploadAndSendImage(file);
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          void uploadAndSendImage(file);
          return;
        }
      }
    }
  }

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    setDragOver(false);
    const file = Array.from(event.dataTransfer.files).find((f) => f.type.startsWith('image/'));
    if (file) void uploadAndSendImage(file);
  }

  async function startVoiceRecording() {
    if (locked || muted || pending || uploadingMedia || recording) return;
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      onError('发送语音条需要在 HTTPS 或 localhost 安全环境下使用。');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError('当前浏览器暂不支持录制语音消息。');
      return;
    }
    onError('');
    setPanel('none');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
            ? 'audio/ogg;codecs=opus'
            : '';
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recordChunksRef.current = [];
      recordCancelledRef.current = false;
      recordStartRef.current = Date.now();
      setRecordSec(1);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        window.clearInterval(recordTimerRef.current);
        stream.getTracks().forEach((t) => t.stop());
        recordStreamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        if (recordCancelledRef.current) return;
        const durationMs = Math.max(800, Date.now() - recordStartRef.current);
        const blobType = (recorder.mimeType || 'audio/webm').split(';')[0]!;
        const blob = new Blob(recordChunksRef.current, { type: blobType });
        if (blob.size < 100) {
          onError('说话时间太短，请按住稍长一点再发送。');
          return;
        }
        void (async () => {
          setUploadingMedia(true);
          try {
            const form = new FormData();
            form.append('kind', 'voice');
            form.append('durationMs', String(durationMs));
            if (room) form.append('target', room);
            form.append('file', new File([blob], 'voice.webm', { type: blobType }));
            const res = await fetch('/api/poetry/social/media', { method: 'POST', body: form });
            const data = (await res.json().catch(() => null)) as {
              url?: string;
              durationMs?: number;
              error?: string;
            } | null;
            if (!res.ok || !data?.url) {
              throw new Error(data?.error || '语音发送失败，请稍后重试。');
            }
            const sec = Math.max(1, Math.round((data.durationMs || durationMs) / 1000));
            delivery.send(buildVoiceToken(data.url, sec), false);
            onSent(true);
          } catch (cause) {
            onError(cause instanceof Error ? cause.message : '语音发送失败。');
          } finally {
            setUploadingMedia(false);
          }
        })();
      };

      recorder.start();
      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordStartRef.current) / 1000) + 1;
        setRecordSec(elapsed);
        if (elapsed >= 60) {
          stopVoiceRecording(false);
        }
      }, 500);
    } catch (error) {
      onError(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? '请允许浏览器使用麦克风后再发送语音条。'
          : '无法启动麦克风录音，请检查设备权限。',
      );
    }
  }

  function stopVoiceRecording(cancel: boolean) {
    recordCancelledRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      window.clearInterval(recordTimerRef.current);
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
      setRecording(false);
    }
  }

  return (
    <form
      ref={composerRef}
      className={styles.compose}
      data-drag-over={dragOver}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      onKeyDown={(e) => {
        if (panel !== 'none' && e.key === 'Escape') {
          e.preventDefault();
          setPanel('none');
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
            {pending.error || '发送中…'} <em>{summarizeSocialMessage(pending.text).slice(0, 42)}</em>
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

      {panel === 'stickers' && (
        <div className={styles.stickers} aria-label="墨团表情包" role="group">
          <div>
            <strong>墨团 · 诗友表情</strong>
            <button
              type="button"
              aria-label="关闭表情包"
              onClick={() => {
                setPanel('none');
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

      {/* WeChat PC-style clean composer toolbar */}
      <div className={styles.composeBar}>
        <div className={styles.composeTools}>
          <button type="button" className={styles.toolIconBtn} disabled={blocked} aria-label="打开诗境功能菜单"
            aria-expanded={menu} title="诗境功能（@）" onClick={() => {
              setPanel('none'); setPicker(null); setActive(0);
              setMention(mention ? null : { start: editorRef.current?.selectionStart ?? parts.text.length, end: editorRef.current?.selectionStart ?? parts.text.length, query: '' });
              focusEditor();
            }}><AtSign size={18} aria-hidden="true" /></button>

          <button
            type="button"
            ref={toggle}
            className={styles.toolIconBtn}
            aria-label="表情包"
            title="墨团表情包"
            aria-expanded={panel === 'stickers'}
            disabled={locked || muted || recording}
            onClick={() => { setPanel((p) => (p === 'stickers' ? 'none' : 'stickers')); setMention(null); setPicker(null); }}
          >
            <Smile size={18} />
          </button>
          <button
            type="button"
            className={styles.toolIconBtn}
            aria-label="发送图片"
            title="发送图片（也支持 Ctrl+V 直接粘贴截图）"
            disabled={locked || muted || uploadingMedia || recording}
            onClick={() => imageInputRef.current?.click()}
          >
            {uploadingMedia ? (
              <LoaderCircle size={18} className={styles.spin} />
            ) : (
              <ImagePlus size={18} />
            )}
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className={styles.hiddenFile}
            onChange={handleImageInputChange}
          />
          <button
            type="button"
            className={styles.toolIconBtn}
            aria-label="发送语音条"
            title="录制语音消息"
            disabled={locked || muted || uploadingMedia || recording}
            onClick={() => void startVoiceRecording()}
          >
            <Mic size={18} />
          </button>
          <button
            type="button"
            className={styles.toolIconBtn}
            aria-label="发送古诗卡片"
            title="搜一首诗以卡片形式发送"
            aria-expanded={picker?.kind === 'poem'}
            disabled={locked || muted || recording}
            onClick={() => openPicker('poem')}
          >
            <BookOpen size={18} />
          </button>
        </div>

        {canCall && onDial && (
          <div className={styles.composeCallTools}>
            <button
              type="button"
              className={styles.toolIconBtn}
              title="语音通话"
              aria-label="工具栏语音通话"
              disabled={locked || muted || recording}
              onClick={() => onDial('audio')}
            >
              <Phone size={17} />
            </button>
            <button
              type="button"
              className={styles.toolIconBtn}
              title="视频通话"
              aria-label="工具栏视频通话"
              disabled={locked || muted || recording}
              onClick={() => onDial('video')}
            >
              <Video size={17} />
            </button>
          </div>
        )}
      </div>

      {/* Active Quote Preview Banner (WeChat-style) */}
      {quote && (
        <div className={styles.quoteBar} role="status">
          <span>
            引用 <strong>{quote.author}</strong>：{quote.snippet}
          </span>
          <button type="button" aria-label="取消引用" onClick={onClearQuote}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* Recording bar OR normal textarea entry */}
      {recording ? (
        <div className={styles.recordBar} role="status">
          <span className={styles.recordDot} aria-hidden="true" />
          <strong>正在录音 {recordSec}&quot;</strong>
          <small>最长 60 秒</small>
          <div className={styles.recordBtns}>
            <button
              type="button"
              className={styles.recordCancel}
              onClick={() => stopVoiceRecording(true)}
            >
              取消
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={() => stopVoiceRecording(false)}
            >
              <Square size={13} />
              发送语音
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.entry}>
        <textarea
          ref={editorRef}
          role="combobox"
          aria-label="聊天消息"
          rows={2}
          maxLength={1000 - (parts.card ? writeChatShare('', parts.card).length + 1 : 0)}
          placeholder={muted ? '当前已被禁言' : group ? '发送到公开群聊…' : '给好友发消息…'}
          onFocus={() => { setPanel('none'); if (picker) { setPicker(null); setMention(null); } }}
          onPaste={handlePaste}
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
          <button
            className={styles.primary}
            disabled={blocked || menu || !!picker || !draft.trim() || draft.length > 1000}
          >
            <Send size={15} /> 发送
          </button>
        </div>
      )}

      <div className={styles.keyGuide}>
        <span>{group ? '公开群聊 · 登录诗友可见' : '私密会话 · 仅你和好友可见'}</span>
        <span>@ 选内容 · Enter 发送 · Shift + Enter 换行</span>
        {draft.length > 800 && <output>{draft.length} / 1000</output>}
      </div>
    </form>
  );
}
