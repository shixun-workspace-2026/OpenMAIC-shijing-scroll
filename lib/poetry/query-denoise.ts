import { normalizePoetryQuery } from './normalize-query';

export interface OralQueryExtraction {
  cleaned: string;
  changed: boolean;
  isThematic: boolean;
  /** Extracted poem title when explicitly wrapped in 《...》 */
  titleHint?: string;
  /** Unverified candidate author prefix before 《...》; server verifies against author DB */
  candidateAuthor?: string;
}

const THEMATIC_OR_QUESTION_RE =
  /(描写|描绘|形容|表达|抒发|体现|表现|关于|有关|适合|推荐|介绍|有哪些|有什么|哪首|哪个|哪位|为什么|为何|怎么|区别|不同|对比|悲伤|忧伤|伤感|惆怅|凄凉|孤独|豪放|婉约|乐观|豁达|思乡|思念|怀古|咏史|送别|离别|边塞|田园|山水|爱国|爱情|闺怨|咏物|惜春|伤秋|羁旅|悼亡|题画|哲理|讽喻|忧国|隐逸|必背|小学生|初中|高中|中考|高考|意象|意境|风格|主题|情绪|气氛|季节|春天|夏天|秋天|冬天|中秋|端午|重阳|春节|除夕|被称为|诗仙|诗圣|诗佛|诗鬼|词圣|那首|这首讲)/u;

/**
 * Explicit modern literary genre/theme category phrases such as:
 * "边塞诗", "山水田园诗", "送别诗", "豪放词", "唐代边塞诗", "秋天的古诗", "写月亮的诗".
 * These should always go straight to AI semantic search rather than getting
 * trapped by an incidental body/footnote match in the corpus.
 */
const EXPLICIT_GENRE_THEME_RE =
  /^(?:(?:[\u4e00-\u9fff]{0,4}(?:边塞|田园|山水|爱国|爱情|闺怨|咏物|惜春|伤秋|怀古|咏史|送别|离别|思乡|思念|豪放|婉约|羁旅|悼亡|题画|哲理|讽喻|忧国|隐逸|咏怀|战争|征战|写景|抒情|写月|咏月|咏梅|咏竹|咏菊|咏雪|咏柳|春景|秋景|冬景|夏景|春天|夏天|秋天|冬天|中秋|端午|重阳|春节|除夕|悲伤|忧伤|伤感|孤独|励志|豁达|乐观|必背)[\u4e00-\u9fff]{0,4})|(?:(?:写|咏|赞|叹|描)[\u4e00-\u9fff]{1,10}的))(?:古)?(?:诗词|诗作|作品|诗|词|曲)$/u;

const LEADING_FILLER_RE =
  /^(?:我想读|我想听|我想学|我想找|我想看|我想要|我要读|我要看|我要听|我要找|请帮我|帮我查|帮我找|帮我搜|给我查|给我找|给我看|给我读|查一查|找一找|搜一搜|读一读|听一听|看一看|找一下|搜一下|查一下|看一下|听一下|读一下|做一个|来一个|来一首|来一篇|有没有|能不能|可不可以|麻烦|帮我|给我|替我|为我|我想|我要|想看|想听|想读|想学|想找|搜索|查找|寻找|查询|看看|打开|播放|进入|生成|制作|推荐|背一首|朗诵|可以|能否|请问|一下|请)+/u;

const LEADING_AUTHOR_ROLE_RE =
  /^(?:先秦|两汉|汉代|魏晋|南北朝|唐代|唐朝|宋代|宋朝|元代|元朝|明代|明朝|清代|清朝|古代)?(?:著名|知名|大)?(?:诗人|词人|作家|作者)/u;

const TRAILING_AUTHOR_CONNECTOR_RE = /(?:所写|所作|所著|写的|作的|做的|著的|填的|赋的|的)+$/u;

const LEADING_MEASURE_RE = /^(?:一个|一首|一篇|一段|一部|一份|那个|这个|那首|这首|关于|有关)/u;

const TRAILING_SUFFIX_RE =
  /(?:的可视化版|可视化版|的可视版|可视化|可视版|的视频课|的视频版|视频版|视频课|的视频|视频|的课堂版|课堂版|的课堂|课堂|的诗课|诗课|的微课|微课|的课件|课件|的讲解|讲解|的赏析|赏析|的鉴赏|鉴赏|的动画|动画|的朗诵|朗诵|的朗读|朗读|的配乐|的译文|译文|的翻译|翻译|的注释|注释|的原文|原文|的全诗|全诗|的全文|全文|的版本|版本|这首诗|这首词|那首诗|那首词|这首|那首|版|吗|呢|呀|吧|啊)+$/u;

const TRAILING_PARTICLE_RE = /(?:的|啊|呢|吧|呀)+$/u;

export function isExplicitGenreThemeQuery(rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed || /[《》]/u.test(trimmed)) return false;
  return EXPLICIT_GENRE_THEME_RE.test(trimmed);
}

/**
 * Detect whether a user query is a thematic/mood/imagery description or
 * an open-ended question rather than a literal title/author/verse lookup.
 */
export function looksLikeThemeOrQuestion(rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return false;
  if (/[？?]/u.test(trimmed)) return true;
  if (EXPLICIT_GENRE_THEME_RE.test(trimmed)) return true;
  if (THEMATIC_OR_QUESTION_RE.test(trimmed)) return true;
  // Long conversational queries (>= 10 chars) without classical punctuation
  // and containing descriptive "的" clauses are usually natural language.
  if (
    trimmed.length >= 10 &&
    !/[，。！？；]/u.test(trimmed) &&
    /(写[\u4e00-\u9fff]{1,12}的(?:诗|词|曲|古诗|诗词|作品)|关于[\u4e00-\u9fff]+的|像[\u4e00-\u9fff]+一样)/u.test(
      trimmed,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Decide whether a formal search should use AI semantic understanding instead of
 * returning literal DB matches. Preserves real poem title/author lookups (such as
 * "闺怨", "送别", "赤壁怀古") while routing genre/theme queries ("边塞诗",
 * "山水田园诗") and thematic descriptions whose literal hits only matched body
 * footnotes directly to semantic search.
 */
export function shouldPreferSemanticSearch(
  rawQuery: string,
  literal?: { total: number; poems: Array<{ title: string; author: string }> },
): boolean {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 3) return false;
  if (/[《》]/u.test(trimmed)) {
    return Boolean(literal && literal.total === 0);
  }
  if (isExplicitGenreThemeQuery(trimmed)) return true;
  if (literal && literal.total === 0) return true;
  if (!looksLikeThemeOrQuestion(trimmed)) return false;
  if (!literal || literal.poems.length === 0) return true;

  const normQuery = normalizePoetryQuery(trimmed);
  if (!normQuery) return false;
  const hasTitleOrAuthorMatch = literal.poems.some((poem) => {
    const normTitle = normalizePoetryQuery(poem.title);
    const normAuthor = normalizePoetryQuery(poem.author);
    return (
      (normTitle.length > 0 &&
        (normTitle.includes(normQuery) || (normTitle.length >= 2 && normQuery.includes(normTitle)))) ||
      (normAuthor.length > 0 && normAuthor === normQuery)
    );
  });
  return !hasTitleOrAuthorMatch;
}

/**
 * Lightweight local denoising for spoken poem requests like:
 * - "我想看一个水调歌头的可视版" -> "水调歌头"
 * - "帮我找一下苏轼写的水调歌头视频课" -> "苏轼 水调歌头"
 * - "有没有《枫桥夜泊》的讲解" -> "枫桥夜泊"
 *
 * Returns `isThematic: true, changed: false` for descriptive/thematic queries
 * so they flow straight into AI semantic understanding instead of losing nuance.
 */
export function extractOralPoetryQuery(rawQuery: string): OralQueryExtraction {
  const original = rawQuery.trim();
  if (!original) return { cleaned: '', changed: false, isThematic: false };

  // If the user explicitly wrapped a poem title in book-title marks 《...》,
  // strip leading spoken request phrases & trailing connectors from the prefix
  // (bounded loop anchored at ^), and pass any remaining 2–4 CJK token as a
  // candidate author for DB verification rather than trusting it blindly.
  const guillemet = original.match(/《([^《》]{2,32})》/u);
  if (guillemet?.[1]) {
    const title = guillemet[1].trim();
    let before = original
      .slice(0, guillemet.index ?? 0)
      .replace(/[，。！？、；：!?,;:\s]+/gu, ' ')
      .trim()
      .replace(TRAILING_AUTHOR_CONNECTOR_RE, '')
      .trim();

    for (let i = 0; i < 4 && before; i++) {
      const prev = before;
      before = before
        .replace(LEADING_FILLER_RE, '')
        .trim()
        .replace(LEADING_MEASURE_RE, '')
        .trim()
        .replace(LEADING_AUTHOR_ROLE_RE, '')
        .trim();
      if (before === prev) break;
    }

    before = before.replace(TRAILING_AUTHOR_CONNECTOR_RE, '').trim();
    const tokens = before.split(/\s+/u).filter(Boolean);
    const tail = tokens[tokens.length - 1] ?? '';
    const candidateAuthor = /^[\u4e00-\u9fff]{2,4}$/u.test(tail) ? tail : undefined;
    const cleaned = candidateAuthor ? `${candidateAuthor} ${title}` : title;
    const changed =
      normalizePoetryQuery(cleaned) !== normalizePoetryQuery(original) || Boolean(candidateAuthor);
    return {
      cleaned,
      changed,
      isThematic: false,
      titleHint: title,
      ...(candidateAuthor ? { candidateAuthor } : {}),
    };
  }

  if (looksLikeThemeOrQuestion(original)) {
    return { cleaned: original, changed: false, isThematic: true };
  }

  let text = original.replace(/[，。！？、；：!?,;:]+/gu, ' ').trim();
  for (let i = 0; i < 4; i++) {
    const prev = text;
    text = text.replace(LEADING_FILLER_RE, '').trim();
    text = text.replace(LEADING_MEASURE_RE, '').trim();
    text = text.replace(TRAILING_SUFFIX_RE, '').trim();
    text = text.replace(TRAILING_PARTICLE_RE, '').trim();
    if (text === prev) break;
  }

  // Turn "苏轼写的水调歌头" / "李白的静夜思" into space-separated terms "苏轼 水调歌头"
  text = text
    .replace(/([\u4e00-\u9fff]{2,4}?)(?:所写|所作|写的|作的|做的)([\u4e00-\u9fff]{2,})/gu, '$1 $2')
    .replace(/([\u4e00-\u9fff]{2,4}?)的([\u4e00-\u9fff]{2,})/gu, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();

  const normalizedOriginal = normalizePoetryQuery(original);
  const normalizedCleaned = normalizePoetryQuery(text);
  const changed =
    normalizedCleaned.length >= 2 &&
    normalizedCleaned.length < normalizedOriginal.length &&
    !/^(?:古诗|古诗词|诗词|唐诗|宋词|元曲|诗经|诗|词|曲|可视化|视频|课堂)$/u.test(
      normalizedCleaned,
    );

  return {
    cleaned: changed ? text : original,
    changed,
    isThematic: false,
  };
}
