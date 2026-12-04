import { describe, expect, it } from 'vitest';
import { applyRunEvent, viewFromSnapshot, followFrom } from '@/lib/generation-run-client/reducer';
import { mergeSnapshotView } from '@/lib/generation-run-client/follower';
import type { PoetryPreview } from '@/lib/poetry/preview';
import { event, snapshot } from './fixtures';

const preview: PoetryPreview = {
  interpretation: '旅人闻钟',
  artDirection: '',
  recitationDirection: '',
  lessons: [],
  frames: [],
  shots: [],
  cues: [],
};
describe('poetry draft replay', () => {
  it('restores a paused draft, ignores duplicated events, and clears only the draft on retry', () => {
    const view = viewFromSnapshot(
      snapshot({
        state: 'paused',
        poetryPreview: preview,
        media: { frame: { mediaType: 'image', status: 'done', assetId: 'asset' } },
      }),
    );
    expect(view.poetryPreview).toEqual(preview);
    const next = applyRunEvent(
      view,
      event(2, 'poetry_preview', { preview: { ...preview, interpretation: '更新' } }),
    );
    expect(applyRunEvent(next, event(2, 'poetry_preview', { preview }))).toBe(next);
    const reset = applyRunEvent(next, event(3, 'outline_reset'));
    expect(reset.poetryPreview).toBeNull();
    expect(reset.media.frame.assetId).toBe('asset');
    expect(reset.outline).toBeNull();
  });
  it('retains snapshot drafts at attachment and updates them when SSE falls back to polling', () => {
    const snap = snapshot({ state: 'outlining', seq: 9, poetryPreview: preview });
    expect(followFrom(snap).view.poetryPreview).toEqual(preview);
    const view = viewFromSnapshot(snap);
    const newer = { ...preview, interpretation: '新的解读' };
    const merged = mergeSnapshotView(view, { ...snap, seq: 10, poetryPreview: newer });
    expect(merged.poetryPreview).toEqual(newer);
    expect(merged.seq).toBe(9);
    expect(
      mergeSnapshotView(merged, { ...snap, seq: 11, poetryPreview: null }).poetryPreview,
    ).toBeNull();
  });
});
