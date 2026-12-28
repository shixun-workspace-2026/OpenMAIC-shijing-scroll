import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { readings } from '@/lib/poetry/shijing-readings';
import { readLibraryPoem } from '@/lib/server/poetry-library';
import { lookupPoetryCompanion } from '@/lib/server/poetry-annotations';
import { buildPoetryMapHref } from '@/lib/poetry/geo-gazetteer';
import { poetBioHref } from '@/lib/poetry/author-types';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { MotuanCompanion } from '@/components/poetry/motuan-companion';
import { SampleClassroomButton } from '@/components/poetry/sample-classroom-button';
import { PoemReadingNotes, PoemReadingVerses, PoemReadingExcerptButton, PoemReadingCompanion } from '@/components/poetry/study-notes/poem-reading-notes';
import { ReadingTools } from '../reading-tools';
import styles from '../reading.module.css';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const poem = await readLibraryPoem(id).catch(() => null);
  if (!poem) return { title: '读原诗 · 诗境' };
  const shortTitle = poem.title.split('·').at(-1)?.trim() || poem.title;
  return {
    title: `《${shortTitle}》${poem.author ? ` · ${poem.author}` : ''} · 诗境`,
  };
}

export default async function PoemReading({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ catalog?: string; neighbors?: string }>;
}) {
  const { catalog, neighbors } = await searchParams;
  const fromShelf = catalog === '/mine?tab=shelf';
  const back =
    typeof catalog === 'string' &&
    /^\/(?:poets(?:\/[^/?#\\]+)?|poems)\?/.test(catalog) &&
    !catalog.includes('..')
      ? catalog
      : '';
  const { id } = await params;
  const guided = readings.find(
    (entry) => entry.sourceId === id && catalog === '/reading/' + entry.id,
  );
  const poem = await readLibraryPoem(id);
  if (!poem && guided)
    redirect('/poems?' + new URLSearchParams({ q: guided.title.replace('（节选）', '') }));
  if (!poem) notFound();
  // Some anthology records put the period in the byline instead of the dynasty column.
  const guideSource = readings.find((entry) => entry.sourceId === id);
  const normalized = guideSource?.author.split(' · ');
  const authorName = normalized?.[1] || poem.author;
  const dynasty = normalized?.[0] || poem.dynasty;
  const author = poetBioHref(authorName, dynasty);
  const list =
    typeof neighbors === 'string'
      ? neighbors
          .split(',')
          .slice(0, 12)
          .filter((value) => /^cp-[a-f0-9]{24}$/.test(value))
      : [];
  const position = list.indexOf(poem.id);
  const adjacent = (step: number) =>
    '/poems/' +
    list[position + step] +
    '?' +
    new URLSearchParams({ catalog: back, neighbors: list.join(',') });
  const shortTitle = poem.title.split('·').at(-1)?.trim() || poem.title;
  const sameTitle = '/poems?' + new URLSearchParams({ field: 'title', q: shortTitle });
  const backParams = new URLSearchParams(back.split('?').slice(1).join('?'));
  const authorHref =
    author && back
      ? author + (author.includes('?') ? '&' : '?') + 'catalog=' + encodeURIComponent(back)
      : author;
  const plain = poem.original?.paragraphs;
  const hasSample = shortTitle === '枫桥夜泊' && /张继$/u.test(authorName);
  const isJingyesi = shortTitle === '静夜思' && /李白$/u.test(authorName);
  const familiar = poem.paragraphs.some((line) => line.includes('床前明月光'));
  const hasOriginal = Array.isArray(plain) && plain.join('') !== poem.paragraphs.join('');
  const companion = await lookupPoetryCompanion({
    title: shortTitle,
    author: authorName,
    strictAuthor: true,
  }).catch(() => null);
  const hasCompanion = Boolean(
    companion &&
      (companion.notes.length > 0 ||
        companion.translation.length > 0 ||
        companion.appreciation.length > 0 ||
        companion.poet),
  );
  const mapHref = buildPoetryMapHref({
    query: shortTitle,
    title: shortTitle,
    author: authorName,
    source: 'poem',
    from: '/poems/' + encodeURIComponent(poem.id),
  });

  return (
    <main className={styles.page}>
      <PoemReadingNotes poem={{ id: poem.id, title: poem.title, author: authorName, paragraphs: poem.paragraphs }}>
      <article
        className={hasCompanion ? `${styles.paper} ${styles.paperSpread}` : styles.paper}
        id="reading-leaf"
        aria-label="读原诗"
      >
        <nav className={styles.path}>
          <ShijingLink
            href={
              guided
                ? '/reading/' + guided.id
                : fromShelf
                  ? '/mine?tab=shelf#study-tabs'
                  : back
                    ? back
                    : '/poems'
            }
          >
            ←{' '}
            {guided ? '返回导读' : fromShelf ? '返回我的诗藏' : back ? '返回检索结果' : '查阅诗作'}
          </ShijingLink>
          <ShijingLink href={sameTitle}>同题与不同收录</ShijingLink>
        </nav>
        <div className={hasCompanion ? styles.readingSpread : undefined}>
          <div className={hasCompanion ? styles.poemColumn : undefined}>
            <header>
              <p className={styles.edition}>
                {poem.genre && <span>{poem.genre}</span>}
                {poem.collection}
              </p>
              <h1 className={poem.title.length > 12 ? styles.longTitle : undefined}>{poem.title}</h1>
              <p>
                {dynasty && `${dynasty} · `}
                {authorHref ? <ShijingLink href={authorHref}>{authorName}</ShijingLink> : authorName}
              </p>
            </header>
            <div id="poem-body" className={styles.lines}>
              <PoemReadingVerses paragraphs={poem.paragraphs} />
            </div>
            <PoemReadingExcerptButton />
            {poem.title === '枫桥夜泊' &&
              poem.author === '张继' &&
              poem.paragraphs.some((line) => line.includes('江枫渔父对愁眠')) && (
                <aside className={styles.variant}>异文　此处作「渔父」，诗境样课作「渔火」。</aside>
              )}
            {isJingyesi && (
              <aside className={styles.variant}>
                {familiar ? '本篇采用「床前明月光」。' : '本篇采用「床前看月光」。'}
                <ShijingLink
                  href={'/seek?' + new URLSearchParams({ q: familiar ? '床前看月光' : '床前明月光' })}
                >
                  {familiar ? '查看「看月光」版本' : '查看「明月光」版本'}
                </ShijingLink>
              </aside>
            )}
            {hasSample && (
              <div className={styles.sampleEntry}>
                <SampleClassroomButton label="进入《枫桥夜泊》样课" className={styles.primary} />
              </div>
            )}
            <ReadingTools
              key={poem.id}
              mapHref={mapHref}
              poem={{
                id: poem.id,
                title: poem.title,
                author: authorName,
                dynasty,
                collection: poem.collection,
                preview: (poem.paragraphs[0] || '').slice(0, 120),
              }}
            />
          </div>
          {hasCompanion && (
            <div className={styles.companionSection}>
              <PoemReadingCompanion
                title={shortTitle}
                author={authorName}
                data={companion}
                variant="reading"
              />
            </div>
          )}
        </div>
        {hasOriginal && (
          <details className={styles.source}>
            <summary>对照底本文字</summary>
            <small>
              {poem.collection} · 馆藏号 {poem.id.slice(-8)}
            </small>
            <div className={styles.lines}>
              <PoemReadingVerses paragraphs={plain} original />
            </div>
            <PoemReadingExcerptButton paragraphs={plain} />
          </details>
        )}
        {position >= 0 && list.length > 1 && (
          <nav className={styles.path} aria-label="当前结果页">
            {position > 0 ? <ShijingLink href={adjacent(-1)}>← 上一首</ShijingLink> : <span />}
            <span>
              本页 {position + 1} / {list.length}
            </span>
            {position < list.length - 1 ? (
              <ShijingLink href={adjacent(1)}>下一首 →</ShijingLink>
            ) : (
              <span />
            )}
          </nav>
        )}
        <footer>
          <ShijingLink
            className={styles.primary}
            href={
              '/poems?' +
              new URLSearchParams({ poemId: poem.id, q: backParams.get('q') || shortTitle }) +
              '#picker-reading'
            }
          >
            {hasSample ? '按此版本生成课堂' : '用这首诗开课'}
          </ShijingLink>
          <ShijingLink href={'/poems?' + new URLSearchParams({ author: authorName })}>
            再读一首 · {authorName}
          </ShijingLink>
          <Link href={poem.sourceUrl} target="_blank" rel="noreferrer">
            查看原文来源
          </Link>
        </footer>
      </article>
      </PoemReadingNotes>
      <MotuanCompanion
        pageRole="picker"
        defaultEdgeDocked
        defaultCorner="bottom-right"
        defaultDockTopRatio={0.44}
        hostSignal={{ scopeKey: `poem-reading-${poem.id}` }}
      />
    </main>
  );
}
