import { describe, expect, it } from 'vitest';
import {
  CANONICAL_POEM_ORDER_SQL,
  RENOWNED_AUTHOR_ORDER_SQL,
  isSupersededByCanonicalPreference,
} from '@/lib/server/poetry-ranking';

describe('canonical poem and renowned author ranking', () => {
  it('generates SQL priority clauses covering homonymous classics and top poets', () => {
    expect(CANONICAL_POEM_ORDER_SQL).toContain("normalized_title = '蜀道难' AND normalized_author = '李白'");
    expect(CANONICAL_POEM_ORDER_SQL).toContain("normalized_title = '水调歌头' AND normalized_author = '苏轼'");
    expect(RENOWNED_AUTHOR_ORDER_SQL).toContain("'李白'");
    expect(RENOWNED_AUTHOR_ORDER_SQL).toContain("'杜甫'");
    expect(RENOWNED_AUTHOR_ORDER_SQL).toContain("'苏轼'");
  });

  it('invalidates stale non-canonical bare-title cache entries while honoring explicit author queries', () => {
    expect(
      isSupersededByCanonicalPreference('蜀道难', undefined, {
        title: '蜀道难',
        author: '张文琮',
        lines: ['梁山镇地险，', '积石阻云端。'],
      }),
    ).toBe(true);

    expect(
      isSupersededByCanonicalPreference('蜀道难', undefined, {
        title: '蜀道难',
        author: '李白',
        lines: ['噫吁嚱，危乎高哉！', '蜀道之难，难于上青天！'],
      }),
    ).toBe(false);

    // Explicit author query must never be overridden
    expect(
      isSupersededByCanonicalPreference('蜀道难', '张文琮', {
        title: '蜀道难',
        author: '张文琮',
      }),
    ).toBe(false);

    // Ci-pai verse snippet guard: Su Shi's other 水调歌头 should still yield to 明月几时有
    expect(
      isSupersededByCanonicalPreference('水调歌头', undefined, {
        title: '水调歌头',
        author: '苏轼',
        lines: ['落日绣帘卷，亭下水连空。'],
      }),
    ).toBe(true);

    expect(
      isSupersededByCanonicalPreference('水调歌头', undefined, {
        title: '水调歌头',
        author: '苏轼',
        lines: ['明月几时有？把酒问青天。'],
      }),
    ).toBe(false);

    // Bare poet-name query should supersede obscure long-title works in cache
    expect(
      isSupersededByCanonicalPreference('苏轼', undefined, {
        title: '鸣泉思思君子也君子抱道且殆而时弗与民咸思之眉山苏轼作鸣泉思以思之',
        author: '苏轼',
        verses: ['鸣泉鸣泉，经云而潺湲。'],
      }),
    ).toBe(true);

    expect(
      isSupersededByCanonicalPreference('苏轼', undefined, {
        title: '念奴娇',
        author: '苏轼',
        verses: ['大江东去，浪淘尽，千古风流人物。'],
      }),
    ).toBe(false);
  });
});
