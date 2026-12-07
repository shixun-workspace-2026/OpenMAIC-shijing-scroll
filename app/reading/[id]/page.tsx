import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { readings } from '@/lib/poetry/shijing-readings';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { FindTheDuck, ReadExcerpt } from '../reading-actions';
import styles from '@/components/poetry/shijing-pages.module.css';

export default async function ReadingPage({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const poem = readings.find((entry) => entry.id === id);
  if (!poem) notFound();
  return (
    <main className={styles.page} lang="zh-CN">
      <article className={`${styles.wrap} ${styles.reading}`}>
        <header className={styles.heading}>
          <ShijingLink href="/reading" className={styles.eyeline}>
            <ArrowLeft size={15} aria-hidden="true" /> 返回导读
          </ShijingLink>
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
        <ShijingLink href={`/poets/chat/${poem.poet}`} className={styles.button}>
          与诗人对话
        </ShijingLink>
      </article>
    </main>
  );
}
