import corpus from '@/data/feihualing-corpus.json';
import simplifiedCharacters from '@/data/feihualing-characters.json';
import {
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
  lookupDeck?: (
    normalizedCommand: string,
    taken: ReadonlySet<string>,
    limit: number,
  ) => Promise<FeihualingExternalMatch[]>;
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
      '唧唧复唧唧',
      '木兰当户织',
      '不闻机杼声',
      '唯闻女叹息',
      '万里赴戎机',
      '关山度若飞',
      '朔气传金柝',
      '寒光照铁衣',
      '将军百战死',
      '壮士十年归',
      '雄兔脚扑朔',
      '雌兔眼迷离',
      '双兔傍地走',
      '安能辨我是雄雌',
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
      '桃花坞里桃花庵',
      '桃花庵下桃花仙',
      '桃花仙人种桃树',
      '又摘桃花卖酒钱',
      '别人笑我太疯癫',
      '我笑他人看不穿',
      '不见五陵豪杰墓',
      '无花无酒锄作田',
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
    lines: ['人生若只如初见', '何事秋风悲画扇', '等闲变却故人心', '却道故人心易变'],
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
      '怒发冲冠',
      '凭栏处',
      '潇潇雨歇',
      '抬望眼',
      '仰天长啸',
      '壮怀激烈',
      '三十功名尘与土',
      '八千里路云和月',
      '莫等闲',
      '白了少年头',
      '空悲切',
      '靖康耻',
      '犹未雪',
      '臣子恨',
      '何时灭',
      '驾长车',
      '踏破贺兰山缺',
      '壮志饥餐胡虏肉',
      '笑谈渴饮匈奴血',
      '待从头',
      '收拾旧山河',
      '朝天阙',
    ],
    familiar: true,
  },
  {
    title: '青玉案·元夕',
    author: '辛弃疾',
    lines: [
      '东风夜放花千树',
      '更吹落',
      '星如雨',
      '宝马雕车香满路',
      '凤箫声动',
      '玉壶光转',
      '一夜鱼龙舞',
      '蛾儿雪柳黄金缕',
      '笑语盈盈暗香去',
      '众里寻他千百度',
      '蓦然回首',
      '那人却在',
      '灯火阑珊处',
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

function playedWorks(used: readonly string[]) {
  const works = new Set<string>();
  for (const input of used) {
    const match = lookup(input);
    if (match) works.add(`${match.verse[1]}|${match.verse[2]}`);
  }
  return works;
}

function firstUnusedHint(
  deck: readonly Match[],
  taken: ReadonlySet<string>,
  avoidWorks: ReadonlySet<string>,
) {
  if (avoidWorks.size > 0) {
    for (const item of deck) {
      if (item.keys.some((key) => taken.has(key))) continue;
      if (!avoidWorks.has(`${item.verse[1]}|${item.verse[2]}`)) return item;
    }
  }
  return firstUnused(deck, taken);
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

const verseNotFound = '题库尚未收录这句或这个版本。可核对原文，也可查看提示。';
const verseAlreadyUsed = '这句中有已经用过的诗句，请换一句。';

function validateVerse(command: Command, normalized: string) {
  if (!normalized) return '请先写下一句诗。';
  if (!normalized.includes(command)) return '这句没有「' + command + '」字，请换一句。';
  if (!han.test(normalized)) return '请只输入诗句正文，可带标点，无需写题目或作者。';
}

function checkVerse(command: Command, input: string, taken: ReadonlySet<string>) {
  const error = validateVerse(command, normalizeLine(input));
  if (error) return { error } as const;
  const match = lookup(input);
  if (!match) return { error: verseNotFound } as const;
  if (isRepeat(match, taken)) return { error: verseAlreadyUsed } as const;
  return { match } as const;
}

export function judgeVerse(command: Command, input: string, used: readonly VerseRecord[]) {
  const verdict = checkVerse(normalizeLine(command), input, usedKeys(used.map(([line]) => line)));
  return verdict.match ? { verse: verdict.match.verse } : { error: verdict.error };
}

function toResult({ verse, source }: Match): VerseResult {
  return { verse, ...(source ? { source } : {}) };
}

function makeHint(match: Match, command: Command, level: HintLevel): Hint {
  const [line, author, title] = match.verse;
  const masked =
    level === 2
      ? Array.from(line, (char, index) =>
          index < 2 || normalizeLine(char) === command ? char : '□',
        ).join('')
      : undefined;
  return { author, title, ...(masked ? { masked } : {}) };
}

function chooseReply(deck: readonly Match[], taken: ReadonlySet<string>) {
  // Leave a familiar answer for the learner.
  return firstUnused(deck, taken, 7) ?? firstUnused(deck, taken, 1);
}

export function openingFor(command: Command) {
  const deck = deckFor(normalizeLine(command));
  const opener = chooseReply(deck, new Set()) ?? deck[0];
  if (!opener) throw new Error('Missing Flying Flower deck for ' + command);
  return toResult(opener);
}

function noVerses(command: Command): TurnResponse {
  return {
    status: 'error',
    message: '诗库暂未收录含「' + command + '」的可用诗句，请换一个令字。',
  };
}

function isRepeat(match: Match, taken: ReadonlySet<string>) {
  return match.keys.some((key) => taken.has(key)) || new Set(match.keys).size !== match.keys.length;
}

function addUsed(match: Match, taken: Set<string>) {
  for (const key of match.keys) taken.add(key);
}

function responseForMove(
  match: Match | undefined,
  next: { reply?: Match; unavailable?: boolean },
): TurnResponse {
  const opponent = {
    ...(next.reply ? { reply: toResult(next.reply) } : {}),
    ...(next.unavailable ? { replyUnavailable: true } : {}),
  };
  return match
    ? { status: 'answer', result: toResult(match), ...opponent }
    : { status: 'pass', ...opponent };
}

export function applyTurn(request: TurnRequest): TurnResponse {
  const selected = parseCommand(request.command);
  if (!selected) return { status: 'error', message: '请输入一个汉字作为令字。' };
  const command = normalizeLine(selected);
  const taken = usedKeys(request.action === 'start' ? [] : request.used);
  const deck = deckFor(command);
  if (request.action === 'start') {
    if (!deck.length) return noVerses(selected);
    const reply = chooseReply(deck, taken);
    return { status: 'start', command: selected, ...(reply ? { reply: toResult(reply) } : {}) };
  }
  if (request.action === 'hint') {
    const hint = firstUnusedHint(deck, taken, playedWorks(request.used));
    return hint
      ? { status: 'hint', hint: makeHint(hint, command, request.level ?? 1) }
      : { status: 'error', message: '暂时没有新的提示，可以继续接句或重开本令。' };
  }
  if (request.action === 'pass')
    return responseForMove(undefined, { reply: chooseReply(deck, taken) });

  const verdict = checkVerse(command, request.input ?? '', taken);
  if (!verdict.match) return { status: 'error', message: verdict.error };
  addUsed(verdict.match, taken);
  return responseForMove(verdict.match, { reply: chooseReply(deck, taken) });
}

async function findTurnCandidates(
  command: Command,
  taken: ReadonlySet<string>,
  resolver?: FeihualingResolver,
  hintOnly = false,
  avoidWorks?: ReadonlySet<string>,
): Promise<{ hint?: Match; reply?: Match; unavailable?: boolean }> {
  const deck = deckFor(command);
  const hint = avoidWorks ? firstUnusedHint(deck, taken, avoidWorks) : firstUnused(deck, taken);
  if (hintOnly && hint) return { hint };

  const reply = chooseReply(deck, taken);
  if (reply || !resolver?.lookupDeck) return { hint, reply };

  // Reserve the first candidate for the learner, even when looking up more verses.
  const excluded = new Set([...taken, ...(hint?.keys ?? [])]);
  try {
    const extra = await resolver.lookupDeck(command, excluded, hintOnly || hint ? 1 : 2);
    return { hint: hint ?? extra[0], reply: hint ? extra[0] : extra[1] };
  } catch {
    return { hint, unavailable: true };
  }
}

export async function applyTurnAsync(
  request: TurnRequest,
  resolver?: FeihualingResolver,
): Promise<TurnResponse> {
  if (!resolver) return applyTurn(request);
  const selected = parseCommand(request.command);
  if (!selected) return { status: 'error', message: '请输入一个汉字作为令字。' };
  const command = normalizeLine(selected);
  const taken = usedKeys(request.action === 'start' ? [] : request.used);

  if (request.action === 'start') {
    const { hint, reply, unavailable } = await findTurnCandidates(command, taken, resolver);
    if (!hint) {
      return unavailable
        ? { status: 'error', message: '诗库暂时无法查询，请重试。' }
        : noVerses(selected);
    }
    return {
      status: 'start',
      command: selected,
      ...(reply ? { reply: toResult(reply) } : {}),
      ...(unavailable ? { replyUnavailable: true } : {}),
    };
  }
  if (request.action === 'hint') {
    const { hint, unavailable } = await findTurnCandidates(
      command,
      taken,
      resolver,
      true,
      playedWorks(request.used),
    );
    if (hint) return { status: 'hint', hint: makeHint(hint, command, request.level ?? 1) };
    return {
      status: 'error',
      message: unavailable
        ? '诗库暂时无法查询，请重试。'
        : '暂时没有新的提示，可以继续接句或重开本令。',
    };
  }
  if (request.action === 'pass') {
    return responseForMove(undefined, await findTurnCandidates(command, taken, resolver));
  }

  const rawInput = request.input ?? '';
  const normalized = normalizeLine(rawInput);
  const error = validateVerse(command, normalized);
  if (error) return { status: 'error', message: error };

  let match = lookup(rawInput);
  try {
    if (!match) match = (await resolver.lookupVerse?.(normalized)) ?? undefined;
  } catch {
    return { status: 'error', message: '诗库暂时无法核验这句，请重试。' };
  }
  if (!match) return { status: 'error', message: verseNotFound };
  if (isRepeat(match, taken)) return { status: 'error', message: verseAlreadyUsed };
  addUsed(match, taken);

  return responseForMove(match, await findTurnCandidates(command, taken, resolver));
}
