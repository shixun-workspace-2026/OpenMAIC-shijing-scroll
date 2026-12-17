'use client';
import { useEffect, useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
import styles from './chat.module.css';

export function ShareDraft({
  poem,
  work,
  insert,
}: {
  poem: string | null;
  work: string | null;
  insert: (room: string | null, text: string, append: boolean) => boolean;
}) {
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState('');
  const [dismissed, setDismissed] = useState(false);
  const href = poem ? '/poems/' + poem : '/plaza/' + work;
  useEffect(() => {
    const abort = new AbortController();
    const url = poem ? '/api/poetry?id=' + poem : '/api/poetry/plaza/' + work;
    void fetch(url, { signal: abort.signal, cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const data = await res.json();
        const source = poem ? data.poem : data;
        if (!source?.title || abort.signal.aborted) return;
        const title = String(source.title)
          .replace(/[\r\n]/g, ' ')
          .slice(0, 120);
        const author = String(source.author ?? source.authorName ?? '')
          .replace(/[\r\n]/g, ' ')
          .slice(0, 50);
        const text = `《${title}》${author ? ' · ' + author : ''}\n${href}`;
        if (insert(null, text, false)) setMessage('已放入群聊草稿，确认后再发送。');
        else {
          setMessage('已有草稿，是否在后面加上《' + title + '》？');
          setDraft(text);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setMessage('暂时无法载入分享内容，你的草稿仍保留。');
      });
    return () => abort.abort();
  }, [insert, poem, work, href]);
  function dismiss() {
    setDismissed(true);
    // Keep a refresh from restoring a share the user has already reviewed.
    history.replaceState(null, '', '/plaza/chat?view=group');
  }
  if (dismissed) return null;
  return (
    <div className={styles.share} role="status">
      <BookOpen size={17} aria-hidden="true" />
      <span>{message || '正在载入分享内容…'}</span>
      <ShijingLink href={href}>{poem ? '读原诗' : '看作品'}</ShijingLink>
      {draft && (
        <button
          type="button"
          onClick={() => {
            if (insert(null, draft, true)) dismiss();
            else setMessage('草稿过长，删减后再添入。');
          }}
        >
          追加
        </button>
      )}
      <button type="button" onClick={dismiss} aria-label="关闭分享提示">
        <X size={17} />
      </button>
    </div>
  );
}
