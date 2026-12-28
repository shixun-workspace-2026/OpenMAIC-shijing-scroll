'use client';

import { ArrowRight, BookOpen, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { featuredAuthorFor } from '@/lib/poetry/featured-author-aliases';
import { poetBioHref } from '@/lib/poetry/author-types';
import { normalizePoetryQuery } from '@/lib/poetry/normalize-query';
import { looksLikeThemeOrQuestion } from '@/lib/poetry/query-denoise';
import type { LibraryPoemSummary, PoetrySearchResult } from '@/lib/poetry/library-types';
import { recentPoems, useReader, type ShelfPoem } from '@/lib/poetry/reading-shelf';
import { HomeArtCarousel } from './home-art-carousel';
import { ShijingLink } from './shijing-link';
import { SampleClassroomButton } from './sample-classroom-button';
import styles from './poetry-study-entry.module.css';

export function PoetryStudyEntry({ onNavigate }: { onNavigate: (href: string) => void }) {
  const [searching, setSearching] = useState(false);
  const [searchingLabel, setSearchingLabel] = useState('寻找中');
  const pending = useRef(false);
  const reader = useReader();
  const owner = reader?.key;
  const [last, setLast] = useState<{ owner: string; poem: ShelfPoem } | null>(null);
  const [focused, setFocused] = useState(false);
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState(-1);
  const [matches, setMatches] = useState<{ key: string; poems: LibraryPoemSummary[] } | null>(null);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [composing, setComposing] = useState(false);
  const typed = term.trim();
  const matchedAuthor = featuredAuthorFor(typed);
  const open = focused && !composing && !searching && normalizePoetryQuery(typed).length >= 2;
  const suggestions = open && matches?.key === typed ? matches.poems : [];
  const request = useRef<AbortController | null>(null);
  const active = selected >= 0 && selected < suggestions.length ? selected : -1;

  useEffect(() => {
    if (!owner) return;
    const poem = recentPoems(owner)[0];
    setLast(poem ? { owner, poem } : null);
  }, [owner]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!open) {
      setLoadingSuggestions(false);
      return;
    }
    const controller = new AbortController();
    setLoadingSuggestions(matches?.key !== typed);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/poetry?' + new URLSearchParams({ q: typed, suggest: '1' }), {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as PoetrySearchResult;
        if (!controller.signal.aborted) {
          // Deduplicate duplicate anthology entries by (title + author + preview)
          // and prefer the canonical textbook text "渔火" over variant "渔父" for 枫桥夜泊.
          const seen = new Set<string>();
          const deduped: LibraryPoemSummary[] = [];
          const sorted = [...data.poems].sort((a, b) => {
            const score = (item: LibraryPoemSummary) => {
              if (!item.title.includes('枫桥夜泊')) return 0;
              const text = `${item.matchedLine ?? ''} ${item.preview ?? ''}`;
              if (text.includes('渔火')) return -2;
              if (text.includes('渔父')) return 1;
              return 0;
            };
            return score(a) - score(b);
          });
          for (const item of sorted) {
            const fp = `${item.title.trim()}|${item.author.trim()}|${(item.matchedLine || item.preview || '').replace(/\s+/g, '').slice(0, 16)}`;
            if (seen.has(fp)) continue;
            seen.add(fp);
            deduped.push(item);
            if (deduped.length >= 4) break;
          }
          setMatches({ key: typed, poems: deduped });
        }
      } catch {
        /* Suggestions are optional. Submit still performs the full lookup. */
      } finally {
        if (!controller.signal.aborted) setLoadingSuggestions(false);
      }
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [typed, open, matches?.key]);

  function chooseSuggestion(poem: LibraryPoemSummary) {
    if (pending.current) return;
    const ref = '/poems?' + new URLSearchParams({ q: typed });
    const here = new URL(location.href);
    here.searchParams.set('seek', typed);
    window.history.replaceState(null, '', here);
    setFocused(false);
    inputRef.current?.blur();
    onNavigate(
      '/poems/' + encodeURIComponent(poem.id) + '?' + new URLSearchParams({ catalog: ref }),
    );
  }

  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const field = inputRef.current;
    const previous = new URLSearchParams(location.search).get('seek');
    if (field && previous && !field.value) field.value = previous.slice(0, 100);
  }, []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('q') as HTMLInputElement;
    const query = input.value.trim();
    if (!normalizePoetryQuery(query)) {
      input.setCustomValidity('请写下诗名、诗人或诗句');
      input.reportValidity();
      input.focus();
      return;
    }
    if (pending.current || composing) return;
    pending.current = true;
    input.blur();
    setSearchingLabel(looksLikeThemeOrQuestion(query) ? '领会诗意' : '寻找中');
    setSearching(true);
    setFocused(false);
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort('timeout'), 18000);
    const params = new URLSearchParams({ q: query });
    let href = `/poems?${params}`;
    try {
      const url = new URL(location.href);
      url.searchParams.set('seek', query);
      window.history.replaceState(null, '', url);
      const response = await fetch('/api/poetry?resolve=1&' + params, {
        signal: controller.signal,
      });
      if (response.ok) {
        const data = await response.json();
        if (typeof data.href === 'string' && /^\/(?:poems|poets)(?:\?|\/)/.test(data.href))
          href = data.href;
      }
    } catch {
      // The picker can retry the lookup with the same query.
    } finally {
      window.clearTimeout(timeout);
      pending.current = false;
      setSearching(false);
    }
    if (!controller.signal.aborted || controller.signal.reason === 'timeout') onNavigate(href);
  }

  return (
    <HomeArtCarousel>
      <div className={styles.center}>
        <h1 id="home-seek-title">入画寻诗</h1>
        <form
          className={styles.form}
          action="/seek"
          onSubmit={(event) => void search(event)}
          role="search"
          aria-label="从诗库找诗"
        >
          <label className={styles.visuallyHidden} htmlFor="home-poem-query">
            输入诗名、诗人或一句诗
          </label>
          <div className={styles.searchRow}>
            <Search className={styles.searchIcon} size={24} aria-hidden="true" />
            <input
              ref={inputRef}
              id="home-poem-query"
              name="q"
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-controls={suggestions.length ? 'home-suggestions' : undefined}
              aria-expanded={!!suggestions.length}
              aria-activedescendant={active >= 0 ? 'suggestion-' + active : undefined}
              onFocus={(event) => {
                setTerm(event.currentTarget.value);
                setFocused(true);
              }}
              onBlur={() => {
                setFocused(false);
                setSelected(-1);
              }}
              onInput={(event) => {
                event.currentTarget.setCustomValidity('');
                setTerm(event.currentTarget.value);
                setSelected(-1);
                setFocused(true);
              }}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(event) => {
                setComposing(false);
                setTerm(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || composing) return;
                if (event.key === 'Escape' && suggestions.length) {
                  event.preventDefault();
                  setFocused(false);
                  setSelected(-1);
                  return;
                }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  setFocused(true);
                  if (!suggestions.length) return;
                  event.preventDefault();
                  const n = suggestions.length;
                  const next =
                    event.key === 'ArrowDown' ? (active + 1) % n : active <= 0 ? n - 1 : active - 1;
                  setSelected(next);
                  document
                    .getElementById('suggestion-' + next)
                    ?.scrollIntoView({ block: 'nearest' });
                } else if (event.key === 'Enter' && active >= 0) {
                  event.preventDefault();
                  chooseSuggestion(suggestions[active]);
                }
              }}
              type="search"
              placeholder="诗名、诗人、诗句，或描述你想找的意境"
              maxLength={100}
              readOnly={searching}
              required
            />
            <button type="submit" disabled={searching} aria-busy={searching}>
              {searching ? searchingLabel : '寻诗'} <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
          {open && loadingSuggestions && suggestions.length === 0 && (
            <div className={styles.matches} role="status" aria-live="polite">
              <div style={{ padding: '0.7rem 0.9rem', fontSize: '0.88rem', color: '#635749' }}>
                正在诗库中翻检篇目…
              </div>
            </div>
          )}
          {suggestions.length > 0 && (
            <ul
              role="listbox"
              id="home-suggestions"
              className={styles.matches}
              aria-label="诗库候选篇目"
            >
              {suggestions.map((poem, index) => (
                <li
                  role="option"
                  key={poem.id}
                  id={'suggestion-' + index}
                  aria-selected={active === index}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => chooseSuggestion(poem)}
                >
                  <span className={styles.work}>
                    <strong>{poem.title}</strong>
                    <small>{[poem.dynasty, poem.author].filter(Boolean).join(' · ')}</small>
                  </span>
                  <span className={styles.line}>{poem.matchedLine || poem.preview}</span>
                  <span className={styles.book}>{poem.collection}</span>
                </li>
              ))}
            </ul>
          )}
        </form>
        {matchedAuthor && (
          <div className={styles.shortcuts} aria-label="字号检索">
            <ShijingLink href={poetBioHref(matchedAuthor) || '/poets'}>
              找诗人 · {matchedAuthor}
            </ShijingLink>
            <ShijingLink href={'/poems?' + new URLSearchParams({ q: typed })}>
              找诗作 · {typed}
            </ShijingLink>
          </div>
        )}
        <div className={styles.shortcuts}>
          <SampleClassroomButton onNavigate={onNavigate} />
          <ShijingLink href="/poems">选诗与录入</ShijingLink>
          {last && last.owner === owner && (
            <ShijingLink
              className={styles.resume}
              href={'/poems/' + last.poem.id}
              title={'续读《' + last.poem.title + '》'}
            >
              <BookOpen size={16} aria-hidden="true" />
              <span>续读《{last.poem.title}》</span>
            </ShijingLink>
          )}
        </div>
      </div>
    </HomeArtCarousel>
  );
}
