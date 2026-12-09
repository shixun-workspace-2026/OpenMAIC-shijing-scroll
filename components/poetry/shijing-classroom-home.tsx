'use client';

/**
 * 诗境课堂入口区块。
 *
 * 展示代表作品、推荐诗词、用户最近生成的课堂，并在账号切换后重新刷新作品列表。
 * standalone 用于独立课堂入口布局，普通首页中则作为首页子区段渲染。
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { useI18n } from '@/lib/hooks/use-i18n';
import { listStages, type StageListItem } from '@/lib/utils/stage-storage';
import { poems } from '@/lib/poetry/catalog';
import { MotuanCompanion } from '@/components/poetry/motuan-companion';
import { poetBioHref } from '@/lib/poetry/author-types';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import styles from '@/app/poetry-home.module.css';

const HERO_TAGLINES = ['一诗一画，声画成片入画境；', '随卷寻踪，舆图万里赏山河。'];

export function ShijingClassroomHome({ standalone = false }: { standalone?: boolean }) {
  const { t } = useI18n();
  const gateOpen = useAccessCodeGateOpen();
  const authMode = useShijingAuth((s) => s.mode);
  const authUser = useShijingAuth((s) => s.user);
  const authVersion = useShijingAuth((s) => s.authVersion);
  const [recent, setRecent] = useState<StageListItem[]>([]);

  // 访问码通过后读取当前 owner 的最近课程；账号切换会改变 authVersion，
  // 因此重新请求可避免旧账号的作品继续停留在界面上。
  useEffect(() => {
    if (!gateOpen) return;
    let active = true;
    void listStages()
      .then((stages) => {
        if (active) setRecent(stages.slice(0, 8));
      })
      .catch(() => {
        // The root layout reports persistence failures.
      });
    return () => {
      active = false;
    };
  }, [gateOpen, authVersion]);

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
          <video
            controls
            playsInline
            preload="none"
            poster="/poetry/fengqiao-night.webp"
            aria-label="《枫桥夜泊》动态意境，无声片段"
          >
            <source src="/poetry/fengqiao-preview.mp4" type="video/mp4" />
          </video>
        </figure>
      </section>

      <section id="poems" className={styles.library} aria-labelledby="poem-library">
        <h2 id="poem-library">诗词选篇</h2>
        <div className={styles.poems}>
          {poems.map((poem) => {
            const authorHref = poetBioHref(poem.author, '唐');
            return (
              <article key={poem.id} className={styles.poem}>
                <div className={styles.poemTitle}>
                  <h3>{poem.title}</h3>
                  {'excerpt' in poem && <span className={styles.excerpt}>节选</span>}
                </div>
                <p className={styles.author}>
                  唐 ·{' '}
                  {authorHref ? (
                    <Link
                      href={authorHref}
                      className={styles.authorLink}
                      title={`查看 ${poem.author} 的诗人传记`}
                    >
                      {poem.author}
                    </Link>
                  ) : (
                    poem.author
                  )}
                </p>
                <p className={styles.sample}>{poem.verses.slice(0, 2).join('')}</p>
                <Link
                  href={`/poems?q=${encodeURIComponent(poem.title)}`}
                  className={styles.secondary}
                >
                  {t('poetry.choose')} <ArrowRight />
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      {recent.length > 0 && (
        <section id="recent" className={styles.library} aria-labelledby="recent-classes">
          <h2 id="recent-classes">
            {authMode === 'user' && authUser
              ? `${authUser.displayName} 的诗境作品`
              : '游客体验课堂'}
          </h2>
          <ul className={styles.recent}>
            {recent.map((stage) => (
              <li key={stage.id}>
                <Link href={`/classroom/${encodeURIComponent(stage.id)}`}>
                  {stage.name}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <MotuanCompanion hostSignal={{ scopeKey: standalone ? 'poetry-classrooms' : 'poetry-home' }} />
    </div>
  );
}
