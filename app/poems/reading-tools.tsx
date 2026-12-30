'use client';

import { useEffect, useState } from 'react';
import { Bookmark, BookMarked, Check, Compass, Copy, MessagesSquare, Type } from 'lucide-react';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { safeCopyText } from '@/lib/utils/clipboard';
import {
  isSaved,
  rememberPoem,
  setSaved,
  shelfChanged,
  useReader,
  type ShelfPoem,
} from '@/lib/poetry/reading-shelf';
import styles from './reading.module.css';

export function ReadingTools({ poem, mapHref }: { poem: ShelfPoem; mapHref?: string }) {
  const reader = useReader();
  const userId = reader?.userId ?? null;
  const owner = reader?.key;
  const unavailable = useShijingAuth((s) => s.loaded && !s.loading && !s.ownerId);
  const refreshIdentity = useShijingAuth((s) => s.refresh);
  const key = owner + ':' + poem.id;
  const [state, setState] = useState<{
    key: string;
    saved: boolean;
    busy?: boolean;
    message?: string;
    error?: boolean;
  } | null>(null);
  const current = state?.key === key ? state : null;
  const [copyStatus, setCopyStatus] = useState('');
  const [large, setLarge] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const paper = document.getElementById('reading-leaf');
    try {
      const value = localStorage.getItem('shijing:verse-size') === 'large';
      setLarge(value);
      if (paper) paper.dataset.textSize = value ? 'large' : 'normal';
    } catch {
      /* The button still works without storage. */
    }
  }, [poem.id]);

  useEffect(() => {
    if (!owner) return;
    rememberPoem(owner, poem);
    let live = true;
    let serial = 0;
    async function load() {
      const ticket = ++serial;
      try {
        const saved = await isSaved({ key: owner!, userId }, poem.id);
        if (live && serial === ticket)
          setState((previous) =>
            previous?.key === key &&
            (previous.busy || (!previous.error && previous.saved === saved))
              ? previous
              : { key, saved },
          );
      } catch {
        if (live && serial === ticket)
          setState({ key, saved: false, error: true, message: '暂时无法读取收藏。' });
      }
    }
    void load();
    window.addEventListener('storage', load);
    window.addEventListener('pageshow', load);
    window.addEventListener(shelfChanged, load);
    return () => {
      live = false;
      window.removeEventListener('storage', load);
      window.removeEventListener('pageshow', load);
      window.removeEventListener(shelfChanged, load);
    };
  }, [key, owner, poem, userId, revision]);

  async function bookmark() {
    if (!reader && unavailable) {
      await refreshIdentity();
      return;
    }
    if (!reader || !current || current.busy) return;
    setCopyStatus('');
    if (current.error) {
      setState(null);
      setRevision((n) => n + 1);
      return;
    }
    setState({ ...current, busy: true, message: '' });
    const saved = !current.saved;
    try {
      await setSaved(reader, poem, saved);
      setState({
        key,
        saved,
        message: !saved ? '已取消收藏。' : userId ? '已存入账号。' : '仅保存在本机游客书斋。',
      });
    } catch (e) {
      setState({
        ...current,
        busy: false,
        message: e instanceof Error ? e.message : '保存失败，请重试。',
      });
    }
  }

  async function copy() {
    const text = Array.from(document.querySelectorAll('#poem-body > p'), (p) => p.textContent).join(
      '\n',
    );
    const full =
      '《' +
      poem.title +
      '》\n' +
      [poem.dynasty, poem.author].filter(Boolean).join(' · ') +
      '\n' +
      text;
    if (await safeCopyText(full)) {
      setCopyStatus('已复制诗文。');
      return;
    }
    const body = document.getElementById('poem-body');
    const selection = window.getSelection();
    if (body && selection) {
      const range = document.createRange();
      range.selectNodeContents(body);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    setCopyStatus('请手动复制选中的原诗。');
  }

  function toggleSize() {
    const paper = document.getElementById('reading-leaf');
    const value = large ? 'normal' : 'large';
    if (paper) paper.dataset.textSize = value;
    setLarge(!large);
    try {
      localStorage.setItem('shijing:verse-size', value);
    } catch {
      /* session only */
    }
  }

  return (
    <section className={styles.tools} aria-label="阅读工具">
      <div className={styles.actions}>
        <button
          type="button"
          aria-pressed={!!current?.saved}
          disabled={!unavailable && (!current || current.busy)}
          onClick={bookmark}
        >
          <Bookmark size={17} fill={current?.saved ? 'currentColor' : 'none'} aria-hidden="true" />
          {unavailable || current?.error
            ? '重试收藏'
            : current?.busy
              ? '保存中'
              : current?.saved
                ? '已收藏'
                : '收藏原诗'}
        </button>
        <ShijingLink href={'/plaza/chat?poem=' + poem.id}>
          <MessagesSquare size={17} aria-hidden="true" />
          分享给诗友
        </ShijingLink>
        <button type="button" onClick={copy}>
          {copyStatus.startsWith('已复制') ? (
            <Check size={17} aria-hidden="true" />
          ) : (
            <Copy size={17} aria-hidden="true" />
          )}
          复制诗文
        </button>
        <button type="button" aria-pressed={large} onClick={toggleSize}>
          <Type size={17} aria-hidden="true" />
          {large ? '标准字号' : '放大字号'}
        </button>
        {mapHref && (
          <ShijingLink href={mapHref} title={`在诗境舆图寻迹《${poem.title}》`}>
            <Compass size={17} aria-hidden="true" />
            全诗舆图
          </ShijingLink>
        )}
      </div>
      <div className={styles.feedback} role="status">
        {copyStatus || (unavailable ? '暂时无法确认书斋身份。' : current?.message)}
        <ShijingLink href="/mine?tab=shelf#study-tabs">
          <BookMarked size={14} aria-hidden="true" />
          查看诗藏
        </ShijingLink>
      </div>
    </section>
  );
}
