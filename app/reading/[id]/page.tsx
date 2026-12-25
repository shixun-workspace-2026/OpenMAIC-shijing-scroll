import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  MapPinned,
  MessagesSquare,
  School,
  Search,
} from 'lucide-react';
import guide from '../reading-guide.module.css';
import { readings } from '@/lib/poetry/shijing-readings';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { FindTheDuck, ReadExcerpt } from '../reading-actions';
import styles from '@/components/poetry/shijing-pages.module.css';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const id = (await params).id;
  const poem = readings.find((entry) => entry.id === id);
  if (!poem) return { title: '诗词导读 · 诗境' };
  return {
    title: `《${poem.title}》导读 · 诗境`,
    description: `${poem.author}《${poem.title}》逐句导读、赏析与诗境延伸。`,
  };
}

export default async function ReadingPage({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const poem = readings.find((entry) => entry.id === id);
  if (!poem) notFound();
  const selection = `/poems?${new URLSearchParams({ q: poem.title.replace('（节选）', '') })}`;
  const source =
    '/poems/' + poem.sourceId + '?' + new URLSearchParams({ catalog: '/reading/' + poem.id });
  const map =
    poem.id === 'lushan'
      ? `/map?${new URLSearchParams({ q: '飞流直下三千尺，疑是银河落九天。', from: '/reading/lushan' })}`
      : null;
  return (
    <main className={styles.page} lang="zh-CN">
      <article className={`${styles.wrap} ${styles.reading}`}>
        <header className={`${styles.heading} ${guide.masthead}`}>
          <ShijingLink href="/reading" className={styles.eyeline}>
            <ArrowLeft size={15} aria-hidden="true" /> 返回导读
          </ShijingLink>
          <p className={guide.kicker}>诗境 · 逐句导读</p>
          <h1 className={styles.title}>{poem.title}</h1>
          <p className={styles.intro}>{poem.author}</p>
        </header>
        <section className={styles.panel}>
          <h2>原文与句读</h2>
          {poem.lines.map(([verse, note]) => (
            <details className={styles.stanza} key={verse}>
              <summary className={styles.verse}>{verse}</summary>
              <p className={styles.note}>{note}</p>
            </details>
          ))}
          <ReadExcerpt slug={poem.poet} />
        </section>
        {poem.id === 'tengwangge' && <FindTheDuck />}
        <section className={styles.panel}>
          <h2>读完想一想</h2>
          <p>{poem.question}</p>
          <details>
            <summary>查看提示</summary>
            <p>{poem.answer}</p>
          </details>
        </section>
        <section className={`${styles.panel} ${guide.follow}`} aria-labelledby="reading-next">
          <p className={guide.kicker}>读完这一篇</p>
          <h2 id="reading-next">沿着这首诗继续</h2>
          <nav className={guide.next} aria-label="继续读诗">
            <ShijingLink href={source}>
              <BookOpenText size={19} aria-hidden="true" />
              <span>
                <b>读馆藏原文</b>
                <small>直达这一篇，收藏或分享给诗友</small>
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </ShijingLink>
            <ShijingLink href={selection}>
              <Search size={19} aria-hidden="true" />
              <span>
                <b>在诗库查原诗</b>
                <small>查阅这个题名的其他收录</small>
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </ShijingLink>
            {map && (
              <ShijingLink href={map}>
                <MapPinned size={19} aria-hidden="true" />
                <span>
                  <b>在舆图寻庐山</b>
                  <small>看看诗里的香炉峰在哪里</small>
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </ShijingLink>
            )}
            <ShijingLink href={`/poets/chat/${poem.poet}`}>
              <MessagesSquare size={19} aria-hidden="true" />
              <span>
                <b>与诗人对话</b>
                <small>继续问这首诗背后的故事</small>
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </ShijingLink>
            <ShijingLink href="/classrooms">
              <School size={19} aria-hidden="true" />
              <span>
                <b>去诗词课堂</b>
                <small>听讲解，写下自己的札记</small>
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </ShijingLink>
          </nav>
        </section>
      </article>
    </main>
  );
}
