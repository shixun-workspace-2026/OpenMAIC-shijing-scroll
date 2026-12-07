import corpus from '@/data/feihualing-corpus.json';
import simplifiedCharacters from '@/data/feihualing-characters.json';
import {
  roundLimit,
  parseCommand,
  type Command,
  type Hint,
  type HintLevel,
  type TurnRequest,
  type TurnResponse,
  type VerseRecord,
  type VerseResult,
} from './feihualing-shared';

export { commands, type Command, type VerseRecord } from './feihualing-shared';

interface Work {
  title: string;
  author: string;
  lines: string[];
  familiar: boolean;
  source?: string;
}
interface Position {
  work: Work;
  start: number;
  keys: string[];
}
interface Match extends VerseResult {
  keys: string[];
}

const han = /^\p{Script=Han}+$/u;
const separator = /[，。！？、；,.!?;]+/u;
const characters: Readonly<Record<string, string>> = simplifiedCharacters;

// Keep attested alternate versions together when checking whether a line has been used.
const aliases = new Map([
  ['举头望山月', '举头望明月'],
  ['床前看月光', '床前明月光'],
  ['树荫照水爱晴柔', '树阴照水爱晴柔'],
  ['惟见长江天际流', '唯见长江天际流'],
  ['春风自绿江南岸', '春风又绿江南岸'],
  ['钟山祇隔数重山', '钟山只隔数重山'],
  ['吾家洗砚池头树', '我家洗砚池头树'],
  ['个个花开淡墨痕', '朵朵花开淡墨痕'],
  ['只流清气满干坤', '只留清气满干坤'],
]);

const openingWorks: Work[] = [
  {
    title: '静夜思',
    author: '李白',
    lines: ['床前明月光', '疑是地上霜', '举头望明月', '低头思故乡'],
    familiar: true,
    source: 'https://zh.wikisource.org/wiki/靜夜思',
  },
];

export function normalizeLine(text: string) {
  return Array.from(text.normalize('NFKC').replace(/[\s\p{P}]/gu, ''))
    .map((char) => characters[char] ?? char)
    .join('');
}

function canonicalLine(line: string) {
  return aliases.get(line) ?? line;
}

const corpusSource =
  'https://github.com/chinese-poetry/chinese-poetry/blob/b8594f81a89752241442f2ce267d6f66f96704ee/';

function verseResult({ work, start }: Position, length = 1): VerseResult {
  const source = work.source?.startsWith('https://')
    ? work.source
    : work.source && corpusSource + work.source.split('/').map(encodeURIComponent).join('/');
  return {
    verse: [work.lines.slice(start, start + length).join('，'), work.author, work.title],
    ...(source ? { source } : {}),
  };
}

function matchesFor(works: readonly Work[]) {
  const lines = new Map<string, Position[]>();
  for (const work of works) {
    const keys = work.lines.map(normalizeLine);
    keys.forEach((key, start) => {
      if (!key || !han.test(key)) return;
      const position = { work, start, keys };
      const entries = lines.get(key);
      if (entries) entries.push(position);
      else lines.set(key, [position]);
    });
  }
  return lines;
}

let lineIndex: ReturnType<typeof matchesFor> | undefined;
const decks = new Map<Command, Match[]>();
const maximumCachedDecks = 32;

function getLineIndex() {
  if (!lineIndex) {
    const familiar = corpus.records.filter((work) => work.familiar);
    const extended = corpus.records.filter((work) => !work.familiar);
    lineIndex = matchesFor([...openingWorks, ...familiar, ...extended]);
  }
  return lineIndex;
}

function usedKeys(used: readonly string[]) {
  return new Set(
    used
      .flatMap((input) => input.split(separator))
      .map(normalizeLine)
      .map(canonicalLine)
      .filter(Boolean),
  );
}

function findSpans(text: string): Match | undefined {
  const index = getLineIndex();
  // Prefer a complete attested line, even when the same characters can be read as two lines.
  for (let end = text.length; end > 0; end -= 1) {
    const prefix = text.slice(0, end);
    for (const entry of index.get(prefix) ?? []) {
      const { start, keys } = entry;
      let match = '';
      for (let offset = 0; offset < 4; offset += 1) {
        const next = keys[start + offset];
        if (!next || !han.test(next)) break;
        match += next;
        if (!text.startsWith(match)) break;
        if (match === text) {
          return {
            ...verseResult(entry, offset + 1),
            keys: keys.slice(start, start + offset + 1).map(canonicalLine),
          };
        }
      }
    }
  }
}

function lookup(input: string): Match | undefined {
  const spelling = normalizeLine(input);
  const original = findSpans(spelling);
  if (original) return original;
  // Alternate spellings are attested whole phrases, never approximate matches.
  let canonical = spelling;
  for (const [variant, standard] of aliases) canonical = canonical.replaceAll(variant, standard);
  if (canonical === spelling) return;
  const match = findSpans(canonical);
  if (!match) return;
  const [standard, author, title] = match.verse;
  let offset = 0;
  const clauses = standard.split('，').map((line) => {
    const start = offset;
    offset += line.length;
    return spelling.slice(start, offset);
  });
  return { ...match, verse: [clauses.join('，'), author, title] };
}

function deckFor(command: Command) {
  const previous = decks.get(command);
  if (previous) return previous;
  const seen = new Set<string>();
  const deck: Match[] = [];
  for (const [line, entries] of getLineIndex()) {
    const key = canonicalLine(line);
    if (!line.includes(command) || seen.has(key) || line.length < 4 || line.length > 16) continue;
    seen.add(key);
    deck.push({ ...verseResult(entries[0]), keys: [key] });
  }
  if (decks.size >= maximumCachedDecks) {
    const oldest = decks.keys().next();
    if (!oldest.done) decks.delete(oldest.value);
  }
  decks.set(command, deck);
  return deck;
}

function firstUnused(deck: readonly Match[], taken: ReadonlySet<string>, skip = 0) {
  for (const item of deck) {
    if (item.keys.some((key) => taken.has(key))) continue;
    if (skip === 0) return item;
    skip -= 1;
  }
}

export function availableVerses(command: Command, used: readonly VerseRecord[]) {
  const taken = usedKeys(used.map(([line]) => line));
  return deckFor(normalizeLine(command))
    .filter(({ keys }) => keys.every((key) => !taken.has(key)))
    .map(({ verse }) => verse);
}

function checkVerse(command: Command, input: string, taken: ReadonlySet<string>) {
  const normalized = normalizeLine(input);
  if (!normalized) return { error: '请先写下一句诗。' } as const;
  if (!normalized.includes(command))
    return { error: `这句没有「${command}」字，请换一句。` } as const;
  if (!han.test(normalized))
    return { error: '请只输入诗句正文，可带标点，无需写题目或作者。' } as const;
  const match = lookup(input);
  if (!match) return { error: '题库尚未收录这句或这个版本。可核对原文，也可查看提示。' } as const;
  if (match.keys.some((key) => taken.has(key)) || new Set(match.keys).size !== match.keys.length) {
    return { error: '这句中有已经用过的诗句，请换一句。' } as const;
  }
  return { match } as const;
}

export function judgeVerse(command: Command, input: string, used: readonly VerseRecord[]) {
  const verdict = checkVerse(normalizeLine(command), input, usedKeys(used.map(([line]) => line)));
  return verdict.match ? { verse: verdict.match.verse } : { error: verdict.error };
}

function toResult({ verse, source }: Match): VerseResult {
  return { verse, ...(source ? { source } : {}) };
}

function hintFor(command: Command, taken: ReadonlySet<string>, level: HintLevel): Hint | undefined {
  const match = firstUnused(deckFor(command), taken);
  if (!match) return;
  const [line, author, title] = match.verse;
  const masked =
    level === 2
      ? Array.from(line, (char, index) => (index < 2 || char === command ? char : '□')).join('')
      : undefined;
  return { author, title, ...(masked ? { masked } : {}) };
}

function opponent(deck: readonly Match[], taken: ReadonlySet<string>, round: number) {
  // Reserve the most familiar opening answers for the learner and vary consecutive turns.
  const item = firstUnused(deck, taken, 7 + round * 2) ?? firstUnused(deck, taken);
  return item ? toResult(item) : undefined;
}

export function openingFor(command: Command) {
  const reply = opponent(deckFor(normalizeLine(command)), new Set(), 0);
  if (!reply) throw new Error(`Missing Flying Flower deck for ${command}`);
  return reply;
}

export function applyTurn(request: TurnRequest): TurnResponse {
  const { action, round, used } = request;
  const selected = parseCommand(request.command);
  if (!selected) return { status: 'error', message: '请输入一个汉字作为令字。' };
  const command = normalizeLine(selected);
  const deck = deckFor(command);
  const totalRounds = Math.min(roundLimit, Math.floor(deck.length / 2));
  if (!totalRounds) {
    const message = deck.length
      ? `诗库中含「${command}」的诗句不足两句，请换一个令字。`
      : `诗库暂未收录含「${command}」的可用诗句，请换一个令字。`;
    return { status: 'error', message };
  }
  if (action === 'start') {
    return { status: 'start', command, totalRounds, reply: openingFor(command) };
  }
  if (round >= totalRounds) return { status: 'error', message: '本局已结束，可以重新开局。' };
  const taken = usedKeys(used);
  // Leave at least one unused answer for the learner after the next opening line.
  const nextReply = () =>
    round + 1 < totalRounds && firstUnused(deck, taken, 1)
      ? opponent(deck, taken, round + 1)
      : undefined;
  if (action === 'hint') {
    const hint = hintFor(command, taken, request.level ?? 1);
    return hint
      ? { status: 'hint', hint }
      : { status: 'error', message: '本令字的可用诗句已用完，可换一个令字。' };
  }
  if (action === 'pass') {
    return {
      status: 'pass',
      reply: nextReply(),
    };
  }
  const verdict = checkVerse(command, request.input ?? '', taken);
  if (!verdict.match) return { status: 'error', message: verdict.error };
  for (const key of verdict.match.keys) taken.add(key);
  return {
    status: 'answer',
    result: toResult(verdict.match),
    reply: nextReply(),
  };
}
