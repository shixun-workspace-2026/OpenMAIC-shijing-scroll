'use client';

import { ArrowLeft, BookOpen, Clapperboard } from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useRouter, useSearchParams } from 'next/navigation';
import type { StageMode } from '@/lib/types/stage';
import { classroomExitLabelKey, exitClassroom } from '@/lib/workbench/classroom-exit';
import { HeaderControls } from './stage/header-controls';
import { ClassroomFullHeader } from '@/components/workbench/ClassroomFullHeader';
import { useStageStore } from '@/lib/store';
import { ClassroomLectureHeader } from '@/components/poetry/classroom-lecture-header';

export type ClassroomStageViewMode = 'recitation' | 'lecture';

interface HeaderProps {
  readonly currentSceneTitle: string;
  readonly mode?: StageMode;
  readonly canEdit?: boolean;
  readonly onToggleEditMode?: () => void;
  /** See `HeaderControls`: Learn | Edit and the way into the workspace. */
  readonly workbenchControls?: boolean;
  readonly onOpenInWorkspace?: () => void;
  readonly makeOwnCourseHref?: string;
  /** Dual-stage switch between full poem recitation film and slide lecture. */
  readonly stageViewMode?: ClassroomStageViewMode;
  readonly onStageViewModeChange?: (mode: ClassroomStageViewMode) => void;
  readonly filmTitle?: string;
  readonly motuanAnchor?: (node: HTMLSpanElement | null) => void;
  /** Override exit navigation target (e.g. returning to `/plaza` from a shared publication). */
  readonly backHref?: string;
  readonly backLabel?: string;
  /** Optional attribution badge shown beside the title for shared plaza works. */
  readonly headerBadge?: string;
  /** Hide owner-oriented course export/edit actions in shared read-only views. */
  readonly hideCourseActions?: boolean;
  /** Merge site navigation into the standalone poetry lecture toolbar. */
  readonly compactLecture?: boolean;
}

/**
 * The standalone classroom's header (`/classroom/[id]`). A classroom hosted
 * in the workspace has no header of its own: the pane draws one around it.
 *
 * Where the workbench is part of the build (`workbenchControls`), the page is
 * the workspace's full-screen classroom entered from outside, and wears its
 * header (`ClassroomFullHeader`): the course, the scene's title, then
 * the export control and — for the owner — Learn | Edit and the way into the
 * workspace; for a viewer, the way to a course of their own instead. The
 * language / theme / settings pill is not part of it: the workbench keeps
 * those in its account menu. Without the workbench, the classic header below.
 */
export function Header({
  currentSceneTitle,
  mode,
  canEdit,
  onToggleEditMode,
  workbenchControls,
  onOpenInWorkspace,
  makeOwnCourseHref,
  stageViewMode,
  onStageViewModeChange,
  filmTitle,
  motuanAnchor,
  backHref,
  backLabel,
  headerBadge,
  hideCourseActions = false,
  compactLecture = false,
}: HeaderProps) {
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const exitLabel = backLabel || t(classroomExitLabelKey(searchParams));
  const handleExit = () => {
    if (backHref) {
      router.push(backHref);
      return;
    }
    exitClassroom(router, searchParams);
  };
  const courseName = useStageStore((s) => s.stage?.name) || t('workspace.untitledCourse');
  const hasDualStageSwitch = Boolean(stageViewMode && onStageViewModeChange && mode !== 'edit');

  const dualStageSwitch = hasDualStageSwitch ? (
    <div
      role="tablist"
      aria-label="课堂主舞台模式切换"
      className="inline-flex shrink-0 items-center rounded-full border border-[#dedfd7] dark:border-gray-700 bg-[#fffdf8]/95 dark:bg-gray-800/80 p-1 shadow-sm backdrop-blur-md"
    >
      <button
        type="button"
        role="tab"
        aria-selected={stageViewMode === 'recitation'}
        data-testid="stage-mode-recitation"
        aria-label="完整朗诵"
        onClick={() => onStageViewModeChange?.('recitation')}
        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all cursor-pointer ${
          stageViewMode === 'recitation'
            ? 'bg-[#315246] text-[#fffdf8] shadow-sm'
            : 'text-[#69746e] dark:text-gray-300 hover:text-[#28352f] dark:hover:text-white'
        }`}
      >
        <Clapperboard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">完整朗诵</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={stageViewMode === 'lecture'}
        data-testid="stage-mode-lecture"
        aria-label="课件讲解"
        onClick={() => onStageViewModeChange?.('lecture')}
        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-all cursor-pointer ${
          stageViewMode === 'lecture'
            ? 'bg-[#315246] text-[#fffdf8] shadow-sm'
            : 'text-[#69746e] dark:text-gray-300 hover:text-[#28352f] dark:hover:text-white'
        }`}
      >
        <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">课件讲解</span>
      </button>
    </div>
  ) : null;

  const petAnchor = motuanAnchor && <span className="shrink-0 empty:hidden" ref={motuanAnchor} />;

  if (compactLecture && mode === 'playback' && stageViewMode !== 'recitation') {
    return (
      <ClassroomLectureHeader
        courseName={filmTitle || courseName}
        sceneTitle={currentSceneTitle}
        exitLabel={exitLabel}
        onExit={handleExit}
        modeSwitch={dualStageSwitch}
        petAnchor={petAnchor}
        attribution={headerBadge}
        courseActions={
          <HeaderControls
            variant="compact"
            showGlobalControls={false}
            showCourseActions={!hideCourseActions}
            hidePoetryFilmPill={hasDualStageSwitch}
            mode={mode}
            canEdit={canEdit}
            onToggleEditMode={onToggleEditMode}
            workbenchControls={workbenchControls}
            onOpenInWorkspace={onOpenInWorkspace}
            makeOwnCourseHref={makeOwnCourseHref}
          />
        }
      />
    );
  }

  if (workbenchControls) {
    return (
      <ClassroomFullHeader
        testId="classroom-full-header"
        className="px-3 sm:pl-6 sm:pr-5"
        courseName={courseName}
        sceneTitle={
          stageViewMode === 'recitation'
            ? `${filmTitle || courseName} · 完整朗诵`
            : currentSceneTitle
        }
        actions={
          <div className="flex items-center gap-2">
            {dualStageSwitch}
            {petAnchor}
            <HeaderControls
              variant="compact"
              showGlobalControls={false}
              showCourseActions={!hideCourseActions}
              hidePoetryFilmPill={hasDualStageSwitch}
              mode={mode}
              canEdit={canEdit}
              onToggleEditMode={onToggleEditMode}
              workbenchControls
              onOpenInWorkspace={onOpenInWorkspace}
              makeOwnCourseHref={makeOwnCourseHref}
            />
          </div>
        }
      />
    );
  }

  return (
    <>
      <header
        data-stage-header
        className="h-20 px-8 flex items-center justify-between z-10 bg-transparent gap-4"
      >
        <div data-scene-heading className="flex items-center gap-3 min-w-0 flex-1">
          <button
            data-testid="classroom-exit"
            onClick={handleExit}
            className="shrink-0 p-2 rounded-lg text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-gray-300 transition-colors cursor-pointer"
            title={exitLabel}
            aria-label={exitLabel}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          {/* Title block — hidden when `mode === 'edit'`. Header lives
              inside `PlaybackChromeRoot`, which is unmounted by `Stage`
              once mode flips to 'edit', so in steady state this branch
              is always taken. The guard exists for the ~280ms
              AnimatePresence exit window where the playback chrome
              is still rendering its exit animation while `mode` has
              already flipped — without the guard, this title would
              briefly stack on top of the incoming EditChromeRoot's
              CommandBar title during the cross-fade. */}
          {mode !== 'edit' && (
            <div className="flex flex-col min-w-0">
              <span
                data-scene-label
                className="text-[10px] uppercase tracking-widest font-bold text-gray-400 dark:text-gray-500 mb-0.5"
              >
                {stageViewMode === 'recitation' ? '诗境主舞台 · 完整朗诵' : t('stage.currentScene')}
              </span>
              <div className="flex items-center gap-2.5 min-w-0">
                <h1
                  className="text-xl font-bold text-gray-800 dark:text-gray-200 tracking-tight truncate"
                  suppressHydrationWarning
                >
                  {stageViewMode === 'recitation'
                    ? filmTitle || courseName
                    : currentSceneTitle || t('common.loading')}
                </h1>
                {headerBadge && (
                  <span className="shrink-0 rounded-full border border-[#745e44]/20 bg-[#fcfaf4]/90 px-2.5 py-0.5 text-[11.5px] font-medium text-[#5c635b] whitespace-nowrap">
                    {headerBadge}
                  </span>
                )}
              </div>
            </div>
          )}
          {petAnchor}
        </div>

        {dualStageSwitch}

        <HeaderControls
          showGlobalControls={false}
          showCourseActions={!hideCourseActions}
          mode={mode}
          canEdit={canEdit}
          onToggleEditMode={onToggleEditMode}
          workbenchControls={workbenchControls}
          onOpenInWorkspace={onOpenInWorkspace}
          makeOwnCourseHref={makeOwnCourseHref}
          hidePoetryFilmPill={hasDualStageSwitch}
        />
      </header>
    </>
  );
}
