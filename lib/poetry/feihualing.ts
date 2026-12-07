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

export interface FeihualingExternalMatch extends VerseResult {
  keys: string[];
}
export interface FeihualingResolver {
  lookupVerse?: (normalizedInput: string) => Promise<FeihualingExternalMatch | null>;
  lookupDeck?: (normalizedCommand: string) => Promise<FeihualingExternalMatch[]>;
}

const han = /^\p{Script=Han}+$/u;
const separator = /[，。！？、；,.!?;]+/u;
const characters: Readonly<Record<string, string>> = simplifiedCharacters;

export function extractOrderedClauses(paragraphs: readonly string[]): string[][] {
  const groups: string[][] = [];
  let complete: string[] = [];
  for (const paragraph of paragraphs) {
    for (const fragment of paragraph.split(/[，。；、！？：,.!?;:\r\n]/u)) {
      const clause = fragment.replace(/[\s“”‘’「」『』]/gu, '');
      if (!clause) continue;
      if (/^\p{Script=Han}{2,40}$/u.test(clause)) {
        complete.push(clause);
      } else {
        if (complete.length) groups.push(complete);
        complete = [];
      }
    }
  }
  if (complete.length) groups.push(complete);
  return groups;
}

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
  // Classic Han / Wei-Jin / Southern-Northern / Ming-Qing works outside the Tang-Song anthologies
  {
    title: '木兰诗',
    author: '佚名',
    lines: [
      '唧唧复唧唧', '木兰当户织', '不闻机杼声', '唯闻女叹息',
      '万里赴戎机', '关山度若飞', '朔气传金柝', '寒光照铁衣',
      '将军百战死', '壮士十年归', '雄兔脚扑朔', '雌兔眼迷离',
      '双兔傍地走', '安能辨我是雄雌',
    ],
    familiar: true,
  },
  {
    title: '七步诗',
    author: '曹植',
    lines: ['煮豆燃豆萁', '豆在釜中泣', '本是同根生', '相煎何太急'],
    familiar: true,
  },
  {
    title: '桃花庵歌',
    author: '唐寅',
    lines: [
      '桃花坞里桃花庵', '桃花庵下桃花仙', '桃花仙人种桃树', '又摘桃花卖酒钱',
      '别人笑我太疯癫', '我笑他人看不穿', '不见五陵豪杰墓', '无花无酒锄作田',
    ],
    familiar: true,
  },
  {
    title: '苔',
    author: '袁枚',
    lines: ['白日不到处', '青春恰自来', '苔花如米小', '也学牡丹开'],
    familiar: true,
  },
  {
    title: '木兰词·拟古决绝词柬友',
    author: '纳兰性德',
    lines: [
      '人生若只如初见', '何事秋风悲画扇', '等闲变却故人心', '却道故人心易变',
    ],
    familiar: true,
  },
  {
    title: '舟夜书所见',
    author: '查慎行',
    lines: ['月黑见渔灯', '孤光一点萤', '微微风簇浪', '散作满河星'],
    familiar: true,
  },
  {
    title: '潍县署中画竹呈年伯包大中丞括',
    author: '郑燮',
    lines: ['衙斋卧听萧萧竹', '疑是民间疾苦声', '些小吾曹州县吏', '一枝一叶总关情'],
    familiar: true,
  },
  {
    title: '赴戍登程口占示家人',
    author: '林则徐',
    lines: ['苟利国家生死以', '岂因祸福避趋之'],
    familiar: true,
  },
  {
    title: '己亥杂诗·其二百二十',
    author: '龚自珍',
    lines: ['九州生气恃风雷', '万马齐喑究可哀', '我劝天公重抖擞', '不拘一格降人才'],
    familiar: true,
  },
  {
    title: '观书',
    author: '于谦',
    lines: ['书卷多情似故人', '晨昏忧乐每相亲', '眼前直下三千字', '胸次全无一点尘'],
    familiar: true,
  },
  {
    title: '满江红·写怀',
    author: '岳飞',
    lines: [
      '怒发冲冠', '凭栏处', '潇潇雨歇', '抬望眼', '仰天长啸', '壮怀激烈',
      '三十功名尘与土', '八千里路云和月', '莫等闲', '白了少年头', '空悲切',
      '靖康耻', '犹未雪', '臣子恨', '何时灭', '驾长车', '踏破贺兰山缺',
      '壮志饥餐胡虏肉', '笑谈渴饮匈奴血', '待从头', '收拾旧山河', '朝天阙',
    ],
    familiar: true,
  },
  {
    title: '青玉案·元夕',
    author: '辛弃疾',
    lines: [
      '东风夜放花千树', '更吹落', '星如雨', '宝马雕车香满路',
      '凤箫声动', '玉壶光转', '一夜鱼龙舞', '蛾儿雪柳黄金缕',
      '笑语盈盈暗香去', '众里寻他千百度', '蓦然回首', '那人却在', '灯火阑珊处',
    ],
    familiar: true,
  },
];

export function normalizeLine(text: string) {
  return Array.from(text.normalize('NFKC').replace(/[\s\p{P}]/gu, ''))
    .map((char) => characters[char] ?? char)
    .join('');
}

export function canonicalLine(line: string) {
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

function mergeDecks(base: readonly Match[], extra: readonly FeihualingExternalMatch[]): Match[] {
  if (!extra.length) return [...base];
  const seen = new Set(base.flatMap((item) => item.keys));
  const merged = [...base];
  for (const item of extra) {
    if (item.keys.some((key) => seen.has(key))) continue;
    for (const key of item.keys) seen.add(key);
    merged.push(item);
  }
  return merged;
}

/**
 * Two-tier server turn handler:
 * 1. Fast static hot corpus (familiar classics + Tang/Song/Yuan/Pre-Qin core).
 * 2. Optional full-library PostgreSQL resolver fallback (300,000+ works) when a
 *    learner's verse or rare custom character isn't in the static snapshot.
 */
export async function applyTurnAsync(
  request: TurnRequest,
  resolver?: FeihualingResolver,
): Promise<TurnResponse> {
  const { action, round, used } = request;
  const selected = parseCommand(request.command);
  if (!selected) return { status: 'error', message: '请输入一个汉字作为令字。' };
  const command = normalizeLine(selected);
  let deck = deckFor(command);
  if (deck.length < roundLimit * 2 && resolver?.lookupDeck) {
    const extra = await resolver.lookupDeck(command);
    if (extra.length) deck = mergeDecks(deck, extra);
  }
  const totalRounds = Math.min(roundLimit, Math.floor(deck.length / 2));
  if (!totalRounds) {
    const message = deck.length
      ? `诗库中含「${command}」的诗句不足两句，请换一个令字。`
      : `诗库暂未收录含「${command}」的可用诗句，请换一个令字。`;
    return { status: 'error', message };
  }
  if (action === 'start') {
    const reply = opponent(deck, new Set(), 0);
    if (!reply) return { status: 'error', message: `诗库暂未收录含「${command}」的可用诗句，请换一个令字。` };
    return { status: 'start', command, totalRounds, reply };
  }
  if (round >= totalRounds) return { status: 'error', message: '本局已结束，可以重新开局。' };
  const taken = usedKeys(used);
  const nextReply = () =>
    round + 1 < totalRounds && firstUnused(deck, taken, 1)
      ? opponent(deck, taken, round + 1)
      : undefined;
  if (action === 'hint') {
    const match = firstUnused(deck, taken);
    if (!match) return { status: 'error', message: '本令字的可用诗句已用完，可换一个令字。' };
    const [line, author, title] = match.verse;
    const masked =
      (request.level ?? 1) === 2
        ? Array.from(line, (char, index) => (index < 2 || char === command ? char : '□')).join('')
        : undefined;
    return { status: 'hint', hint: { author, title, ...(masked ? { masked } : {}) } };
  }
  if (action === 'pass') {
    return {
      status: 'pass',
      reply: nextReply(),
    };
  }

  const rawInput = request.input ?? '';
  const normalized = normalizeLine(rawInput);
  if (!normalized) return { status: 'error', message: '请先写下一句诗。' };
  if (!normalized.includes(command)) {
    return { status: 'error', message: `这句没有「${command}」字，请换一句。` };
  }
  if (!han.test(normalized)) {
    return { status: 'error', message: '请只输入诗句正文，可带标点，无需写题目或作者。' };
  }

  let match: Match | undefined = lookup(rawInput);
  if (!match && resolver?.lookupVerse) {
    const fromDb = await resolver.lookupVerse(normalized);
    if (fromDb) match = fromDb;
  }
  if (!match) {
    return { status: 'error', message: '题库尚未收录这句或这个版本。可核对原文，也可查看提示。' };
  }
  if (match.keys.some((key) => taken.has(key)) || new Set(match.keys).size !== match.keys.length) {
    return { status: 'error', message: '这句中有已经用过的诗句，请换一句。' };
  }
  for (const key of match.keys) taken.add(key);
  return {
    status: 'answer',
    result: toResult(match),
    reply: nextReply(),
  };
}
