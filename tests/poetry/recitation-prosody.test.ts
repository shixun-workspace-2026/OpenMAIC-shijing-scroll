import { describe, expect, it } from 'vitest';
import {
  buildRecitationInstructions,
  buildRecitationSpokenText,
  buildRecitationSynthesisPlan,
  buildTitleRecitationPlan,
  computeRecitationLeadInMs,
  computeRecitationSpeed,
  computeTitleCardDurationMs,
} from '@/lib/poetry/recitation-prosody';

describe('poetry recitation prosody', () => {
  it('never leaks guidance words into spokenText', () => {
    const verse = '空山新雨后，天气晚来秋。';
    const cue = '轻读“空山”，重音落在“新雨”，逗号处停顿半拍，尾字“秋”自然拖长，展现雨后清幽。';
    const spoken = buildRecitationSpokenText({
      verseText: verse,
      shotRecitationCue: cue,
      targetDurationMs: 5000,
    });
    expect(spoken).not.toContain('轻读');
    expect(spoken).not.toContain('重音');
    expect(spoken).not.toContain('停顿');
    expect(spoken.replace(/[\s\p{P}]/gu, '')).toBe(verse.replace(/[\s\p{P}]/gu, ''));
  });

  it('preserves smooth canonical phrasing without injecting choppy pauses from slash cues', () => {
    const verse = '两岸猿声啼不住，轻舟已过万重山。';
    const cue = '明快舒展：轻舟／已过／万重山，突出“轻”“已过”，表现顺流而下的畅快。';
    const spoken = buildRecitationSpokenText({
      verseText: verse,
      shotRecitationCue: cue,
      targetDurationMs: 5000,
    });
    expect(spoken).toBe('两岸猿声啼不住，轻舟已过万重山。');
    expect(spoken).not.toContain('、');
    expect(spoken).not.toContain('突出');
    expect(spoken).not.toContain('畅快');
    expect(spoken.replace(/[\s\p{P}]/gu, '')).toBe(verse.replace(/[\s\p{P}]/gu, ''));
  });

  it('keeps five-char verses fluid without mechanical 2/3 or 2/1/2 chop pauses', () => {
    const verse = '孤舟蓑笠翁，独钓寒江雪。';
    const cue = '清冷克制：孤舟/蓑/笠翁，缓缓读出孤寂。';
    const spoken = buildRecitationSpokenText({
      verseText: verse,
      shotRecitationCue: cue,
      targetDurationMs: 5000,
    });
    expect(spoken).toBe('孤舟蓑笠翁，独钓寒江雪。');
    expect(spoken).not.toContain('、');
    expect(spoken).not.toContain('……');
  });

  it('collapses extra whitespace around CJK punctuation cleanly', () => {
    const spoken = buildRecitationSpokenText({
      verseText: '明月松间照， 清泉石上流。',
      targetDurationMs: 5000,
    });
    expect(spoken).toBe('明月松间照，清泉石上流。');
  });

  it('differentiates whole-poem mood, emotional arc, and bounded speed', () => {
    const brisk = buildRecitationSynthesisPlan({
      verseText: '两岸猿声啼不住，轻舟已过万重山。',
      poemRecitationDirection: '明快、舒展、充满畅快之气',
      shotRecitationCue: '轻舟／已过／万重山，突出“轻”“已过”',
      narrativeRole: 'resolve',
      shotIndex: 3,
      shotCount: 4,
      targetDurationMs: 5000,
    });
    const cold = buildRecitationSynthesisPlan({
      verseText: '孤舟蓑笠翁，独钓寒江雪。',
      poemRecitationDirection: '清冷、克制、孤寂悠远',
      shotRecitationCue: '气声轻落，尾字“雪”低沉收束留白',
      narrativeRole: 'resolve',
      shotIndex: 3,
      shotCount: 4,
      targetDurationMs: 5500,
    });

    expect(brisk.speed).toBeGreaterThan(cold.speed);
    expect(brisk.speed).toBeLessThanOrEqual(1.0);
    expect(cold.speed).toBeGreaterThanOrEqual(0.88);

    expect(brisk.instructions).toContain('明快、舒展');
    expect(brisk.instructions).toContain('尾句收束留白');
    expect(brisk.instructions).toContain('突出轻已过');
    expect(brisk.instructions).not.toContain('／');
    expect(cold.instructions).toContain('清冷、克制');
  });

  it('varies arc guidance across opening, development, turn, and resolution', () => {
    const establish = buildRecitationInstructions({
      verseText: '空山新雨后，天气晚来秋。',
      narrativeRole: 'establish',
      shotIndex: 0,
      shotCount: 4,
    });
    const turn = buildRecitationInstructions({
      verseText: '竹喧归浣女，莲动下渔舟。',
      narrativeRole: 'turn',
      shotIndex: 2,
      shotCount: 4,
    });
    const resolve = buildRecitationInstructions({
      verseText: '随意春芳歇，王孙自可留。',
      narrativeRole: 'resolve',
      shotIndex: 3,
      shotCount: 4,
    });

    expect(establish).toContain('开篇起兴');
    expect(turn).toContain('情绪转折推进');
    expect(resolve).toContain('尾句收束留白');
  });

  it('computes natural speed within [0.88, 1.00]', () => {
    expect(
      computeRecitationSpeed({
        verseText: '鹅，鹅，鹅，曲项向天歌。',
        poemRecitationDirection: '轻快、有发现的惊喜',
        targetDurationMs: 5000,
      }),
    ).toBeGreaterThanOrEqual(0.94);
    expect(
      computeRecitationSpeed({
        verseText: '千山鸟飞绝。',
        poemRecitationDirection: '清冷、克制',
        targetDurationMs: 6000,
      }),
    ).toBe(0.88);
  });

  it('computes cinematic lead-in offset without clipping tight shots', () => {
    expect(computeRecitationLeadInMs(5000, 4900)).toBe(0);
    expect(computeRecitationLeadInMs(5000, 4000)).toBe(360);
    expect(computeRecitationLeadInMs(8000, 3000)).toBe(750);
  });

  it('builds a clean title & author recitation plan without speaking placeholder subtitles', () => {
    const withAuthor = buildTitleRecitationPlan({
      title: '《山行》',
      subtitle: '唐 · 杜牧',
      poemRecitationDirection: '秋山明朗，末句欣喜收束',
    });
    expect(withAuthor).not.toBeNull();
    expect(withAuthor?.spokenText).toBe('山行。唐，杜牧。');
    expect(withAuthor?.instructions).toContain('片头报题朗诵');
    expect(withAuthor?.speed).toBe(0.92);

    const withPlaceholder = buildTitleRecitationPlan({
      title: '《长恨歌》（节选）',
      subtitle: '诗境声画成片',
    });
    expect(withPlaceholder?.spokenText).toBe('长恨歌。');
    expect(withPlaceholder?.spokenText).not.toContain('诗境');

    expect(computeTitleCardDurationMs(undefined, 2400)).toBe(2400);
    expect(computeTitleCardDurationMs(2200, 2400)).toBe(3330);
  });
});
