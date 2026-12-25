'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type RefObject,
} from 'react';
import {
  BookOpen,
  CircleAlert,
  ImagePlus,
  LoaderCircle,
  Mic,
  Phone,
  RefreshCw,
  Search,
  Send,
  Smile,
  Square,
  Video,
  X,
} from 'lucide-react';
import type { LibraryPoemSummary, PoetrySearchResult } from '@/lib/poetry/library-types';
import {
  buildImageToken,
  buildPoemCardMessage,
  buildQuoteMessage,
  buildVoiceToken,
} from '@/lib/poetry/social-message-format';
import { InkMessage, stickers, token } from './ink-stickers';
import type { useRoomDelivery } from './use-room-delivery';
import styles from './chat.module.css';

export interface ActiveQuote {
  readonly author: string;
  readonly snippet: string;
}

export function Composer({
  delivery,
  editor: editorRef,
  room,
  muted,
  group,
  onSent,
  locked,
  quote,
  onClearQuote,
  onError,
  canCall,
  onDial,
}: {
  delivery: ReturnType<typeof useRoomDelivery>;
  editor: RefObject<HTMLTextAreaElement | null>;
  room: string | null;
  muted: boolean;
  locked: boolean;
  group: boolean;
  onSent: (sticker: boolean) => void;
  quote: ActiveQuote | null;
  onClearQuote: () => void;
  onError: (msg: string) => void;
  canCall?: boolean;
  onDial?: (mode: 'audio' | 'video') => void;
}) {
  const [panel, setPanel] = useState<'none' | 'stickers' | 'poem'>('none');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Poem picker state
  const [poemQuery, setPoemQuery] = useState('');
  const [poemResults, setPoemResults] = useState<LibraryPoemSummary[]>([]);
  const [searchingPoems, setSearchingPoems] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef(0);
  const recordCancelledRef = useRef(false);
  const recordTimerRef = useRef<number>(0);

  const toggle = useRef<HTMLButtonElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const { draft, setDraft, pending } = delivery;

  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight + 2, 128) + 'px';
  }, [draft, editorRef]);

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

  // Load popular or queried poems when poem picker is open
  useEffect(() => {
    if (panel !== 'poem') return;
    const controller = new AbortController();
    setSearchingPoems(true);
    const timer = window.setTimeout(async () => {
      try {
        const q = poemQuery.trim() || '月';
        const res = await fetch(`/api/poetry?q=${encodeURIComponent(q)}&page=1`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as PoetrySearchResult;
        if (!controller.signal.aborted) setPoemResults((data.poems ?? []).slice(0, 6));
      } catch {
        if (!controller.signal.aborted) setPoemResults([]);
      } finally {
        if (!controller.signal.aborted) setSearchingPoems(false);
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [panel, poemQuery]);

  function send(rawOverride?: string) {
    if (locked || muted || pending || uploadingMedia) return;
    let payload = rawOverride;
    if (!rawOverride && quote && draft.trim()) {
      payload = buildQuoteMessage(quote.author, quote.snippet, draft.trim());
    }
    const clearDraftToo = !rawOverride;
    if (!delivery.send(payload, clearDraftToo)) return;
    setPanel('none');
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

  function sendPoemCard(poem: LibraryPoemSummary) {
    const payload = buildPoemCardMessage({
      title: poem.title,
      author: [poem.dynasty, poem.author].filter(Boolean).join(' · '),
      excerpt: poem.preview,
      href: `/poems/${poem.id}`,
    });
    send(payload);
  }

  return (
    <form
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

      {panel === 'poem' && (
        <div className={styles.poemPicker} aria-label="发送古诗卡片" role="group">
          <div className={styles.poemPickerHead}>
            <strong>分享古诗卡片</strong>
            <button
              type="button"
              aria-label="关闭古诗选择"
              onClick={() => setPanel('none')}
            >
              <X size={16} />
            </button>
          </div>
          <label className={styles.poemPickerSearch}>
            <Search size={14} />
            <input
              autoFocus
              type="search"
              placeholder="搜诗名、诗人或一句诗（如：枫桥夜泊、李白）"
              value={poemQuery}
              onChange={(e) => setPoemQuery(e.target.value)}
            />
          </label>
          <div className={styles.poemPickerList}>
            {searchingPoems ? (
              <p className={styles.poemPickerEmpty}>正在检索诗库…</p>
            ) : poemResults.length === 0 ? (
              <p className={styles.poemPickerEmpty}>未找到相关诗作，换个关键词试试。</p>
            ) : (
              poemResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={styles.poemPickerItem}
                  disabled={locked || muted || !!pending}
                  onClick={() => sendPoemCard(item)}
                >
                  <div>
                    <strong>《{item.title}》</strong>
                    <small>
                      {[item.dynasty, item.author].filter(Boolean).join(' · ')}
                    </small>
                    <span>{item.preview}</span>
                  </div>
                  <em>发送</em>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* WeChat PC-style clean composer toolbar */}
      <div className={styles.composeBar}>
        <div className={styles.composeTools}>
          <button
            type="button"
            ref={toggle}
            className={styles.toolIconBtn}
            aria-label="表情包"
            title="墨团表情包"
            aria-expanded={panel === 'stickers'}
            disabled={locked || muted || recording}
            onClick={() => setPanel((p) => (p === 'stickers' ? 'none' : 'stickers'))}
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
            aria-expanded={panel === 'poem'}
            disabled={locked || muted || recording}
            onClick={() => setPanel((p) => (p === 'poem' ? 'none' : 'poem'))}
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
            aria-label="聊天消息"
            rows={2}
            maxLength={1000}
            placeholder={
              muted
                ? '当前已被禁言'
                : group
                  ? '发送到公开群聊…（支持 Ctrl+V 粘贴截图）'
                  : '给好友发消息…（支持 Ctrl+V 粘贴截图）'
            }
            onFocus={() => setPanel('none')}
            onPaste={handlePaste}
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
          <button
            className={styles.primary}
            disabled={locked || muted || !!pending || uploadingMedia || !draft.trim()}
          >
            <Send size={15} /> 发送
          </button>
        </div>
      )}

      <div className={styles.keyGuide}>
        <span>{group ? '公开群聊 · 登录诗友可见' : '私密会话 · 仅你和好友可见'}</span>
        <span>Enter 发送 · Shift + Enter 换行</span>
        {draft.length > 800 && <output>{draft.length} / 1000</output>}
      </div>
    </form>
  );
}
