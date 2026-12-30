import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildPoetryFilmSrt,
  computePoetryFilmTimeline,
  extractPoetryFilmFromRun,
  extractPoetryFilmFromScenes,
  hasClassroomVideoClips,
  isPlaceholderAuthorSubtitle,
} from '@/lib/poetry/film';
import { renderPoetryFilmMp4, resolveFfmpegPath } from '@/lib/server/poetry-film-render';
import type { Scene } from '@/lib/types/stage';
import type { RunView } from '@/lib/generation-run-client/types';
import type { PoetryPlan } from '@/lib/poetry/plan';

function makeSlideScene(overrides: {
  id: string;
  order: number;
  title: string;
  elements: Record<string, unknown>[];
  actions?: Record<string, unknown>[];
}): Scene {
  return {
    id: overrides.id,
    stageId: 'stage-chunxiao',
    type: 'slide',
    title: overrides.title,
    order: overrides.order,
    content: {
      type: 'slide',
      canvas: {
        id: `canvas-${overrides.id}`,
        viewportSize: 1000,
        viewportRatio: 0.5625,
        theme: {
          themeColors: ['#315246'],
          fontColor: '#28352f',
          fontName: 'serif',
          backgroundColor: '#fffdf8',
        },
        elements: overrides.elements,
      },
    },
    actions: overrides.actions ?? [],
  } as unknown as Scene;
}

describe('poetry film extraction & timeline', () => {
  it('extracts ordered shots, pairs verses, captions beneath videos, and distributes speech audio', () => {
    const scene1 = makeSlideScene({
      id: 'scene-1',
      order: 0,
      title: '春眠不觉晓',
      elements: [
        { id: 't1', type: 'text', left: 60, top: 120, width: 320, height: 80, content: '<p>春眠不觉晓，</p><p>处处闻啼鸟。</p>' },
        { id: 'v1', type: 'video', left: 460, top: 140, width: 420, height: 240, src: 'ast_shot_1' },
        { id: 'c1', type: 'text', left: 470, top: 392, width: 400, height: 28, content: '<p>晨光微透 · 枝头鸟啼</p>' },
      ],
      actions: [
        { id: 'a1', type: 'speech', text: '春眠不觉晓，处处闻啼鸟。', audioId: 'aud_1' },
      ],
    });

    const scene2 = makeSlideScene({
      id: 'scene-2',
      order: 1,
      title: '夜雨落花：由眼前转入回想',
      elements: [
        { id: 't2', type: 'text', left: 60, top: 120, width: 320, height: 80, content: '<p>夜来风雨声，</p><p>花落知多少。</p>' },
        // Intentionally out of left-to-right order to verify reading-order sorting
        { id: 'v3', type: 'video', left: 520, top: 240, width: 380, height: 210, src: 'ast_shot_3' },
        { id: 'v2', type: 'video', left: 80, top: 240, width: 380, height: 210, src: 'ast_shot_2' },
        { id: 'c2', type: 'text', left: 90, top: 460, width: 360, height: 28, content: '<p>斜雨压枝 · 暖窗微亮</p>' },
        { id: 'c3', type: 'text', left: 530, top: 460, width: 360, height: 28, content: '<p>石阶落花 · 静寂无声</p>' },
      ],
      actions: [
        { id: 'a2', type: 'speech', text: '夜来风雨声。', audioId: 'aud_2' },
        { id: 'a3', type: 'speech', text: '花落知多少。', audioId: 'aud_3' },
      ],
    });

    expect(hasClassroomVideoClips([scene1, scene2])).toBe(true);

    const manifest = extractPoetryFilmFromScenes(
      { id: 'stage-chunxiao', name: '《春晓》孟浩然' },
      [scene2, scene1],
      {},
      { verses: [
        { id: '1', text: '春眠不觉晓，' }, { id: '2', text: '处处闻啼鸟。' },
        { id: '3', text: '夜来风雨声，' }, { id: '4', text: '花落知多少。' },
      ], shots: [], cues: [] } as unknown as PoetryPlan,
    );

    expect(manifest.title).toBe('《春晓》');
    expect(manifest.subtitle).toBe('孟浩然');
    expect(manifest.shots).toHaveLength(3);

    expect(manifest.shots[0].videoRef).toBe('ast_shot_1');
    expect(manifest.shots[0].verseText).toBe('春眠不觉晓， 处处闻啼鸟。');
    expect(manifest.shots[0].caption).toBe('晨光微透 · 枝头鸟啼');
    expect(manifest.shots[0].audioIds).toEqual(['aud_1']);

    expect(manifest.shots[1].videoRef).toBe('ast_shot_2');
    expect(manifest.shots[1].verseText).toBe('夜来风雨声，');
    expect(manifest.shots[1].caption).toBe('斜雨压枝 · 暖窗微亮');
    expect(manifest.shots[1].audioIds).toEqual(['aud_2']);

    expect(manifest.shots[2].videoRef).toBe('ast_shot_3');
    expect(manifest.shots[2].verseText).toBe('花落知多少。');
    expect(manifest.shots[2].caption).toBe('石阶落花 · 静寂无声');
    expect(manifest.shots[2].audioIds).toEqual(['aud_3']);
  });

  it('extracts shots from a live generation run using curated poem metadata and poetryPlan', () => {
    const view = {
      runId: 'run-1',
      stageId: 'stage-1',
      input: { poemId: 'jingye-si', requirement: '', materialIds: [], interactive: false, taskEngine: false, agents: { mode: 'auto' }, outlineReview: 'wait' },
      outline: {
        revision: 1,
        outlines: [],
        languageDirective: 'zh-CN',
        taskEngineMode: false,
        poetryPlan: {
          poemId: 'jingye-si',
          verses: [
            { id: 'line-1', text: '床前明月光，' },
            { id: 'line-2', text: '疑是地上霜。' },
          ],
          interpretation: '思乡',
          artDirection: '宋画淡彩',
          recitationDirection: '缓诵',
          storyArc: { opening: 'a', development: 'b', turn: 'c', resolution: 'd' },
          lessons: [],
          subjects: [],
          frames: [{ id: 'f1', subjectIds: [], imagePrompt: '月光' }],
          shots: [
            {
              id: 's1',
              startFrameId: 'f1',
              method: 'image-to-video',
              durationMs: 5000,
              narrativeRole: 'establish',
              storyBeat: '月色洒满床前',
              stateBefore: '静夜',
              stateAfter: '霜白',
              causalLink: '月移',
              motion: '光影微动',
              continuity: '连贯',
            },
          ],
          cues: [
            { verseId: 'line-1', shotId: 's1', inMs: 0, outMs: 2500, transition: 'cut', recitation: '轻读' },
            { verseId: 'line-2', shotId: 's1', inMs: 2500, outMs: 5000, transition: 'continue', recitation: '微顿' },
          ],
        },
      },
      media: {
        gen_vid_poetry_shot_s1: {
          mediaType: 'video',
          status: 'done',
          assetId: 'ast_vid_1',
          posterAssetId: 'ast_img_1',
          seq: 1,
        },
      },
    } as unknown as RunView;

    const manifest = extractPoetryFilmFromRun(view);
    expect(manifest.title).toBe('《静夜思》');
    expect(manifest.subtitle).toBe('李白');
    expect(manifest.shots).toHaveLength(1);
    expect(manifest.shots[0].videoRef).toBe('ast_vid_1');
    expect(manifest.shots[0].verseText).toBe('床前明月光， 疑是地上霜。');
    expect(manifest.shots[0].caption).toBe('月色洒满床前');
  });

  it('computes crossfade timeline and timed SRT subtitles accurately', () => {
    const timeline = computePoetryFilmTimeline([5000, 6000], {
      titleCardMs: 2400,
      endCardMs: 2400,
      crossfadeMs: 600,
    });
    expect(timeline.segments).toHaveLength(4);
    expect(timeline.segments[0].startMs).toBe(0);
    expect(timeline.segments[1].startMs).toBe(1800);
    expect(timeline.segments[2].startMs).toBe(6200);
    expect(timeline.segments[3].startMs).toBe(11600);
    expect(timeline.totalDurationMs).toBe(14000);

    const srt = buildPoetryFilmSrt(
      {
        stageId: 's',
        title: '《春晓》',
        subtitle: '孟浩然',
        shots: [
          {
            id: '1',
            index: 1,
            sceneId: 'sc1',
            sceneTitle: 'sc1',
            videoRef: 'v1',
            verseText: '夜来风雨声，',
            caption: '斜雨压枝',
            narrationText: '',
            audioIds: [],
            defaultDurationMs: 5000,
          },
          {
            id: '2',
            index: 2,
            sceneId: 'sc2',
            sceneTitle: 'sc2',
            videoRef: 'v2',
            verseText: '花落知多少。',
            caption: '石阶落花',
            narrationText: '',
            audioIds: [],
            defaultDurationMs: 6000,
          },
        ],
      },
      [5000, 6000],
    );
    expect(srt).toContain('夜来风雨声，');
    expect(srt).toContain('花落知多少。');
    expect(srt).not.toContain('斜雨压枝');
    expect(srt).not.toContain('石阶落花');
    expect(srt).toContain('-->');
  });
});

describe('server poetry film MP4 renderer', () => {
  it('renders a valid H.264+AAC MP4 with title card, crossfade, and antique subtitles', async () => {
    const ffmpeg = await resolveFfmpegPath();
    if (!ffmpeg) return;

    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    const clip1 = await readFile(
      path.join(repoRoot, 'public/poetry/characters/yunjian/video/idle.mp4'),
    );
    const clip2 = await readFile(
      path.join(repoRoot, 'public/poetry/characters/yunjian/video/lecturing.mp4'),
    );

    const result = await renderPoetryFilmMp4({
      title: '《春晓》',
      subtitle: '孟浩然',
      burnSubtitles: true,
      includeAudio: false,
      shots: [
        {
          verseText: '夜来风雨声，',
          caption: '斜雨压枝 · 暖窗微亮',
          clipBytes: clip1,
          clipExt: 'mp4',
          audioFiles: [],
        },
        {
          verseText: '花落知多少。',
          caption: '石阶落花 · 静寂无声',
          clipBytes: clip2,
          clipExt: 'mp4',
          audioFiles: [],
        },
      ],
    });

    expect(result.mp4Bytes.byteLength).toBeGreaterThan(80_000);
    // Valid ISO BMFF MP4 container signature (`....ftyp`)
    expect(result.mp4Bytes.subarray(4, 8).toString('ascii')).toBe('ftyp');
    expect(result.totalDurationMs).toBeGreaterThan(8000);
  }, 60_000);

  it('mixes recitation voice with sidechain-ducked BGM and centered lead-in', async () => {
    const ffmpeg = await resolveFfmpegPath();
    if (!ffmpeg) return;

    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    const clip1 = await readFile(
      path.join(repoRoot, 'public/poetry/characters/yunjian/video/idle.mp4'),
    );
    const bgmSample = await readFile(
      path.join(repoRoot, 'public/poetry/audio/shijing-bgm-instrumental.m4a'),
    );

    const result = await renderPoetryFilmMp4({
      title: '《相思》',
      subtitle: '唐 · 王维',
      burnSubtitles: true,
      includeAudio: true,
      includeBgm: true,
      titleAudio: { bytes: bgmSample, ext: 'm4a' },
      shots: [
        {
          verseText: '红豆生南国，春来发几枝。',
          caption: '南国红豆',
          clipBytes: clip1,
          clipExt: 'mp4',
          audioFiles: [{ bytes: bgmSample, ext: 'm4a' }],
        },
      ],
    });

    expect(result.mp4Bytes.byteLength).toBeGreaterThan(80_000);
    expect(result.mp4Bytes.subarray(4, 8).toString('ascii')).toBe('ftyp');
    expect(result.totalDurationMs).toBeGreaterThan(6000);
  }, 60_000);

  it('never mistakes slide section headings like "原诗" for the poet author', () => {
    const sceneWithHeading = makeSlideScene({
      id: 'scene-xiangsi-1',
      order: 0,
      title: '红豆生南国',
      elements: [
        { id: 'h1', type: 'text', left: 40, top: 40, width: 120, height: 32, content: '<p>原诗</p>' },
        { id: 't1', type: 'text', left: 60, top: 120, width: 320, height: 80, content: '<p>红豆生南国，秋来发故枝。</p>' },
        { id: 'v1', type: 'video', left: 460, top: 140, width: 420, height: 240, src: 'ast_xiangsi_1' },
      ],
    });

    const manifestNoAuthor = extractPoetryFilmFromScenes(
      { id: 'stage-xiangsi', name: '《相思》' },
      [sceneWithHeading],
      {},
    );
    expect(manifestNoAuthor.title).toBe('《相思》');
    expect(manifestNoAuthor.subtitle).toBe('诗境声画成片');
    expect(isPlaceholderAuthorSubtitle('原诗', '《相思》')).toBe(true);
    expect(isPlaceholderAuthorSubtitle('唐 · 王维', '《相思》')).toBe(false);

    const sceneWithAuthor = makeSlideScene({
      id: 'scene-xiangsi-2',
      order: 0,
      title: '红豆生南国',
      elements: [
        { id: 'h1', type: 'text', left: 40, top: 40, width: 120, height: 32, content: '<p>原诗</p>' },
        { id: 'a1', type: 'text', left: 40, top: 80, width: 180, height: 32, content: '<p>唐 · 王维</p>' },
        { id: 'v1', type: 'video', left: 460, top: 140, width: 420, height: 240, src: 'ast_xiangsi_2' },
      ],
    });
    const manifestWithAuthor = extractPoetryFilmFromScenes(
      { id: 'stage-xiangsi-2', name: '《相思》' },
      [sceneWithAuthor],
      {},
    );
    expect(manifestWithAuthor.subtitle).toBe('唐 · 王维');
  });
});
