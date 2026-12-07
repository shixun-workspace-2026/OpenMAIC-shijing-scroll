import { describe, it, expect } from 'vitest';
import {
  mediaStoryboard,
  mediaSlotStatus,
  isMediaGenerated,
} from '@/lib/generation-run-client/media-storyboard';
import { viewFromSnapshot } from '@/lib/generation-run-client/reducer';
import { snapshot, outline } from './fixtures';
import type { PoetryPlan } from '@/lib/poetry/plan';
import type { RunView } from '@/lib/generation-run-client/types';

export function storyboardView(): RunView {
  const plan = {
    poemId: 'jingye-si',
    subjects: [{ id: 'poet', kind: 'character', description: '青衣诗人' }],
    frames: [
      { id: 'a', subjectIds: ['poet'], imagePrompt: '月色' },
      { id: 'b', subjectIds: [], imagePrompt: '山水' },
    ],
    shots: [
      {
        id: 'a',
        startFrameId: 'a',
        method: 'image-to-video',
        storyBeat: '抬头望月',
        durationMs: 5000,
      },
      {
        id: 'b',
        startFrameId: 'b',
        endFrameId: 'a',
        method: 'pan-zoom',
        storyBeat: '移向山间',
        durationMs: 4000,
      },
      { id: 'c', startFrameId: 'a', method: 'still', storyBeat: '月色停留', durationMs: 3000 },
    ],
    verses: [
      { id: 'v1', text: '床前明月光，' },
      { id: 'v2', text: '疑是地上霜。' },
      { id: 'v3', text: '举头望明月，' },
    ],
    cues: [
      { verseId: 'v1', shotId: 'a' },
      { verseId: 'v2', shotId: 'a' },
      { verseId: 'v3', shotId: 'b' },
    ],
  } as unknown as PoetryPlan;
  const o = outline(0);
  o.mediaGenerations = [
    {
      type: 'image',
      elementId: 'gen_img_poetry_subject_poet',
      prompt: '角色',
      referenceOnly: true,
    },
    {
      type: 'image',
      elementId: 'gen_img_poetry_frame_a',
      prompt: '月色',
      referenceElementIds: ['gen_img_poetry_subject_poet'],
      referenceOnly: true,
    },
    {
      type: 'video',
      elementId: 'gen_vid_poetry_shot_a',
      prompt: '动作',
      startFrameElementId: 'gen_img_poetry_frame_a',
    },
    { type: 'image', elementId: 'gen_img_poetry_frame_b', prompt: '山水' },
    {
      type: 'video',
      elementId: 'gen_vid_poetry_shot_b',
      prompt: '推拉',
      startFrameElementId: 'gen_img_poetry_frame_b',
      endFrameElementId: 'gen_img_poetry_frame_a',
    },
  ];
  return viewFromSnapshot(
    snapshot({
      state: 'generating',
      outline: {
        outlines: [o],
        languageDirective: '',
        taskEngineMode: false,
        revision: 1,
        poetryPlan: plan,
      },
      media: {
        gen_vid_poetry_shot_b: { mediaType: 'video', status: 'pending' },
        gen_vid_poetry_shot_a: { mediaType: 'video', status: 'pending' },
        gen_img_poetry_frame_b: { mediaType: 'image', status: 'done', assetId: 'ast_b' },
        gen_img_poetry_frame_a: {
          mediaType: 'image',
          status: 'generating',
          generated: true,
          assetId: 'ast_a',
        },
        gen_img_poetry_subject_poet: { mediaType: 'image', status: 'done', assetId: 'ast_poet' },
      },
    }),
  );
}
describe('media storyboard', () => {
  it('groups by planned shot order regardless of JSON key order, retaining shared frames and all verses', () => {
    const view = storyboardView(),
      board = mediaStoryboard(view);
    expect(board.shots.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(board.shots[0].verses).toEqual(['床前明月光，', '疑是地上霜。']);
    expect(board.shots[0].images[0].id).toBe('gen_img_poetry_frame_a');
    expect(board.shots[1].images.map((s) => s.id)).toEqual([
      'gen_img_poetry_frame_b',
      'gen_img_poetry_frame_a',
    ]);
    expect(board.shots[2].video).toBeUndefined();
    expect(board.references.map((s) => s.id)).toEqual(['gen_img_poetry_subject_poet']);
    expect(board.totals).toEqual({ images: 2, imagesReady: 2, videos: 2, videosReady: 0 });
    const reordered = { ...view, media: Object.fromEntries(Object.entries(view.media).reverse()) };
    expect(mediaStoryboard(reordered).shots.map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });
  it('shows missing work before its first event, and distinguishes dependency failures from active generation', () => {
    const view = storyboardView();
    view.media = {};
    const board = mediaStoryboard(view);
    expect(board.shots).toHaveLength(3);
    const video = board.shots[0].video!;
    expect(mediaSlotStatus(video, view.media)).toBe('等待分镜图');
    view.media.gen_img_poetry_frame_a = { mediaType: 'image', status: 'failed', seq: 1 };
    expect(mediaSlotStatus(video, view.media)).toBe('前置素材失败');
    view.media.gen_img_poetry_frame_a = {
      mediaType: 'image',
      status: 'generating',
      generated: true,
      assetId: 'ast_a',
      seq: 2,
    };
    expect(mediaSlotStatus(video, view.media)).toBe('等待生成');
    expect(isMediaGenerated(view.media.gen_img_poetry_frame_a)).toBe(true);
  });
  it('preserves unplanned assets and orders older courses by outline requests with a stable fallback', () => {
    const view = storyboardView();
    view.media.extra = { mediaType: 'image', status: 'done', assetId: 'ast_extra', seq: 1 };
    expect(mediaStoryboard(view).other.map((s) => s.id)).toEqual(['extra']);
    delete view.outline!.poetryPlan;
    const board = mediaStoryboard(view);
    expect(board.shots).toEqual([]);
    expect(board.other.map((s) => s.id)).toEqual([
      'gen_img_poetry_subject_poet',
      'gen_img_poetry_frame_a',
      'gen_vid_poetry_shot_a',
      'gen_img_poetry_frame_b',
      'gen_vid_poetry_shot_b',
      'extra',
    ]);
  });
});
