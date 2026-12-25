import { describe, expect, it } from 'vitest';
import { deduplicateBiographyText } from '@/lib/server/poetry-authors';

describe('deduplicateBiographyText', () => {
  it('collapses 3-copy repeated upstream Tang biography while keeping richer punctuation', () => {
    const copyWithBookMarks =
      '杜甫，字子美，其先襄阳人，曾祖依艺为巩令，因居巩。甫天宝初应进士，不第。后献《三大礼赋》，明皇奇之，召试文章，授京兆府兵曹参军。白居易亦云：“杜诗贯穿古今，尽工尽善，殆过于李。”旧集诗文共六十卷，今编诗十九卷。';
    const copyWithoutMarks =
      '杜甫，字子美，其先襄阳人，曾祖依艺为巩令，因居巩。甫天宝初应进士，不第。后献三大礼赋，明皇奇之，召试文章，授京兆府兵曹参军。白居易亦云：杜诗贯穿古今，尽工尽善，殆过于李。旧集诗文共六十卷，今编诗十九卷。';
    const raw = `${copyWithoutMarks}\n${copyWithBookMarks} ${copyWithoutMarks}`;

    const cleaned = deduplicateBiographyText(raw);
    expect(cleaned).toContain('《三大礼赋》');
    expect(cleaned).toContain('“杜诗贯穿古今，尽工尽善，殆过于李。”');
    expect(cleaned.match(/杜甫，字子美/g)).toHaveLength(1);
    expect(cleaned.match(/今编诗十九卷/g)).toHaveLength(1);
  });

  it('preserves genuinely distinct biographical paragraphs', () => {
    const para1 = '苏轼，字子瞻，号东坡居士，眉州眉山人。嘉祐二年进士及第，文名满天下。';
    const para2 = '晚年贬谪黄州、惠州、儋州，躬耕东坡，所作词风豪放清旷，开宋词新境。';
    const cleaned = deduplicateBiographyText(`${para1}\n${para2}`);
    expect(cleaned).toBe(`${para1}\n\n${para2}`);
  });
});
