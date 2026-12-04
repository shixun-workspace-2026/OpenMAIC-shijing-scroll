/** Import body-text collections from a pinned chinese-poetry snapshot. No model calls. */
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
        headers: { 'User-Agent': 'Shijing-poetry-library' },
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
const charMap = new Map(),
  phraseMap = new Map();
for (const [dictionary, text] of [
  [charMap, chars],
  [phraseMap, phrases],
])
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const [from, choices] = line.trim().split('\t');
    if (from && choices) dictionary.set(from, choices.split(' ')[0]);
  }
const phrasePattern = new RegExp(
  [...phraseMap.keys()]
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|'),
  'gu',
);
const simplified = (text) =>
  [...text.replace(phrasePattern, (s) => phraseMap.get(s))]
    .map((c) => charMap.get(c) ?? c)
    .join('');
const normalize = (text) =>
  text
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .toLowerCase();
const tree = JSON.parse(
  await cached(
    'tree.json',
    `https://api.github.com/repos/chinese-poetry/chinese-poetry/git/trees/${snapshot}?recursive=1`,
  ),
);
function collection(file) {
  if (/^全唐诗\/poet\.tang\.\d+\.json$/.test(file)) return ['唐诗', '唐', '诗'];
  if (/^全唐诗\/poet\.song\.\d+\.json$/.test(file)) return ['宋诗', '宋', '诗'];
  if (/^宋词\/ci\.song\.\d+\.json$/.test(file)) return ['宋词', '宋', '词'];
  if (/^御定全唐詩\/json\/\d+\.json$/.test(file)) return ['御定全唐诗', '唐', '诗'];
  if (/^五代诗词\/huajianji\/huajianji-(?:\d+|x)-(?:juan|preface)\.json$/.test(file))
    return ['花间集', '五代', '词'];
  if (file === '五代诗词/nantang/poetrys.json') return ['南唐二主词', '五代', '词'];
  const entries = {
    '元曲/yuanqu.json': ['元曲', '元', '曲'],
    '诗经/shijing.json': ['诗经', '先秦', '诗'],
    '楚辞/chuci.json': ['楚辞', '先秦', '辞'],
    '曹操诗集/caocao.json': ['曹操诗集', '汉末', '诗'],
    '纳兰性德/纳兰性德诗集.json': ['纳兰性德诗集', '清', '词'],
    '论语/lunyu.json': ['论语', '先秦', '章'],
    '幽梦影/youmengying.json': ['幽梦影', '清', '则'],
  };
  if (entries[file]) return entries[file];
  if (/^四书五经\/[^/]+\.json$/.test(file)) return ['四书五经', '先秦', '章'];
  if (/^蒙学\/[^/]+\.json$/.test(file)) return ['蒙学', '', '篇'];
  return null;
}
const files = tree.tree.filter((f) => f.type === 'blob' && collection(f.path));
await cached(
  'LICENSE-chinese-poetry',
  `https://raw.githubusercontent.com/chinese-poetry/chinese-poetry/${snapshot}/LICENSE`,
);
await cached(
  'LICENSE-OpenCC',
  `https://raw.githubusercontent.com/BYVoid/OpenCC/${openccSnapshot}/LICENSE`,
);
let completed = 0;
await Promise.all(
  Array.from({ length: 12 }, async (_, worker) => {
    for (let i = worker; i < files.length; i += 12) {
      const f = files[i];
      await cached(
        f.path.replaceAll('/', '__'),
        `https://raw.githubusercontent.com/chinese-poetry/chinese-poetry/${snapshot}/${f.path.split('/').map(encodeURIComponent).join('/')}`,
      );
      completed++;
      if (completed % 100 === 0) console.log(`Fetched ${completed}/${files.length} source files`);
    }
  }),
);
function leaves(data, parent = [], inheritedAuthor = '') {
  const result = [];
  function visit(node, trail, author, position) {
    if (Array.isArray(node)) {
      node.forEach((v, i) => visit(v, trail, author, `${position}.${i}`));
      return;
    }
    if (!node || typeof node !== 'object') return;
    const nodeAuthor = typeof node.author === 'string' ? node.author : author;
    const label = node.title || node.chapter || node.rhythmic || node.type;
    let paragraphs = node.paragraphs ?? node.para;
    if (
      !paragraphs &&
      (typeof node.content === 'string' ||
        (Array.isArray(node.content) && node.content.every((p) => typeof p === 'string')))
    )
      paragraphs = node.content;
    if (typeof paragraphs === 'string') paragraphs = paragraphs.split(/\r?\n/);
    if (
      Array.isArray(paragraphs) &&
      paragraphs.length &&
      paragraphs.every((p) => typeof p === 'string')
    ) {
      const title =
        node.title ||
        node.rhythmic ||
        (label ? [...trail, label].join(' · ') : trail.join(' · ')) ||
        paragraphs[0].slice(0, 24);
      result.push({
        title,
        author: nodeAuthor,
        paragraphs: paragraphs.filter((p) => p.trim()),
        key: node.id || position,
      });
      return;
    }
    if (Array.isArray(node.content))
      visit(node.content, label ? [...trail, label] : trail, nodeAuthor, position + '.content');
  }
  visit(data, parent, inheritedAuthor, 'root');
  return result;
}
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const db = await pool.connect();
const counts = {};
let total = 0;
try {
  await db.query('BEGIN');
  await db.query(
    `CREATE TABLE IF NOT EXISTS poetry_library(id text PRIMARY KEY,title text NOT NULL,author text NOT NULL,dynasty text NOT NULL,genre text NOT NULL,paragraphs jsonb NOT NULL,original jsonb NOT NULL,source_path text NOT NULL,source_commit text NOT NULL,normalized_title text NOT NULL,normalized_author text NOT NULL,search_text text NOT NULL)`,
  );
  await db.query(
    "ALTER TABLE poetry_library ADD COLUMN IF NOT EXISTS collection text NOT NULL DEFAULT '唐诗'",
  );
  // Staging keeps searches on the previously committed snapshot during import.
  await db.query(
    'CREATE TEMP TABLE poetry_import (LIKE poetry_library INCLUDING DEFAULTS) ON COMMIT DROP',
  );
  for (const [fileIndex, file] of files.entries()) {
    const data = JSON.parse(
      await fs.readFile(path.join(corpusRoot, file.path.replaceAll('/', '__')), 'utf8'),
    );
    const [book, dynasty, genre] = collection(file.path);
    const parent = file.path.startsWith('四书五经/')
      ? [
          { 'daxue.json': '大学', 'mengzi.json': '孟子', 'zhongyong.json': '中庸' }[
            path.basename(file.path)
          ],
        ]
      : file.path.startsWith('论语/')
        ? ['论语']
        : [];
    const rows = leaves(
      data,
      parent,
      file.path.startsWith('曹操诗集/') ? '曹操' : file.path.startsWith('幽梦影/') ? '张潮' : '',
    );
    const records = rows.map((row, index) => {
      const title = simplified(row.title),
        author = simplified(row.author || '佚名'),
        paragraphs = row.paragraphs.map(simplified);
      // Stable source identifiers preserve separate versions and editions.
      const originalKey =
        /^(全唐诗|宋词)\//.test(file.path) && Array.isArray(data)
          ? data[index]?.id || index
          : row.key;
      return {
        id:
          'cp-' +
          createHash('sha256').update(`${file.path}:${originalKey}`).digest('hex').slice(0, 24),
        title,
        author,
        dynasty,
        genre,
        paragraphs,
        original: { title: row.title, author: row.author || '佚名', paragraphs: row.paragraphs },
        source_path: file.path,
        source_commit: snapshot,
        normalized_title: normalize(title),
        normalized_author: normalize(author),
        search_text: normalize(
          [title, author, book, ...paragraphs, row.title, row.author, ...row.paragraphs].join('\n'),
        ),
        collection: book,
      };
    });
    for (let i = 0; i < records.length; i += 500)
      await db.query(
        `INSERT INTO poetry_import(id,title,author,dynasty,genre,paragraphs,original,source_path,source_commit,normalized_title,normalized_author,search_text,collection) SELECT id,title,author,dynasty,genre,paragraphs,original,source_path,source_commit,normalized_title,normalized_author,search_text,collection FROM jsonb_to_recordset($1::jsonb) AS x(id text,title text,author text,dynasty text,genre text,paragraphs jsonb,original jsonb,source_path text,source_commit text,normalized_title text,normalized_author text,search_text text,collection text)`,
        [JSON.stringify(records.slice(i, i + 500))],
      );
    counts[book] = (counts[book] || 0) + records.length;
    total += records.length;
    if ((fileIndex + 1) % 200 === 0)
      console.log(`Indexed ${fileIndex + 1}/${files.length} files (${total} records)`);
  }
  await db.query('CREATE UNIQUE INDEX ON poetry_import(id)');
  await db.query(
    `INSERT INTO poetry_library SELECT * FROM poetry_import ON CONFLICT(id) DO UPDATE SET title=excluded.title,author=excluded.author,dynasty=excluded.dynasty,genre=excluded.genre,paragraphs=excluded.paragraphs,original=excluded.original,source_path=excluded.source_path,source_commit=excluded.source_commit,normalized_title=excluded.normalized_title,normalized_author=excluded.normalized_author,search_text=excluded.search_text,collection=excluded.collection`,
  );
  // Remove obsolete rows from earlier imports of this same pinned snapshot.
  await db.query(
    'DELETE FROM poetry_library p WHERE p.source_commit=$1 AND NOT EXISTS(SELECT 1 FROM poetry_import n WHERE n.id=p.id)',
    [snapshot],
  );
  await db.query(
    'CREATE INDEX IF NOT EXISTS poetry_library_title_idx ON poetry_library(normalized_title)',
  );
  await db.query(
    'CREATE INDEX IF NOT EXISTS poetry_library_author_idx ON poetry_library(normalized_author)',
  );
  await db.query(
    'CREATE INDEX IF NOT EXISTS poetry_library_collection_idx ON poetry_library(collection)',
  );
  await db.query('COMMIT');
  await db.query('ANALYZE poetry_library');
} catch (e) {
  await db.query('ROLLBACK');
  throw e;
} finally {
  db.release();
  await pool.end();
}
await fs.writeFile(
  path.join(corpusRoot, 'manifest.json'),
  JSON.stringify(
    {
      snapshot,
      files: files.length,
      records: total,
      collections: counts,
      source: 'https://github.com/chinese-poetry/chinese-poetry',
      license: 'MIT',
      normalization:
        'OpenCC TSCharacters/TSPhrases ver.1.1.9, first-listed mappings; original retained',
    },
    null,
    2,
  ),
);
console.log(JSON.stringify({ imported: total, collections: counts }));
