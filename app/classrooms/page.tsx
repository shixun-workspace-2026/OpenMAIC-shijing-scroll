import type { Metadata } from 'next';
import { ShijingLink } from '@/components/poetry/shijing-link';
import styles from '@/components/poetry/shijing-pages.module.css';
export const metadata: Metadata = { title: '诗歌课堂 · 诗境' };
export default function ClassroomsPage() {
  return (
    <main className={styles.page} lang="zh-CN">
      <div className={styles.wrap}>
        <h1 className={styles.title}>诗歌课堂</h1>
        <div className={styles.actions}>
          <ShijingLink href="/poems" className={styles.button}>
            新建课堂
          </ShijingLink>
          <ShijingLink href="/#recent" className={styles.chip}>
            最近课堂
          </ShijingLink>
        </div>
        <section className={styles.panel}>
          <h2>《枫桥夜泊》意境样片</h2>
          <p className={styles.note}>先看月落江枫的无声片段，再选择这首诗生成课堂。</p>
          <video
            className={styles.video}
            controls
            playsInline
            preload="none"
            poster="/poetry/fengqiao-night.webp"
            src="/poetry/fengqiao-preview.mp4"
            aria-label="枫桥夜泊无声意境样片"
          />
          <div className={styles.actions}>
            <ShijingLink href="/poems?poem=fengqiao-yebo" className={styles.button}>
              选择《枫桥夜泊》
            </ShijingLink>
          </div>
        </section>
      </div>
    </main>
  );
}
