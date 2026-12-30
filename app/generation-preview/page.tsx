'use client';

/**
 * The generation preview: a view of the server-side run that generates the
 * course (RFC #1754 §E). The page renders the run's events (steps, the
 * outline as it streams, the outline review, the agent cards) and sends the
 * run its commands (confirm the outline, retry a failed step); the run itself
 * goes on whether or not this page is open. Once the course's first scene is
 * ready, the classroom takes over.
 */
import { useEffect, useMemo, useRef, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  CirclePause,
  ExternalLink,
  FileText,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react';
import { OutlinesEditor } from '@/components/generation/outlines-editor';
import { useSettingsStore } from '@/lib/store/settings';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useModelCapabilities } from '@/lib/model-settings/use-model-settings';
import type { SceneOutline } from '@/lib/types/generation';
import { AgentRevealModal } from '@/components/agent/agent-reveal-modal';
import { createLogger } from '@/lib/logger';
import { RunApiError, runApiErrorText } from '@/lib/generation-run-client/api';
import { toast } from 'sonner';
import { runFailureText, type FailureText } from '@/lib/generation-run-client/failure-message';
import { confirmOutline, holdOutline, retryPausedRun } from '@/lib/generation-run-client/commands';
import { nextPreviewPhase, type PreviewPhase } from '@/lib/generation-run-client/outline-review';
import { previewStepIds, previewStepIndex } from '@/lib/generation-run-client/preview-steps';
import { visibleOutlines } from '@/lib/generation-run-client/reducer';
import { useGenerationRun } from '@/lib/generation-run-client/use-generation-run';
import { ALL_STEPS } from './types';
import { GenerationNotice, GenerationShell } from './generation-shell';
import { findPoem } from '@/lib/poetry/catalog';
import { poetBioHref } from '@/lib/poetry/author-types';
import styles from './generation-preview.module.css';
import { LivePlan } from './live-plan';
import { LiveMedia } from './live-media';
import { isMediaGenerated, mediaStoryboard } from '@/lib/generation-run-client/media-storyboard';
import { LiveScenes } from './live-scenes';
import { MotuanCompanion } from '@/components/poetry/motuan-companion';
import {
  PoetryCompanionPanel,
  usePoetryCompanion,
} from '@/components/poetry/poetry-companion-panel';
import type { MotuanGenerationStatus } from '@/lib/poetry/motuan';

type ResultViewTab = 'plan' | 'scenes' | 'media' | 'all';

const log = createLogger('GenerationPreview');

/** The learner opened the outline review of this run (kept across a reload of the page). */
function reviewIntentKey(runId: string): string {
  return `generationRunReviewIntent:${runId}`;
}

function readReviewIntent(runId: string): boolean {
  try {
    return sessionStorage.getItem(reviewIntentKey(runId)) === '1';
  } catch {
    return false;
  }
}

function writeReviewIntent(runId: string, intent: boolean): void {
  try {
    if (intent) sessionStorage.setItem(reviewIntentKey(runId), '1');
    else sessionStorage.removeItem(reviewIntentKey(runId));
  } catch {
    /* sessionStorage unavailable: the intent lasts for this page only */
  }
}

function GenerationPreviewContent() {
  const router = useRouter();
  const { t } = useI18n();
  const runId = useSearchParams().get('run');
  const { view, status, caughtUp, refresh } = useGenerationRun(runId);
  const capabilities = useModelCapabilities();

  // Sticky: true once the learner opens the review of a run that waits for
  // it while the outline streams, until they collapse it again (kept across a
  // reload).
  const outlineReviewIntentRef = useRef(false);
  // The phase the outline step is shown in: the progress card or the review editor.
  const [phase, setPhase] = useState<PreviewPhase>('progress');
  const [editedOutlines, setEditedOutlines] = useState<SceneOutline[] | null>(null);
  const [isConfirmingOutlines, setIsConfirmingOutlines] = useState(false);
  const [commandError, setCommandError] = useState<string | null>(null);
  // This page's confirmation lost to one made elsewhere: its edits stay shown.
  const [confirmConflict, setConfirmConflict] = useState(false);
  // The seq of a step Retry: the run shows as retrying until a step starts after it.
  const [retrySeq, setRetrySeq] = useState<number | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [showAgentReveal, setShowAgentReveal] = useState(false);
  // The agent cards were shown and are still being revealed: the classroom
  // waits for them, as generation did.
  const [agentRevealPending, setAgentRevealPending] = useState(false);
  const agentRevealShownRef = useRef(false);
  // Whether this page has caught up with the run yet.
  const attachedRef = useRef(false);
  const reviewOutlineEnabled = useSettingsStore((s) => s.reviewOutlineEnabled);
  const setReviewOutlineEnabled = useSettingsStore((s) => s.setReviewOutlineEnabled);

  const [expandVerses, setExpandVerses] = useState(false);
  const [activeTab, setActiveTab] = useState<ResultViewTab>('plan');
  const [visitedTabs, setVisitedTabs] = useState({ plan: true, scenes: false, media: false });
  const userPinnedTabRef = useRef(false);

  const canonicalEarly = view?.input.poemId ? findPoem(view.input.poemId) : undefined;
  const earlyTitle =
    view?.outline?.courseTitle ??
    view?.input.customPoem?.title ??
    canonicalEarly?.title ??
    view?.input.requirement ??
    '';
  const earlyAuthor = view?.input.customPoem?.author ?? canonicalEarly?.author ?? '';
  const companion = usePoetryCompanion(earlyTitle, earlyAuthor);

  const hasScenesEarly = Boolean(view?.stageId);
  const mediaValuesEarly = view ? Object.values(view.media) : [];
  const hasActiveMediaEarly = mediaValuesEarly.length > 0;
  const mediaActiveOrDoneEarly = mediaValuesEarly.some(
    (item) => item.status === 'failed' || item.status === 'done' || item.status === 'generating',
  );
  const scenesDoneEarly = Boolean(
    view &&
    view.progress.scenesTotal > 0 &&
    view.progress.scenesCompleted >= view.progress.scenesTotal,
  );

  useEffect(() => {
    userPinnedTabRef.current = false;
    setActiveTab('plan');
    setVisitedTabs({ plan: true, scenes: false, media: false });
    setExpandVerses(false);
  }, [runId]);

  useEffect(() => {
    if (!view || userPinnedTabRef.current || phase === 'review') return;
    let nextTab: ResultViewTab;
    if (view.state === 'completed' || (scenesDoneEarly && mediaActiveOrDoneEarly)) {
      nextTab = hasActiveMediaEarly ? 'media' : hasScenesEarly ? 'scenes' : 'plan';
    } else if (hasScenesEarly) {
      nextTab = 'scenes';
    } else {
      nextTab = 'plan';
    }
    setActiveTab(nextTab);
    setVisitedTabs((prev) => (prev[nextTab] ? prev : { ...prev, [nextTab]: true }));
  }, [view, phase, hasScenesEarly, hasActiveMediaEarly, mediaActiveOrDoneEarly, scenesDoneEarly]);

  const selectTab = (tab: ResultViewTab) => {
    userPinnedTabRef.current = true;
    setActiveTab(tab);
    if (tab === 'all') {
      setVisitedTabs({ plan: true, scenes: true, media: true });
    } else {
      setVisitedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
    }
  };

  useEffect(() => {
    if (runId) outlineReviewIntentRef.current = readReviewIntent(runId);
  }, [runId]);

  const steps = useMemo(() => {
    if (!view) return [];
    const ids = previewStepIds({
      webSearch: !!capabilities.webSearch,
      autoAgents: view.input.agents.mode === 'auto',
    });
    return ids.map((id) => ALL_STEPS.find((step) => step.id === id)!);
  }, [view, capabilities.webSearch]);
  const currentStepIndex = view
    ? previewStepIndex(
        view,
        steps.map((step) => step.id),
      )
    : 0;

  const outlines = view ? visibleOutlines(view) : [];
  const isOutlineStreaming =
    !!view && (view.state === 'preparing' || view.state === 'outlining') && !view.outline;
  // The run confirms its own outline at its deadline unless the learner holds it.
  const outlineCountdown = view?.input.outlineReview === 'countdown';

  const sendConfirm = async (edits: SceneOutline[] | null) => {
    if (!view?.outline) return;
    setIsConfirmingOutlines(true);
    setCommandError(null);
    try {
      await confirmOutline(view, edits ?? undefined);
      outlineReviewIntentRef.current = false;
      writeReviewIntent(view.runId, false);
      setPhase('progress');
      void refresh();
    } catch (error) {
      log.warn('Confirming the outline failed:', error);
      if (error instanceof RunApiError && error.errorCode === 'RUN_STATE_CONFLICT') {
        // Confirmed (or changed) elsewhere: what the learner edited here stays
        // in view, with what happened.
        if (edits) {
          setConfirmConflict(true);
          setPhase('review');
          setCommandError(t('generation.outlineConfirmedElsewhere'));
        }
        await refresh();
      } else if (error instanceof RunApiError) {
        setCommandError(runApiErrorText(error, t));
      } else {
        setCommandError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      setIsConfirmingOutlines(false);
    }
  };
  // A run that waits for its outline shows the review once the outline is
  // ready, in whichever tab or page shows it, until the learner confirms it.
  useEffect(() => {
    if (!view || !caughtUp) return;
    const firstAttach = !attachedRef.current;
    attachedRef.current = true;
    const next = nextPreviewPhase({
      phase,
      state: view.state,
      outlineReview: view.input.outlineReview,
      outlineStreaming: isOutlineStreaming,
      hasOutline: !!view.outline,
      firstAttach,
      reviewIntent: outlineReviewIntentRef.current,
      confirmConflict,
    });
    if (next !== phase) setPhase(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.state, caughtUp]);

  // The generated roster's cards, revealed as generation goes on.
  useEffect(() => {
    if (!view?.generatedAgents || agentRevealShownRef.current) return;
    if (view.input.agents.mode !== 'auto' || view.stageId) return;
    agentRevealShownRef.current = true;
    setAgentRevealPending(true);
    setShowAgentReveal(true);
  }, [view?.generatedAgents, view?.input.agents.mode, view?.stageId]);

  // The first scene is in the course: the classroom takes over.
  // A confirmation that lost to another tab keeps its edits on screen until
  // the learner acknowledges it.
  useEffect(() => {
    if (!view?.stageId || agentRevealPending || confirmConflict) return;
    if (view.input.poetryMode || view.input.poemId || view.input.customPoem) return;
    if (view.state === 'ended') return;
    router.replace(`/classroom/${encodeURIComponent(view.stageId)}`);
  }, [view?.stageId, view?.state, view?.input, agentRevealPending, confirmConflict, router]);

  // A Retry is queued until a step starts after it (a media item in flight
  // finishes first).
  const retryQueued =
    !!view && retrySeq !== null && view.state !== 'paused' && view.stepStartedSeq <= retrySeq;

  const handleRetry = async () => {
    if (!view || isRetrying) return;
    setIsRetrying(true);
    setCommandError(null);
    try {
      setRetrySeq(await retryPausedRun(view));
      void refresh();
    } catch (error) {
      log.warn('Retrying the run failed:', error);
      if (error instanceof RunApiError && error.errorCode === 'RUN_STATE_CONFLICT') {
        // Retried (or changed) elsewhere.
        toast.info(t('generation.runChangedElsewhere'));
        await refresh();
      } else if (error instanceof RunApiError) {
        setCommandError(runApiErrorText(error, t));
      } else {
        setCommandError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      setIsRetrying(false);
    }
  };

  // Leaving does not stop the run: its course card goes on showing it.
  const goBackToHome = () => {
    router.push('/');
  };

  // Triggered when the user clicks the outline card, mid-stream or on the
  // outline-ready card. A run that would confirm its outline itself is held
  // first: it then waits for the learner's confirmation.
  const handleExpandStreamingOutline = () => {
    if (!view) return;
    outlineReviewIntentRef.current = true;
    writeReviewIntent(view.runId, true);
    setPhase('review');
    if (!outlineCountdown) return;
    void holdOutline(view).catch(async (error) => {
      log.warn('Holding the outline failed:', error);
      if (error instanceof RunApiError && error.errorCode === 'RUN_STATE_CONFLICT') {
        // The run already went on with its outline: the review says so, and
        // its button follows the run.
        setConfirmConflict(true);
        setPhase('review');
        setCommandError(t('generation.outlineAlreadyContinued'));
        await refresh();
      } else if (error instanceof RunApiError) {
        setCommandError(runApiErrorText(error, t));
      } else {
        setCommandError(error instanceof Error ? error.message : String(error));
      }
    });
  };

  // Inverse of expand, while the outline streams: back to the streaming card.
  // Once the outline is ready the run waits for the review, which stays open.
  const handleCollapseEditor = () => {
    if (!view) return;
    outlineReviewIntentRef.current = false;
    writeReviewIntent(view.runId, false);
    setPhase('progress');
  };

  const handleOutlinesChange = (next: SceneOutline[]) => {
    // The editor is read-only while the outline streams.
    if (isOutlineStreaming) return;
    setEditedOutlines(next);
  };

  const handleConfirmOutlines = () => {
    // The outline was confirmed elsewhere: follow the run as it goes.
    if (confirmConflict) {
      setConfirmConflict(false);
      setCommandError(null);
      setPhase('progress');
      return;
    }
    const finalOutlines = editedOutlines ?? outlines;
    if (finalOutlines.length === 0) return;
    void sendConfirm(editedOutlines);
  };

  if (status === 'error' && runId) {
    return (
      <GenerationNotice
        title={t('generation.runLoadFailed')}
        description={t('generation.runLoadRetrying')}
      />
    );
  }
  if (status === 'loading' && runId) {
    return <GenerationNotice title={t('poetryGeneration.loading')} loading />;
  }
  if (!view || status === 'missing' || view.state === 'ended') {
    return (
      <GenerationNotice
        title={t('generation.sessionNotFound')}
        description={t('generation.sessionNotFoundDesc')}
      />
    );
  }

  const failureSentence = (text: FailureText) => ('key' in text ? t(text.key) : text.text);
  const isReviewingOutlines = phase === 'review';
  const isOutlineReady = phase === 'outline-ready';
  const paused = view.state === 'paused';
  const error =
    commandError ?? (paused && view.error ? failureSentence(runFailureText(view.error)) : null);
  const statusMessage = view.outlineRetrying
    ? t('generation.outlineRetrying')
    : retryQueued
      ? t('generation.retryingScene')
      : isOutlineReady
        ? t('generation.reviewOutlineAutoContinue')
        : '';
  const generatedAgents = view.generatedAgents ?? [];
  const activeStep = steps.length
    ? steps[Math.min(currentStepIndex, steps.length - 1)]
    : ALL_STEPS[0];
  const canonical = view.input.poemId ? findPoem(view.input.poemId) : undefined;
  const poetryMode = !!(view.input.poetryMode || view.input.customPoem || canonical);
  const title =
    view.outline?.courseTitle ??
    view.input.customPoem?.title ??
    canonical?.title ??
    view.input.requirement;
  const author = view.input.customPoem?.author ?? canonical?.author;
  const verses = view.input.customPoem?.text.split('\n') ?? canonical?.verses ?? [];
  const stepTitle = (step: typeof activeStep) =>
    poetryMode ? t(`poetryGeneration.steps.${step.id}`) : t(step.title);
  const waitingReview = view.state === 'awaiting_outline_confirmation';
  const completed = view.state === 'completed';
  const plannedMedia = mediaStoryboard(view);
  const displaySlots =
    completed && plannedMedia.shots.length > 0
      ? plannedMedia.allSlots.filter(
          (slot) => !(slot.request?.referenceOnly === true && !slot.state),
        )
      : plannedMedia.allSlots;
  const media = displaySlots.map(
    (slot) =>
      slot.state ?? {
        mediaType: slot.mediaType,
        status: 'pending' as const,
        seq: 0,
      },
  );
  const materialsIncomplete = media.some((item) => !isMediaGenerated(item));
  const imageMedia = media.filter((item) => item.mediaType === 'image');
  const videoMedia = media.filter((item) => item.mediaType === 'video');
  const currentTitle = completed
    ? materialsIncomplete
      ? '课件已完成，素材尚未齐备'
      : '课程与素材已完成'
    : waitingReview
      ? t('poetryGeneration.outlineReady')
      : error
        ? t('poetryGeneration.paused')
        : isOutlineReady
          ? t('poetryGeneration.outlineReady')
          : stepTitle(activeStep);

  const reviewPanel = isReviewingOutlines ? (
    <div className={styles.review}>
      <header className={styles.reviewHeading}>
        <p className={styles.eyebrow}>{t('poetryGeneration.reviewLabel')}</p>
        <h1>{title}</h1>
        <p>
          {isOutlineStreaming
            ? t('generation.reviewOutlineStreamingDesc')
            : t('generation.reviewOutlineDesc')}
        </p>
      </header>
      {error && (
        <p className={styles.alert} role="alert">
          {error}
        </p>
      )}
      <LivePlan
        plan={view.outline?.poetryPlan ?? view.poetryPreview}
        verses={verses}
        draft={!view.outline}
      />
      <div className={styles.editor}>
        <OutlinesEditor
          outlines={editedOutlines ?? outlines}
          onChange={handleOutlinesChange}
          onConfirm={handleConfirmOutlines}
          onBack={goBackToHome}
          alwaysReview={reviewOutlineEnabled}
          onAlwaysReviewChange={setReviewOutlineEnabled}
          showReviewPreference={!poetryMode}
          isLoading={isConfirmingOutlines}
          isStreaming={isOutlineStreaming}
          onCollapse={isOutlineStreaming ? handleCollapseEditor : undefined}
        />
      </div>
    </div>
  ) : null;

  const displayAuthor = companion.data?.author || author || '';
  const displayDynasty = companion.data?.dynasty || (canonical ? '唐' : '');
  const authorHref = displayAuthor === '未署名' ? null : poetBioHref(displayAuthor);
  const longPoem = verses.length > 12;
  const visibleVerses = longPoem && !expandVerses ? verses.slice(0, 12) : verses;

  const stepToTab = (stepId: string): ResultViewTab => {
    if (stepId === 'outline' || stepId === 'web-search' || stepId === 'agent-generation') {
      return 'plan';
    }
    if (stepId === 'slide-content') return 'scenes';
    return media.length > 0 ? 'media' : 'scenes';
  };

  return (
    <GenerationShell onBack={goBackToHome}>
      <section className={styles.intro}>
        <p className={styles.eyebrow}>{t('poetryGeneration.eyebrow')}</p>
        <h1>{t('poetryGeneration.title')}</h1>
        <p>{t('poetryGeneration.description')}</p>
      </section>
      <div className={`${styles.layout} ${styles.production}`}>
        <aside className={styles.context}>
          <h2>{t('poetryGeneration.selectedWork')}</h2>
          <h3 className={styles.poemTitle}>{title}</h3>
          {(displayAuthor || displayDynasty) && (
            <p className={styles.author}>
              {authorHref ? (
                <Link href={authorHref} className={styles.authorLink}>
                  {displayDynasty ? `${displayDynasty} · ` : ''}
                  {displayAuthor}
                  <ExternalLink size={12} />
                </Link>
              ) : (
                <span>
                  {displayDynasty ? `${displayDynasty} · ` : ''}
                  {displayAuthor}
                </span>
              )}
            </p>
          )}
          {verses.length > 0 && (
            <>
              <div className={styles.verses}>
                {visibleVerses.map((verse, index) => (
                  <p key={index}>{verse}</p>
                ))}
              </div>
              {longPoem && (
                <button
                  type="button"
                  className={styles.verseToggle}
                  onClick={() => setExpandVerses((v) => !v)}
                >
                  {expandVerses ? (
                    <>
                      收起全文 <ChevronUp size={13} />
                    </>
                  ) : (
                    <>
                      展开全文（共 {verses.length} 句） <ChevronDown size={13} />
                    </>
                  )}
                </button>
              )}
            </>
          )}
          {poetryMode && (
            <PoetryCompanionPanel
              title={title}
              author={displayAuthor}
              fallbackNotes={canonical?.notes}
              data={companion.data}
              loading={companion.loading}
              readMoreHref={
                title
                  ? '/seek?' +
                    new URLSearchParams({
                      q: displayAuthor ? `${displayAuthor} ${title}` : title,
                    })
                  : undefined
              }
            />
          )}
          <p className={styles.contextNote}>{t('poetryGeneration.backgroundHint')}</p>
        </aside>
        <section className={styles.results} aria-label={t('poetryGeneration.live.results')}>
          <div className={styles.sectionLabel}>
            <span>{t('poetryGeneration.live.results')}</span>
            <span>
              {completed && materialsIncomplete
                ? '素材未齐'
                : t(
                    !view.outline
                      ? 'poetryGeneration.live.draftShort'
                      : 'poetryGeneration.live.saved',
                  )}
            </span>
          </div>
          {!reviewPanel && (
            <div className={styles.viewTabBar} role="tablist" aria-label="制作成果视图">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'plan'}
                className={`${styles.viewTabBtn} ${activeTab === 'plan' ? styles.viewTabBtnActive : ''}`}
                onClick={() => selectTab('plan')}
              >
                方案规划
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'scenes'}
                className={`${styles.viewTabBtn} ${activeTab === 'scenes' ? styles.viewTabBtnActive : ''}`}
                onClick={() => selectTab('scenes')}
              >
                课件预览
                {view.progress.scenesCompleted > 0 && (
                  <span className={styles.viewTabCount}>
                    {view.progress.scenesCompleted}
                    {view.progress.scenesTotal > 0 ? `/${view.progress.scenesTotal}` : ''}
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'media'}
                className={`${styles.viewTabBtn} ${activeTab === 'media' ? styles.viewTabBtnActive : ''}`}
                onClick={() => selectTab('media')}
              >
                图片与视频
                {media.length > 0 && (
                  <span className={styles.viewTabCount}>
                    {media.filter(isMediaGenerated).length}/{media.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'all'}
                className={`${styles.viewTabBtn} ${activeTab === 'all' ? styles.viewTabBtnActive : ''}`}
                onClick={() => selectTab('all')}
              >
                全部展开
              </button>
            </div>
          )}
          {view.stageId && !confirmConflict && (
            <div className={styles.classroomReady}>
              <p>
                {t(
                  completed
                    ? 'poetryGeneration.live.completed'
                    : 'poetryGeneration.live.classroomReady',
                )}
              </p>
              <button
                type="button"
                className={styles.primary}
                disabled={agentRevealPending}
                onClick={() => router.push(`/classroom/${encodeURIComponent(view.stageId!)}`)}
              >
                {t('poetryGeneration.live.enterClassroom')} <ArrowRight />
              </button>
            </div>
          )}
          {reviewPanel ? (
            reviewPanel
          ) : (
            <>
              {(activeTab === 'plan' || activeTab === 'all' || visitedTabs.plan) && (
                <div hidden={activeTab !== 'plan' && activeTab !== 'all'}>
                  <LivePlan
                    plan={view.outline?.poetryPlan ?? view.poetryPreview}
                    verses={verses}
                    draft={!view.outline}
                  />
                </div>
              )}
              {(activeTab === 'scenes' || activeTab === 'all' || visitedTabs.scenes) &&
                (view.stageId ? (
                  <div hidden={activeTab !== 'scenes' && activeTab !== 'all'}>
                    <LiveScenes key={view.runId} view={view} />
                  </div>
                ) : (
                  activeTab === 'scenes' && (
                    <p className={styles.empty}>课件页面正在编排生成中，首屏完成后将自动展示…</p>
                  )
                ))}
              {(activeTab === 'media' || activeTab === 'all' || visitedTabs.media) &&
                (media.length > 0 ? (
                  <div hidden={activeTab !== 'media' && activeTab !== 'all'}>
                    <LiveMedia
                      key={`media:${view.runId}`}
                      view={view}
                      visible={activeTab === 'media' || activeTab === 'all'}
                    />
                  </div>
                ) : (
                  activeTab === 'media' && (
                    <p className={styles.empty}>图片与视频素材将在课件规划完成后开始生成…</p>
                  )
                ))}
            </>
          )}
        </section>
        <section className={styles.workspace} aria-label={t('poetryGeneration.progress')}>
          <div className={styles.sectionLabel}>
            <span>{t('poetryGeneration.progress')}</span>
            <span className={styles.status}>
              {completed && materialsIncomplete ? (
                <CirclePause />
              ) : completed ? (
                <Check />
              ) : paused ? (
                <CirclePause />
              ) : waitingReview ? (
                <FileText />
              ) : (
                <LoaderCircle className={styles.spin} />
              )}{' '}
              {completed && materialsIncomplete
                ? '素材未齐'
                : t(
                    completed
                      ? 'poetryGeneration.done'
                      : paused
                        ? 'poetryGeneration.paused'
                        : waitingReview
                          ? 'poetryGeneration.reviewNeeded'
                          : 'poetryGeneration.running',
                  )}
            </span>
          </div>
          <div className={styles.current} aria-live="polite">
            <FileText aria-hidden="true" />
            <h2>{currentTitle}</h2>
            <p className={error ? styles.error : undefined} role={error ? 'alert' : undefined}>
              {error ||
                (completed
                  ? materialsIncomplete
                    ? plannedMedia.unscheduled.length > 0
                      ? '课件和已入队素材已完成，但方案中还有素材未安排生成，不会自动补齐。'
                      : '课件已完成，部分图片或视频尚未生成成功。'
                    : '课件、分镜图和视频均已完成。'
                  : '') ||
                statusMessage ||
                (waitingReview
                  ? t('poetryGeneration.live.confirmHint')
                  : poetryMode
                    ? t(`poetryGeneration.descriptions.${activeStep.id}`)
                    : t(activeStep.description))}
            </p>
          </div>
          <ol className={styles.steps}>
            {steps.map((step, index) => {
              const done = index < currentStepIndex || view.state === 'completed';
              const active = index === currentStepIndex && !done;
              const state = done ? 'done' : active ? 'active' : 'waiting';
              const targetTab = stepToTab(step.id);
              const viewing = !reviewPanel && activeTab === targetTab;
              return (
                <li
                  key={step.id}
                  className={styles.step}
                  data-state={state}
                  data-viewing={viewing ? 'true' : undefined}
                  aria-current={active ? 'step' : undefined}
                >
                  <button
                    type="button"
                    className={styles.stepButton}
                    onClick={() => selectTab(targetTab)}
                    title={`查看「${stepTitle(step)}」`}
                  >
                    <span className={styles.stepNumber}>
                      {done ? <Check /> : String(index + 1).padStart(2, '0')}
                    </span>
                    <span className={styles.stepLabel}>{stepTitle(step)}</span>
                    <span className={styles.stepStatus}>
                      {t(
                        done
                          ? 'poetryGeneration.done'
                          : active
                            ? paused
                              ? 'poetryGeneration.paused'
                              : waitingReview || isOutlineReady
                                ? 'poetryGeneration.reviewNeeded'
                                : 'poetryGeneration.running'
                            : 'poetryGeneration.waiting',
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {!error && activeStep.id === 'outline' && (
            <>
              <button
                type="button"
                className={styles.reviewEntry}
                aria-label={t('generation.outlineExpandHint')}
                onClick={handleExpandStreamingOutline}
              >
                {t(
                  isOutlineReady
                    ? 'poetryGeneration.reviewOutline'
                    : 'poetryGeneration.viewOutline',
                )}
                <ArrowRight />
              </button>
              {outlines.length > 0 && (
                <ul className={styles.outlineList}>
                  {outlines.slice(0, 5).map((outline, index) => (
                    <li key={outline.id}>
                      {String(index + 1).padStart(2, '0')} · {outline.title}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <footer className={styles.foot}>
            {error ? (
              <div className={styles.actions}>
                {paused && (
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={handleRetry}
                    disabled={isRetrying}
                    data-testid="generation-retry"
                  >
                    <RefreshCw className={isRetrying ? styles.spin : undefined} />
                    {t('generation.retryScene')}
                  </button>
                )}
                <button type="button" className={styles.secondary} onClick={goBackToHome}>
                  {t('generation.backToHome')}
                </button>
              </div>
            ) : (
              <p>{t('poetryGeneration.realProgress')}</p>
            )}
            {generatedAgents.length > 0 && !showAgentReveal && (
              <button
                type="button"
                className={styles.teacherLink}
                onClick={() => setShowAgentReveal(true)}
              >
                <Bot />
                {t('generation.viewAgents')}
              </button>
            )}
            {(imageMedia.length > 0 || videoMedia.length > 0) && (
              <div className={styles.media}>
                {imageMedia.length > 0 && (
                  <span>
                    {t('poetryGeneration.images', {
                      done: imageMedia.filter(isMediaGenerated).length,
                      total: imageMedia.length,
                    })}
                  </span>
                )}
                {videoMedia.length > 0 && (
                  <span>
                    {t('poetryGeneration.videos', {
                      done: videoMedia.filter(isMediaGenerated).length,
                      total: videoMedia.length,
                    })}
                  </span>
                )}
              </div>
            )}
          </footer>
        </section>
      </div>
      <AgentRevealModal
        agents={generatedAgents}
        open={showAgentReveal}
        onClose={() => {
          setShowAgentReveal(false);
          setAgentRevealPending(false);
        }}
        onAllRevealed={() => setAgentRevealPending(false)}
      />
      <MotuanCompanion
        pageRole="generation"
        hostSignal={{
          scopeKey: view.runId,
          generationStatus: ((): MotuanGenerationStatus => {
            if (error || paused) return 'error';
            if (waitingReview) return 'review';
            if (view.state === 'completed') return 'completed';
            if (isOutlineReady) return 'outline-ready';
            if (activeStep.id === 'outline') return 'preparing';
            return 'generating-content';
          })(),
        }}
      />
    </GenerationShell>
  );
}

function LoadingPreview() {
  const { t } = useI18n();
  return <GenerationNotice title={t('poetryGeneration.loading')} loading />;
}

export default function GenerationPreviewPage() {
  return (
    <Suspense fallback={<LoadingPreview />}>
      <GenerationPreviewContent />
    </Suspense>
  );
}
