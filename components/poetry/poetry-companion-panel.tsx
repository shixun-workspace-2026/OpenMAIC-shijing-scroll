'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { BookOpen, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { poetBioHref } from '@/lib/poetry/author-types';
import type { PoetryCompanionData } from '@/lib/poetry/companion-types';
import styles from './poetry-companion-panel.module.css';
import type { ExcerptKind } from '@/lib/poetry/notebook-types';
import noteStyles from './study-notes/study-notes.module.css';
import { SentenceActions } from './study-notes/sentence-actions';
import actionStyles from './study-notes/sentence-actions.module.css';

type CompanionTab = 'notes' | 'translation' | 'appreciation' | 'poet';

const clientCache = new Map<string, PoetryCompanionData>();

export function usePoetryCompanion(title: string, author?: string) {
  const cleanTitle = title.trim();
  const cleanAuthor = (author ?? '').trim();
  const hasQuery = Boolean(cleanTitle || cleanAuthor);
  const cacheKey = `${cleanTitle}::${cleanAuthor}`;

  const [fetched, setFetched] = useState<{
    readonly key: string;
    readonly data: PoetryCompanionData | null;
  } | null>(null);

  useEffect(() => {
    if (!hasQuery || clientCache.has(cacheKey)) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams();
    if (cleanTitle) params.set('title', cleanTitle);
    if (cleanAuthor) params.set('author', cleanAuthor);

    fetch(`/api/poetry/companion?${params.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<PoetryCompanionData>) : null))
      .then((payload) => {
        if (controller.signal.aborted) return;
        if (payload) clientCache.set(cacheKey, payload);
        setFetched({ key: cacheKey, data: payload });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFetched({ key: cacheKey, data: null });
        }
      });

    return () => controller.abort();
  }, [cacheKey, cleanAuthor, cleanTitle, hasQuery]);

  if (!hasQuery) {
    return { data: null, loading: false };
  }
  const cached = clientCache.get(cacheKey);
  if (cached) {
    return { data: cached, loading: false };
  }
  if (fetched && fetched.key === cacheKey) {
    return { data: fetched.data, loading: false };
  }
  return { data: null, loading: true };
}

export interface PoetryCompanionPanelProps {
  readonly onExcerpt?: (kind: ExcerptKind, text: string) => void;
  readonly title: string;
  readonly author?: string;
  readonly fallbackNotes?: readonly string[];
  readonly compact?: boolean;
  readonly large?: boolean;
  readonly readMoreHref?: string;
  readonly variant?: 'drawer' | 'reading';
  readonly data?: PoetryCompanionData | null;
  readonly loading?: boolean;
}

export function PoetryCompanionPanel({
  onExcerpt,
  title,
  author,
  fallbackNotes,
  compact = false,
  large = false,
  readMoreHref,
  variant = 'drawer',
  data: suppliedData,
  loading: suppliedLoading,
}: PoetryCompanionPanelProps) {
  const internal = usePoetryCompanion(
    suppliedData === undefined ? title : '',
    suppliedData === undefined ? author : undefined,
  );
  const data = suppliedData !== undefined ? suppliedData : internal.data;
  const loading = suppliedLoading !== undefined ? suppliedLoading : internal.loading;

  const notes = useMemo(() => {
    if (data?.notes.length) return data.notes;
    if (fallbackNotes?.length) {
      return fallbackNotes.map((line) => ({ term: '', explanation: line }));
    }
    return [];
  }, [data?.notes, fallbackNotes]);

  const translation = data?.translation ?? [];
  const appreciation = data?.appreciation ?? [];
  const poet = data?.poet ?? null;
  const tags = data?.tags ?? [];

  const availableTabs = useMemo<Array<{ id: CompanionTab; label: string }>>(() => {
    const tabs: Array<{ id: CompanionTab; label: string }> = [];
    if (notes.length > 0) tabs.push({ id: 'notes', label: '注释' });
    if (translation.length > 0) tabs.push({ id: 'translation', label: '译文' });
    if (appreciation.length > 0) tabs.push({ id: 'appreciation', label: '赏析' });
    if (poet) tabs.push({ id: 'poet', label: '诗人' });
    return tabs;
  }, [appreciation.length, notes.length, poet, translation.length]);

  const poemKey = `${title}::${author ?? ''}`;
  const [selectedTab, setSelectedTab] = useState<CompanionTab>('notes');
  const [expandedAppreciationFor, setExpandedAppreciationFor] = useState<string | null>(null);
  const [expandedNotesFor, setExpandedNotesFor] = useState<string | null>(null);

  const expandAppreciation = expandedAppreciationFor === poemKey;
  const expandNotes = expandedNotesFor === poemKey;

  const activeTab: CompanionTab | null = useMemo(() => {
    if (availableTabs.length === 0) return null;
    if (availableTabs.some((t) => t.id === selectedTab)) return selectedTab;
    return availableTabs[0]!.id;
  }, [availableTabs, selectedTab]);

  const isReading = variant === 'reading';
  const panelClass = `${styles.panel} ${compact ? styles.compact : ''} ${large ? styles.large : ''} ${isReading ? styles.reading : ''}`;

  if (loading && availableTabs.length === 0) {
    return (
      <div className={panelClass} data-companion={variant}>
        <p className={styles.loadingHint}>正在查阅古籍注释与诗人小传…</p>
      </div>
    );
  }

  if (availableTabs.length === 0) {
    return null;
  }

  const noteLimit = compact ? 5 : isReading ? 8 : 7;
  const appreciationLimit = isReading ? 3 : 2;
  const visibleNotes = expandNotes ? notes : notes.slice(0, noteLimit);
  const visibleAppreciation = expandAppreciation
    ? appreciation
    : appreciation.slice(0, appreciationLimit);
  const excerptText = (body: ReactNode, kind: ExcerptKind, text: string, label: string) =>
    onExcerpt ? (
      <SentenceActions label={`${label}操作`} onExcerpt={() => onExcerpt(kind, text)}>
        <span
          role="button"
          tabIndex={0}
          className={actionStyles.sentenceText}
          title="单击摘录到札记"
          aria-label={`${label}操作：${text}`}
        >
          {body}
        </span>
      </SentenceActions>
    ) : (
      body
    );

  return (
    <section className={panelClass} data-companion={variant} aria-label="古籍伴读">
      {tags.length > 0 && (
        <div className={styles.tags} aria-label="诗词意象与主题">
          {tags.slice(0, 5).map((tag) => (
            <span key={tag} className={styles.tag}>
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className={styles.tabBar} role="tablist" aria-label="伴读栏目">
        {availableTabs.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`${styles.tabBtn} ${active ? styles.tabBtnActive : ''}`}
              onClick={() => setSelectedTab(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
        {readMoreHref && !isReading && (
          <a
            href={readMoreHref}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.expandLink}
            title="在新标签页以独立书页精读"
          >
            精读
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        )}
      </div>

      <div className={styles.body} role="tabpanel">
        {onExcerpt && activeTab && (
          <button
            type="button"
            className={noteStyles.excerptButton}
            onClick={() => {
              const text =
                activeTab === 'notes'
                  ? notes.map((n) => `${n.term ? `${n.term}：` : ''}${n.explanation}`).join('\n')
                  : activeTab === 'translation'
                    ? translation.join('\n\n')
                    : activeTab === 'appreciation'
                      ? appreciation.join('\n\n')
                      : poet?.bio || poet?.shortBio || '';
              if (text) onExcerpt(activeTab === 'notes' ? 'annotation' : activeTab, text);
            }}
          >
            本栏收入札记
          </button>
        )}
        {activeTab === 'notes' && (
          <div className={styles.notesWrap}>
            <ul className={styles.noteList}>
              {visibleNotes.map((item, idx) => (
                <li key={idx} className={styles.noteItem}>
                  {excerptText(
                    item.term ? (
                      <>
                        <strong className={styles.noteTerm}>{item.term}</strong>
                        <span className={styles.noteSep}>：</span>
                        <span>{item.explanation}</span>
                      </>
                    ) : (
                      <span>{item.explanation}</span>
                    ),
                    'annotation',
                    `${item.term ? `${item.term}：` : ''}${item.explanation}`,
                    '注释',
                  )}
                </li>
              ))}
            </ul>
            {notes.length > visibleNotes.length || expandNotes ? (
              <button
                type="button"
                className={styles.moreBtn}
                onClick={() => setExpandedNotesFor(expandNotes ? null : poemKey)}
              >
                {expandNotes ? (
                  <>
                    收起部分注释 <ChevronUp size={13} />
                  </>
                ) : (
                  <>
                    展开全部 {notes.length} 条注释 <ChevronDown size={13} />
                  </>
                )}
              </button>
            ) : null}
          </div>
        )}

        {activeTab === 'translation' && (
          <div className={styles.proseWrap}>
            {translation.map((para, idx) => (
              <p key={idx} className={styles.prosePara}>
                {excerptText(para, 'translation', para, '译文')}
              </p>
            ))}
          </div>
        )}

        {activeTab === 'appreciation' && (
          <div className={styles.proseWrap}>
            {visibleAppreciation.map((para, idx) => (
              <p key={idx} className={styles.prosePara}>
                {excerptText(para, 'appreciation', para, '赏析')}
              </p>
            ))}
            {appreciation.length > appreciationLimit && (
              <button
                type="button"
                className={styles.moreBtn}
                onClick={() => setExpandedAppreciationFor(expandAppreciation ? null : poemKey)}
              >
                {expandAppreciation ? (
                  <>
                    收起赏析 <ChevronUp size={13} />
                  </>
                ) : (
                  <>
                    展开完整赏析（共 {appreciation.length} 段） <ChevronDown size={13} />
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {activeTab === 'poet' && poet && (
          <div className={styles.poetWrap}>
            <div className={styles.poetHeader}>
              <span className={styles.poetName}>
                {poet.dynasty ? `${poet.dynasty} · ` : ''}
                {poet.name}
              </span>
              {poet.poemCount > 0 && (
                <span className={styles.poetCount}>收录 {poet.poemCount} 首</span>
              )}
            </div>
            <p className={styles.prosePara}>
              {excerptText(
                poet.bio || poet.shortBio,
                'poet',
                poet.bio || poet.shortBio,
                '诗人资料',
              )}
            </p>
            {poetBioHref(poet.name, poet.dynasty) && (
              <Link href={poetBioHref(poet.name, poet.dynasty)!} className={styles.poetLink}>
                {!isReading && <BookOpen size={13} />}
                查看完整诗人列传
                {isReading ? <span aria-hidden="true">→</span> : <ExternalLink size={12} />}
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
