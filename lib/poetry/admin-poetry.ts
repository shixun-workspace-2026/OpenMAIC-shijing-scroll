export const ADMIN_POETRY_SOURCE = 'admin-manual' as const;

export const COMMON_DYNASTIES = [
  '先秦',
  '汉',
  '汉末',
  '魏晋',
  '南北朝',
  '隋',
  '唐',
  '五代',
  '宋',
  '金',
  '元',
  '明',
  '清',
  '近现代',
] as const;

export const COMMON_GENRES = ['诗', '词', '曲', '赋', '乐府', '古风', '文'] as const;

export type AdminPoetrySourceFilter = 'all' | 'manual' | 'corpus';

export interface AdminPoemRecord {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly dynasty: string;
  readonly genre: string;
  readonly collection: string;
  readonly paragraphs: readonly string[];
  readonly sourcePath: string;
  readonly isManual: boolean;
}

export interface AdminPoetryStats {
  readonly total: number;
  readonly manualCount: number;
  readonly dynastyCount: number;
  readonly dynasties: readonly { readonly name: string; readonly count: number }[];
  readonly genres: readonly { readonly name: string; readonly count: number }[];
}

export interface AdminPoetryListResult {
  readonly items: readonly AdminPoemRecord[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly stats: AdminPoetryStats;
}

export interface AdminPoemInput {
  readonly title: string;
  readonly author: string;
  readonly dynasty: string;
  readonly genre: string;
  readonly collection?: string;
  readonly paragraphs: readonly string[];
  readonly authorBio?: string;
}

export interface BatchParseResult {
  readonly items: AdminPoemInput[];
  readonly errors: string[];
}

export function normalizeParagraphLines(input: string | readonly string[]): string[] {
  const rawLines = Array.isArray(input) ? input : String(input).split(/\r?\n/);
  return rawLines
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function defaultCollectionFor(dynasty: string, genre: string): string {
  const cleanDynasty = dynasty.trim();
  const cleanGenre = genre.trim() || '诗';
  if (!cleanDynasty) return `补录${cleanGenre}`;
  return `${cleanDynasty}${cleanGenre}`;
}

export const BATCH_TEXT_SAMPLE = `标题：石灰吟
作者：于谦
朝代：明
体裁：诗
部类：明诗
正文：
千锤万凿出深山，烈火焚烧若等闲。
粉骨碎身浑不怕，要留清白在人间。
---
标题：临江仙·滚滚长江东逝水
作者：杨慎
朝代：明
体裁：词
部类：明词
正文：
滚滚长江东逝水，浪花淘尽英雄。
是非成败转头空。
青山依旧在，几度夕阳红。
白发渔樵江渚上，惯看秋月春风。
一壶浊酒喜相逢。
古今多少事，都付笑谈中。`;

function coerceJsonEntry(entry: unknown, index: number): { item?: AdminPoemInput; error?: string } {
  if (!entry || typeof entry !== 'object') {
    return { error: `第 ${index + 1} 条不是合法对象` };
  }
  const rec = entry as Record<string, unknown>;
  const title = typeof rec.title === 'string' ? rec.title.trim() : '';
  const author = typeof rec.author === 'string' ? rec.author.trim() : '';
  const dynasty = typeof rec.dynasty === 'string' ? rec.dynasty.trim() : '';
  const genre = typeof rec.genre === 'string' && rec.genre.trim() ? rec.genre.trim() : '诗';
  const collection =
    typeof rec.collection === 'string' && rec.collection.trim()
      ? rec.collection.trim()
      : defaultCollectionFor(dynasty, genre);
  const authorBio = typeof rec.authorBio === 'string' ? rec.authorBio.trim() : '';

  const rawParagraphs = Array.isArray(rec.paragraphs)
    ? rec.paragraphs.map((item) => String(item ?? ''))
    : typeof rec.paragraphs === 'string'
      ? rec.paragraphs
      : typeof rec.content === 'string'
        ? rec.content
        : [];
  const paragraphs = normalizeParagraphLines(rawParagraphs);

  if (!title) return { error: `第 ${index + 1} 条缺少诗题（title）` };
  if (!author) return { error: `第 ${index + 1} 条《${title}》缺少作者（author）` };
  if (!dynasty) return { error: `第 ${index + 1} 条《${title}》缺少朝代（dynasty）` };
  if (paragraphs.length === 0) return { error: `第 ${index + 1} 条《${title}》缺少正文（paragraphs）` };

  return {
    item: {
      title,
      author,
      dynasty,
      genre,
      collection,
      paragraphs,
      ...(authorBio ? { authorBio } : {}),
    },
  };
}

/**
 * Parse batch poetry import text in either JSON array format or simple key-value blocks
 * separated by `---` lines.
 */
export function parseBatchPoetryInput(raw: string): BatchParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { items: [], errors: ['请输入要导入的诗词内容。'] };
  }

  // 1. JSON array or single JSON object
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const items: AdminPoemInput[] = [];
      const errors: string[] = [];
      list.forEach((entry, index) => {
        const res = coerceJsonEntry(entry, index);
        if (res.item) items.push(res.item);
        else if (res.error) errors.push(res.error);
      });
      return { items, errors };
    } catch {
      return { items: [], errors: ['JSON 格式解析失败，请检查括号与逗号。'] };
    }
  }

  // 2. Simple structured text blocks separated by `---`
  const blocks = trimmed
    .split(/\r?\n\s*-{3,}\s*\r?\n/g)
    .map((block) => block.trim())
    .filter(Boolean);

  const items: AdminPoemInput[] = [];
  const errors: string[] = [];

  blocks.forEach((block, index) => {
    let title = '';
    let author = '';
    let dynasty = '';
    let genre = '诗';
    let collection = '';
    let authorBio = '';
    const bodyLines: string[] = [];
    let inBody = false;

    for (const rawLine of block.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (!inBody) {
        const match = line.match(/^(标题|诗题|题名|作者|诗人|朝代|体裁|部类|集别|简介|诗人简介|正文|内容)\s*[：:]\s*(.*)$/);
        if (match) {
          const [, key, value] = match;
          const val = value.trim();
          if (key === '标题' || key === '诗题' || key === '题名') title = val;
          else if (key === '作者' || key === '诗人') author = val;
          else if (key === '朝代') dynasty = val;
          else if (key === '体裁') genre = val || '诗';
          else if (key === '部类' || key === '集别') collection = val;
          else if (key === '简介' || key === '诗人简介') authorBio = val;
          else if (key === '正文' || key === '内容') {
            inBody = true;
            if (val) bodyLines.push(val);
          }
          continue;
        }
        // Once metadata is present, any unlabeled line starts the body
        if (title || author) {
          inBody = true;
          bodyLines.push(line);
        }
      } else {
        bodyLines.push(line);
      }
    }

    const paragraphs = normalizeParagraphLines(bodyLines);
    if (!title) {
      errors.push(`第 ${index + 1} 段缺少「标题：」`);
      return;
    }
    if (!author) {
      errors.push(`第 ${index + 1} 段《${title}》缺少「作者：」`);
      return;
    }
    if (!dynasty) {
      errors.push(`第 ${index + 1} 段《${title}》缺少「朝代：」`);
      return;
    }
    if (paragraphs.length === 0) {
      errors.push(`第 ${index + 1} 段《${title}》缺少正文诗句`);
      return;
    }

    items.push({
      title,
      author,
      dynasty,
      genre,
      collection: collection || defaultCollectionFor(dynasty, genre),
      paragraphs,
      ...(authorBio ? { authorBio } : {}),
    });
  });

  return { items, errors };
}
