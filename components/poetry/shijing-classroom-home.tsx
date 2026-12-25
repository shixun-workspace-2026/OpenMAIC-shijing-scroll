'use client';

/**
 * 诗境课堂入口区块。
 *
 * 展示代表作品与「选择诗词」主入口。
 * standalone 用于独立课堂入口布局，普通首页中则作为首页子区段渲染。
 */
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';
import { MotuanCompanion } from '@/components/poetry/motuan-companion';
import { PoetryPreviewPlayer } from './poetry-preview-player';
import styles from '@/app/poetry-home.module.css';

const HERO_TAGLINES = ['一诗一画，声画成片入画境；', '随卷寻踪，舆图万里赏山河。'];

// Keep the boat illustration paired with its original image-to-video experiment.
const HERO_PREVIEW = {
  poster: '/poetry/fengqiao-night.webp',
  video: '/poetry/fengqiao-boat-preview.mp4',
};

export function ShijingClassroomHome({ standalone = false }: { standalone?: boolean }) {
  const { t } = useI18n();

  return (
    <div className={styles.bodySurface} data-standalone={standalone}>
      <section
        id={standalone ? 'discover' : 'classroom-preview'}
        className={styles.hero}
        aria-labelledby="featured-poem"
      >
        <div className={styles.intro}>
          <p className={styles.series}>古诗词声画与智能导学</p>
          {standalone ? (
            <h1 id="featured-poem">诗境</h1>
          ) : (
            <h2 id="featured-poem" className={styles.heroHeading}>
              诗境
            </h2>
          )}
          <p className={styles.author}>看见诗中景 · 读懂诗中情</p>
          <div className={styles.verses}>
            {HERO_TAGLINES.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <p className={styles.description}>
            挑选任意一首古诗词，生成专属诗画成片与互动精讲，跟着云间先生细品诗句、漫游诗中地理。
          </p>
          <Link href="/poems" className={styles.primary}>
            {t('poetry.choose')} <ArrowRight />
          </Link>
        </div>
        <figure className={styles.art}>
          <PoetryPreviewPlayer src={HERO_PREVIEW.video} poster={HERO_PREVIEW.poster}
            label="《枫桥夜泊》江枫渔火动态意境片段" />
        </figure>
      </section>

      <MotuanCompanion hostSignal={{ scopeKey: standalone ? 'poetry-classrooms' : 'poetry-home' }} />
    </div>
  );
}
