/**
 * 诗境内置诗歌目录及自定义诗文校验。
 *
 * 这里保存首页推荐作品、句子、注释和教学重点；这些数据只用于诗境产品展示与
 * 课程生成输入，不替代离线 poetry_library 中的完整诗词语料。
 */
export interface Poem {
  id: string;
  title: string;
  author: string;
  excerpt?: true;
  verses: readonly string[];
  notes: readonly string[];
  teachingFocus: string;
}

export interface CustomPoemInput {
  title: string;
  author?: string;
  text: string;
}

/** 校验用户录入的诗文，防止空标题、超长文本和不受控行数进入结构化课程生成。 */
export function customPoemFromInput(value: unknown): Poem {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid custom poem');
  const source = value as Record<string, unknown>;
  if (typeof source.title !== 'string' || !source.title.trim() || source.title.trim().length > 70) {
    throw new Error('Custom poem title must contain 1–70 characters');
  }
  if (
    source.author !== undefined &&
    (typeof source.author !== 'string' || source.author.trim().length > 70)
  ) {
    throw new Error('Custom poem author must contain at most 70 characters');
  }
  if (typeof source.text !== 'string' || !source.text.trim() || source.text.trim().length > 2000) {
    throw new Error('Custom poem text must contain 1–2000 characters');
  }
  const verses = source.text
    .trim()
    .split(/(?<=[，。！？；!?;])|\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  if (verses.length > 32) throw new Error('Custom poems support up to 32 lines per lesson');
  return {
    id: 'custom-poem',
    title: source.title.trim(),
    author: (source.author as string | undefined)?.trim() || '未署名',
    verses,
    notes: [],
    teachingFocus:
      '以用户核对的原文讲解意象、情感与表达。未提供的作者生平、时代背景与注释不能编造。',
  };
}

export const poems = [
  {
    id: 'fengqiao-yebo',
    title: '枫桥夜泊',
    author: '张继',
    verses: ['月落乌啼霜满天，', '江枫渔火对愁眠。', '姑苏城外寒山寺，', '夜半钟声到客船。'],
    notes: ['姑苏指苏州。', '渔火指渔船上的灯火。', '客船是旅人乘坐或夜宿的船。'],
    teachingFocus: '讲清月落、乌啼、渔火与钟声如何写出旅人的愁绪。',
  },
  {
    id: 'jingye-si',
    title: '静夜思',
    author: '李白',
    verses: ['床前明月光，', '疑是地上霜。', '举头望明月，', '低头思故乡。'],
    notes: ['疑在这里是以为、好像的意思。', '举头是抬头。'],
    teachingFocus: '讲清从望月到思乡的转折，以及「举头」「低头」的作用。',
  },
  {
    id: 'changhen-ge',
    title: '长恨歌',
    author: '白居易',
    excerpt: true,
    verses: [
      '临别殷勤重寄词，',
      '词中有誓两心知。',
      '七月七日长生殿，',
      '夜半无人私语时。',
      '在天愿作比翼鸟，',
      '在地愿为连理枝。',
      '天长地久有时尽，',
      '此恨绵绵无绝期。',
    ],
    notes: ['节选自全诗结尾。', '比翼鸟和连理枝都是相伴相守的意象。', '绝期指终结的时候。'],
    teachingFocus: '简述全诗情节以引入结尾，按叙事意义组织课堂，重点讲誓言与长恨。',
  },
] as const satisfies readonly Poem[];

export function findPoem(id: unknown): Poem | undefined {
  // 只匹配内置推荐作品；离线诗库中的作品由 poetry-library API 按数据库 ID 加载。
  return poems.find((poem) => poem.id === id);
}

export function poemCourseTitle(poem: Poem): string {
  return `《${poem.title}》${poem.excerpt ? '（节选）' : ''}`;
}

export function poemVerses(poem: Poem) {
  return poem.verses.map((text, index) => ({ id: `line-${index + 1}`, text }));
}
