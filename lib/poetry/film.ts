import type { PPTElement, PPTImageElement, PPTTextElement, PPTVideoElement } from '@openmaic/dsl';
import type { Scene, Stage } from '@/lib/types/stage';
import type { RunView } from '@/lib/generation-run-client/types';
import {
  resolveMediaTaskForElement,
  resolveVideoMediaForElement,
  type MediaTaskLookupEntry,
} from '@/lib/media/media-task-resolution';
import { customPoemFromInput, findPoem, poemCourseTitle, poems } from './catalog';
import { poetryShotElementId } from './media-plan';
import type { PoetryPlan } from './plan';
import type { SceneOutline } from '@/lib/types/generation';
import { allocatedMediaReference } from '@/lib/media/pending-media-allocations';

export const FILM_TITLE_CARD_MS = 2400;
export const FILM_END_CARD_MS = 2400;
export const FILM_CROSSFADE_MS = 600;
export const FILM_DEFAULT_SHOT_MS = 5000;
export const FILM_MIN_SHOT_MS = 2200;
export const FILM_MAX_SHOT_MS = 30000;

export interface PoetryFilmShot {
  readonly id: string;
  readonly index: number;
  readonly sceneId: string;
  readonly sceneTitle: string;
  readonly mediaKind?: 'video' | 'image';
  readonly videoRef: string;
  readonly posterRef?: string;
  readonly verseText: string;
  readonly caption: string;
  readonly narrationText: string;
  readonly audioIds: readonly string[];
  readonly defaultDurationMs: number;
  /** Per-shot recitation performance cue authored in `PoetryPlan.cues[].recitation` (never spoken literally). */
  readonly recitationCue?: string;
  /** Position of this shot in the poem's emotional arc (`establish` / `trigger` / `develop` / `turn` / `resolve`). */
  readonly narrativeRole?: PoetryPlan['shots'][number]['narrativeRole'];
  /** Matching story-arc beat from `PoetryPlan.storyArc`. */
  readonly storyArcBeat?: string;
}

export interface PoetryFilmManifest {
  readonly stageId: string;
  readonly title: string;
  readonly subtitle: string;
  /** Whole-poem recitation tone & emotional baseline from `PoetryPlan.recitationDirection`. */
  readonly recitationDirection?: string;
  readonly shots: readonly PoetryFilmShot[];
}

export interface PoetryFilmSegmentTiming {
  readonly kind: 'title' | 'shot' | 'end';
  readonly index: number;
  readonly shotIndex: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
}

export interface PoetryFilmTimeline {
  readonly segments: readonly PoetryFilmSegmentTiming[];
  readonly totalDurationMs: number;
  readonly crossfadeMs: number;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function splitMeaningfulLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

const DYNASTY_AUTHOR_LINE_RE =
  /^(?:作者[：:]\s*)?(?:[\[【〔(])?(先秦|两汉|汉|魏晋|晋|南北朝|隋|唐|五代|宋|北宋|南宋|金|元|明|清|近代|现代|当代)(?:代|朝)?(?:[\]】〕)])?\s*[·•・\-—\s　]\s*([\p{Script=Han}]{2,6})$/u;

const AUTHOR_ONLY_LINE_RE = /^作者[：:]\s*([\p{Script=Han}]{2,6})$/u;
const TITLE_THEN_AUTHOR_RE = /^《[^》]{1,30}》\s*[·•・\-—\s　]+\s*([\p{Script=Han}]{2,5})$/u;
const AUTHOR_THEN_TITLE_RE = /^([\p{Script=Han}]{2,5})\s*《[^》]{1,30}》/u;
const PURE_AUTHOR_DESC_RE = /^[\p{Script=Han}]{2,5}$/u;

const NON_AUTHOR_LABELS = new Set([
  '原诗',
  '全诗',
  '原文',
  '诗句',
  '古诗',
  '诗词',
  '诗境',
  '诗卷',
  '诗境声画成片',
  '声画成片',
  '诗境微电影',
  '完整朗诵',
  '课件讲解',
  '互动课堂',
  '注释',
  '译文',
  '赏析',
  '导读',
  '导入',
  '意象',
  '题解',
  '背景',
  '创作背景',
  '小结',
  '课堂小结',
  '总结',
  '结语',
  '练习',
  '思考',
  '板书',
  '拓展',
  '主题',
  '精讲',
  '朗诵',
  '配乐',
  '字幕',
  '画面',
  '镜头',
  '节选',
  '名句',
  '作者',
  '诗人',
  '未知',
  '暂无',
]);

function stripTitleBrackets(title: string | undefined): string {
  return (title ?? '')
    .replace(/[《》]/g, '')
    .replace(/（节选）|\(节选\)/g, '')
    .trim();
}

export function isPlaceholderAuthorSubtitle(
  raw: string | undefined,
  poemTitle?: string,
): boolean {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return true;
  if (NON_AUTHOR_LABELS.has(trimmed)) return true;
  const bare = trimmed
    .replace(/^(?:先秦|两汉|汉末|汉|魏晋|晋|南北朝|隋|唐|五代|宋|北宋|南宋|金|元|明|清|近代|现代|当代)\s*[·•・\-—\s　]+/, '')
    .trim();
  if (!bare || NON_AUTHOR_LABELS.has(bare)) return true;
  const cleanTitle = stripTitleBrackets(poemTitle);
  if (cleanTitle && (trimmed === cleanTitle || bare === cleanTitle)) return true;
  return false;
}

function normalizeAuthorSubtitle(
  raw: string | undefined,
  options: { allowBareName?: boolean; poemTitle?: string } = {},
): string | null {
  const line = (raw ?? '').trim();
  if (!line || line.length > 24) return null;
  const dynastyMatch = line.match(DYNASTY_AUTHOR_LINE_RE);
  if (dynastyMatch) {
    const candidate = `${dynastyMatch[1]} · ${dynastyMatch[2]}`;
    return isPlaceholderAuthorSubtitle(candidate, options.poemTitle) ? null : candidate;
  }
  const authorOnly = line.match(AUTHOR_ONLY_LINE_RE);
  if (authorOnly) {
    return isPlaceholderAuthorSubtitle(authorOnly[1], options.poemTitle) ? null : authorOnly[1];
  }
  if (options.allowBareName && PURE_AUTHOR_DESC_RE.test(line)) {
    return isPlaceholderAuthorSubtitle(line, options.poemTitle) ? null : line;
  }
  return null;
}

function extractAuthorSubtitleFromLines(
  allTextLines: readonly string[],
  poemTitle?: string,
): string | null {
  for (const rawLine of allTextLines) {
    const line = rawLine.trim();
    if (!line || line.length > 32) continue;
    // Never accept an arbitrary bare 2-5 char slide heading (e.g. "原诗", "意象", "赏析") as author.
    const direct = normalizeAuthorSubtitle(line, { allowBareName: false, poemTitle });
    if (direct) return direct;
    const titleThenAuthor = line.match(TITLE_THEN_AUTHOR_RE);
    if (titleThenAuthor && !isPlaceholderAuthorSubtitle(titleThenAuthor[1], poemTitle)) {
      return titleThenAuthor[1];
    }
    const authorThenTitle = line.match(AUTHOR_THEN_TITLE_RE);
    if (authorThenTitle && !isPlaceholderAuthorSubtitle(authorThenTitle[1], poemTitle)) {
      return authorThenTitle[1];
    }
  }
  return null;
}

function extractPoemTitleAndSubtitle(
  stageName: string,
  allTextLines: readonly string[],
  stageDescription?: string,
): { title: string; subtitle: string } {
  const trimmed = stageName.trim();
  const matchedCurated = poems.find(
    (poem) =>
      trimmed.includes(poem.title) || allTextLines.some((line) => line.includes(poem.title)),
  );
  if (matchedCurated) {
    return {
      title: poemCourseTitle(matchedCurated),
      subtitle: matchedCurated.author,
    };
  }

  const bracketMatch = trimmed.match(/《([^》]+)》/);
  const cleanTitleForFilter = bracketMatch ? bracketMatch[1] : trimmed;
  const descAuthor = normalizeAuthorSubtitle(stageDescription, {
    allowBareName: true,
    poemTitle: cleanTitleForFilter,
  });
  const slideAuthor = extractAuthorSubtitleFromLines(allTextLines, cleanTitleForFilter);
  if (bracketMatch) {
    const cleanTitle = `《${bracketMatch[1]}》`;
    const remainder = trimmed
      .replace(bracketMatch[0], '')
      .replace(/^[\s·—\-:：]+|[\s·—\-:：]+$/g, '');
    return {
      title: cleanTitle,
      subtitle:
        remainder &&
        remainder.length <= 24 &&
        !isPlaceholderAuthorSubtitle(remainder, cleanTitle)
          ? remainder
          : (descAuthor ?? slideAuthor ?? '诗境声画成片'),
    };
  }

  return {
    title: trimmed || '诗境微电影',
    subtitle: descAuthor ?? slideAuthor ?? '诗境声画成片',
  };
}

function sortVisualElementsInReadingOrder<T extends PPTVideoElement | PPTImageElement>(
  elements: readonly T[],
): T[] {
  return [...elements].sort((a, b) => {
    const rowDiff = (a.top ?? 0) - (b.top ?? 0);
    if (Math.abs(rowDiff) > 48) return rowDiff;
    return (a.left ?? 0) - (b.left ?? 0);
  });
}

function findCaptionForVideo(
  video: PPTVideoElement | PPTImageElement,
  textElements: readonly { el: PPTTextElement; text: string }[],
): string {
  const vLeft = video.left ?? 0;
  const vTop = video.top ?? 0;
  const vRight = vLeft + (video.width ?? 0);
  const vBottom = vTop + (video.height ?? 0);

  let best: { text: string; distance: number } | null = null;
  for (const item of textElements) {
    const singleLine = item.text.replace(/\s+/g, ' ').trim();
    if (!singleLine || singleLine.length > 40) continue;
    if (/^\d{1,2}$/.test(singleLine)) continue;

    const tLeft = item.el.left ?? 0;
    const tTop = item.el.top ?? 0;
    const tRight = tLeft + (item.el.width ?? 0);
    const horizontalOverlap = Math.min(vRight + 32, tRight) - Math.max(vLeft - 32, tLeft);
    if (horizontalOverlap <= 0) continue;

    const verticalGap = tTop - vBottom;
    if (verticalGap < -24 || verticalGap > 90) continue;

    const distance =
      Math.abs(verticalGap) + Math.abs((tLeft + tRight) / 2 - (vLeft + vRight) / 2) * 0.2;
    if (!best || distance < best.distance) {
      best = { text: singleLine, distance };
    }
  }
  return best?.text ?? '';
}

function extractVerseLinesFromSlide(
  textElements: readonly { el: PPTTextElement; text: string }[],
  originalVerses: readonly string[],
): string[] {
  // HTML spans can split a verse. Match only known original words, then return
  // the saved edition (including its punctuation), never surrounding prose.
  const words = (text: string) => text.replace(/[\s\p{P}]/gu, '');
  const slideTexts = textElements.map(({ text }) => words(text));
  return originalVerses.filter((verse) => {
    const original = words(verse);
    return original.length > 0 && slideTexts.some((text) => text.includes(original));
  });
}

function versesForShot(plan: PoetryPlan, shotId: string, spokenVerseIds?: Set<string>): string {
  const ids = new Set(plan.cues.filter((cue) => cue.shotId === shotId).map((cue) => cue.verseId));
  return plan.verses
    .filter((verse) => ids.has(verse.id) && !spokenVerseIds?.has(verse.id))
    .map((verse) => {
      spokenVerseIds?.add(verse.id);
      return verse;
    })
    .map((verse) => verse.text)
    .join(' ');
}

function recitationForShot(plan: PoetryPlan, shotId: string): string {
  const cues = plan.cues
    .filter((cue) => cue.shotId === shotId)
    .map((cue) => cue.recitation.trim())
    .filter(Boolean);
  return [...new Set(cues)].join('；');
}

function storyArcBeatForRole(
  plan: PoetryPlan,
  role: PoetryPlan['shots'][number]['narrativeRole'] | undefined,
): string {
  if (!plan.storyArc || !role) return '';
  switch (role) {
    case 'establish':
      return plan.storyArc.opening ?? '';
    case 'trigger':
    case 'develop':
      return plan.storyArc.development ?? '';
    case 'turn':
      return plan.storyArc.turn ?? '';
    case 'resolve':
      return plan.storyArc.resolution ?? '';
    default:
      return '';
  }
}

function distributeItems<T>(items: readonly T[], buckets: number): T[][] {
  const result: T[][] = Array.from({ length: buckets }, () => []);
  if (buckets <= 0 || items.length === 0) return result;
  if (buckets === 1) {
    result[0] = [...items];
    return result;
  }
  if (items.length <= buckets) {
    items.forEach((item, index) => {
      result[index].push(item);
    });
    return result;
  }
  items.forEach((item, index) => {
    const bucketIndex = Math.min(buckets - 1, Math.floor((index * buckets) / items.length));
    result[bucketIndex].push(item);
  });
  return result;
}

/** Quick check for showing the film entry in headers without building the full manifest. */
export function hasClassroomVideoClips(scenes: readonly Scene[]): boolean {
  for (const scene of scenes) {
    if (scene?.content?.type !== 'slide') continue;
    if (scene.content.canvas?.elements?.some((el) => el.type === 'video')) {
      return true;
    }
  }
  return false;
}

/**
 * Automatically extract an ordered Poetry Film manifest from any classroom's
 * slides, video elements, poem verses, shot captions, and TTS speech actions.
 */
export function extractPoetryFilmFromScenes(
  stage: (Pick<Stage, 'id' | 'name'> & { description?: string }) | null | undefined,
  scenes: readonly Scene[],
  mediaTasks: Readonly<Record<string, MediaTaskLookupEntry>> = {},
  poetryPlan?: PoetryPlan | null,
  outlines: readonly SceneOutline[] = [],
  originalPoem?: Pick<import('./catalog').Poem, 'title' | 'author' | 'verses'>,
): PoetryFilmManifest {
  const stageId = stage?.id ?? 'poetry-film';
  const orderedScenes = [...scenes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const seenRefs = new Set<string>();
  const shots: PoetryFilmShot[] = [];
  const allTextLines: string[] = [];
  const spokenVerseIds = new Set<string>();
  const shotOrder = new Map<string, number>();
  const bracketTitle = stage?.name.match(/《([^》]+)》/)?.[1];
  const curated =
    originalPoem ?? poems.find((poem) => poem.title === (bracketTitle ?? stage?.name.trim()));
  const originalVerses = poetryPlan?.verses.map((verse) => verse.text) ?? curated?.verses ?? [];

  for (const [sceneIndex, scene] of orderedScenes.entries()) {
    if (scene?.content?.type !== 'slide') continue;
    const elements: readonly PPTElement[] = scene.content.canvas?.elements ?? [];
    const videoElements = sortVisualElementsInReadingOrder(
      elements.filter((el): el is PPTVideoElement => el.type === 'video'),
    );
    const imageElements = sortVisualElementsInReadingOrder(
      elements.filter((el): el is PPTImageElement => el.type === 'image'),
    );
    const textElements = elements
      .filter((el): el is PPTTextElement => el.type === 'text' && typeof el.content === 'string')
      .map((el) => ({ el, text: stripHtml(el.content) }))
      .filter((item) => item.text.length > 0);

    for (const item of textElements) {
      allTextLines.push(...splitMeaningfulLines(item.text));
    }

    const outline = outlines.find((item) => item.order === scene.order);
    const lesson =
      poetryPlan?.lessons?.find((item) => item.id === outline?.id) ??
      (poetryPlan?.lessons?.length === orderedScenes.length
        ? poetryPlan.lessons[sceneIndex]
        : undefined);
    const lessonShotIds = new Set(
      poetryPlan?.cues
        .filter((cue) => lesson?.verseIds.includes(cue.verseId))
        .map((cue) => cue.shotId),
    );
    const plannedVideos =
      poetryPlan?.shots.filter((shot) => shot.method !== 'still' && lessonShotIds.has(shot.id)) ??
      [];
    const plannedStills =
      poetryPlan?.shots.filter((shot) => shot.method === 'still' && lessonShotIds.has(shot.id)) ??
      [];
    const includeSceneImages =
      imageElements.length > 0 && (plannedStills.length > 0 || videoElements.length === 0);

    if (videoElements.length === 0 && !includeSceneImages) continue;

    const requestedVideos = (outline?.mediaGenerations ?? [])
      .filter((request) => request.type === 'video' && !request.referenceOnly)
      .map((request) =>
        poetryPlan?.shots.find(
          (shot) => poetryShotElementId(poetryPlan, shot.id) === request.elementId,
        ),
      );
    const sceneBindings =
      requestedVideos.length === videoElements.length && requestedVideos.every(Boolean)
        ? requestedVideos
        : plannedVideos.length === videoElements.length
          ? plannedVideos
          : [];

    const requestedStills = (outline?.mediaGenerations ?? [])
      .filter((request) => request.type === 'image' && !request.referenceOnly)
      .map((request) =>
        poetryPlan?.shots.find(
          (shot) =>
            shot.method === 'still' &&
            poetryShotElementId(poetryPlan, shot.id) === request.elementId,
        ),
      );
    const stillBindings =
      requestedStills.length === imageElements.length && requestedStills.every(Boolean)
        ? requestedStills
        : plannedStills.length === imageElements.length
          ? plannedStills
          : [];

    type ResolvedVisual = {
      el: PPTVideoElement | PPTImageElement;
      mediaKind: 'video' | 'image';
      videoRef: string;
      posterRef?: string;
      planShot?: PoetryPlan['shots'][number];
    };

    const resolvedVideos: ResolvedVisual[] = videoElements
      .map((el, videoIndex) => {
        const binding = resolveVideoMediaForElement(mediaTasks, el, stageId, elements);
        const videoRef = binding.sourceRef || el.src || '';
        const planShot =
          poetryPlan?.shots.find((shot) => {
            const logicalRef = poetryShotElementId(poetryPlan, shot.id);
            const task = mediaTasks[logicalRef];
            return (
              logicalRef === binding.mediaRef ||
              logicalRef === el.id ||
              (task?.stageId === stageId && task.objectUrl === videoRef) ||
              allocatedMediaReference(stageId, logicalRef)?.assetId === videoRef
            );
          }) ?? sceneBindings[videoIndex];
        return {
          el,
          mediaKind: 'video' as const,
          videoRef,
          posterRef: binding.posterRef,
          planShot,
        };
      })
      .filter((item) => {
        if (!item.videoRef || seenRefs.has(item.videoRef)) return false;
        seenRefs.add(item.videoRef);
        return true;
      });

    const resolvedStills: ResolvedVisual[] = includeSceneImages
      ? imageElements
          .map((el, imgIndex) => {
            const task = resolveMediaTaskForElement(mediaTasks, el, stageId);
            const rawSrc =
              typeof el.src === 'string' && el.src.trim()
                ? el.src.trim()
                : typeof (el as { mediaRef?: string }).mediaRef === 'string'
                  ? ((el as { mediaRef?: string }).mediaRef?.trim() ?? '')
                  : '';
            const imageRef = task?.objectUrl || rawSrc;
            const planShot =
              poetryPlan?.shots.find((shot) => {
                if (shot.method !== 'still') return false;
                const logicalRef = poetryShotElementId(poetryPlan, shot.id);
                const shotTask = mediaTasks[logicalRef];
                return (
                  logicalRef === el.id ||
                  logicalRef === rawSrc ||
                  (shotTask?.stageId === stageId && shotTask.objectUrl === imageRef) ||
                  allocatedMediaReference(stageId, logicalRef)?.assetId === imageRef
                );
              }) ?? stillBindings[imgIndex];
            return {
              el,
              mediaKind: 'image' as const,
              videoRef: imageRef,
              planShot,
            };
          })
          .filter((item) => {
            if (!item.videoRef || seenRefs.has(item.videoRef)) return false;
            if (poetryPlan && plannedStills.length > 0 && !item.planShot) return false;
            seenRefs.add(item.videoRef);
            return true;
          })
      : [];

    const resolvedVisuals: ResolvedVisual[] = [...resolvedStills, ...resolvedVideos];
    if (resolvedVisuals.length === 0) continue;

    const captions = resolvedVisuals.map((item) => findCaptionForVideo(item.el, textElements));
    // Planned shots use cue IDs; unbound/legacy shots recover saved original verses only.
    const unboundVisuals = resolvedVisuals.filter((item) => !item.planShot);
    const slideVerses =
      unboundVisuals.length > 0 ? extractVerseLinesFromSlide(textElements, originalVerses) : [];
    const verseBuckets = distributeItems(slideVerses, unboundVisuals.length);

    const speechActions = (scene.actions ?? []).filter(
      (action): action is Extract<NonNullable<Scene['actions']>[number], { type: 'speech' }> =>
        action.type === 'speech',
    );
    const speechBuckets = distributeItems(speechActions, resolvedVisuals.length);

    resolvedVisuals.forEach((item, idx) => {
      const verseText =
        item.planShot && poetryPlan
          ? versesForShot(poetryPlan, item.planShot.id, spokenVerseIds)
          : (verseBuckets[unboundVisuals.indexOf(item)] ?? []).join(' ');
      const bucketSpeech = speechBuckets[idx];
      const audioIds = bucketSpeech
        .map((action) => action.audioId)
        .filter((audioId): audioId is string => typeof audioId === 'string' && audioId.length > 0);
      const narrationText = bucketSpeech
        .map((action) => action.text?.trim())
        .filter(Boolean)
        .join(' ');

      const id = `${scene.id}:${item.el.id}`;
      if (item.planShot && poetryPlan) {
        shotOrder.set(id, poetryPlan.shots.indexOf(item.planShot));
      }
      const recitationCue =
        item.planShot && poetryPlan ? recitationForShot(poetryPlan, item.planShot.id) : '';
      const narrativeRole = item.planShot?.narrativeRole;
      const storyArcBeat =
        item.planShot && poetryPlan
          ? storyArcBeatForRole(poetryPlan, item.planShot.narrativeRole)
          : '';
      const defaultDurationMs = item.planShot?.durationMs
        ? Math.min(FILM_MAX_SHOT_MS, Math.max(FILM_MIN_SHOT_MS, item.planShot.durationMs))
        : FILM_DEFAULT_SHOT_MS;

      shots.push({
        id,
        index: shots.length + 1,
        sceneId: scene.id,
        sceneTitle: scene.title || `第 ${scene.order + 1} 幕`,
        mediaKind: item.mediaKind,
        videoRef: item.videoRef,
        ...(item.posterRef ? { posterRef: item.posterRef } : {}),
        verseText,
        caption: captions[idx] || '',
        narrationText,
        audioIds,
        defaultDurationMs,
        ...(recitationCue ? { recitationCue } : {}),
        ...(narrativeRole ? { narrativeRole } : {}),
        ...(storyArcBeat ? { storyArcBeat } : {}),
      });
    });
  }

  const titleMetadata = extractPoemTitleAndSubtitle(
    stage?.name ?? '',
    allTextLines,
    stage?.description,
  );
  const { title, subtitle } = originalPoem
    ? { title: `《${originalPoem.title}》`, subtitle: originalPoem.author }
    : titleMetadata;
  const recitationDirection = poetryPlan?.recitationDirection?.trim() || undefined;
  return {
    stageId,
    title,
    subtitle,
    ...(recitationDirection ? { recitationDirection } : {}),
    shots,
  };
}

/**
 * Automatically extract a Poetry Film manifest from a live generation run
 * (`/generation-preview`) so newly generated poems can be played and exported
 * immediately once their shot videos are ready.
 */
export function extractPoetryFilmFromRun(view: RunView): PoetryFilmManifest {
  const stageId = view.stageId ?? view.runId;
  const curated = findPoem(view.input.poemId);
  let customTitle = '';
  let customAuthor = '';
  if (!curated && view.input.customPoem) {
    try {
      const parsed = customPoemFromInput(view.input.customPoem);
      customTitle = `《${parsed.title}》`;
      customAuthor = parsed.author;
    } catch {
      customTitle = view.input.customPoem.title ? `《${view.input.customPoem.title}》` : '';
      customAuthor = view.input.customPoem.author ?? '';
    }
  }

  const title = curated
    ? `《${curated.title}》${curated.excerpt ? '（节选）' : ''}`
    : customTitle || view.outline?.courseTitle || '诗境微电影';
  const subtitle = curated?.author || customAuthor || '诗境声画成片';

  const plan = view.outline?.poetryPlan;
  const shots: PoetryFilmShot[] = [];
  const usedElementIds = new Set<string>();
  const spokenVerseIds = new Set<string>();

  if (plan) {
    const seenAssetIds = new Set<string>();
    for (const shot of plan.shots) {
      const isStill = shot.method === 'still';
      const elementId = poetryShotElementId(plan, shot.id);
      const media = view.media[elementId];
      const expectedType = isStill ? 'image' : 'video';
      if (!media || media.status !== 'done' || media.mediaType !== expectedType || !media.assetId) {
        continue;
      }
      if (seenAssetIds.has(media.assetId)) continue;
      seenAssetIds.add(media.assetId);
      usedElementIds.add(elementId);

      const verseText = versesForShot(plan, shot.id, spokenVerseIds);
      const recitationCue = recitationForShot(plan, shot.id);
      const storyArcBeat = storyArcBeatForRole(plan, shot.narrativeRole);

      shots.push({
        id: `run:${shot.id}`,
        index: shots.length + 1,
        sceneId: shot.id,
        sceneTitle: shot.narrativeRole,
        mediaKind: expectedType,
        videoRef: media.assetId,
        ...(media.posterAssetId ? { posterRef: media.posterAssetId } : {}),
        verseText,
        caption: shot.storyBeat,
        narrationText: '',
        audioIds: [],
        defaultDurationMs: Math.min(
          FILM_MAX_SHOT_MS,
          Math.max(FILM_MIN_SHOT_MS, shot.durationMs || FILM_DEFAULT_SHOT_MS),
        ),
        ...(recitationCue ? { recitationCue } : {}),
        narrativeRole: shot.narrativeRole,
        ...(storyArcBeat ? { storyArcBeat } : {}),
      });
    }
  }

  // Fallback for any completed video media not covered by poetryPlan (or non-plan runs)
  for (const [elementId, media] of Object.entries(view.media)) {
    if (usedElementIds.has(elementId)) continue;
    if (media.status !== 'done' || media.mediaType !== 'video' || !media.assetId) continue;
    shots.push({
      id: `run:${elementId}`,
      index: shots.length + 1,
      sceneId: elementId,
      sceneTitle: `第 ${shots.length + 1} 镜`,
      videoRef: media.assetId,
      ...(media.posterAssetId ? { posterRef: media.posterAssetId } : {}),
      verseText: '',
      caption: '',
      narrationText: '',
      audioIds: [],
      defaultDurationMs: FILM_DEFAULT_SHOT_MS,
    });
  }

  const recitationDirection = plan?.recitationDirection?.trim() || undefined;
  return {
    stageId,
    title,
    subtitle,
    ...(recitationDirection ? { recitationDirection } : {}),
    shots,
  };
}

/**
 * Compute exact start/end times for Title Card + Shots + End Card, accounting
 * for cross-dissolve overlaps between consecutive segments.
 */
export function computePoetryFilmTimeline(
  shotDurationsMs: readonly number[],
  options?: {
    titleCardMs?: number;
    endCardMs?: number;
    crossfadeMs?: number;
  },
): PoetryFilmTimeline {
  const titleCardMs = options?.titleCardMs ?? FILM_TITLE_CARD_MS;
  const endCardMs = options?.endCardMs ?? FILM_END_CARD_MS;
  const rawCrossfade = options?.crossfadeMs ?? FILM_CROSSFADE_MS;

  const rawDurations: Array<{
    kind: 'title' | 'shot' | 'end';
    shotIndex: number;
    durationMs: number;
  }> = [
    ...(titleCardMs > 0
      ? [{ kind: 'title' as const, shotIndex: -1, durationMs: titleCardMs }]
      : []),
    ...shotDurationsMs.map((dur, idx) => ({
      kind: 'shot' as const,
      shotIndex: idx,
      durationMs: Math.min(FILM_MAX_SHOT_MS, Math.max(FILM_MIN_SHOT_MS, Math.round(dur))),
    })),
    ...(endCardMs > 0 ? [{ kind: 'end' as const, shotIndex: -1, durationMs: endCardMs }] : []),
  ];

  const minDur = rawDurations.reduce((min, seg) => Math.min(min, seg.durationMs), Infinity);
  const crossfadeMs =
    rawDurations.length > 1 ? Math.max(0, Math.min(rawCrossfade, Math.floor(minDur * 0.35))) : 0;

  const segments: PoetryFilmSegmentTiming[] = [];
  let cursorMs = 0;

  rawDurations.forEach((seg, index) => {
    const startMs = index === 0 ? 0 : Math.max(0, cursorMs - crossfadeMs);
    const endMs = startMs + seg.durationMs;
    segments.push({
      kind: seg.kind,
      index,
      shotIndex: seg.shotIndex,
      startMs,
      endMs,
      durationMs: seg.durationMs,
    });
    cursorMs = endMs;
  });

  return {
    segments,
    totalDurationMs: cursorMs,
    crossfadeMs,
  };
}

function formatSrtTimestamp(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3600000);
  const minutes = Math.floor((clamped % 3600000) / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

/** Generate standard timed `.srt` antique poetry subtitles matching the rendered MP4. */
export function buildPoetryFilmSrt(
  manifest: PoetryFilmManifest,
  shotDurationsMs: readonly number[],
  options?: { titleCardMs?: number; endCardMs?: number; crossfadeMs?: number },
): string {
  const timeline = computePoetryFilmTimeline(shotDurationsMs, options);
  const cues: string[] = [];
  let seq = 1;

  for (const seg of timeline.segments) {
    if (seg.kind !== 'shot') continue;
    const shot = manifest.shots[seg.shotIndex];
    if (!shot) continue;
    const lines = [shot.verseText].filter((line) => line.trim().length > 0);
    if (lines.length === 0) continue;
    const start = seg.startMs + Math.min(250, Math.floor(seg.durationMs * 0.1));
    const end = Math.max(start + 400, seg.endMs - Math.min(250, Math.floor(seg.durationMs * 0.1)));
    cues.push(
      `${seq}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${lines.join('\n')}`,
    );
    seq += 1;
  }

  return `${cues.join('\n\n')}\n`;
}

export function sanitizeFilmFilename(title: string): string {
  const cleaned = title
    .replace(/[《》<>:"/\\|?*\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 48);
  return cleaned || '诗境成片';
}
