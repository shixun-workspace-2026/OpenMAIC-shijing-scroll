'use client';

/**
 * 诗境课堂入口区块。
 *
 * 展示代表作品与「选择诗词」主入口。
 * standalone 用于独立课堂入口布局，普通首页中则作为首页子区段渲染。
 */
import landing from './classroom-landing.module.css';
import { ShijingLink } from './shijing-link';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';
import { MotuanCompanion } from '@/components/poetry/motuan-companion';
import { SampleClassroomButton } from './sample-classroom-button';
import styles from '@/app/poetry-home.module.css';

const HERO_TAGLINES = ['一诗一画，声画成片入画境；', '随卷寻踪，舆图万里赏山河。'];

export function ShijingClassroomHome({ standalone = false }: { standalone?: boolean }) {
  const { t } = useI18n();

  return (
    <div className={styles.bodySurface} data-standalone={standalone}>
      <section
        id={standalone ? 'discover' : 'classroom-preview'}
        className={standalone ? [styles.hero, landing.spread].join(' ') : styles.hero}
        aria-labelledby="featured-poem"
      >
        <div className={styles.intro}>
          {!standalone && <p className={styles.series}>古诗词声画与智能导学</p>}
          {standalone ? (
            <h1 id="featured-poem" className={landing.heading}>
              诗词课堂
            </h1>
          ) : (
            <h2 id="featured-poem" className={styles.heroHeading}>
              诗境
            </h2>
          )}
          {standalone ? (
            <div className={landing.sample}>
              <p>
                月落乌啼霜满天，
                <br />
                江枫渔火对愁眠。
              </p>
              <small>唐 · 张继《枫桥夜泊》</small>
            </div>
          ) : (
            <>
              <p className={styles.author}>看见诗中景 · 读懂诗中情</p>
              <div className={styles.verses}>
                {HERO_TAGLINES.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </>
          )}
          <p className={styles.description}>
            选一首诗，听逐句讲解，写下札记。也可以先从《枫桥夜泊》样课开始。
          </p>
          <div className={styles.lessonActions}>
            <Link href="/poems" className={styles.primary}>
              {t('poetry.choose')} <ArrowRight />
            </Link>
            <SampleClassroomButton />
          </div>
          {standalone && (
            <nav className={landing.next} aria-label="课后回顾">
              <ShijingLink href="/mine">
                我的作品 <ArrowRight />
              </ShijingLink>
              <ShijingLink href="/mine?tab=notes">
                我的札记 <ArrowRight />
              </ShijingLink>
            </nav>
          )}
        </div>
        <figure className={styles.art}>
          <video
            controls
            playsInline
            preload="none"
            poster="/poetry/fengqiao-night.webp"
            aria-label="《枫桥夜泊》动态意境，无声片段"
          >
            <source src="/poetry/fengqiao-preview.mp4" type="video/mp4" />
          </video>
          <figcaption>《枫桥夜泊》 · 意境片段（无声）</figcaption>
        </figure>
      </section>

      <MotuanCompanion
        hostSignal={{ scopeKey: standalone ? 'poetry-classrooms' : 'poetry-home' }}
      />
    </div>
  );
}
