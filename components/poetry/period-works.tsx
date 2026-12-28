'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  chronologyStopKey,
  compositionDate,
  worksForStop,
  type PeriodWork,
} from '@/lib/poetry/poet-chronology';
import type { PoetItinerary, PoetItineraryStop } from '@/lib/poetry/poet-itineraries';
import { buildPoetryMapHref } from '@/lib/poetry/geo-gazetteer';
import styles from './period-works.module.css';
import type { NotebookSource } from '@/lib/poetry/notebook-types';
import { PoemNotebookButton } from './study-notes/poem-notebook-button';
import { ReadingExcerpt } from './study-notes/reading-excerpt';

type Selection = { poet: PoetItinerary; stop: PoetItineraryStop };

function journeyLink({ poet, stop }: Selection) {
  return '/map?' + new URLSearchParams({ mode: 'poet', poet: poet.name, stop: stop.id });
}

function poemJourneyLink({
  poet,
  stop,
  poemId,
  title,
}: Selection & { poemId?: string; title: string }) {
  return buildPoetryMapHref({
    poemId, query: title, title, author: poet.name, source: 'poem',
    from: journeyLink({ poet, stop }),
  });
}

export function usePeriodWorks(poet: PoetItinerary, stopId?: string) {
  const poetId = poet.id;
  const stopKey = stopId ? chronologyStopKey(poet, stopId) : undefined;
  const [data, setData] = useState<{ id: string; works: PeriodWork[] | null }>();
  const [retry, setRetry] = useState(0);
  const enabled = Boolean(stopId);
  // One request per poet. Scrubbing the journey selects synchronously and cannot
  // be overwritten by a response for a previous stop.
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetch('/api/poetry/itinerary/works?poet=' + encodeURIComponent(poetId), {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('chronology unavailable');
        const result = (await res.json()) as { works: PeriodWork[] };
        if (!controller.signal.aborted) setData({ id: poetId, works: result.works });
      })
      .catch(() => {
        if (!controller.signal.aborted) setData({ id: poetId, works: null });
      });
    return () => controller.abort();
  }, [poetId, enabled, retry]);
  const works = useMemo(() => {
    if (!stopId || data?.id !== poetId) return undefined;
    if (data.works === null) return null;
    return stopKey ? worksForStop(data.works, poetId, stopKey) : [];
  }, [data, poetId, stopId, stopKey]);
  return {
    works,
    reload: () => {
      setData(undefined);
      setRetry((n) => n + 1);
    },
  };
}

export function PeriodWorks({
  poet,
  stop,
  inBiography = false,
  onRead,
  works,
  reload,
  notebookSource,
}: Selection & ReturnType<typeof usePeriodWorks> & { inBiography?: boolean; onRead?: () => void; notebookSource?: Omit<NotebookSource, 'id'> }) {
  const journey = journeyLink({ poet, stop });
  const titleKey = (title: string) => title.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '');
  const related = (stop.relatedWorks ?? []).filter(
    (candidate) =>
      !works?.some(
        (work) =>
          work.poemId === candidate.poemId || titleKey(work.title) === titleKey(candidate.title),
      ),
  );
  const fallbackPoems = (stop.poems ?? []).filter(
    (candidate) =>
      !works?.some((work) => titleKey(work.title) === titleKey(candidate.title)) &&
      !related.some((work) => titleKey(work.title) === titleKey(candidate.title)),
  );
  const totalCount = works?.length ?? 0;
  return (
    <section
      className={styles.period}
      aria-label="此期创作"
      data-stop-id={stop.id}
      key={stop.id}
      onClick={onRead}
    >
      <header>
        <strong>此期创作{totalCount > 0 ? ` · ${totalCount} 首` : ''}</strong>
        {inBiography ? (
          <a href={journey} target="_blank" rel="noopener noreferrer">
            在舆图查看 ↗
          </a>
        ) : (
          <span>
            {poet.name} · {stop.yearLabel.split(' · ').at(-1)}
          </span>
        )}
      </header>
      {inBiography && (
        <>
          <h3>{stop.stageNote}</h3>
          <small>{stop.yearLabel}</small>
          <p>{notebookSource ? <ReadingExcerpt source={notebookSource} kind="poet" text={stop.event}
            heading={`${stop.stageNote} · ${stop.yearLabel}`} label="诗人传记 · 生平时期" /> : stop.event}</p>
        </>
      )}
      {works === undefined ? (
        <p role="status">正在读取创作编年…</p>
      ) : works === null ? (
        <p role="alert">
          编年加载失败。
          <button type="button" onClick={reload}>
            重新加载
          </button>
        </p>
      ) : !works?.length && !related.length && !fallbackPoems.length ? (
        <p>暂未收录该时期的作品</p>
      ) : (
        (works ?? []).map((work) => (
          <article key={work.poemId}>
            <div className={styles.title}>
              <strong>《{work.title}》</strong>
              <small>
                {compositionDate(work)} · {work.place}
              </small>
            </div>
            <p className={styles.quote}>
              {work.paragraphs.join('').match(/^.{1,40}?[。！？]/u)?.[0] ??
                work.paragraphs[0].slice(0, 40)}
            </p>
            <details>
              <summary>查看原文</summary>
              <div className={styles.text}>{work.paragraphs.join('\n')}</div>
              <p>
                {work.background}{' '}
                <a href={work.source} target="_blank" rel="noopener noreferrer">
                  系年依据 ↗
                </a>
              </p>
            </details>
            {notebookSource && <PoemNotebookButton source={notebookSource}
              poem={{ id: work.poemId, title: work.title, author: poet.name, paragraphs: work.paragraphs }} />}
            <a
              href={`/poems?poemId=${work.poemId}&q=${encodeURIComponent(poet.name)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              生成课堂 ↗
            </a>
            <a
              href={poemJourneyLink({ poet, stop, poemId: work.poemId, title: work.title })}
              target="_blank"
              rel="noopener noreferrer"
            >
              诗句舆图 ↗
            </a>
          </article>
        ))
      )}
      {works !== undefined && !works?.length && fallbackPoems.length > 0 && (
        <section className={styles.related} aria-label="行迹代表作">
          <header><strong>行迹代表作</strong><small>创作年份未核实</small></header>
          {fallbackPoems.map((poem) => (
            <article key={poem.title}>
              <div className={styles.title}>
                <strong>《{poem.title}》</strong>
                <small>行迹代表作，创作年份未核实</small>
              </div>
              <p className={styles.quote}>{poem.verse}</p>
              <a
                href={poemJourneyLink({ poet, stop, title: poem.title })}
                target="_blank"
                rel="noopener noreferrer"
              >
                诗句舆图 ↗
              </a>
            </article>
          ))}
        </section>
      )}
      {works !== undefined && related.length > 0 ? (
        <section className={styles.related} aria-label={'\u76f8\u5173\u4f5c\u54c1'}>
          <header>
            <strong>{'\u76f8\u5173\u4f5c\u54c1'}</strong>
            <small>{'\u521b\u4f5c\u65f6\u671f\u672a\u6838\u5b9e'}</small>
          </header>
          <p>
            {
              '\u6839\u636e\u884c\u8ff9\u63a8\u8350\uff0c\u5df2\u6838\u5bf9\u8bd7\u5e93\u539f\u6587\u3002'
            }
          </p>
          {related.map((work) => (
            <article key={work.poemId}>
              <div className={styles.title}>
                <strong>{'\u300a' + work.title + '\u300b'}</strong>
                {work.collection && <small>{work.collection}</small>}
              </div>
              <p className={styles.quote}>{work.paragraphs[0].slice(0, 80)}</p>
              <details>
                <summary>{'\u67e5\u770b\u539f\u6587'}</summary>
                <div className={styles.text}>{work.paragraphs.join('\n')}</div>
              </details>
              {notebookSource && <PoemNotebookButton source={notebookSource}
                poem={{ id: work.poemId, title: work.title, author: poet.name, paragraphs: work.paragraphs }} />}
              <a
                href={poemJourneyLink({ poet, stop, poemId: work.poemId, title: work.title })}
                target="_blank"
                rel="noopener noreferrer"
              >
                {'\u8bd7\u53e5\u8206\u56fe \u2197'}
              </a>
            </article>
          ))}
        </section>
      ) : poet.relatedWorksStatus === 'unavailable' && !works?.length ? (
        <p>{'\u6682\u65f6\u65e0\u6cd5\u6838\u5bf9\u5b9e\u65f6\u63a8\u8350\u3002'}</p>
      ) : null}
    </section>
  );
}

export function BiographyPeriods({ poet, notebookSource }: { poet: PoetItinerary; notebookSource?: Omit<NotebookSource, 'id'> }) {
  const [selected, setSelected] = useState('');
  const stop = poet.stops.find((s) => s.id === selected);
  const period = usePeriodWorks(poet, stop?.id);
  return (
    <div className={styles.selector}>
      <label>
        按行迹读诗
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">选择生平时期</option>
          {poet.stops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.yearLabel} · {s.stageNote}
            </option>
          ))}
        </select>
      </label>
      {stop && <PeriodWorks poet={poet} stop={stop} {...period} inBiography notebookSource={notebookSource} />}
    </div>
  );
}
