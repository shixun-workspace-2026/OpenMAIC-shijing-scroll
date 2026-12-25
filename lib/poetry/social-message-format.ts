import { chatSharePreview, readChatShare } from './chat-share';

export interface ParsedQuoteMessage {
  readonly author: string;
  readonly snippet: string;
  readonly body: string;
}

export interface ParsedImageMessage {
  readonly url: string;
  readonly width: number;
  readonly height: number;
}

export interface ParsedVoiceMessage {
  readonly url: string;
  readonly durationSec: number;
}

export interface ParsedPoemCardMessage {
  readonly title: string;
  readonly author: string;
  readonly excerpt: string;
  readonly href: string;
  readonly kind: 'poem' | 'work';
}

const IMAGE_TOKEN_RE = /^\[图片:(\/api\/poetry\/social\/media\/[a-zA-Z0-9_-]{8,64})\|(\d{1,5})x(\d{1,5})\]$/;
const VOICE_TOKEN_RE = /^\[语音:(\/api\/poetry\/social\/media\/[a-zA-Z0-9_-]{8,64})\|(\d{1,3})\]$/;
const QUOTE_TOKEN_RE = /^\[引用:([^|\r\n]{1,40})\|([^\r\n]{1,120})\]\n([\s\S]+)$/;

export function buildImageToken(url: string, width: number, height: number): string {
  return `[图片:${url}|${Math.max(1, Math.round(width))}x${Math.max(1, Math.round(height))}]`;
}

export function buildVoiceToken(url: string, durationSec: number): string {
  const sec = Math.min(60, Math.max(1, Math.round(durationSec)));
  return `[语音:${url}|${sec}]`;
}

export function buildQuoteMessage(author: string, snippet: string, body: string): string {
  const safeAuthor = author.replace(/[|\r\n\[\]]/g, ' ').trim().slice(0, 32) || '诗友';
  const safeSnippet = snippet.replace(/[\r\n\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `[引用:${safeAuthor}|${safeSnippet}]\n${body.trim()}`;
}

export function buildPoemCardMessage(input: {
  title: string;
  author?: string;
  excerpt?: string;
  href: string;
}): string {
  const title = input.title.replace(/[\r\n]/g, ' ').trim().slice(0, 80);
  const author = (input.author ?? '').replace(/[\r\n]/g, ' ').trim().slice(0, 40);
  const excerpt = (input.excerpt ?? '').replace(/[\r\n]/g, ' ').trim().slice(0, 80);
  const lines = [`《${title}》${author ? ` · ${author}` : ''}`];
  if (excerpt) lines.push(excerpt);
  lines.push(input.href);
  return lines.join('\n');
}

export function parseImageToken(text: string): ParsedImageMessage | null {
  const match = IMAGE_TOKEN_RE.exec(text.trim());
  if (!match) return null;
  return {
    url: match[1]!,
    width: Number(match[2]!),
    height: Number(match[3]!),
  };
}

export function parseVoiceToken(text: string): ParsedVoiceMessage | null {
  const match = VOICE_TOKEN_RE.exec(text.trim());
  if (!match) return null;
  return {
    url: match[1]!,
    durationSec: Number(match[2]!),
  };
}

export function parseQuoteMessage(text: string): ParsedQuoteMessage | null {
  const match = QUOTE_TOKEN_RE.exec(text);
  if (!match) return null;
  return {
    author: match[1]!,
    snippet: match[2]!,
    body: match[3]!,
  };
}

export function parsePoemCardMessage(text: string): ParsedPoemCardMessage | null {
  const lines = text.trim().split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 3) return null;
  const last = lines[lines.length - 1]!;
  const isPoem = /^\/poems\/cp-[a-f0-9]{24}$/.test(last);
  const isWork = /^\/plaza\/pub_[a-f0-9]{24}$/.test(last);
  if (!isPoem && !isWork) return null;
  const first = lines[0]!;
  const titleMatch = /^《([^》]+)》(?:\s*·\s*(.+))?$/.exec(first);
  if (!titleMatch) return null;
  return {
    title: titleMatch[1]!,
    author: titleMatch[2]?.trim() ?? '',
    excerpt: lines.length === 3 ? lines[1]! : '',
    href: last,
    kind: isPoem ? 'poem' : 'work',
  };
}

export function summarizeSocialMessage(text?: string | null, recalled?: boolean): string {
  if (recalled) return '[撤回了一条消息]';
  const trimmed = (text ?? '').trim();
  if (!trimmed) return '';
  if (parseImageToken(trimmed)) return '[图片]';
  const voice = parseVoiceToken(trimmed);
  if (voice) return `[语音 ${voice.durationSec}"]`;
  const quote = parseQuoteMessage(trimmed);
  if (quote) return summarizeSocialMessage(quote.body);
  if (readChatShare(trimmed).card) return chatSharePreview(trimmed);
  const card = parsePoemCardMessage(trimmed);
  if (card) return `[${card.kind === 'poem' ? '诗词卡' : '作品卡'}] 《${card.title}》`;
  return trimmed.replace(/\s+/g, ' ');
}

export function displayNameWithRemark(person: { displayName: string; remark?: string | null }): string {
  const remark = person.remark?.trim();
  return remark || person.displayName;
}
