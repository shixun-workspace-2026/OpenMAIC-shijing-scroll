import { describe, expect, it } from 'vitest';
import { extractPoetryFilmFromRun, extractPoetryFilmFromScenes } from '@/lib/poetry/film';
import type { PoetryPlan } from '@/lib/poetry/plan';
import type { RunView } from '@/lib/generation-run-client/types';
import type { Scene } from '@/lib/types/stage';

const plan = {
  poemId: 'custom-poem',
  verses: [
    { id: 'line-1', text: '朝辞白帝彩云间，' },
    { id: 'line-2', text: '千里江陵一日还。' },
    { id: 'line-3', text: '两岸猨声啼不尽，' },
    { id: 'line-4', text: '轻舟已过万重山。' },
  ],
  shots: ['a', 'b', 'c', 'd'].map((id) => ({
    id,
    method: 'image-to-video',
    storyBeat: '先生讲解画面',
    durationMs: 5000,
  })),
  cues: ['a', 'b', 'c', 'd'].map((shotId, i) => ({
    shotId,
    verseId: `line-${i + 1}`,
    inMs: 0,
    outMs: 5000,
    recitation: '重读诗句，声音渐轻',
  })),
} as unknown as PoetryPlan;

const stage = { id: 's', name: '《早发白帝城》李白' };
function scene(refs: string[], html: string): Scene {
  return {
    id: 'scene',
    stageId: 's',
    order: 0,
    title: '想一想，少了什么？',
    content: {
      type: 'slide',
      canvas: {
        elements: [
          { id: 'text', type: 'text', content: html },
          ...refs.map((mediaRef, i) => ({ id: `v${i}`, type: 'video', mediaRef, left: i * 400 })),
        ],
      },
    },
    actions: [{ id: 'speech', type: 'speech', text: '辞字带着回望的姿态', audioId: 'lecture' }],
  } as unknown as Scene;
}

describe('authoritative recitation text', () => {
  it('binds a video to its own original verse even when slide text contains other verses and questions', () => {
    const manifest = extractPoetryFilmFromScenes(
      stage,
      [
        scene(
          ['gen_vid_poetry_shot_b', 'gen_vid_poetry_shot_a'],
          '<p>朝辞白帝彩云间，千里江陵一日还。</p><p>“辞”字因此带着回望的姿态</p><p>想一想，少了什么？</p>',
        ),
      ],
      {},
      plan,
    );
    expect(manifest.shots.map((s) => s.verseText)).toEqual([
      '千里江陵一日还。',
      '朝辞白帝彩云间，',
    ]);
    expect(manifest.shots[0].audioIds).toEqual(['lecture']);
    expect(manifest.shots[0].narrationText).toBe('辞字带着回望的姿态');
  });

  it('recovers legacy asset-only videos from saved original text without reading teaching prose', () => {
    const manifest = extractPoetryFilmFromScenes(
      stage,
      [
        scene(
          ['ast_old'],
          '<p>朝辞白帝<span>彩云间，</span>千里<span>江陵</span>一日<span>还。</span></p><p>“辞”字因此带着回望的姿态</p><p>想一想，少了什么？</p>',
        ),
      ],
      {},
      plan,
    );
    expect(manifest.shots[0].verseText).toBe('朝辞白帝彩云间， 千里江陵一日还。');
  });

  it('preserves the saved edition and deduplicates repeated original lines on a slide', () => {
    const manifest = extractPoetryFilmFromScenes(
      stage,
      [scene(['ast_c', 'ast_d'], '<p>两岸猨声啼不尽，轻舟已过万重山。</p><p>两岸猨声啼不尽，</p>')],
      {},
      plan,
    );
    expect(manifest.shots.map((s) => s.verseText)).toEqual([
      '两岸猨声啼不尽，',
      '轻舟已过万重山。',
    ]);
  });

  it('leaves unknown course text silent rather than reading a question or scene title', () => {
    const manifest = extractPoetryFilmFromScenes(stage, [
      scene(['ast_old'], '<p>想一想，少了什么？</p>'),
    ]);
    expect(manifest.shots[0].verseText).toBe('');
  });

  it('does not turn a story beat or recitation direction into poetry in generation preview', () => {
    const view = {
      runId: 'r',
      input: { poemId: 'custom-poem' },
      outline: { poetryPlan: { ...plan, cues: [] } },
      media: {
        gen_vid_poetry_shot_a: { status: 'done', mediaType: 'video', assetId: 'ast_a' },
        legacy_video: { status: 'done', mediaType: 'video', assetId: 'ast_other' },
      },
    } as unknown as RunView;
    expect(extractPoetryFilmFromRun(view).shots.map((s) => s.verseText)).toEqual(['', '']);
    expect(
      extractPoetryFilmFromRun({
        ...view,
        outline: { ...view.outline!, poetryPlan: plan },
      }).shots[0].narrationText,
    ).toBe('');
  });
});
