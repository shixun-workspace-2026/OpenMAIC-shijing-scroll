import { describe, expect, it } from 'vitest';
import { reconstructCompactedRunMedia } from '@/lib/server/generation/run/hydrate-compacted-media';

describe('reconstructCompactedRunMedia', () => {
  it('hydrates video shots and start-frame posters from persisted document_scenes', () => {
    const run = {
      state: 'completed' as const,
      stageId: 'stage-shanxing',
      outline: {
        courseTitle: '《山行》',
        outlines: [
          {
            id: 'lesson-1',
            type: 'slide' as const,
            title: '石径白云',
            description: '',
            keyPoints: [],
            order: 1,
            mediaGenerations: [
              {
                elementId: 'gen_img_poetry_subject_traveler',
                type: 'image' as const,
                prompt: 'traveler',
                referenceOnly: true,
              },
              {
                elementId: 'gen_img_poetry_frame_frame-1',
                type: 'image' as const,
                prompt: 'frame 1',
                referenceOnly: true,
              },
              {
                elementId: 'gen_vid_poetry_shot_shot-1',
                type: 'video' as const,
                prompt: 'shot 1',
              },
            ],
          },
          {
            id: 'lesson-2',
            type: 'slide' as const,
            title: '枫林霜叶',
            description: '',
            keyPoints: [],
            order: 2,
            mediaGenerations: [
              {
                elementId: 'gen_img_poetry_frame_frame-2',
                type: 'image' as const,
                prompt: 'frame 2',
                referenceOnly: true,
              },
              {
                elementId: 'gen_vid_poetry_shot_shot-2',
                type: 'video' as const,
                prompt: 'shot 2',
              },
            ],
          },
        ],
        poetryPlan: {
          poemId: 'shanxing',
          verses: [],
          interpretation: '秋山赏枫',
          artDirection: '宋画青绿',
          recitationDirection: '舒朗',
          storyArc: { opening: 'a', development: 'b', turn: 'c', resolution: 'd' },
          lessons: [],
          subjects: [],
          frames: [
            { id: 'frame-1', subjectIds: [], imagePrompt: 'f1' },
            { id: 'frame-2', subjectIds: [], imagePrompt: 'f2' },
          ],
          shots: [
            {
              id: 'shot-1',
              startFrameId: 'frame-1',
              method: 'image-to-video' as const,
              durationMs: 5000,
              narrativeRole: 'establish' as const,
              storyBeat: 'b1',
              stateBefore: 's1',
              stateAfter: 's2',
              causalLink: 'c1',
              motion: 'm1',
              continuity: 'k1',
            },
            {
              id: 'shot-2',
              startFrameId: 'frame-2',
              method: 'image-to-video' as const,
              durationMs: 5000,
              narrativeRole: 'resolve' as const,
              storyBeat: 'b2',
              stateBefore: 's2',
              stateAfter: 's3',
              causalLink: 'c2',
              motion: 'm2',
              continuity: 'k2',
            },
          ],
          cues: [],
        },
      },
    };

    const scenes = [
      {
        scene_order: 1,
        data: {
          content: {
            canvas: {
              elements: [
                {
                  id: 'video_1',
                  type: 'video',
                  top: 100,
                  left: 200,
                  mediaRef: 'ast_vid_1',
                  poster: 'ast_img_1',
                },
              ],
            },
          },
        },
      },
      {
        scene_order: 2,
        data: {
          content: {
            canvas: {
              elements: [
                {
                  id: 'video_2',
                  type: 'video',
                  top: 100,
                  left: 200,
                  mediaRef: 'ast_vid_2',
                  poster: 'ast_img_2',
                },
              ],
            },
          },
        },
      },
    ];

    const media = reconstructCompactedRunMedia(run, scenes);
    expect(media).toEqual({
      'gen_vid_poetry_shot_shot-1': {
        mediaType: 'video',
        status: 'done',
        assetId: 'ast_vid_1',
        posterAssetId: 'ast_img_1',
      },
      'gen_img_poetry_frame_frame-1': {
        mediaType: 'image',
        status: 'done',
        assetId: 'ast_img_1',
      },
      'gen_vid_poetry_shot_shot-2': {
        mediaType: 'video',
        status: 'done',
        assetId: 'ast_vid_2',
        posterAssetId: 'ast_img_2',
      },
      'gen_img_poetry_frame_frame-2': {
        mediaType: 'image',
        status: 'done',
        assetId: 'ast_img_2',
      },
    });
  });

  it('returns empty for non-completed runs', () => {
    expect(
      reconstructCompactedRunMedia({ state: 'generating', stageId: 'stage-1', outline: null }, []),
    ).toEqual({});
  });
});
