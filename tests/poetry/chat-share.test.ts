import { describe, expect, it } from 'vitest';
import { chatMentionAt, chatSharePreview, readChatShare, validChatShareCard, writeChatShare, type ChatShareCard } from '@/lib/poetry/chat-share';
import { chatBiographyCard, chatBiographySentences, chatJourneyCard, chatPlaceCard, chatPlaceChoices } from '@/lib/poetry/chat-share-content';
import { findPoetItinerary } from '@/lib/poetry/poet-itineraries';
import type { PoetAuthorDetail } from '@/lib/poetry/author-types';

const poem: ChatShareCard = { version: 1, kind: 'poem', title: '枫桥夜泊', subtitle: '唐 · 张继', excerpt: '月落乌啼霜满天，', href: '/poems/cp-' + 'a'.repeat(24) };
describe('chat share message compatibility', () => {
  it('round-trips text and card through the existing text message transport', () => {
    const wire = writeChatShare('一起读这首诗\n', poem);
    expect(readChatShare(wire)).toEqual({ text: '一起读这首诗\n', card: poem });
    expect(chatSharePreview(wire)).toBe('[诗词] 枫桥夜泊 · 一起读这首诗');
    expect(readChatShare('原来的普通消息')).toEqual({ text: '原来的普通消息', card: null });
  });
  it.each(['https://evil.test', '//evil.test', '/\\evil.test', '/api/admin', '/poems/../admin', '/poems/%2f%2fevil.test'])('does not make %s an interactive card', href => {
    const value = { ...poem, href };
    expect(validChatShareCard(value)).toBe(false);
    const text = '[诗境分享]' + JSON.stringify(value);
    expect(readChatShare(text)).toEqual({ text, card: null });
  });
  it('preserves invalid and unknown-version records as ordinary text', () => {
    expect(readChatShare('[诗境分享]{broken').card).toBeNull();
    expect(validChatShareCard({ ...poem, version: 2 })).toBe(false);
    expect(validChatShareCard({ ...poem, kind: 'map', href: '/map?source=share&bioPlace=长安&redirect=https://evil.test' })).toBe(false);
  });
  it('triggers at the caret in Chinese prose while leaving email addresses alone', () => {
    expect(chatMentionAt('聊聊@李白', 6)).toEqual({ start: 2, end: 6, query: '李白' });
    expect(chatMentionAt('@', 1)?.query).toBe('');
    expect(chatMentionAt('person@example.test', 19)).toBeNull();
    expect(chatMentionAt('https://example.test/@诗词', 24)).toBeNull();
    expect(chatMentionAt('@诗词 已选', 6)).toBeNull();
  });
});
describe('shared content destination contracts', () => {
  it('keeps unknown place names shareable without inventing coordinates', () => {
    const card = chatPlaceCard('未考证的古渡');
    expect(validChatShareCard(card)).toBe(true);
    expect(new URL(card.href, 'https://test').searchParams.get('bioPlace')).toBe('未考证的古渡');
    expect(card.subtitle).toContain('位置待核实');
    expect(chatPlaceChoices('未考证的古渡')[0]).toBe('未考证的古渡');
  });
  it('distinguishes a poet lifetime overview from a selected historical period without autoplay', () => {
    const itinerary = findPoetItinerary('李白')!;
    const overview = new URL(chatJourneyCard(itinerary).href, 'https://test');
    const period = new URL(chatJourneyCard(itinerary, itinerary.stops[2].id).href, 'https://test');
    expect(overview.searchParams.get('journey')).toBe('overview');
    expect(overview.searchParams.has('stop')).toBe(false);
    expect(period.searchParams.get('stop')).toBe(itinerary.stops[2].id);
    expect(period.searchParams.get('dynasty')).toBe('唐');
    expect(period.searchParams.has('journey')).toBe(false);
    expect(period.searchParams.has('autoplay')).toBe(false);
    expect(validChatShareCard(chatJourneyCard(itinerary, itinerary.stops[2].id))).toBe(true);
  });
  it('uses the biography renderer sentence IDs and preserves the author dynasty', () => {
    const author = { name: '李白', dynasty: '唐', bio: '李白，字太白。天宝初至长安。', shortBio: '' } as PoetAuthorDetail;
    const sentences = chatBiographySentences(author);
    const card = chatBiographyCard(author, sentences[1].id);
    expect(card.excerpt).toBe('天宝初至长安。');
    expect(card.href).toContain('dynasty=%E5%94%90#bio-sentence-1');
    expect(validChatShareCard(card)).toBe(true);
    expect(chatBiographyCard(author).href).not.toContain('#');
  });
});
