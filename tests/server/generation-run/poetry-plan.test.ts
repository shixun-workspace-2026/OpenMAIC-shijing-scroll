import { describe, expect, it } from 'vitest';
import { findPoem } from '@/lib/poetry/catalog';
import { validatePoetryPlan } from '@/lib/poetry/plan';
import { poetryMediaOutlines, poetryMediaDependencies } from '@/lib/poetry/media-plan';
import { mediaItemsOf } from '@/lib/server/generation/run/plan';
import { normalizeSceneOutlines } from '@/lib/server/generation/outline-schema';

const poem = findPoem('fengqiao-yebo')!;

function plan() {
  return {
    interpretation: '旅人夜泊，闻钟起愁。',
    artDirection: '灰青色淡彩墨线。',
    recitationDirection: '尾句放缓。',
    storyArc: {
      opening: '夜泊江边',
      development: '愁绪蔓延',
      turn: '钟声入梦',
      resolution: '余韵归于客船',
    },
    lessons: [
      {
        id: 'night',
        title: '夜景',
        verseIds: ['line-1', 'line-2'],
        objective: '读懂夜景',
        talkingPoints: ['渔火'],
      },
      {
        id: 'bell',
        title: '钟声',
        verseIds: ['line-3', 'line-4'],
        objective: '理解钟声',
        talkingPoints: ['客船'],
      },
    ],
    subjects: [{ id: 'boat', kind: 'prop', description: '同一艘客船' }],
    frames: [{ id: 'river', subjectIds: ['boat'], imagePrompt: '低月照在客船上' }],
    shots: [
      {
        id: 'drift',
        startFrameId: 'river',
        method: 'pan-zoom',
        durationMs: 12000,
        narrativeRole: 'establish',
        storyBeat: '江面夜泊建立愁绪',
        stateBefore: '旅人刚停船',
        stateAfter: '旅人被夜色包围',
        causalLink: '夜色让远处钟声成为下一步的触发',
        previousShotId: undefined as string | undefined,
        motion: '慢慢拉远',
        continuity: '保持船头朝向',
      },
    ],
    cues: poem.verses.map((_, index) => ({
      verseId: `line-${index + 1}`,
      shotId: 'drift',
      inMs: index * 3000,
      outMs: (index + 1) * 3000,
      transition: index === 0 ? 'cut' : 'continue',
      recitation: '放轻语气',
    })),
  };
}

describe('poetry plan', () => {
  it('converts retired local camera shots into AI video requests', () => {
    const validated = validatePoetryPlan(plan(), poem);
    expect(validated.shots[0].method).toBe('image-to-video');
  });
  it('repairs a whole-film cue clock into the shot-local clock before validation', () => {
    const draft = plan();
    draft.shots[0]!.durationMs = 6000;
    draft.shots.push({
      ...draft.shots[0],
      id: 'second',
      durationMs: 3000,
      narrativeRole: 'develop',
      previousShotId: 'drift',
    });
    draft.shots.push({
      ...draft.shots[0],
      id: 'third',
      durationMs: 3000,
      narrativeRole: 'resolve',
      previousShotId: 'second',
    });
    draft.cues[2] = {
      ...draft.cues[2],
      inMs: 4500,
      outMs: 7500,
      shotId: 'second',
      transition: 'cut',
    };
    draft.cues[3] = {
      ...draft.cues[3],
      inMs: 7500,
      outMs: 10500,
      shotId: 'third',
      transition: 'cut',
    };
    expect(() => validatePoetryPlan(draft, poem)).not.toThrow();
  });

  it('rejects a multi-shot storyboard without a resolving final beat', () => {
    const draft = plan();
    draft.shots.push({
      ...draft.shots[0],
      id: 'second',
      narrativeRole: 'develop',
      previousShotId: 'drift',
    });
    expect(() => validatePoetryPlan(draft, poem)).toThrow(/final shot must resolve/);
  });

  it('compiles shared shots once, with references before dependent frames and video', () => {
    const draft = plan();
    draft.subjects.push({ id: 'traveler', kind: 'character', description: '灰青衣旅人' });
    draft.frames[0].subjectIds.push('traveler');
    const validated = validatePoetryPlan(draft, poem);
    const outlines = validated.lessons.map((lesson, index) => ({
      id: lesson.id,
      type: 'slide' as const,
      order: index + 1,
      title: lesson.title,
      description: '',
      keyPoints: [],
    }));
    const result = normalizeSceneOutlines(poetryMediaOutlines(outlines, validated));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const requests = mediaItemsOf(result.value).map((item) => item.request);
    expect(requests).toHaveLength(3);
    expect(requests.map((request) => request.type)).toEqual(['image', 'image', 'video']);
    const available = new Set<string>();
    for (const request of requests) {
      expect(poetryMediaDependencies(request).every((id) => available.has(id))).toBe(true);
      available.add(request.elementId);
    }
    expect(requests[0].referenceOnly).toBe(true);
    expect(requests[2]).toMatchObject({ videoMethod: 'image-to-video', duration: 12 });
    expect(result.value[1].mediaGenerations?.at(-1)?.elementId).toBe(requests[2].elementId);
  });
  it('uses the canonical text and lets four lines share one frame and shot', () => {
    const validated = validatePoetryPlan(plan(), poem);
    expect(validated.verses.map((verse) => verse.text)).toEqual(poem.verses);
    expect(validated.frames).toHaveLength(1);
    expect(validated.shots).toHaveLength(1);
    expect(validated.cues).toHaveLength(4);
  });

  it('rejects changed lesson order, missing frames and discontinuous playback', () => {
    const wrongOrder = plan();
    wrongOrder.lessons.reverse();
    expect(() => validatePoetryPlan(wrongOrder, poem)).toThrow(/canonical order/);

    const missingFrame = plan();
    missingFrame.shots[0].startFrameId = 'absent';
    expect(() => validatePoetryPlan(missingFrame, poem)).toThrow(/Unknown frame/);

    const gap = plan();
    gap.cues[1].inMs += 500;
    expect(() => validatePoetryPlan(gap, poem)).toThrow(/cut point/);
  });
});
