import type { PPTElement, PPTTextElement, PPTVideoElement } from '@openmaic/dsl';
import type { Scene, Stage } from '@/lib/types/stage';
import type { RunView } from '@/lib/generation-run-client/types';
import {
  resolveVideoMediaForElement,
  type MediaTaskLookupEntry,
} from '@/lib/media/media-task-resolution';
import { customPoemFromInput, findPoem, poemCourseTitle, poems } from './catalog';
import { poetryShotElementId } from './media-plan';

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
  readonly videoRef: string;
  readonly posterRef?: string;
  readonly verseText: string;
  readonly caption: string;
  readonly narrationText: string;
  readonly audioIds: readonly string[];
  readonly defaultDurationMs: number;
}

export interface PoetryFilmManifest {
  readonly stageId: string;
  readonly title: string;
  readonly subtitle: string;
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

function cleanLine(text: string): string {
  return text.replace(/^[•·\-—\d.\s]+/, '').trim();
}

function splitMeaningfulLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function looksLikePoemLine(line: string): boolean {
  const cleaned = line.trim();
  if (cleaned.length < 4 || cleaned.length > 26) return false;
  if (/^[•·\-—]/.test(cleaned)) return false;
  if (/[：:→]|——/.test(cleaned)) return false;
  if (/^\d{1,2}$/.test(cleaned)) return false;
  // Classical verse lines usually contain Chinese characters and end with CJK punctuation
  // or consist mostly of Chinese characters.
  const cjkCount = (cleaned.match(/[\u4e00-\u9fff]/g) ?? []).length;
  if (cjkCount < 4) return false;
  if (/[，。！？；]$/.test(cleaned)) return true;
  return cjkCount / cleaned.length >= 0.72 && cleaned.length <= 16;
}

function extractPoemTitleAndSubtitle(
  stageName: string,
  allTextLines: readonly string[],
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
  if (bracketMatch) {
    const cleanTitle = `《${bracketMatch[1]}》`;
    const remainder = trimmed
      .replace(bracketMatch[0], '')
      .replace(/^[\s·—\-:：]+|[\s·—\-:：]+$/g, '');
    return {
      title: cleanTitle,
      subtitle: remainder && remainder.length <= 24 ? remainder : '诗境声画成片',
    };
  }

  return {
    title: trimmed || '诗境微电影',
    subtitle: '诗境声画成片',
  };
}

function sortVideoElementsInReadingOrder(videos: readonly PPTVideoElement[]): PPTVideoElement[] {
  return [...videos].sort((a, b) => {
    const rowDiff = (a.top ?? 0) - (b.top ?? 0);
    if (Math.abs(rowDiff) > 48) return rowDiff;
    return (a.left ?? 0) - (b.left ?? 0);
  });
}

function findCaptionForVideo(
  video: PPTVideoElement,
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

    const distance = Math.abs(verticalGap) + Math.abs((tLeft + tRight) / 2 - (vLeft + vRight) / 2) * 0.2;
    if (!best || distance < best.distance) {
      best = { text: singleLine, distance };
    }
  }
  return best?.text ?? '';
}

function extractVerseLinesFromSlide(
  textElements: readonly { el: PPTTextElement; text: string }[],
  sceneTitle: string,
  usedCaptions: ReadonlySet<string>,
): string[] {
  const candidates: string[] = [];
  for (const item of textElements) {
    const single = item.text.replace(/\s+/g, ' ').trim();
    if (usedCaptions.has(single)) continue;
    if (single === sceneTitle.trim()) continue;
    const lines = splitMeaningfulLines(item.text);
    const verseMatches = lines.filter(looksLikePoemLine);
    if (verseMatches.length > 0) {
      candidates.push(...verseMatches);
    }
  }
  return candidates;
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
  stage: Pick<Stage, 'id' | 'name'> | null | undefined,
  scenes: readonly Scene[],
  mediaTasks: Readonly<Record<string, MediaTaskLookupEntry>> = {},
): PoetryFilmManifest {
  const stageId = stage?.id ?? 'poetry-film';
  const orderedScenes = [...scenes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const seenRefs = new Set<string>();
  const shots: PoetryFilmShot[] = [];
  const allTextLines: string[] = [];

  for (const scene of orderedScenes) {
    if (scene?.content?.type !== 'slide') continue;
    const elements: readonly PPTElement[] = scene.content.canvas?.elements ?? [];
    const videoElements = sortVideoElementsInReadingOrder(
      elements.filter((el): el is PPTVideoElement => el.type === 'video'),
    );
    const textElements = elements
      .filter((el): el is PPTTextElement => el.type === 'text' && typeof el.content === 'string')
      .map((el) => ({ el, text: stripHtml(el.content) }))
      .filter((item) => item.text.length > 0);

    for (const item of textElements) {
      allTextLines.push(...splitMeaningfulLines(item.text));
    }

    if (videoElements.length === 0) continue;

    const resolvedVideos = videoElements
      .map((el) => {
        const binding = resolveVideoMediaForElement(mediaTasks, el, stageId, elements);
        const videoRef = binding.sourceRef || el.src || '';
        return { el, videoRef, posterRef: binding.posterRef };
      })
      .filter((item) => {
        if (!item.videoRef || seenRefs.has(item.videoRef)) return false;
        seenRefs.add(item.videoRef);
        return true;
      });

    if (resolvedVideos.length === 0) continue;

    const captions = resolvedVideos.map((item) => findCaptionForVideo(item.el, textElements));
    const captionSet = new Set(captions.filter(Boolean));
    const slideVerses = extractVerseLinesFromSlide(textElements, scene.title ?? '', captionSet);
    const verseBuckets = distributeItems(slideVerses, resolvedVideos.length);

    const speechActions = (scene.actions ?? []).filter(
      (action): action is Extract<NonNullable<Scene['actions']>[number], { type: 'speech' }> =>
        action.type === 'speech',
    );
    const speechBuckets = distributeItems(speechActions, resolvedVideos.length);

    resolvedVideos.forEach((item, idx) => {
      const bucketVerses = verseBuckets[idx];
      const verseText =
        bucketVerses.length > 0
          ? bucketVerses.join(' ')
          : slideVerses.length > 0
            ? slideVerses.join(' ')
            : cleanLine(scene.title || `第 ${shots.length + 1} 镜`);
      const bucketSpeech = speechBuckets[idx];
      const audioIds = bucketSpeech
        .map((action) => action.audioId)
        .filter((audioId): audioId is string => typeof audioId === 'string' && audioId.length > 0);
      const narrationText = bucketSpeech
        .map((action) => action.text?.trim())
        .filter(Boolean)
        .join(' ');

      shots.push({
        id: `${scene.id}:${item.el.id}`,
        index: shots.length + 1,
        sceneId: scene.id,
        sceneTitle: scene.title || `第 ${scene.order + 1} 幕`,
        videoRef: item.videoRef,
        ...(item.posterRef ? { posterRef: item.posterRef } : {}),
        verseText,
        caption: captions[idx] || '',
        narrationText,
        audioIds,
        defaultDurationMs: FILM_DEFAULT_SHOT_MS,
      });
    });
  }

  const { title, subtitle } = extractPoemTitleAndSubtitle(stage?.name ?? '', allTextLines);
  return {
    stageId,
    title,
    subtitle,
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

  if (plan) {
    const seenVideoAssetIds = new Set<string>();
    for (const shot of plan.shots) {
      if (shot.method === 'still') continue;
      const elementId = poetryShotElementId(plan, shot.id);
      const media = view.media[elementId];
      if (!media || media.status !== 'done' || media.mediaType !== 'video' || !media.assetId) {
        continue;
      }
      if (seenVideoAssetIds.has(media.assetId)) continue;
      seenVideoAssetIds.add(media.assetId);
      usedElementIds.add(elementId);

      const shotCues = plan.cues.filter((cue) => cue.shotId === shot.id);
      const verseText =
        shotCues
          .map((cue) => plan.verses.find((v) => v.id === cue.verseId)?.text)
          .filter(Boolean)
          .join(' ') || shot.storyBeat;
      const recitation = shotCues
        .map((cue) => cue.recitation)
        .filter(Boolean)
        .join(' ');

      shots.push({
        id: `run:${shot.id}`,
        index: shots.length + 1,
        sceneId: shot.id,
        sceneTitle: shot.narrativeRole,
        videoRef: media.assetId,
        ...(media.posterAssetId ? { posterRef: media.posterAssetId } : {}),
        verseText,
        caption: shot.storyBeat,
        narrationText: recitation,
        audioIds: [],
        defaultDurationMs: Math.min(
          FILM_MAX_SHOT_MS,
          Math.max(FILM_MIN_SHOT_MS, shot.durationMs || FILM_DEFAULT_SHOT_MS),
        ),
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
      verseText: `${title} · 第 ${shots.length + 1} 镜`,
      caption: '',
      narrationText: '',
      audioIds: [],
      defaultDurationMs: FILM_DEFAULT_SHOT_MS,
    });
  }

  return {
    stageId,
    title,
    subtitle,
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

  const rawDurations: Array<{ kind: 'title' | 'shot' | 'end'; shotIndex: number; durationMs: number }> = [
    ...(titleCardMs > 0 ? [{ kind: 'title' as const, shotIndex: -1, durationMs: titleCardMs }] : []),
    ...shotDurationsMs.map((dur, idx) => ({
      kind: 'shot' as const,
      shotIndex: idx,
      durationMs: Math.min(FILM_MAX_SHOT_MS, Math.max(FILM_MIN_SHOT_MS, Math.round(dur))),
    })),
    ...(endCardMs > 0 ? [{ kind: 'end' as const, shotIndex: -1, durationMs: endCardMs }] : []),
  ];

  const minDur = rawDurations.reduce((min, seg) => Math.min(min, seg.durationMs), Infinity);
  const crossfadeMs =
    rawDurations.length > 1
      ? Math.max(0, Math.min(rawCrossfade, Math.floor(minDur * 0.35)))
      : 0;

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
    const lines = [shot.verseText, shot.caption].filter((line) => line.trim().length > 0);
    if (lines.length === 0) continue;
    const start = seg.startMs + Math.min(250, Math.floor(seg.durationMs * 0.1));
    const end = Math.max(start + 400, seg.endMs - Math.min(250, Math.floor(seg.durationMs * 0.1)));
    cues.push(`${seq}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${lines.join('\n')}`);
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
