'use client';

import { ArrowDown, ArrowRight, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { normalizePoetryQuery } from '@/lib/poetry/normalize-query';
import { ShijingLink } from './shijing-link';
import { SampleClassroomButton } from './sample-classroom-button';
import styles from './poetry-study-entry.module.css';

export function PoetryStudyEntry({ onNavigate }: { onNavigate: (href: string) => void }) {
  const [searching, setSearching] = useState(false);
  const pending = useRef(false);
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
    if (pending.current) return;
    pending.current = true;
    setSearching(true);
    const params = new URLSearchParams({ q: query });
    let href = `/poems?${params}`;
    try {
      const url = new URL(location.href);
      url.searchParams.set('seek', query);
      window.history.replaceState(null, '', url);
      const response = await fetch('/api/poetry?resolve=1&' + params, {
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) {
        const data = await response.json();
        if (typeof data.href === 'string' && /^\/(?:poems|poets)(?:\?|\/)/.test(data.href))
          href = data.href;
      }
    } catch {
      // The picker can retry the lookup with the same query.
    } finally {
      pending.current = false;
      setSearching(false);
    }
    onNavigate(href);
  }

  return (
    <section className={styles.entry} id="study" aria-labelledby="home-seek-title">
      <div className={styles.center}>
        <h1 id="home-seek-title">
          寻诗
          <span className={styles.seal} aria-hidden="true">
            诗境
          </span>
        </h1>
        <form
          className={styles.form}
          action="/poems"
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
              onInput={(e) => e.currentTarget.setCustomValidity('')}
              type="search"
              placeholder="诗名、诗人或一句诗"
              maxLength={100}
              readOnly={searching}
              required
            />
            <button type="submit" disabled={searching} aria-busy={searching}>
              {searching ? '寻找中' : '寻诗'} <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        </form>
        <div className={styles.shortcuts}>
          <SampleClassroomButton label="《枫桥夜泊》样课" onNavigate={onNavigate} />
          <ShijingLink href="/poems">选诗与录入</ShijingLink>
        </div>
      </div>
      <a href="#long-scroll" className={styles.scrollLink}>
        展开十人长卷 <ArrowDown size={17} aria-hidden="true" />
      </a>
      <a
        className={styles.artCredit}
        href="/poetry/classical-gallery/credits.txt"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="北宋·王希孟《千里江山图》局部，查看图源和授权（新窗口）"
      >
        北宋·王希孟《千里江山图》局部
      </a>
    </section>
  );
}
