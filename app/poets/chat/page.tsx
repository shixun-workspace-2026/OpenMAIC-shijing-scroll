import type { Metadata } from 'next';
import { scrollPoets } from '@/lib/poetry/scroll-poets';
import { ShijingLink } from '@/components/poetry/shijing-link';
import styles from '@/components/poetry/shijing-pages.module.css';

export const metadata: Metadata = { title: '诗人对话 · 诗境' };

export default function PoetsChatDirectory() {
  return (
    <main className={styles.page} lang="zh-CN">
      <div className={styles.wrap}>
        <h1 className={styles.title}>诗人对话</h1>
        <p className={styles.intro}>选一位诗人聊聊作品、诗里的景物或你读诗时想到的问题。</p>
        <div className={styles.grid}>
          {scrollPoets.map((poet) => (
            <ShijingLink
              key={poet.slug}
              href={`/poets/chat/${poet.slug}`}
              verse={poet.verse}
              className={styles.card}
            >
              <img src={`/poetry/scroll/poets/${poet.slug}.webp`} alt={`${poet.name}水墨小像`} />
              <h2>{poet.name}</h2>
              <p>
                {poet.dynasty} · 《{poet.work}》
              </p>
            </ShijingLink>
          ))}
        </div>
        <div className={styles.actions} style={{ marginTop: 28 }}>
          <ShijingLink href="/poets" className={styles.chip}>
            浏览全部诗人列传
          </ShijingLink>
        </div>
      </div>
    </main>
  );
}
