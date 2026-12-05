/**
 * Import poet & ci-writer biographies from the pinned chinese-poetry MIT snapshot
 * into the app-owned `poetry_authors` PostgreSQL table, using the local OpenCC
 * dictionaries for traditional-to-simplified conversion. No AI model calls.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import pg from 'pg';

const snapshot = 'b8594f81a89752241442f2ce267d6f66f96704ee';
const corpusRoot = path.resolve(process.argv[2] || '../output/poetry-library');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
await fs.mkdir(corpusRoot, { recursive: true });

async function fetchText(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': 'Shijing-poetry-authors' },
        signal: AbortSignal.timeout(30000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${url}`);
      return await r.text();
    } catch (e) {
      if (attempt >= 2) throw e;
    }
  }
}

async function cached(name, url) {
  const file = path.join(corpusRoot, name);
  try {
    return await fs.readFile(file, 'utf8');
  } catch {}
  const text = await fetchText(url);
  await fs.writeFile(file + '.tmp', text);
  await fs.rename(file + '.tmp', file);
  return text;
}

const openccSnapshot = 'ver.1.1.9';
const chars = await cached(
  'TSCharacters.txt',
  `https://raw.githubusercontent.com/BYVoid/OpenCC/${openccSnapshot}/data/dictionary/TSCharacters.txt`,
);
const phrases = await cached(
  'TSPhrases.txt',
  `https://raw.githubusercontent.com/BYVoid/OpenCC/${openccSnapshot}/data/dictionary/TSPhrases.txt`,
);

const charMap = new Map();
const phraseMap = new Map();
for (const [dictionary, text] of [
  [charMap, chars],
  [phraseMap, phrases],
]) {
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const [from, choices] = line.trim().split('\t');
    if (from && choices) dictionary.set(from, choices.split(' ')[0]);
  }
}

const phrasePattern = new RegExp(
  [...phraseMap.keys()]
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|'),
  'gu',
);

const simplified = (text) =>
  [...String(text || '').replace(phrasePattern, (s) => phraseMap.get(s))]
    .map((c) => charMap.get(c) ?? c)
    .join('')
    .trim();

const normalize = (text) =>
  String(text || '')
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .toLowerCase();

function makeShortBio(shortDesc, fullBio) {
  const cleanShort = String(shortDesc || '').replace(/\s+/g, ' ').trim();
  if (cleanShort && cleanShort !== '--') return cleanShort.slice(0, 140);
  const cleanFull = String(fullBio || '').replace(/\s+/g, ' ').trim();
  if (!cleanFull) return '';
  const sentence = cleanFull.match(/^[^。！？!?]+[。！？!?]?/)?.[0] || cleanFull;
  return sentence.length <= 120 ? sentence : `${sentence.slice(0, 118)}…`;
}

const UPSTREAM_AUTHOR_FILES = [
  { repoPath: '全唐诗/authors.tang.json', dynasty: '唐', source: '全唐诗' },
  { repoPath: '全唐诗/authors.song.json', dynasty: '宋', source: '全宋诗' },
  { repoPath: '宋词/author.song.json', dynasty: '宋', source: '全宋词' },
  { repoPath: '五代诗词/nantang/authors.json', dynasty: '五代', source: '南唐二主词' },
];

// Curated biographies for non-Tang/Song canonical authors already present in `poetry_library`
const SUPPLEMENTAL_AUTHORS = [
  {
    name: '屈原',
    dynasty: '先秦',
    source: '楚辞',
    shortBio: '战国时期楚国诗人、政治家，中国浪漫主义文学奠基人，《楚辞》代表作家。',
    bio: '屈原（约前340年—前278年），芈姓，屈氏，名平，字原，战国时期楚国丹阳（今湖北秭归）人。曾任楚左徒、三闾大夫，主张联齐抗秦、修明法度，屡遭谗言放逐汉北与江南。公元前278年秦将白起攻破郢都，屈原悲愤难抑，自沉汨罗江殉国。其代表作《离骚》《九歌》《天问》《九章》开创香草美人与楚辞体传统，影响中国古典诗歌两千余年。',
  },
  {
    name: '曹操',
    dynasty: '汉末',
    source: '曹操诗集',
    shortBio: '东汉末年杰出政治家、军事家、文学家，建安文学的开创者与领袖。',
    bio: '曹操（155年—220年），字孟德，沛国谯县（今安徽亳州）人。东汉末年丞相、魏王，死后追尊为魏武帝。其诗善用乐府旧题写时事与壮怀，气魄雄浑、慷慨悲凉，代表作有《观沧海》《龟虽寿》《短歌行》《蒿里行》等，开启建安风骨，与曹丕、曹植并称“三曹”。',
  },
  {
    name: '陶渊明',
    dynasty: '晋',
    source: '魏晋诗',
    shortBio: '东晋末至南朝宋初伟大诗人，中国田园诗派鼻祖，世称靖节先生。',
    bio: '陶渊明（约365年—427年），字元亮，又名潜，号五柳先生，浔阳柴桑（今江西九江）人。曾任江州祭酒、彭泽县令，因不愿“为五斗米折腰”，挂印归田，隐居躬耕。其诗文质朴自然、意境高远，代表作有《归园田居》《饮酒》《桃花源记》《归去来兮辞》等，开创田园诗一派，深远影响王维、孟浩然、苏轼等后世大家。',
  },
  {
    name: '纳兰性德',
    dynasty: '清',
    source: '纳兰性德诗集',
    shortBio: '清初著名词人，原名成德，字容若，号楞伽山人，以真挚凄婉的《饮水词》闻名。',
    bio: '纳兰性德（1655年—1685年），叶赫那拉氏，字容若，号楞伽山人，满洲正黄旗人，大学士明珠长子。康熙十五年进士，官至一等侍卫，多次扈从巡幸边塞。其词不事雕琢、情真意切，尤长于悼亡、羁旅与边塞小令，代表作有《木兰词·拟古决绝词柬友》《长相思·山一程》《浣溪沙》等，王国维赞其“以自然之眼观物，以自然之舌言情”。',
  },
  {
    name: '关汉卿',
    dynasty: '元',
    source: '元曲',
    shortBio: '元代杂剧奠基人，“元曲四大家”之首，号已斋叟，剧作与散曲皆负盛名。',
    bio: '关汉卿（约1234年—约1300年），号已斋叟，大都（今北京）人。元代最杰出的戏曲家与散曲作家，位列“元曲四大家”之首。一生创作杂剧六十余种，今存《窦娥冤》《救风尘》《望江亭》《单刀会》等，散曲如《南吕·一枝花·不伏老》泼辣豪放，语言本色当行。',
  },
  {
    name: '马致远',
    dynasty: '元',
    source: '元曲',
    shortBio: '元代著名戏曲家、散曲家，“元曲四大家”之一，号东篱，被誉为“曲状元”。',
    bio: '马致远（约1250年—约1321年），字千里，号东篱，大都（今北京）人。元代著名散曲家与杂剧作家，位列“元曲四大家”。其散曲豪放清逸兼备，小令《天净沙·秋思》以二十八字写尽天涯游子断肠之悲，被誉为“秋思之祖”；杂剧代表作有《汉宫秋》。',
  },
  {
    name: '白朴',
    dynasty: '元',
    source: '元曲',
    shortBio: '元代戏曲家、散曲家，“元曲四大家”之一，字太素，号兰谷先生。',
    bio: '白朴（1226年—约1306年），原名恒，字仁甫，后改字太素，号兰谷，隩州（今山西河曲）人。金亡后隐居不仕，寄情诗酒词曲。杂剧代表作有《梧桐雨》《墙头马上》，散曲风格清丽沉郁，代表作有《天净沙·秋》《沉醉东风·渔夫》等。',
  },
  {
    name: '郑光祖',
    dynasty: '元',
    source: '元曲',
    shortBio: '元代著名戏曲家，“元曲四大家”之一，字德辉，作品清丽婉转。',
    bio: '郑光祖（约1264年—约1330年），字德辉，平阳襄陵（今山西临汾）人。曾任杭州路吏，以杂剧与散曲享誉江南，位列“元曲四大家”。其代表作《倩女离魂》辞藻典雅清丽，散曲亦多写江南山水与羁旅闲情。',
  },
  {
    name: '张养浩',
    dynasty: '元',
    source: '元曲',
    shortBio: '元代政治家、散曲家，字希孟，号云庄，以《山坡羊·潼关怀古》传世。',
    bio: '张养浩（1270年—1329年），字希孟，号云庄，济南（今山东济南）人。曾官礼部尚书、陕西行台中丞，关中大旱时亲赴赈灾，劳瘁卒于任上。其散曲多抒怀古忧民之情，尤以《山坡羊·潼关怀古》中“兴，百姓苦；亡，百姓苦”最为脍炙人口。',
  },
  {
    name: '张可久',
    dynasty: '元',
    source: '元曲',
    shortBio: '元代散曲大家，字小山，庆元（今浙江宁波）人，存世小令居元代之冠。',
    bio: '张可久（约1270年—约1348年），字小山，庆元（今浙江宁波）人。一生仕途失意，多任低级幕僚，晚年隐居杭州。一生专力散曲小令，现存八百余首，词风清丽典雅、锤炼工致，与乔吉并称“曲中李杜”。',
  },
  {
    name: '乔吉',
    dynasty: '元',
    source: '元曲',
    shortBio: '元代散曲家、杂剧家，字梦符，号笙鹤翁，与张可久并称“曲中李杜”。',
    bio: '乔吉（约1280年—1345年），一作乔吉甫，字梦符，号笙鹤翁，太原人，流寓杭州。工杂剧与散曲，存世小令二百余首，代表作有《水仙子·寻梅》《天净沙·即事》等，曲风俊逸雅致。',
  },
  {
    name: '张潮',
    dynasty: '清',
    source: '幽梦影',
    shortBio: '清初文学家、藏书家，字山来，号心斋居士，著有清言小品名作《幽梦影》。',
    bio: '张潮（1650年—约1707年），字山来，一字心斋，安徽歙县人，侨居扬州。清初著名文学家、出版家，编刻《昭代丛书》《虞初新志》，所著《幽梦影》以清雅隽永的随笔格言谈赏花、读书、交友与山水雅趣，广为传诵。',
  },
];

// Merge map keyed by `${dynasty}:${normalizedName}`
const merged = new Map();

function upsertAuthor({
  nameOriginal,
  name,
  dynasty,
  shortBioOriginal = '',
  bioOriginal = '',
  source,
  alreadySimplified = false,
}) {
  const cleanName = alreadySimplified ? name.trim() : simplified(nameOriginal);
  const norm = normalize(cleanName);
  if (!norm || cleanName === '佚名' || cleanName === '无名氏') return;

  const cleanBio = alreadySimplified ? bioOriginal.trim() : simplified(bioOriginal);
  const cleanShort = alreadySimplified
    ? makeShortBio(shortBioOriginal, cleanBio)
    : makeShortBio(simplified(shortBioOriginal), cleanBio);

  const key = `${dynasty}:${norm}`;
  const existing = merged.get(key);
  if (!existing) {
    merged.set(key, {
      id: 'pa-' + createHash('sha256').update(key).digest('hex').slice(0, 20),
      name: cleanName,
      name_original: String(nameOriginal || cleanName).trim(),
      normalized_name: norm,
      dynasty,
      short_bio: cleanShort,
      bio: cleanBio || cleanShort,
      bio_original: String(bioOriginal || shortBioOriginal || '').trim(),
      sources: [source],
    });
    return;
  }

  if (!existing.sources.includes(source)) {
    existing.sources.push(source);
  }
  // Keep the richer / longer biography when merging Song shi & Song ci entries
  if (cleanBio.length > existing.bio.length) {
    existing.bio = cleanBio;
    existing.bio_original = String(bioOriginal || '').trim();
  }
  // Prefer explicit short_description (e.g. from 全宋词) over truncated first sentence
  if (shortBioOriginal && shortBioOriginal !== '--' && cleanShort.length > 0) {
    existing.short_bio = cleanShort;
  } else if (!existing.short_bio && cleanShort) {
    existing.short_bio = cleanShort;
  }
}

for (const item of UPSTREAM_AUTHOR_FILES) {
  const cacheName = item.repoPath.replaceAll('/', '__');
  const url = `https://raw.githubusercontent.com/chinese-poetry/chinese-poetry/${snapshot}/${item.repoPath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
  const rawText = await cached(cacheName, url);
  const rows = JSON.parse(rawText);
  if (!Array.isArray(rows)) continue;
  for (const row of rows) {
    const rawName = String(row?.name || '').trim();
    if (!rawName) continue;
    const rawDesc = String(row?.desc ?? row?.description ?? '').trim();
    const rawShort = String(row?.short_description ?? '').trim();
    upsertAuthor({
      nameOriginal: rawName,
      name: rawName,
      dynasty: item.dynasty,
      shortBioOriginal: rawShort,
      bioOriginal: rawDesc,
      source: item.source,
    });
  }
  console.log(`Loaded ${rows.length} rows from ${item.repoPath}`);
}

for (const sup of SUPPLEMENTAL_AUTHORS) {
  upsertAuthor({
    nameOriginal: sup.name,
    name: sup.name,
    dynasty: sup.dynasty,
    shortBioOriginal: sup.shortBio,
    bioOriginal: sup.bio,
    source: sup.source,
    alreadySimplified: true,
  });
}

const records = [...merged.values()].map((rec) => ({
  ...rec,
  source_commit: snapshot,
  search_text: normalize(
    [rec.name, rec.name_original, rec.dynasty, rec.short_bio, rec.bio].join('\n'),
  ),
}));

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const db = await pool.connect();

try {
  await db.query('BEGIN');
  await db.query(`
    CREATE TABLE IF NOT EXISTS poetry_authors (
      id text PRIMARY KEY,
      name text NOT NULL,
      name_original text NOT NULL,
      normalized_name text NOT NULL,
      dynasty text NOT NULL,
      short_bio text NOT NULL,
      bio text NOT NULL,
      bio_original text NOT NULL,
      sources jsonb NOT NULL DEFAULT '[]'::jsonb,
      poem_count integer NOT NULL DEFAULT 0,
      source_commit text NOT NULL,
      search_text text NOT NULL
    )
  `);
  await db.query(
    'CREATE TEMP TABLE poetry_authors_import (LIKE poetry_authors INCLUDING DEFAULTS) ON COMMIT DROP',
  );

  for (let i = 0; i < records.length; i += 500) {
    await db.query(
      `INSERT INTO poetry_authors_import(
        id, name, name_original, normalized_name, dynasty,
        short_bio, bio, bio_original, sources, poem_count, source_commit, search_text
      )
      SELECT
        id, name, name_original, normalized_name, dynasty,
        short_bio, bio, bio_original, sources, 0, source_commit, search_text
      FROM jsonb_to_recordset($1::jsonb) AS x(
        id text, name text, name_original text, normalized_name text, dynasty text,
        short_bio text, bio text, bio_original text, sources jsonb, source_commit text, search_text text
      )`,
      [JSON.stringify(records.slice(i, i + 500))],
    );
  }

  // Pre-aggregate poem_count from poetry_library matching (normalized_author, dynasty) first,
  // then fallback to normalized_author alone when dynasty label differs (e.g. 五代/晋/蒙学).
  await db.query(`
    UPDATE poetry_authors_import a
    SET poem_count = COALESCE(exact_counts.cnt, 0)
    FROM (
      SELECT normalized_author, dynasty, count(*)::integer AS cnt
      FROM poetry_library
      GROUP BY normalized_author, dynasty
    ) exact_counts
    WHERE a.normalized_name = exact_counts.normalized_author
      AND a.dynasty = exact_counts.dynasty
  `);

  await db.query(`
    UPDATE poetry_authors_import a
    SET poem_count = fallback_counts.cnt
    FROM (
      SELECT normalized_author, count(*)::integer AS cnt
      FROM poetry_library
      GROUP BY normalized_author
    ) fallback_counts
    WHERE a.poem_count = 0
      AND a.normalized_name = fallback_counts.normalized_author
      AND (
        SELECT count(*)
        FROM poetry_authors_import b
        WHERE b.normalized_name = a.normalized_name
      ) = 1
  `);

  await db.query('CREATE UNIQUE INDEX ON poetry_authors_import(id)');
  await db.query(`
    INSERT INTO poetry_authors
    SELECT * FROM poetry_authors_import
    ON CONFLICT (id) DO UPDATE SET
      name = excluded.name,
      name_original = excluded.name_original,
      normalized_name = excluded.normalized_name,
      dynasty = excluded.dynasty,
      short_bio = excluded.short_bio,
      bio = excluded.bio,
      bio_original = excluded.bio_original,
      sources = excluded.sources,
      poem_count = excluded.poem_count,
      source_commit = excluded.source_commit,
      search_text = excluded.search_text
  `);
  await db.query(
    'DELETE FROM poetry_authors a WHERE a.source_commit = $1 AND NOT EXISTS (SELECT 1 FROM poetry_authors_import n WHERE n.id = a.id)',
    [snapshot],
  );
  await db.query(
    'CREATE INDEX IF NOT EXISTS poetry_authors_name_idx ON poetry_authors(normalized_name)',
  );
  await db.query(
    'CREATE INDEX IF NOT EXISTS poetry_authors_dynasty_idx ON poetry_authors(dynasty)',
  );
  await db.query(
    'CREATE INDEX IF NOT EXISTS poetry_authors_poem_count_idx ON poetry_authors(poem_count DESC)',
  );
  await db.query('COMMIT');
  await db.query('ANALYZE poetry_authors');

  const summary = await db.query(
    'SELECT dynasty, count(*)::integer AS authors, sum(poem_count)::integer AS linked_poems FROM poetry_authors GROUP BY dynasty ORDER BY authors DESC',
  );
  console.log('Imported poetry_authors summary:', JSON.stringify(summary.rows));
} catch (e) {
  await db.query('ROLLBACK');
  throw e;
} finally {
  db.release();
  await pool.end();
}
