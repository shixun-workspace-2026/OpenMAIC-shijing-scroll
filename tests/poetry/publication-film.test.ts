import { describe, expect, it } from 'vitest';
import { buildPublishedFilmManifest, matchPublishedPoem } from '@/lib/poetry/publication-film';
import type { PublicPublication } from '@/lib/poetry/publication-types';

const work = {
  id: 'published-poem',
  title: '静夜思',
  description: '',
  revision: 2,
  scenes: [
    {
      id: 'scene',
      title: '床前明月光',
      slide: null,
      texts: ['床前明月光，疑是地上霜。', '画面以风声传达清晨，情绪由讲解完成。'],
      narration: [{ text: '这是课堂讲解。', audioRef: 'lecture' }],
      media: [{ kind: 'video', ref: 'public-video' }],
    },
  ],
} as PublicPublication;

describe('published pure-poem recitation', () => {
  it('matches the public edition and disambiguates different poets with the same title', () => {
    const result = matchPublishedPoem(work.scenes, [
      { title: '静夜思', author: '同名作者', verses: ['这是另一篇作品，不能按标题混用。'] },
      { title: '静夜思', author: '李白', verses: ['床前明月光，疑是地上霜。'] },
      { title: '静夜思', author: '李白', verses: ['床前明月光，疑为地上霜。'] },
    ]);
    expect(result?.author).toBe('李白');
    expect(result?.verses).toEqual(['床前明月光，', '疑是地上霜。']);
  });

  it('leaves unknown original text empty instead of treating teaching prose as a poem', () => {
    const film = buildPublishedFilmManifest({ ...work, title: '无原诗记录的课堂' })!;
    expect(film.shots).toHaveLength(1);
    expect(film.shots[0].verseText).toBe('');
    expect(film.shots[0].audioIds).toEqual([]);
  });

  it('recovers only authoritative verses from a legacy published scene containing teaching prose', () => {
    const film = buildPublishedFilmManifest(work)!;
    expect(film.shots[0].verseText.replace(/\s/g, '')).toBe('床前明月光，疑是地上霜。');
    expect(film.shots[0].audioIds).toEqual([]);
  });

  it('uses the saved recitation snapshot instead of guessing from lesson text', () => {
    const filmManifest = {
      stageId: 'public-snapshot',
      title: '《静夜思》',
      subtitle: '李白',
      recitationDirection: '放轻，收住尾音',
      shots: [
        {
          id: 'shot',
          index: 1,
          sceneId: 'scene',
          sceneTitle: '静夜思',
          videoRef: 'public-video',
          verseText: '疑是地上霜。',
          caption: '',
          narrationText: '',
          audioIds: [],
          defaultDurationMs: 6500,
          recitationCue: '轻读',
        },
      ],
    };
    const film = buildPublishedFilmManifest({ ...work, filmManifest } as PublicPublication)!;
    expect(film.shots[0].verseText).toBe('疑是地上霜。');
    expect(film.shots[0].defaultDurationMs).toBe(6500);
    expect(film.recitationDirection).toBe('放轻，收住尾音');
    expect(film.shots[0].videoRef).toContain(
      '/api/poetry/plaza/published-poem/media?ref=public-video&v=2',
    );
  });
});
