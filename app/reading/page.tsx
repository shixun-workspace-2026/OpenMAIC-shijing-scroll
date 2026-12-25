import type { Metadata } from 'next';
import { ArrowRight } from 'lucide-react';
import guide from './reading-guide.module.css';
import { readings } from '@/lib/poetry/shijing-readings';
import { ShijingLink } from '@/components/poetry/shijing-link';
import styles from '@/components/poetry/shijing-pages.module.css';
export const metadata: Metadata = { title: '诗词导读 · 诗境' };
const plates = {
  lushan: { file: 'fuchun', mood: '山水' },
  rumengling: { file: 'lotus', mood: '花事' },
  tengwangge: { file: 'riverbank', mood: '水天' },
} as const;

export default function ReadingHome() {
  return (
    <main className={styles.page} lang="zh-CN">
      <div className={styles.wrap}>
        <header className={`${styles.heading} ${guide.masthead}`}>
          <p className={guide.kicker}>诗境 · 读诗</p>
          <h1 className={styles.title}>诗词导读</h1>
          <p className={styles.intro}>
            逐句读懂一首诗，听一段朗诵，再走进诗里的山水。古画作主题联读，并非诗作原有配图。
          </p>
        </header>
        <div className={`${styles.grid} ${guide.plateGrid}`}>
          {readings.map((item) => (
            <ShijingLink
              key={item.id}
              href={`/reading/${item.id}`}
              verse={item.lines.at(-1)?.[0]}
              className={`${styles.card} ${guide.plate}`}
            >
              <div className={guide.art} data-plate={plates[item.id].file}>
                <img
                  src={`/poetry/classical-gallery/${plates[item.id].file}.webp`}
                  alt=""
                  loading="lazy"
                />
                <span aria-hidden="true">{plates[item.id].mood}</span>
              </div>
              <h2>{item.title}</h2>
              <p>{item.author}</p>
              <span className={guide.readLink}>
                进入导读 <ArrowRight size={16} aria-hidden="true" />
              </span>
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
