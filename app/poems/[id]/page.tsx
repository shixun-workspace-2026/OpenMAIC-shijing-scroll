import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readLibraryPoem } from '@/lib/server/poetry-library';
import { poetBioHref } from '@/lib/poetry/author-types';
import { ShijingLink } from '@/components/poetry/shijing-link';
import styles from '../reading.module.css';

export default async function PoemReading({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ catalog?: string; neighbors?: string }>;
}) {
  const { catalog, neighbors } = await searchParams;
  const back =
    typeof catalog === 'string' &&
    /^\/(?:poets(?:\/[^/?#\\]+)?|poems)\?/.test(catalog) &&
    !catalog.includes('..')
      ? catalog
      : '';
  const { id } = await params;
  const poem = await readLibraryPoem(id);
  if (!poem) notFound();
  const author = poetBioHref(poem.author, poem.dynasty);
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
  const sameTitle =
    '/poets?' + new URLSearchParams({ mode: 'works', field: 'title', q: shortTitle });
  const backParams = new URLSearchParams(back.split('?').slice(1).join('?'));
  const authorHref =
    author && back
      ? author + (author.includes('?') ? '&' : '?') + 'catalog=' + encodeURIComponent(back)
      : author;
  const plain = poem.original?.paragraphs;
  const hasOriginal = Array.isArray(plain) && plain.join('') !== poem.paragraphs.join('');

  return (
    <main className={styles.page}>
      <article className={styles.paper} aria-label="读原诗">
        <nav className={styles.path}>
          <ShijingLink
            href={
              back ? back + (back.startsWith('/poets?') ? '#matches' : '') : '/poets?mode=works'
            }
          >
            ← {back ? '返回检索结果' : '查阅诗作'}
          </ShijingLink>
          <ShijingLink href={sameTitle}>同题与不同收录</ShijingLink>
        </nav>
        <header>
          <p className={styles.edition}>
            {poem.genre && <span>{poem.genre}</span>}
            {poem.collection}
          </p>
          <h1 className={poem.title.length > 12 ? styles.longTitle : undefined}>{poem.title}</h1>
          <p>
            {poem.dynasty && `${poem.dynasty} · `}
            {authorHref ? <ShijingLink href={authorHref}>{poem.author}</ShijingLink> : poem.author}
          </p>
        </header>
        <div className={styles.lines}>
          {poem.paragraphs.map((line, index) => (
            <p key={index}>
              {/^(.{5}|.{7})，(.{5}|.{7})[。！？]$/u.test(line)
                ? line.split(/(?<=，)/u).map((half, i) => <span key={i}>{half}</span>)
                : line}
            </p>
          ))}
        </div>
        {poem.title === '枫桥夜泊' &&
          poem.author === '张继' &&
          poem.paragraphs.some((line) => line.includes('江枫渔父对愁眠')) && (
            <aside className={styles.variant}>异文　此处作「渔父」，诗境样课作「渔火」。</aside>
          )}
        {hasOriginal && (
          <details className={styles.source}>
            <summary>对照底本文字</summary>
            <small>
              {poem.collection} · 馆藏号 {poem.id.slice(-8)}
            </small>
            <div className={styles.lines}>
              {plain.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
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
              new URLSearchParams({ poemId: poem.id, q: backParams.get('q') || shortTitle })
            }
          >
            用这首诗开课
          </ShijingLink>
          <ShijingLink
            href={'/poets?' + new URLSearchParams({ mode: 'works', author: poem.author })}
          >
            再读一首 · {poem.author}
          </ShijingLink>
          <Link href={poem.sourceUrl} target="_blank" rel="noreferrer">
            查看原文来源
          </Link>
        </footer>
      </article>
    </main>
  );
}
