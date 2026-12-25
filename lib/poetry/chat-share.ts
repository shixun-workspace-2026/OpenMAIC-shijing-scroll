export type ChatShareKind = 'poem' | 'map' | 'biography' | 'work';
export interface ChatShareCard {
  version: 1;
  kind: ChatShareKind;
  title: string;
  subtitle: string;
  excerpt: string;
  href: string;
}

export const CHAT_FUNCTIONS: readonly { kind: ChatShareKind; name: string; description: string }[] = [
  { kind: 'poem', name: '诗词', description: '按诗名、作者或诗句找原诗' },
  { kind: 'map', name: '舆图', description: '分享地点、人生总路线或某个时期' },
  { kind: 'biography', name: '小传', description: '分享诗人小传或其中一句' },
  { kind: 'work', name: '作品', description: '选择自己的已发布作品' },
];
const PREFIX = '[诗境分享]';
const validText = (value: unknown, limit: number): value is string =>
  typeof value === 'string' && value.length <= limit;

/** Only known same-site destinations can become an interactive card. */
export function validChatShareCard(value: unknown): value is ChatShareCard {
  if (!value || typeof value !== 'object') return false;
  const card = value as ChatShareCard;
  if (card.version !== 1 || !validText(card.title, 100) || !card.title.trim() ||
      !validText(card.subtitle, 100) || !validText(card.excerpt, 220) || !validText(card.href, 1400) ||
      !card.href.startsWith('/') || card.href.startsWith('//') || /[\\\s\u0000-\u001f]/u.test(card.href)) return false;
  try {
    const url = new URL(card.href, 'https://shijing.invalid');
    if (url.origin !== 'https://shijing.invalid') return false;
    if (card.kind === 'poem') return /^\/poems\/cp-[a-f0-9]{24}$/.test(url.pathname) && !url.search;
    if (card.kind === 'work') return /^\/plaza\/pub_[a-f0-9]{24}$/.test(url.pathname) && !url.search;
    if (card.kind === 'biography') {
      const name = decodeURIComponent(url.pathname.slice('/poets/'.length));
      return /^\/poets\/[^/]+$/.test(url.pathname) && name.length <= 24 && !/[\/\\\u0000-\u001f]/u.test(name);
    }
    if (card.kind === 'map') {
      const allowed = new Set(['source', 'bioPlace', 'mode', 'poet', 'bioAuthor', 'dynasty', 'stop', 'journey', 'from', 'place', 'q', 'poemId', 'verse', 'verseIndex', 'title', 'author']);
      return url.pathname === '/map' && [...url.searchParams.keys()].every(key => allowed.has(key)) &&
        url.searchParams.get('source') === 'share' &&
        Boolean(url.searchParams.get('bioPlace') || url.searchParams.get('place') ||
          (url.searchParams.get('mode') === 'poet' && url.searchParams.get('poet')));
    }
  } catch { return false; }
  return false;
}

/** Keep existing text-only message transport, owner-scoped drafts and retry IDs. */
export function readChatShare(text: string): { text: string; card: ChatShareCard | null } {
  let card: ChatShareCard | null = null;
  const lines = text.split('\n').filter(line => {
    if (card || !line.startsWith(PREFIX)) return true;
    try {
      const parsed: unknown = JSON.parse(line.slice(PREFIX.length));
      if (validChatShareCard(parsed)) { card = parsed; return false; }
    } catch { /* Invalid or old messages remain readable as text. */ }
    return true;
  });
  return { text: lines.join('\n'), card };
}

export function writeChatShare(text: string, card: ChatShareCard | null): string {
  if (!card) return text;
  if (!validChatShareCard(card)) throw new Error('分享内容无效，请重新选择。');
  return `${text}${text ? '\n' : ''}${PREFIX}${JSON.stringify(card)}`;
}

export function chatSharePreview(text: string): string {
  const parts = readChatShare(text);
  const name = CHAT_FUNCTIONS.find(item => item.kind === parts.card?.kind)?.name;
  return [parts.card ? `[${name}] ${parts.card.title}` : '', parts.text.trim()].filter(Boolean).join(' · ');
}

export function chatMentionAt(text: string, caret: number) {
  const before = text.slice(0, caret);
  const start = before.lastIndexOf('@');
  if (start < 0 || /[A-Za-z0-9._%+\-/]/.test(before[start - 1] ?? '') || /\S+:\/\/\S*$/.test(before.slice(0, start))) return null;
  const query = before.slice(start + 1);
  return query.length <= 24 && !/[\s@]/u.test(query) ? { start, end: caret, query } : null;
}
