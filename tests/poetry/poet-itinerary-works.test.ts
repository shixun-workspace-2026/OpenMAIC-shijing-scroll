import { describe, expect, it } from 'vitest';
import { matchItineraryWorks, type ItineraryLibraryRow } from '@/lib/server/poetry-itinerary-works';

const name = '\u97e6\u5e94\u7269';
const title = '\u6ec1\u5dde\u897f\u6da7';
const verse = '\u72ec\u601c\u5e7d\u8349\u6da7\u8fb9\u751f';
const next = '\u4e0a\u6709\u9ec4\u9e42\u6df1\u6811\u9e23';
const poem = { title: '\u300a' + title + '\u300b', verse: verse + '\uff0c' };

function row(id: string, author: string, paragraphs: string[]): ItineraryLibraryRow {
  return { id, title, lookupTitle: title, author, paragraphs, collection: '\u5168\u5510\u8bd7' };
}

describe('real-time itinerary works', () => {
  it('matches author, title and normalized quotation and chooses the complete edition once', () => {
    const matches = matchItineraryWorks(
      name,
      [poem, poem],
      [
        row('wrong-author', '\u9ad8\u9002', [verse, next, next]),
        row('preview', name, [verse]),
        row('complete', name, [verse, next]),
      ],
    );
    expect(matches).toEqual([
      { poemId: 'complete', title, paragraphs: [verse, next], collection: '\u5168\u5510\u8bd7' },
    ]);
  });
  it('rejects absent titles, fabricated quotations, and quotations too short to verify', () => {
    const rows = [row('actual', name, [verse, next])];
    expect(
      matchItineraryWorks(
        name,
        [
          { ...poem, title: 'nonexistent' },
          { ...poem, verse: 'fabricated quotation' },
          { ...poem, verse: verse.slice(0, 2) },
        ],
        rows,
      ),
    ).toEqual([]);
  });
  it('does not guess between different texts with the same title and one line in common', () => {
    expect(
      matchItineraryWorks(
        name,
        [poem],
        [row('a', name, [verse, next]), row('b', name, [verse, 'different poem body'])],
      ),
    ).toEqual([]);
  });
});
