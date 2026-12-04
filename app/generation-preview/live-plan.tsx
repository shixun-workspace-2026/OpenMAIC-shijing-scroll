'use client';

import { useI18n } from '@/lib/hooks/use-i18n';
import type { PoetryPreview } from '@/lib/poetry/preview';
import type { PoetryPlan } from '@/lib/poetry/plan';
import styles from './generation-preview.module.css';

export function LivePlan({
  plan,
  verses,
  draft,
}: {
  plan: PoetryPreview | PoetryPlan | null | undefined;
  verses: readonly string[];
  draft: boolean;
}) {
  const { t } = useI18n();
  if (!plan) return <p className={styles.empty}>{t('poetryGeneration.live.waitingContent')}</p>;
  return (
    <div className={styles.livePlan} data-testid="live-plan">
      <p className={styles.draftLabel}>
        {t(draft ? 'poetryGeneration.live.draft' : 'poetryGeneration.live.validated')}
      </p>
      {(['interpretation', 'artDirection', 'recitationDirection'] as const).map((key) =>
        plan[key] ? (
          <section className={styles.resultSection} key={key}>
            <h3>{t(`poetryGeneration.live.${key}`)}</h3>
            <p className={styles.prose}>{plan[key]}</p>
          </section>
        ) : null,
      )}
      {plan.storyArc && Object.values(plan.storyArc).some(Boolean) && (
        <section className={styles.resultSection}>
          <h3>{t('poetryGeneration.live.storyArc')}</h3>
          <dl className={styles.arcGrid}>
            {Object.entries(plan.storyArc).map(([key, value]) => (
              <div key={key}>
                <dt>{t(`poetryGeneration.live.arc.${key}`)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {plan.lessons.length > 0 && (
        <section className={styles.resultSection}>
          <h3>{t('poetryGeneration.live.lessons')}</h3>
          {plan.lessons.map((lesson, index) => (
            <article className={styles.resultCard} key={lesson.id}>
              <h4>
                {index + 1}. {lesson.title}
              </h4>
              <p>
                {lesson.verseIds
                  .map((id) => verses[Number(id.replace('line-', '')) - 1] ?? '')
                  .join('')}
              </p>
              <p>{lesson.objective}</p>
              <ul>
                {lesson.talkingPoints.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            </article>
          ))}
        </section>
      )}
      {plan.shots.length > 0 && (
        <section className={styles.resultSection}>
          <h3>{t('poetryGeneration.live.shots')}</h3>
          {plan.shots.map((shot, index) => {
            const frame = plan.frames.find((item) => item.id === shot.startFrameId);
            const cues = plan.cues.filter((cue) => cue.shotId === shot.id);
            return (
              <article className={styles.resultCard} key={shot.id}>
                <h4>
                  {t('poetryGeneration.live.shotTitle', {
                    index: index + 1,
                    seconds: shot.durationMs / 1000,
                  })}
                </h4>
                <p className={styles.contextNote}>
                  {shot.narrativeRole} · {shot.storyBeat}
                </p>
                {cues.map((cue) => (
                  <p key={cue.verseId}>
                    {verses[Number(cue.verseId.replace('line-', '')) - 1]} · {cue.recitation}
                  </p>
                ))}
                {frame && <p>{frame.imagePrompt}</p>}
                <p>{shot.motion}</p>
                <p>
                  状态变化：{shot.stateBefore} → {shot.stateAfter}
                </p>
                <p>衔接原因：{shot.causalLink}</p>
                <p className={styles.contextNote}>{shot.continuity}</p>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
