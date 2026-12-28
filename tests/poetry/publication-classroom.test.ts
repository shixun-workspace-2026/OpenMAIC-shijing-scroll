import { describe, expect, it, beforeEach } from 'vitest';
import {
  buildPublishedClassroomBundle,
  isPlazaStageId,
  plazaStageId,
  readPlazaViewerChats,
  writePlazaViewerChats,
} from '@/lib/poetry/publication-classroom';
import type { PublicPublication } from '@/lib/poetry/publication-types';
import type { LegacySpeechAction } from '@/lib/types/action';
import type { ChatSession } from '@/lib/types/chat';
import { useStageStore } from '@/lib/store';

function makeWork(): PublicPublication {
  return {
    id: 'pub_demo_123',
    title: '《早发白帝城》',
    description: '李白七言绝句精讲',
    authorName: '青莲诗友',
    coverRef: 'ast_cover',
    revision: 3,
    sceneCount: 1,
    publishedAt: '2026-12-28T00:00:00.000Z',
    updatedAt: '2026-12-28T01:00:00.000Z',
    scenes: [
      {
        id: 'scene-1',
        title: '彩云间的出发',
        slide: {
          id: 'slide-1',
          viewportSize: 1000,
          viewportRatio: 0.5625,
          theme: {
            backgroundColor: '#f7f3e9',
            themeColors: ['#203f39', '#8b4236', '#745e44', '#5c635b'],
            fontColor: '#252e29',
            fontName: 'serif',
          },
          background: { type: 'solid', color: '#f7f3e9' },
          elements: [
            {
              id: 'el-text-1',
              type: 'text',
              left: 60,
              top: 40,
              width: 500,
              height: 60,
              rotate: 0,
              content: '<p>朝辞白帝彩云间，千里江陵一日还。</p>',
              defaultFontName: 'serif',
              defaultColor: '#252e29',
            },
            {
              id: 'el-video-1',
              type: 'video',
              left: 60,
              top: 120,
              width: 480,
              height: 270,
              rotate: 0,
              src: 'ast_vid_1',
              mediaRef: 'ast_vid_1',
              poster: 'ast_img_1',
              autoplay: false,
            },
          ],
        },
        narration: [
          { text: '清晨辞别高入彩云的白帝城。', audioRef: 'ast_aud_1' },
          { text: '顺江而下，千里江陵一日即达。', audioRef: null },
        ],
        texts: ['朝辞白帝彩云间，千里江陵一日还。'],
        media: [
          { kind: 'video', ref: 'ast_vid_1' },
          { kind: 'image', ref: 'ast_img_1' },
          { kind: 'audio', ref: 'ast_aud_1' },
        ],
      },
    ],
  };
}

describe('publication-classroom adapter & viewer isolation', () => {
  beforeEach(() => {
    useStageStore.getState().clearStore();
    if (typeof window !== 'undefined') {
      window.localStorage.clear();
    }
  });

  it('converts a PublicPublication into read-only Stage + Scenes with public media URLs', () => {
    const work = makeWork();
    const bundle = buildPublishedClassroomBundle(work);

    expect(bundle.stage.id).toBe(plazaStageId('pub_demo_123'));
    expect(isPlazaStageId(bundle.stage.id)).toBe(true);
    expect(bundle.scenes).toHaveLength(1);

    const scene = bundle.scenes[0];
    expect(scene.content.type).toBe('slide');
    if (scene.content.type === 'slide') {
      const videoEl = scene.content.canvas.elements.find((el) => el.type === 'video');
      expect(videoEl).toBeDefined();
      if (videoEl && videoEl.type === 'video') {
        expect(videoEl.src).toBe('/api/poetry/plaza/pub_demo_123/media?ref=ast_vid_1&v=3');
        expect(videoEl.poster).toBe('/api/poetry/plaza/pub_demo_123/media?ref=ast_img_1&v=3');
      }
    }

    const actions = (scene.actions ?? []) as LegacySpeechAction[];
    expect(actions).toHaveLength(2);
    expect(actions[0].text).toBe('清晨辞别高入彩云的白帝城。');
    expect(actions[0].audioUrl).toBe('/api/poetry/plaza/pub_demo_123/media?ref=ast_aud_1&v=3');
    expect(actions[0].audioId).toBeUndefined();
    expect(actions[1].audioUrl).toBeUndefined();

    expect(bundle.studyContext.stageId).toBe(bundle.stage.id);
    expect(bundle.studyContext.title).toBe('早发白帝城');
  });

  it('hydrates useStageStore in localOnly read-only mode and refuses server saves', async () => {
    const bundle = buildPublishedClassroomBundle(makeWork());
    useStageStore.getState().loadLocalStageSnapshot({
      stage: bundle.stage,
      scenes: bundle.scenes,
      chats: [],
    });

    const state = useStageStore.getState();
    expect(state.localOnly).toBe(true);
    expect(state.readOnly).toBe(true);
    expect(state.isOwner).toBe(false);
    expect(state.stage?.id).toBe(bundle.stage.id);
    expect(state.currentSceneId).toBe('scene-1');

    // Viewer can interact locally (switch scene, append chat) without persisting to creator storage
    state.setChats([
      {
        id: 'sess-1',
        type: 'qa',
        status: 'completed',
        title: '提问',
        messages: [],
        config: { agentIds: ['default-1'] },
        toolCalls: [],
        pendingToolCalls: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ]);
    expect(useStageStore.getState().chats).toHaveLength(1);
    await expect(useStageStore.getState().saveToStorage()).resolves.toBe(false);
  });

  it('isolates plaza viewer chats strictly by viewer identity and publication id', () => {
    const mockStorage = new Map<string, string>();
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (key: string) => mockStorage.get(key) ?? null,
          setItem: (key: string, val: string) => {
            mockStorage.set(key, val);
          },
          removeItem: (key: string) => {
            mockStorage.delete(key);
          },
        },
      },
    });
    try {
      const aliceChats: ChatSession[] = [
        {
          id: 'alice-1',
          type: 'qa',
          status: 'completed',
          title: 'Alice 提问',
          messages: [],
          config: { agentIds: ['default-1'] },
          toolCalls: [],
          pendingToolCalls: [],
          createdAt: 1,
          updatedAt: 1,
        },
      ];
      const bobChats: ChatSession[] = [
        {
          id: 'bob-1',
          type: 'companion',
          status: 'completed',
          title: 'Bob 问先生',
          messages: [],
          config: { agentIds: ['default-1'] },
          toolCalls: [],
          pendingToolCalls: [],
          createdAt: 2,
          updatedAt: 2,
        },
      ];

      writePlazaViewerChats('user:alice', 'pub_demo_123', aliceChats);
      writePlazaViewerChats('user:bob', 'pub_demo_123', bobChats);

      expect(readPlazaViewerChats('user:alice', 'pub_demo_123').map((s) => s.id)).toEqual([
        'alice-1',
      ]);
      expect(readPlazaViewerChats('user:bob', 'pub_demo_123').map((s) => s.id)).toEqual(['bob-1']);
      expect(readPlazaViewerChats('guest', 'pub_demo_123')).toEqual([]);
      expect(readPlazaViewerChats('user:alice', 'pub_other')).toEqual([]);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: prevWindow,
      });
    }
  });
});
