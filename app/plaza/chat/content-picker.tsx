'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { CHAT_FUNCTIONS, type ChatShareCard, type ChatShareKind } from '@/lib/poetry/chat-share';
import { chatBiographyCard, chatBiographySentences, chatJourneyCard, chatPlaceCard, chatPlaceChoices } from '@/lib/poetry/chat-share-content';
import type { PoetAuthorDetail, PoetAuthorDetailResult, PoetAuthorSearchResult, PoetAuthorSummary } from '@/lib/poetry/author-types';
import type { LibraryPoemSummary, PoetrySearchResult } from '@/lib/poetry/library-types';
import type { OwnedPublication } from '@/lib/poetry/publication-types';
import type { PoetItinerary } from '@/lib/poetry/poet-itineraries';
import { SharedContentCard } from './shared-content-card';
import styles from './content-sharing.module.css';

type Row = { id: string; title: string; subtitle: string; poem?: LibraryPoemSummary; author?: PoetAuthorSummary; work?: OwnedPublication; place?: string };
async function read<T>(href: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(href, { signal, cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : '内容暂时无法加载，请重试。');
  return data as T;
}

export function ContentPicker({ kind, initialQuery, replace, onClose, onPick }: {
  kind: ChatShareKind; initialQuery: string; replace: boolean;
  onClose: () => void; onPick: (card: ChatShareCard) => string | null;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [mode, setMode] = useState<'place' | 'poet'>('place');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<ChatShareCard | null>(null);
  const [bio, setBio] = useState<PoetAuthorDetail | null>(null);
  const [itinerary, setItinerary] = useState<PoetItinerary | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const detailRequest = useRef<AbortController | null>(null);
  const title = CHAT_FUNCTIONS.find(item => item.kind === kind)!.name;
  useEffect(() => () => detailRequest.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true); setError('');
      void (async () => {
        const q = query.trim();
        let next: Row[];
        let count: number;
        if (kind === 'map' && mode === 'place') {
          const all = chatPlaceChoices(q.slice(0, 40));
          count = all.length;
          next = all.slice((page - 1) * 12, page * 12).map(name => ({ id: name, title: name, subtitle: chatPlaceCard(name).subtitle, place: name }));
        } else if (kind === 'poem') {
          const data = await read<PoetrySearchResult>('/api/poetry?' + new URLSearchParams({ q, page: String(page) }), controller.signal);
          count = data.total;
          next = data.poems.map(poem => ({ id: poem.id, title: poem.title, subtitle: `${poem.dynasty} · ${poem.author} · ${poem.matchedLine || poem.preview}`, poem }));
        } else if (kind === 'work') {
          const data = await read<{ items: OwnedPublication[] }>('/api/poetry/publications', controller.signal);
          const all = data.items.filter(item => item.status === 'published' && (!q || (item.title + item.description).includes(q)));
          count = all.length;
          next = all.slice((page - 1) * 12, page * 12).map(work => ({ id: work.id, title: work.title, subtitle: `${work.sceneCount} 幕 · ${new Date(work.publishedAt).toLocaleDateString('zh-CN')}`, work }));
        } else {
          const data = await read<PoetAuthorSearchResult>('/api/poetry/authors?' + new URLSearchParams({ q, page: String(page), pageSize: '12' }), controller.signal);
          count = data.total;
          next = data.authors.map(author => ({ id: author.id, title: author.name, subtitle: `${author.dynasty} · ${author.shortBio || '查看诗人资料'}`, author }));
        }
        if (!controller.signal.aborted) { setRows(next); setTotal(count); }
      })().catch(cause => {
        if (!controller.signal.aborted) { setRows([]); setError(cause instanceof Error ? cause.message : '内容暂时无法加载。'); }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [kind, mode, query, page, retry]);

  const resetSelection = () => {
    detailRequest.current?.abort(); setDetailLoading(false); setSelected(null); setBio(null); setItinerary(null); setError('');
  };
  async function choose(row: Row) {
    if (row.place) { setSelected(chatPlaceCard(row.place)); return; }
    if (row.poem) {
      const poem = row.poem;
      setSelected({ version: 1, kind: 'poem', title: poem.title.slice(0, 100), subtitle: `${poem.dynasty} · ${poem.author}`.slice(0, 100),
        excerpt: (poem.matchedLine || poem.preview).slice(0, 180), href: '/poems/' + poem.id });
      return;
    }
    if (row.work) {
      const work = row.work;
      setSelected({ version: 1, kind: 'work', title: work.title.slice(0, 100), subtitle: `${work.authorName} · ${work.sceneCount} 幕`.slice(0, 100),
        excerpt: work.description.trim() === '无' ? '' : work.description.slice(0, 180), href: '/plaza/' + work.id });
      return;
    }
    if (!row.author) return;
    detailRequest.current?.abort();
    const controller = new AbortController(); detailRequest.current = controller;
    setDetailLoading(true); setError('');
    const params = new URLSearchParams({ dynasty: row.author.dynasty });
    try {
      if (kind === 'biography') {
        const data = await read<PoetAuthorDetailResult>('/api/poetry/authors/' + encodeURIComponent(row.author.name) + '?' + params, controller.signal);
        if (!controller.signal.aborted) { setBio(data.author); setSelected(chatBiographyCard(data.author)); }
      } else {
        params.set('poet', row.author.name);
        const data = await read<{ itinerary: PoetItinerary }>('/api/poetry/itinerary?' + params, controller.signal);
        if (!controller.signal.aborted) { setItinerary(data.itinerary); setSelected(chatJourneyCard(data.itinerary)); }
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : '详情暂时无法加载，请重试。');
    } finally { if (!controller.signal.aborted) setDetailLoading(false); }
  }
  const sentences = bio ? chatBiographySentences(bio) : [];
  return (
    <section className={styles.picker} role="dialog" aria-label={`选择${title}`} onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); onClose(); }
    }}>
      <div className={styles.heading}><strong>@{title} · {selected ? '确认分享内容' : '选择内容'}</strong>
        <button className={styles.iconButton} type="button" aria-label="关闭内容选择" onClick={onClose}><X size={18} /></button></div>
      {selected || detailLoading ? <div className={styles.detail}>
        <button type="button" className={styles.iconButton} onClick={resetSelection}><ArrowLeft size={15} /> 返回搜索结果</button>
        {detailLoading && <p role="status" className={styles.hint}>{kind === 'map' ? '正在读取行迹，首次整理可能需要一些时间…' : '正在读取小传…'}</p>}
        {bio && <label>分享范围<select aria-label="小传分享范围" value={selected?.href.split('#')[1] || ''}
          onChange={event => setSelected(chatBiographyCard(bio, event.target.value))}>
          <option value="">整篇小传</option>
          {sentences.map(sentence => <option key={sentence.id} value={sentence.id}>{sentence.text.slice(0, 100)}</option>)}
        </select></label>}
        {itinerary && <label>行迹范围<select aria-label="行迹分享范围" value={selected ? new URL(selected.href, 'https://shijing.invalid').searchParams.get('stop') || '' : ''}
          onChange={event => setSelected(chatJourneyCard(itinerary, event.target.value))}>
          <option value="">人生总路线</option>
          {itinerary.stops.map(stop => <option key={stop.id} value={stop.id}>{stop.yearLabel} · {stop.placeName || stop.stageNote}</option>)}
        </select></label>}
        {selected && <SharedContentCard key={selected.href} card={selected} preview />}
      </div> : <>
        {kind === 'map' && <div className={styles.tabs} aria-label="舆图分享类型">
          <button type="button" aria-pressed={mode === 'place'} onClick={() => { if (mode !== 'place') { setLoading(true); setMode('place'); setPage(1); } }}>地点</button>
          <button type="button" aria-pressed={mode === 'poet'} onClick={() => { if (mode !== 'poet') { setLoading(true); setMode('poet'); setPage(1); } }}>诗人行迹</button>
        </div>}
        <label className={styles.search}><Search size={17} aria-hidden="true" /><input autoFocus
          aria-label={`搜索${title}`} maxLength={kind === 'map' && mode === 'place' ? 40 : 100}
          value={query} placeholder={kind === 'poem' ? '诗名、作者或诗句' : kind === 'work' ? '搜索我的已发布作品' : kind === 'map' && mode === 'place' ? '输入地点名称' : '输入诗人姓名'}
          onChange={event => { setLoading(true); setQuery(event.target.value); setPage(1); }} /></label>
        <div className={styles.results} aria-label={`${title}搜索结果`} aria-busy={loading}>
          {loading ? <p className={styles.hint} role="status">正在查找…</p> : rows.map(row => <button type="button" className={styles.result}
            key={row.id} onClick={() => void choose(row)}><span><strong>{row.title}</strong><small>{row.subtitle.slice(0, 100)}</small></span></button>)}
          {!loading && !error && !rows.length && <p className={styles.hint}>{kind === 'work' ? '还没有匹配的已发布作品。' : '没有找到匹配内容，换个关键词试试。'}</p>}
        </div>
        {kind === 'work' && <p className={styles.hint}>只分享已经发布的公开版本。<ShijingLink href="/mine">去我的作品发布 →</ShijingLink></p>}
        {total > 12 && <div className={styles.pager}>
          <button type="button" disabled={loading || page === 1} onClick={() => { setLoading(true); setPage(value => value - 1); }}>上一页</button>
          <span>{page} / {Math.ceil(total / 12)}</span>
          <button type="button" disabled={loading || page * 12 >= total} onClick={() => { setLoading(true); setPage(value => value + 1); }}>下一页</button>
        </div>}
      </>}
      {error && <p role="alert" className={styles.error}>{error} <button type="button" onClick={() => { setError(''); setRetry(value => value + 1); }}>重试</button></p>}
      {selected && <div className={styles.footer}><button type="button" className={styles.confirm} onClick={() => {
        const message = onPick(selected); if (message) setError(message);
      }}>{replace ? '替换当前卡片' : '加入聊天草稿'}</button></div>}
    </section>
  );
}
