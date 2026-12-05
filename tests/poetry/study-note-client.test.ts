import { describe, it, expect, vi, afterEach } from 'vitest';
import { matchStudyVerse, noteRequest, draftKey, validDraft } from '@/lib/poetry/study-note-client';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import type { StudyPoemContext } from '@/lib/poetry/study-note-types';
const context: StudyPoemContext = {
  stageId: 'a',
  poemKey: 'p',
  title: '诗',
  author: '作者',
  contextHash: 'h',
  sourceKind: 'generation',
  verses: [
    { index: 0, key: 'v0', text: '春眠不觉晓，' },
    { index: 1, key: 'v1', text: '处处闻啼鸟。' },
  ],
};
afterEach(() => vi.unstubAllGlobals());
describe('study note client boundaries', () => {
  it('maps complete normalized quote only and rejects partial or ambiguous repeated lines', () => {
    expect(matchStudyVerse(context, '春眠不觉晓')).toBe(0);
    expect(matchStudyVerse(context, '春眠不觉')).toBeNull();
    expect(
      matchStudyVerse(
        { ...context, verses: [...context.verses, { index: 2, key: 'v2', text: '春眠不觉晓，' }] },
        '春眠不觉晓，',
      ),
    ).toBeNull();
  });
  it('keeps account and poem draft namespaces separate and preserves base revision', () => {
    expect(draftKey('user:a', 'poem:a', 'new')).not.toBe(draftKey('user:b', 'poem:a', 'new'));
    expect(
      validDraft({ id: 'x', content: '恢复正文', tag: null, revision: 2, verseIndex: null }),
    ).toBe(true);
    expect(validDraft({ content: 'bad' })).toBe(false);
  });
  it('rejects old account responses before exposing private notes', async () => {
    useShijingAuth.setState({ ownerId: 'user:a', authVersion: 1 });
    vi.stubGlobal('fetch', async () => {
      useShijingAuth.setState({ ownerId: 'user:b', authVersion: 2 });
      return Response.json({ notes: ['private'] });
    });
    await expect(noteRequest('?view=notes')).rejects.toThrow('账号已切换');
  });
  it('preserves actionable server conflict errors', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ error: '这条札记已在别处修改。' }, { status: 409 }),
    );
    await expect(noteRequest('', { method: 'PATCH' })).rejects.toThrow('这条札记已在别处修改');
  });
});
