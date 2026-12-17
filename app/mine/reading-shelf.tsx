'use client';

import { useEffect, useState, useRef } from 'react';
import { ArrowRight, Bookmark, BookOpen, Clock3, Search, Undo2 } from 'lucide-react';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { ShijingLink } from '@/components/poetry/shijing-link';
import {
  clearRecent,
  readShelf,
  recentPoems,
  setSaved,
  useReader,
  type ShelfPoem,
} from '@/lib/poetry/reading-shelf';
import styles from './reading-shelf.module.css';

export function ReadingShelf() {
  const reader = useReader();
  const key = reader?.key;
  const userId = reader?.userId ?? null;
  const [items, setItems] = useState<ShelfPoem[] | null>(null);
  const [recent, setRecent] = useState<ShelfPoem[]>([]);
  const [query, setQuery] = useState('');
  const [issue, setIssue] = useState('');
  const [revision, setRevision] = useState(0);
  const [undo, setUndo] = useState<ShelfPoem | null>(null);
  const [saving, setSaving] = useState(false);
  const [display, setDisplay] = useState<'saved' | 'recent'>('saved');
  const serial = useRef(0);
  const restored = useRef<string | null>(null);
  const unavailable = useShijingAuth((s) => s.loaded && !s.loading && !s.ownerId);
  const refreshIdentity = useShijingAuth((s) => s.refresh);

  // Restore the last list only on the trip back from a poem. A private
  // filter must not leak into a shared link or into a different account.
  function rememberView() {
    if (!key) return;
    try {
      sessionStorage.setItem(key + ':return', JSON.stringify({ display, query, at: Date.now() }));
    } catch {
      /* A direct link still works with browser storage disabled. */
    }
  }
  useEffect(() => {
    if (!key || restored.current === key) return;
    restored.current = key;
    try {
      const token = key + ':return';
      const value = sessionStorage.getItem(token);
      if (!value) return;
      sessionStorage.removeItem(token);
      const view = JSON.parse(value);
      if (typeof view?.at !== 'number' || Date.now() - view.at > 30 * 60 * 1000) return;
      setDisplay(view.display === 'recent' ? 'recent' : 'saved');
      if (typeof view.query === 'string') setQuery(view.query.slice(0, 100));
    } catch {
      /* No return state. */
    }
  }, [key]);

  useEffect(() => {
    if (!key) return;
    let active = true;
    const identity = { key, userId };
    async function refresh() {
      const ticket = ++serial.current;
      setRecent(recentPoems(identity.key));
      try {
        const data = await readShelf(identity);
        if (active && ticket === serial.current) {
          setItems(data);
          setIssue('');
        }
      } catch {
        if (active && ticket === serial.current)
          setIssue('暂时无法读取收藏。请检查登录状态后重试。');
      }
    }
    void refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [key, userId, revision]);

  async function change(poem: ShelfPoem, enable: boolean) {
    if (!reader || saving) return;
    setSaving(true);
    setIssue('');
    ++serial.current;
    try {
      await setSaved(reader, poem, enable);
      setItems((existing) => {
        const rest = (existing || []).filter((p) => p.id !== poem.id);
        return enable ? [poem, ...rest] : rest;
      });
      setUndo(enable ? null : poem);
    } catch (e) {
      setIssue(e instanceof Error ? e.message : '收藏未能更新，请再试一次。');
    } finally {
      setSaving(false);
    }
  }
  if (!reader && unavailable)
    return (
      <p role="alert" className={styles.notice}>
        暂时无法确认书斋身份。<button onClick={() => void refreshIdentity()}>重试</button>
      </p>
    );
  const showingSaved = display === 'saved';
  const source = showingSaved ? items : recent;
  const needle = query.trim().toLowerCase();
  const filtered = (source || []).filter((p) =>
    [p.title, p.author, p.dynasty, p.collection, p.preview]
      .join(' ')
      .toLowerCase()
      .includes(needle),
  );

  return (
    <section className={styles.shelf} aria-label="我的诗藏">
      <div className={styles.heading}>
        <div className={styles.modes} role="group" aria-label="按收藏或阅读时间浏览">
          <button
            aria-pressed={showingSaved}
            onClick={() => {
              setDisplay('saved');
              setQuery('');
            }}
          >
            <Bookmark size={16} aria-hidden="true" />
            收藏 {items?.length ?? '…'}
          </button>
          <button
            aria-pressed={!showingSaved}
            onClick={() => {
              setDisplay('recent');
              setQuery('');
            }}
          >
            <Clock3 size={16} aria-hidden="true" />
            最近读过 {recent.length}
          </button>
        </div>
        <label className={styles.search}>
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="在诗藏中查找"
            aria-label="搜索诗藏"
            maxLength={100}
          />
        </label>
      </div>
      <div className={styles.hint}>
        {showingSaved
          ? userId
            ? '收藏按时间倒序排列，仅自己可见。'
            : '游客收藏仅保存在当前浏览器，不会自动并入账号。'
          : '仅保留本标签页最近读过的 12 篇，关闭后清除。'}
        {!showingSaved && !!recent.length && key && (
          <button
            onClick={() => {
              clearRecent(key);
              setRecent([]);
              setQuery('');
            }}
          >
            清空最近阅读
          </button>
        )}
      </div>
      {issue && (
        <p role="alert" className={styles.notice}>
          {issue} <button onClick={() => setRevision((x) => x + 1)}>重试</button>
        </p>
      )}
      {undo && (
        <p role="status" className={styles.notice}>
          《{undo.title}》已移出诗藏。
          <button disabled={saving} onClick={() => void change(undo, true)}>
            <Undo2 size={16} aria-hidden="true" />
            撤销
          </button>
        </p>
      )}
      {!source && !issue && <p role="status">正在打开诗藏…</p>}
      {!!source && !filtered.length && (
        <div className={styles.empty}>
          <BookOpen size={30} aria-hidden="true" />
          <h2>
            {needle ? '诗藏里没有匹配的篇目' : showingSaved ? '还没有收藏原诗' : '尚无阅读记录'}
          </h2>
          <p>
            {needle
              ? '可按诗名、作者、朝代或首句查找。'
              : showingSaved
                ? '在原诗页点「收藏原诗」，便可在这里重读。'
                : '打开一篇原诗，稍后从这里接着读。'}
          </p>
          {needle ? (
            <button onClick={() => setQuery('')}>清除关键词</button>
          ) : (
            <ShijingLink href="/poets?mode=works">
              去选一首诗 <ArrowRight size={16} />
            </ShijingLink>
          )}
        </div>
      )}
      <ol className={styles.list}>
        {filtered.map((poem) => {
          const saved = items?.some((p) => p.id === poem.id);
          return (
            <li key={poem.id}>
              <ShijingLink
                href={'/poems/' + poem.id + '?catalog=' + encodeURIComponent('/mine?tab=shelf')}
                className={styles.poem}
                onClickCapture={(event) => {
                  if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey)
                    rememberView();
                }}
              >
                <span className={styles.byline}>
                  {[poem.dynasty, poem.author, poem.collection].filter(Boolean).join(' · ')}{' '}
                  <small>馆藏号 {poem.id.slice(-8)}</small>
                </span>
                <strong>{poem.title}</strong>
                <span className={styles.preview}>{poem.preview}</span>
              </ShijingLink>
              <button
                type="button"
                aria-pressed={!!saved}
                aria-label={(saved ? '取消收藏' : '收藏') + '《' + poem.title + '》'}
                disabled={saving || !items}
                onClick={() => void change(poem, !saved)}
              >
                <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
                {saved ? '已收藏' : '收藏'}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
