import { describe, expect, it } from 'vitest';
import {
  availableVerses,
  applyTurn,
  applyTurnAsync,
  commands,
  judgeVerse,
  openingFor,
} from '@/lib/poetry/feihualing';
import { matchVerseInParagraphs } from '@/lib/server/feihualing-db';
import { POST } from '@/app/api/feihualing/route';

describe('飞花令', () => {
  it('accepts a recorded verse after normalizing punctuation and common variants', () => {
    expect(judgeVerse('月', ' 舉頭望明月。 ', []).verse).toEqual(['举头望明月', '李白', '静夜思']);
    expect(judgeVerse('水', '樹蔭照水愛晴柔。', []).verse?.[2]).toBe('小池');
  });

  it.each([
    ['春', '竹外桃花三两枝，春江水暖鸭先知。'],
    ['风', '不知细叶谁裁出，二月春风似剪刀。'],
    ['雨', '好雨知时节，当春乃发生。'],
    ['雪', '孤舟蓑笠翁，独钓寒江雪。'],
    ['月', '海上生明月天涯共此时'],
    ['水', '桃花潭水深千尺，不及汪伦送我情。'],
  ] as const)('accepts a familiar couplet in a %s round', (command, input) => {
    expect(judgeVerse(command, input, []).verse, input).toBeDefined();
  });

  it('keeps familiar works even when they fall outside the per-author corpus quota', () => {
    expect(judgeVerse('雁', '归雁入胡天，大漠孤烟直，长河落日圆。', []).verse?.slice(1)).toEqual([
      '王维',
      '使至塞上',
    ]);
    expect(judgeVerse('风', '春风得意马蹄疾，一日看尽长安花。', []).verse?.slice(1)).toEqual([
      '孟郊',
      '登科后',
    ]);
  });

  it('distinguishes a missing keyword, a duplicate, and an unrecorded line', () => {
    const used = [availableVerses('月', [])[0]];
    expect(judgeVerse('月', '春眠不觉晓', used).error).toContain('没有');
    expect(judgeVerse('月', '床前明月光', used).error).toContain('已经用过');
    expect(judgeVerse('月', '今日一轮月', used).error).toContain('尚未收录');
  });

  it('accepts attested alternate versions while preventing duplicate use under another spelling', () => {
    const verdict = judgeVerse('月', '牀前看月光，疑是地上霜。', []);
    expect(verdict.verse?.[2]).toBe('静夜思');
    expect(judgeVerse('月', '床前明月光', [verdict.verse!]).error).toContain('已经用过');
    const first = judgeVerse('月', '舉頭望山月', []);
    expect(first.verse?.[2]).toBe('静夜思');
    expect(judgeVerse('月', '举头望明月低头思故乡', [first.verse!]).error).toContain('已经用过');
  });

  it('does not accept fragments or splice lines from different works', () => {
    expect(judgeVerse('水', '水面初平云脚', []).verse).toBeUndefined();
    expect(judgeVerse('月', '举头望明月，远上寒山石径斜', []).verse).toBeUndefined();
    expect(judgeVerse('月', '床前明月光(李白)', []).verse).toBeUndefined();
  });

  it('has enough distinct verses to complete five rounds per command', () => {
    for (const command of commands) {
      const deck = availableVerses(command, []);
      expect(new Set(deck.map(([line]) => line)).size).toBeGreaterThanOrEqual(10);
      expect(availableVerses(command, deck)).toEqual([]);
    }
  });

  it('shows source information before masked text and alternates without repeats', () => {
    const opening = openingFor('月');
    const used = [opening.verse[0]];
    const firstHint = applyTurn({ action: 'hint', command: '月', used, round: 0, level: 1 });
    const secondHint = applyTurn({ action: 'hint', command: '月', used, round: 0, level: 2 });
    expect(firstHint).toMatchObject({ status: 'hint', hint: { title: '静夜思' } });
    expect(firstHint).not.toHaveProperty('hint.masked');
    expect(secondHint).toMatchObject({ status: 'hint', hint: { masked: '床前□月□' } });

    const answer = applyTurn({
      action: 'answer',
      command: '月',
      used,
      round: 0,
      input: '床前明月光',
    });
    expect(answer.status).toBe('answer');
    if (answer.status === 'answer') {
      expect(answer.reply?.verse[0]).toContain('月');
      expect(answer.reply?.verse[0]).not.toBe(opening.verse[0]);
      expect(answer.reply?.verse[0]).not.toBe(answer.result.verse[0]);
    }
    const nextHint = applyTurn({
      action: 'hint',
      command: '月',
      used: [...used, '床前明月光'],
      round: 1,
      level: 1,
    });
    expect(nextHint.status).toBe('hint');
    if (nextHint.status === 'hint') {
      expect(nextHint.hint.title).not.toBe('静夜思');
    }
    const passed = applyTurn({ action: 'pass', command: '月', used, round: 4 });
    expect(passed.status).toBe('pass');
    if (passed.status === 'pass') {
      expect(passed.reply?.verse[0]).toContain('月');
    }
  });

  it('starts and judges a round with a character outside the quick picks', () => {
    const start = applyTurn({ command: '梅', action: 'start', round: 0, used: [] });
    expect(start).toMatchObject({ status: 'start', command: '梅' });
    if (start.status !== 'start' || !start.reply) return;
    expect(start.reply.verse[0]).toContain('梅');
    expect(
      applyTurn({
        command: '梅',
        action: 'answer',
        input: '墙角數枝梅，凌寒獨自開。',
        round: 0,
        used: [start.reply.verse[0]],
      }),
    ).toMatchObject({
      status: 'answer',
      result: { verse: ['墙角数枝梅，凌寒独自开', '王安石', '梅花'] },
    });
  });

  it('supports a traditional character with few matches without repeating lines', () => {
    const deck = availableVerses('铎', []);
    const start = applyTurn({ command: '鐸', action: 'start', round: 0, used: [] });
    expect(deck.length).toBeLessThan(10);
    expect(start).toMatchObject({ status: 'start', command: '鐸' });
    if (start.status !== 'start' || !start.reply) return;
    const used = [start.reply.verse[0]];
    const firstInput = deck.find(([line]) => !used.includes(line))?.[0];
    expect(firstInput).toBeDefined();
    const result = applyTurn({ command: '鐸', action: 'answer', round: 0, used, input: firstInput });
    expect(result.status).toBe('answer');
    if (result.status !== 'answer') return;
    used.push(result.result.verse[0]);
    if (result.reply) used.push(result.reply.verse[0]);
    expect(new Set(used).size).toBe(used.length);
  });

  it('gives a clear result when a custom character has no playable verses', () => {
    expect(applyTurn({ command: '𰻞', action: 'start', round: 0, used: [] })).toMatchObject({
      status: 'error',
      message: expect.stringContaining('暂未收录'),
    });
  });

  it('validates malformed context at the server boundary', async () => {
    const post = (payload: unknown) =>
      POST(
        new Request('http://localhost/api/feihualing', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      );
    expect(
      (await post({ action: 'answer', command: '星月', input: '举头望明月', round: 0, used: [] }))
        .status,
    ).toBe(400);
    expect((await post({ action: 'start', command: '🌸', round: 0, used: [] })).status).toBe(400);
    expect(
      (await post({ action: 'answer', command: '月', input: '举头望明月', round: -1, used: [] }))
        .status,
    ).toBe(400);
    const reply = await post({
      action: 'answer',
      command: '月',
      input: '舉頭望明月。',
      round: 0,
      used: [],
    });
    expect(reply.status).toBe(200);
    expect(await reply.json()).toMatchObject({
      status: 'answer',
      result: { verse: ['举头望明月', '李白', '静夜思'] },
    });
    const custom = await post({ action: 'start', command: ' 星 ', round: 0, used: [] });
    expect(custom.status).toBe(200);
    expect(await custom.json()).toMatchObject({ status: 'start', command: '星' });
  });

  it('recognizes curated Wei-Jin and Ming-Qing classics as well as full-library DB fallbacks', async () => {
    expect(judgeVerse('花', '苔花如米小，也学牡丹开。', []).verse).toEqual([
      '苔花如米小，也学牡丹开',
      '袁枚',
      '苔',
    ]);
    expect(judgeVerse('秋', '人生若只如初见，何事秋风悲画扇。', []).verse?.[1]).toBe('纳兰性德');

    // Exact clause verification for DB paragraphs (rejects fragments, accepts full consecutive clauses)
    const sample = ['空谷有幽兰，清风拂石桥。', '明月照孤舟，江湖万里遥。'];
    expect(
      matchVerseInParagraphs(sample, '明月照孤舟', { title: '测试诗', author: '佚名' })?.verse,
    ).toEqual(['明月照孤舟', '佚名', '测试诗']);
    expect(
      matchVerseInParagraphs(sample, '明月照孤', { title: '测试诗', author: '佚名' }),
    ).toBeNull();

    // Two-tier async resolver accepts a DB-resolved verse and still enforces duplicate prevention
    const dbResolver = {
      lookupVerse: async (normalized: string) =>
        normalized === '明月照孤舟'
          ? {
              verse: ['明月照孤舟', '佚名', '全库补录测试'] as [string, string, string],
              keys: ['明月照孤舟'],
            }
          : null,
    };
    const accepted = await applyTurnAsync(
      { action: 'answer', command: '月', input: '明月照孤舟。', round: 0, used: [] },
      dbResolver,
    );
    expect(accepted).toMatchObject({
      status: 'answer',
      result: { verse: ['明月照孤舟', '佚名', '全库补录测试'] },
    });
    const duplicate = await applyTurnAsync(
      {
        action: 'answer',
        command: '月',
        input: '明月照孤舟',
        round: 1,
        used: ['明月照孤舟'],
      },
      dbResolver,
    );
    expect(duplicate).toMatchObject({ status: 'error' });
  });
});
