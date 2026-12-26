import { describe, expect, it } from 'vitest';
import {
  extractCoverFromPublicPayload,
  extractSceneCoverCandidates,
  isUsableCoverRef,
} from '@/lib/server/stage-cover';

describe('stage-cover extraction', () => {
  it('prefers video poster over foreground image and ignores decorative assets', () => {
    const res = extractSceneCoverCandidates({
      content: {
        canvas: {
          elements: [
            { type: 'image', src: '/poetry/stage-corners/willow.png' },
            { type: 'image', src: 'asset_slide_1' },
            { type: 'video', src: 'asset_video_1', poster: 'asset_poster_1' },
          ],
        },
      },
    });
    expect(res).toEqual({ poster: 'asset_poster_1', image: 'asset_slide_1' });
  });

  it('falls back to slide image background when no image element exists', () => {
    const res = extractSceneCoverCandidates({
      content: {
        canvas: {
          background: { type: 'image', image: { src: 'asset_bg_1' } },
          elements: [{ type: 'text', content: '春眠不觉晓' }],
        },
      },
    });
    expect(res).toEqual({ poster: null, image: 'asset_bg_1' });
  });

  it('extracts fallback cover from legacy public payload respecting allowedAssetIds', () => {
    const fromFilm = extractCoverFromPublicPayload(
      {
        filmManifest: { shots: [{ posterRef: 'pub_poster_1' }] },
        scenes: [{ media: [{ kind: 'image', ref: 'pub_img_1' }] }],
      },
      ['pub_poster_1', 'pub_img_1'],
    );
    expect(fromFilm).toBe('pub_poster_1');

    const fromScene = extractCoverFromPublicPayload(
      {
        filmManifest: { shots: [{ posterRef: 'missing_asset' }] },
        scenes: [{ media: [{ kind: 'image', ref: 'pub_img_1' }] }],
      },
      ['pub_img_1'],
    );
    expect(fromScene).toBe('pub_img_1');
  });

  it('rejects decorative UI paths and svg data URIs', () => {
    expect(isUsableCoverRef('/poetry/stage-corners/plum.png')).toBe(false);
    expect(isUsableCoverRef('/poetry/characters/yunjian.png')).toBe(false);
    expect(isUsableCoverRef('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isUsableCoverRef('asset_poem_paint_01')).toBe(true);
    expect(isUsableCoverRef('/poetry/fengqiao-night.webp')).toBe(true);
  });
});
