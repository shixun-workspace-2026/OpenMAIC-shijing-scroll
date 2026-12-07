import type { Metadata } from 'next';
import { readings } from '@/lib/poetry/shijing-readings';
import { ShijingLink } from '@/components/poetry/shijing-link';
import styles from '@/components/poetry/shijing-pages.module.css';
export const metadata: Metadata = { title: '诗词导读 · 诗境' };
export default function ReadingHome() {
  return (
    <main className={styles.page} lang="zh-CN">
      <div className={styles.wrap}>
        <header className={styles.heading}>
          <h1 className={styles.title}>诗词导读</h1>
          <p className={styles.intro}>读原文，听名句，再从画里找诗中的景物。</p>
        </header>
        <div className={styles.grid}>
          {readings.map((item) => (
            <ShijingLink
              key={item.id}
              href={`/reading/${item.id}`}
              verse={item.lines.at(-1)?.[0]}
              className={styles.card}
            >
              <img src={`/poetry/scroll/poets/${item.poet}.webp`} alt="" loading="lazy" />
              <h2>{item.title}</h2>
              <p>{item.author}</p>
            </ShijingLink>
          ))}
        </div>
        <ShijingLink href="/poems" className={styles.chip}>
          查阅更多诗词
        </ShijingLink>
      </div>
    </main>
  );
}
