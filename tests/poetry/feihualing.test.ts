import { describe, expect, it } from 'vitest';
import { availableVerses, commands, judgeVerse } from '@/lib/poetry/feihualing';

describe('飞花令', () => {
  it('accepts a recorded verse after normalizing punctuation and common variants', () => {
    expect(judgeVerse('月', ' 舉頭望明月。 ', []).verse).toEqual(['举头望明月', '李白', '静夜思']);
  });

  it('distinguishes a missing keyword, a duplicate, and an unrecorded line', () => {
    const used = [availableVerses('月', [])[0]];
    expect(judgeVerse('月', '春眠不觉晓', used).error).toContain('没有');
    expect(judgeVerse('月', '床前明月光', used).error).toContain('已经用过');
    expect(judgeVerse('月', '今日一轮月', used).error).toContain('尚未收录');
  });

  it('has enough distinct verses to complete five rounds per command', () => {
    for (const command of commands) {
      const deck = availableVerses(command, []);
      expect(new Set(deck.map(([line]) => line)).size).toBeGreaterThanOrEqual(10);
      expect(availableVerses(command, deck)).toEqual([]);
    }
  });
});
