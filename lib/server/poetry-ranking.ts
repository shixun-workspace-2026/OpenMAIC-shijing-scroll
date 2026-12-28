import { normalizePoetryQuery } from '@/lib/poetry/normalize-query';

export interface CanonicalPoemPreference {
  readonly title: string;
  readonly author: string;
  readonly verseSnippet?: string;
}

/**
 * Widely recognized canonical versions for frequently homonymous yuefu titles,
 * ci-pai tune names, and textbook masterpieces so bare-title lookups surface the
 * poem readers actually expect first.
 */
export const CANONICAL_POEM_PREFERENCES: readonly CanonicalPoemPreference[] = [
  // Yuefu & famous Tang homonymous titles
  { title: '蜀道难', author: '李白' },
  { title: '将进酒', author: '李白' },
  { title: '行路难', author: '李白', verseSnippet: '金樽清酒斗十千' },
  { title: '关山月', author: '李白' },
  { title: '静夜思', author: '李白' },
  { title: '早发白帝城', author: '李白' },
  { title: '望庐山瀑布', author: '李白' },
  { title: '望天门山', author: '李白' },
  { title: '月下独酌', author: '李白', verseSnippet: '花间一壶酒' },
  { title: '长干行', author: '李白', verseSnippet: '郎骑竹马来' },
  { title: '子夜吴歌', author: '李白', verseSnippet: '长安一片月' },
  { title: '春望', author: '杜甫' },
  { title: '登高', author: '杜甫' },
  { title: '望岳', author: '杜甫' },
  { title: '春夜喜雨', author: '杜甫' },
  { title: '闻官军收河南河北', author: '杜甫' },
  { title: '茅屋为秋风所破歌', author: '杜甫' },
  { title: '绝句', author: '杜甫', verseSnippet: '两个黄鹂鸣翠柳' },
  { title: '枫桥夜泊', author: '张继' },
  { title: '春晓', author: '孟浩然' },
  { title: '过故人庄', author: '孟浩然' },
  { title: '山居秋暝', author: '王维' },
  { title: '使至塞上', author: '王维' },
  { title: '鹿柴', author: '王维' },
  { title: '相思', author: '王维', verseSnippet: '红豆生南国' },
  { title: '竹里馆', author: '王维' },
  { title: '送元二使安西', author: '王维' },
  { title: '渭城曲', author: '王维' },
  { title: '凉州词', author: '王之涣', verseSnippet: '黄河远上白云间' },
  { title: '登鹳雀楼', author: '王之涣' },
  { title: '出塞', author: '王昌龄', verseSnippet: '秦时明月汉时关' },
  { title: '从军行', author: '王昌龄', verseSnippet: '青海长云暗雪山' },
  { title: '芙蓉楼送辛渐', author: '王昌龄' },
  { title: '黄鹤楼', author: '崔颢' },
  { title: '长恨歌', author: '白居易' },
  { title: '琵琶行', author: '白居易' },
  { title: '钱塘湖春行', author: '白居易' },
  { title: '春江花月夜', author: '张若虚' },
  { title: '锦瑟', author: '李商隐' },
  { title: '无题', author: '李商隐', verseSnippet: '相见时难别亦难' },
  { title: '夜雨寄北', author: '李商隐' },
  { title: '泊秦淮', author: '杜牧' },
  { title: '清明', author: '杜牧', verseSnippet: '清明时节雨纷纷' },
  { title: '山行', author: '杜牧', verseSnippet: '远上寒山石径斜' },
  { title: '赤壁', author: '杜牧', verseSnippet: '折戟沉沙铁未销' },
  { title: '乌衣巷', author: '刘禹锡' },
  { title: '竹枝词', author: '刘禹锡', verseSnippet: '杨柳青青江水平' },
  { title: '江雪', author: '柳宗元' },
  { title: '登幽州台歌', author: '陈子昂' },
  { title: '回乡偶书', author: '贺知章' },
  { title: '咏柳', author: '贺知章' },
  { title: '白雪歌送武判官归京', author: '岑参' },
  { title: '别董大', author: '高适' },
  { title: '游子吟', author: '孟郊' },
  { title: '悯农', author: '李绅', verseSnippet: '锄禾日当午' },
  { title: '饮酒', author: '陶渊明', verseSnippet: '结庐在人境' },
  { title: '归园田居', author: '陶渊明', verseSnippet: '少无适俗韵' },
  { title: '短歌行', author: '曹操' },
  { title: '观沧海', author: '曹操' },
  { title: '送杜少府之任蜀州', author: '王勃' },
  // Famous Ci-pai & Song / Yuan / Ming / Qing masterpieces
  { title: '水调歌头', author: '苏轼', verseSnippet: '明月几时有' },
  { title: '念奴娇', author: '苏轼', verseSnippet: '大江东去' },
  { title: '定风波', author: '苏轼', verseSnippet: '莫听穿林打叶声' },
  { title: '江城子', author: '苏轼', verseSnippet: '十年生死两茫茫' },
  { title: '题西林壁', author: '苏轼' },
  { title: '饮湖上初晴后雨', author: '苏轼' },
  { title: '满江红', author: '岳飞', verseSnippet: '怒发冲冠' },
  { title: '声声慢', author: '李清照', verseSnippet: '寻寻觅觅' },
  { title: '如梦令', author: '李清照', verseSnippet: '常记溪亭日暮' },
  { title: '青玉案', author: '辛弃疾', verseSnippet: '东风夜放花千树' },
  { title: '破阵子', author: '辛弃疾', verseSnippet: '醉里挑灯看剑' },
  { title: '永遇乐', author: '辛弃疾', verseSnippet: '千古江山' },
  { title: '雨霖铃', author: '柳永', verseSnippet: '寒蝉凄切' },
  { title: '虞美人', author: '李煜', verseSnippet: '春花秋月何时了' },
  { title: '相见欢', author: '李煜', verseSnippet: '无言独上西楼' },
  { title: '浪淘沙', author: '李煜', verseSnippet: '帘外雨潺潺' },
  { title: '钗头凤', author: '陆游', verseSnippet: '红酥手' },
  { title: '示儿', author: '陆游' },
  { title: '游山西村', author: '陆游' },
  { title: '鹊桥仙', author: '秦观', verseSnippet: '纤云弄巧' },
  { title: '浣溪沙', author: '晏殊', verseSnippet: '一曲新词酒一杯' },
  { title: '蝶恋花', author: '晏殊', verseSnippet: '槛菊愁烟兰泣露' },
  { title: '渔家傲', author: '范仲淹', verseSnippet: '塞下秋来风景异' },
  { title: '苏幕遮', author: '范仲淹', verseSnippet: '碧云天' },
  { title: '扬州慢', author: '姜夔', verseSnippet: '淮左名都' },
  { title: '登飞来峰', author: '王安石' },
  { title: '泊船瓜洲', author: '王安石' },
  { title: '过零丁洋', author: '文天祥' },
  { title: '天净沙', author: '马致远', verseSnippet: '枯藤老树昏鸦' },
  { title: '石灰吟', author: '于谦' },
  { title: '己亥杂诗', author: '龚自珍', verseSnippet: '落红不是无情物' },
];

export const RENOWNED_POET_TIER1: readonly string[] = [
  '李白', '杜甫', '苏轼', '白居易', '王维', '李商隐', '杜牧', '辛弃疾', '李清照', '陆游',
  '陶渊明', '孟浩然', '王昌龄', '王勃', '刘禹锡', '柳宗元', '韩愈', '李贺', '李煜', '欧阳修',
  '王安石', '柳永', '晏殊', '范仲淹', '秦观', '岳飞', '文天祥', '屈原', '曹操', '马致远',
];

export const RENOWNED_POET_TIER2: readonly string[] = [
  '高适', '岑参', '王之涣', '王翰', '崔颢', '张继', '张若虚', '贺知章', '陈子昂', '韦应物',
  '元稹', '温庭筠', '韦庄', '卢纶', '贾岛', '孟郊', '张籍', '王建', '李绅', '杨万里',
  '范成大', '黄庭坚', '周邦彦', '姜夔', '贺铸', '张孝祥', '朱熹', '关汉卿', '纳兰性德', '于谦',
  '唐寅', '袁枚', '龚自珍', '郑燮', '曹植', '谢灵运', '鲍照', '庾信', '王粲', '杨慎',
];

function sqlQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * SQL ORDER BY expression prioritizing canonical masterpiece entries (0) over others (1).
 * Uses only compile-time constant string literals (no user input interpolation).
 */
export const CANONICAL_POEM_ORDER_SQL = `CASE WHEN ${CANONICAL_POEM_PREFERENCES.map((pref) => {
  const titleMatch = `normalized_title = ${sqlQuote(normalizePoetryQuery(pref.title))}`;
  const authorMatch = `normalized_author = ${sqlQuote(normalizePoetryQuery(pref.author))}`;
  if (pref.verseSnippet) {
    return `(${titleMatch} AND ${authorMatch} AND strpos(search_text, ${sqlQuote(normalizePoetryQuery(pref.verseSnippet))}) > 0)`;
  }
  return `(${titleMatch} AND ${authorMatch})`;
}).join(' OR ')} THEN 0 ELSE 1 END`;

/**
 * SQL ORDER BY expression breaking homonymous-title ties by poet literary eminence:
 * Tier 1 household masters (0) -> Tier 2 major canon poets (1) -> others (2).
 */
export const RENOWNED_AUTHOR_ORDER_SQL = `CASE WHEN normalized_author IN (${RENOWNED_POET_TIER1.map(sqlQuote).join(',')}) THEN 0 WHEN normalized_author IN (${RENOWNED_POET_TIER2.map(sqlQuote).join(',')}) THEN 1 ELSE 2 END`;

const PREFERENCE_BY_TITLE = new Map<string, CanonicalPoemPreference>(
  CANONICAL_POEM_PREFERENCES.map((pref) => [normalizePoetryQuery(pref.title), pref]),
);

const PREFERENCES_BY_AUTHOR = new Map<string, CanonicalPoemPreference[]>();
for (const pref of CANONICAL_POEM_PREFERENCES) {
  const key = normalizePoetryQuery(pref.author);
  const existing = PREFERENCES_BY_AUTHOR.get(key) ?? [];
  existing.push(pref);
  PREFERENCES_BY_AUTHOR.set(key, existing);
}

/**
 * Returns true if a bare-title or bare-author cached geography result belongs
 * to an obscure poem (e.g. 张文琮《蜀道难》 or 苏轼's 40-char preface 《鸣泉思…》)
 * that should be refreshed to a canonical masterpiece. Never overrides explicit author queries.
 */
export function isSupersededByCanonicalPreference(
  query: string,
  explicitAuthor: string | undefined,
  cachedPoem: {
    title: string;
    author: string;
    verses?: readonly string[];
    lines?: readonly string[];
  },
): boolean {
  if (explicitAuthor?.trim()) return false;
  const normQuery = normalizePoetryQuery(query);
  const cachedAuthor = normalizePoetryQuery(cachedPoem.author.replace(/^[（(][^）)]+[）)]/u, ''));
  const cachedTitle = normalizePoetryQuery(cachedPoem.title);
  const poemLines = cachedPoem.verses ?? cachedPoem.lines;

  const pref = PREFERENCE_BY_TITLE.get(normQuery);
  if (pref) {
    const prefAuthor = normalizePoetryQuery(pref.author);
    if (cachedAuthor !== prefAuthor) return true;
    if (pref.verseSnippet && poemLines?.length) {
      const joined = normalizePoetryQuery(poemLines.join(''));
      if (!joined.includes(normalizePoetryQuery(pref.verseSnippet))) return true;
    }
    return false;
  }

  // Bare poet-name query (e.g. "苏轼"): refresh if cached poem is not one of the poet's canonical works.
  const authorPrefs = PREFERENCES_BY_AUTHOR.get(normQuery);
  if (authorPrefs && authorPrefs.length > 0) {
    if (cachedAuthor !== normQuery) return true;
    const matchesCanonical = authorPrefs.some((item) => {
      if (normalizePoetryQuery(item.title) !== cachedTitle) return false;
      if (!item.verseSnippet || !poemLines?.length) return true;
      return normalizePoetryQuery(poemLines.join('')).includes(
        normalizePoetryQuery(item.verseSnippet),
      );
    });
    return !matchesCanonical;
  }

  return false;
}
