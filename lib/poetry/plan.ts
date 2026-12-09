import { z } from 'zod';
import { poemVerses, type Poem } from './catalog';

const id = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
const text = z.string().trim().min(1).max(4000);
const ms = z.number().int().nonnegative();

export const poetryPlanSchema = z.object({
  interpretation: text,
  artDirection: text,
  recitationDirection: text,
  storyArc: z.object({
    opening: text,
    development: text,
    turn: text,
    resolution: text,
  }),
  lessons: z
    .array(
      z.object({
        id,
        title: text.max(120),
        verseIds: z.array(id).min(1),
        objective: text,
        talkingPoints: z.array(text).min(1).max(1000),
      }),
    )
    .min(1)
    .max(100),
  subjects: z
    .array(
      z.object({
        id,
        kind: z.enum(['character', 'location', 'prop']),
        description: text,
      }),
    )
    .max(100),
  frames: z
    .array(
      z.object({
        id,
        subjectIds: z.array(id),
        imagePrompt: text,
        referenceFrameId: id.optional(),
      }),
    )
    .min(1)
    .max(64),
  shots: z
    .array(
      z.object({
        id,
        startFrameId: id,
        endFrameId: id.optional(),
        method: z.enum(['still', 'pan-zoom', 'image-to-video']),
        cameraMotion: z.enum(['push-in', 'pull-out', 'pan-left', 'pan-right']).optional(),
        durationMs: ms.min(1000).max(15000),
        narrativeRole: z.enum(['establish', 'trigger', 'develop', 'turn', 'resolve']),
        storyBeat: text,
        stateBefore: text,
        stateAfter: text,
        causalLink: text,
        previousShotId: id.optional(),
        motion: text,
        continuity: text,
      }),
    )
    .min(1)
    .max(100),
  cues: z
    .array(
      z.object({
        verseId: id,
        shotId: id,
        inMs: ms,
        outMs: ms,
        transition: z.enum(['continue', 'cut', 'dissolve']),
        recitation: text,
      }),
    )
    .min(1)
    .max(1000),
});

export type PoetryPlan = z.infer<typeof poetryPlanSchema> & {
  poemId: string;
  verses: ReturnType<typeof poemVerses>;
};

function indexById<T extends { id: string }>(items: readonly T[], label: string): Map<string, T> {
  const index = new Map(items.map((item) => [item.id, item]));
  if (index.size !== items.length) throw new Error(`Duplicate ${label} ID`);
  return index;
}

export function validatePoetryPlan(value: unknown, poem: Poem): PoetryPlan {
  const normalized = normalizePoetryCueTimes(value);
  const parsed = poetryPlanSchema.safeParse(normalized);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Invalid poetry plan at ${issue?.path.join('.') || 'root'}: ${issue?.message}`);
  }
  const plan = parsed.data;
  // Accept older planner output while retiring local camera-only video generation.
  for (const shot of plan.shots) {
    if (shot.method === 'pan-zoom') shot.method = 'image-to-video';
  }
  const verses = poemVerses(poem);
  const canonicalOrder = verses.map((verse) => verse.id).join(' ');
  indexById(plan.lessons, 'lesson');
  const subjects = indexById(plan.subjects, 'subject');
  const frames = indexById(plan.frames, 'frame');
  const shots = indexById(plan.shots, 'shot');
  if (plan.shots[0]?.narrativeRole !== 'establish') {
    throw new Error('The first shot must establish the scene and emotional question');
  }
  if (plan.shots.length > 1 && plan.shots.at(-1)?.narrativeRole !== 'resolve') {
    throw new Error('The final shot must resolve or leave a clear emotional afterimage');
  }
  if (plan.lessons.flatMap((lesson) => lesson.verseIds).join(' ') !== canonicalOrder) {
    throw new Error('Lesson pages must cover each poem line in canonical order');
  }
  if (plan.cues.map((cue) => cue.verseId).join(' ') !== canonicalOrder) {
    throw new Error('Storyboard cues must cover each poem line in canonical order');
  }

  const earlierFrames = new Set<string>();
  for (const frame of plan.frames) {
    if (frame.subjectIds.some((subjectId) => !subjects.has(subjectId))) {
      throw new Error(`Unknown subject in frame ${frame.id}`);
    }
    if (frame.referenceFrameId && !earlierFrames.has(frame.referenceFrameId)) {
      throw new Error(`Frame ${frame.id} must reference an earlier frame`);
    }
    earlierFrames.add(frame.id);
  }
  for (const shot of plan.shots) {
    if (!frames.has(shot.startFrameId) || (shot.endFrameId && !frames.has(shot.endFrameId))) {
      throw new Error(`Unknown frame in shot ${shot.id}`);
    }
    if (shot.endFrameId && shot.method !== 'image-to-video') {
      throw new Error(`Shot ${shot.id} can specify a tail frame only for image-to-video`);
    }
    if (shot.previousShotId && !shots.has(shot.previousShotId)) {
      throw new Error(`Unknown previous shot in ${shot.id}`);
    }
  }
  const lastOutByShot = new Map<string, number>();
  for (const [index, cue] of plan.cues.entries()) {
    const shot = shots.get(cue.shotId);
    if (!shot || cue.inMs >= cue.outMs || cue.outMs > shot.durationMs) {
      throw new Error(`Invalid shot or time range for ${cue.verseId}`);
    }
    const previous = plan.cues[index - 1];
    if (!previous && cue.transition !== 'cut') {
      throw new Error('The first cue must start with a cut');
    }
    if (cue.inMs < (lastOutByShot.get(cue.shotId) ?? 0)) {
      throw new Error(`Shot ${cue.shotId} must play forward across its cues`);
    }
    if (
      cue.transition === 'continue' &&
      (!previous || previous.shotId !== cue.shotId || previous.outMs !== cue.inMs)
    ) {
      throw new Error(`A continuous cue must resume the preceding shot at its cut point`);
    }
    lastOutByShot.set(cue.shotId, cue.outMs);
  }
  return { ...plan, poemId: poem.id, verses };
}

/**
 * Models sometimes emit cue times on the whole-film clock while the contract
 * uses a clock local to each shot. Repair that unambiguous offset before the
 * strict validator runs; genuinely inconsistent ranges still fail closed.
 */
export function normalizePoetryCueTimes(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const root = value as Record<string, unknown>;
  if (!Array.isArray(root.shots) || !Array.isArray(root.cues)) return value;
  const durations = new Map(
    root.shots.flatMap((shot) => {
      if (!shot || typeof shot !== 'object' || Array.isArray(shot)) return [];
      const record = shot as Record<string, unknown>;
      return typeof record.id === 'string' && typeof record.durationMs === 'number'
        ? [[record.id, record.durationMs] as const]
        : [];
    }),
  );
  const grouped = new Map<string, Array<Record<string, unknown>>>();
  for (const cue of root.cues) {
    if (!cue || typeof cue !== 'object' || Array.isArray(cue)) continue;
    const record = cue as Record<string, unknown>;
    if (typeof record.shotId !== 'string') continue;
    const list = grouped.get(record.shotId) ?? [];
    list.push(record);
    grouped.set(record.shotId, list);
  }
  const cues = root.cues.map((cue) => cue);
  for (const [shotId, list] of grouped) {
    const duration = durations.get(shotId);
    if (duration === undefined || list.length === 0) continue;
    const minIn = Math.min(...list.map((cue) => Number(cue.inMs)));
    const maxOut = Math.max(...list.map((cue) => Number(cue.outMs)));
    if (!Number.isFinite(minIn) || !Number.isFinite(maxOut) || minIn <= 0 || maxOut <= duration) {
      continue;
    }
    const shifted = list.map((cue) => ({
      inMs: Number(cue.inMs) - minIn,
      outMs: Number(cue.outMs) - minIn,
    }));
    if (shifted.every((range) => range.inMs >= 0 && range.outMs <= duration)) {
      for (const cue of list) {
        const index = root.cues.indexOf(cue);
        if (index < 0) continue;
        const range = shifted[list.indexOf(cue)]!;
        cues[index] = { ...(cues[index] as Record<string, unknown>), ...range };
      }
    }
  }
  return { ...root, cues };
}
