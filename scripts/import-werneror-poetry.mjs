/**
 * Incremental importer for classical dynasties from `Werneror/Poetry` (MIT)
 * covering dynasties missing or sparse in `chinese-poetry`:
 *   先秦 (deduped), 秦, 汉, 魏晋, 南北朝, 隋, 五代(补), 辽, 金, 元(补元诗), 明, 清
 * Deliberately excludes 近现代 / 当代 / 民国 files to preserve classical scope and copyright safety.
 * Never overwrites existing `chinese-poetry` records (`source_commit` is distinct).
 * Also backfills curated biographies from `app/poets/gallery/` into `poetry_authors`
 * and recalculates `poem_count` for all authors.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import pg from 'pg';

const WERNEROR_COMMIT = '4cfe49c06858e00d15f84d192fe5294295f79689';
const SOURCE_COMMIT_TAG = `werneror:${WERNEROR_COMMIT}`;
const CORPUS_ROOT = path.resolve(process.argv[2] || '../output/werneror-poetry');

// Read DATABASE_URL from env or .env.local fallback
let databaseUrl = process.env.DATABASE_URL?.trim() || '';
if (!databaseUrl) {
  try {
    const envText = await fs.readFile(path.resolve('.env.local'), 'utf8');
    const match = envText.match(/^DATABASE_URL=(.+)$/m);
    if (match) databaseUrl = match[1].trim().replace(/^['"]|['"]$/g, '');
  } catch {
    // handled below
  }
}
if (!databaseUrl) throw new Error('DATABASE_URL is required');

await fs.mkdir(CORPUS_ROOT, { recursive: true });

// Classical dynasty CSVs to import (strictly excluding 近现代/当代/民国 and keeping superior chinese-poetry 唐/宋)
const CLASSICAL_FILES = [
  { file: '先秦.csv', dynasty: '先秦', collection: '先秦古诗', overlapDynasties: ['先秦'] },
  { file: '秦.csv', dynasty: '秦', collection: '秦汉诗', overlapDynasties: ['秦'] },
  { file: '汉.csv', dynasty: '汉', collection: '秦汉诗', overlapDynasties: ['汉', '汉末'] },
  { file: '魏晋.csv', dynasty: '魏晋', collection: '魏晋南北朝诗', overlapDynasties: ['魏晋', '汉末', '晋'] },
  { file: '魏晋末南北朝初.csv', dynasty: '魏晋', collection: '魏晋南北朝诗', overlapDynasties: ['魏晋', '南北朝', '晋'] },
  { file: '南北朝.csv', dynasty: '南北朝', collection: '魏晋南北朝诗', overlapDynasties: ['南北朝', '魏晋'] },
  { file: '隋.csv', dynasty: '隋', collection: '隋唐五代诗', overlapDynasties: ['隋'] },
  { file: '隋末唐初.csv', dynasty: '唐', collection: '全唐诗', overlapDynasties: ['唐', '隋'] },
  { file: '唐末宋初.csv', dynasty: '五代', collection: '五代诗词', overlapDynasties: ['五代', '唐', '宋'] },
  { file: '辽.csv', dynasty: '辽', collection: '辽金元诗词', overlapDynasties: ['辽'] },
  { file: '金.csv', dynasty: '金', collection: '辽金元诗词', overlapDynasties: ['金'] },
  { file: '宋末金初.csv', dynasty: '金', collection: '辽金元诗词', overlapDynasties: ['金', '宋'] },
  { file: '金末元初.csv', dynasty: '元', collection: '辽金元诗词', overlapDynasties: ['元', '金'] },
  { file: '宋末元初.csv', dynasty: '元', collection: '辽金元诗词', overlapDynasties: ['元', '宋'] },
  { file: '元.csv', dynasty: '元', collection: '辽金元诗词', overlapDynasties: ['元'] },
  { file: '元末明初.csv', dynasty: '明', collection: '明代诗词', overlapDynasties: ['明', '元'] },
  { file: '明_1.csv', dynasty: '明', collection: '明代诗词', overlapDynasties: ['明'] },
  { file: '明_2.csv', dynasty: '明', collection: '明代诗词', overlapDynasties: ['明'] },
  { file: '明_3.csv', dynasty: '明', collection: '明代诗词', overlapDynasties: ['明'] },
  { file: '明_4.csv', dynasty: '明', collection: '明代诗词', overlapDynasties: ['明'] },
  { file: '明末清初.csv', dynasty: '清', collection: '清代诗词', overlapDynasties: ['清', '明'] },
  { file: '清_1.csv', dynasty: '清', collection: '清代诗词', overlapDynasties: ['清'] },
  { file: '清_2.csv', dynasty: '清', collection: '清代诗词', overlapDynasties: ['清'] },
];

const CHAPTER_TO_CANONICAL_DYNASTIES = {
  xianqin: ['先秦'],
  qinhan: ['秦', '汉', '汉末'],
  weijin: ['魏晋', '南北朝', '晋'],
  suitang: ['隋', '唐'],
  wudai: ['五代'],
  songyuan: ['宋', '辽', '金', '元'],
  mingqing: ['明', '清'],
};

const CANONICAL_AUTHOR_OVERRIDES = new Map([
  ['陶潜', { author: '陶渊明', dynasty: '晋' }],
  ['陶渊明', { author: '陶渊明', dynasty: '晋' }],
  ['贾谊', { author: '贾谊', dynasty: '汉' }],
  ['曹操', { author: '曹操', dynasty: '汉末' }],
]);

const AUTHOR_ALIAS_MAP = new Map([
  ['刘邦', ['汉高祖', '刘季']],
  ['刘彻', ['汉武帝']],
  ['汉武帝', ['刘彻']],
  ['陶渊明', ['陶潜']],
  ['曹操', ['魏武帝']],
  ['曹丕', ['魏文帝']],
  ['李煜', ['李后主']],
  ['唐寅', ['唐伯虎']],
]);

async function fetchText(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': 'Shijing-werneror-poetry-importer' },
        signal: AbortSignal.timeout(90_000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${url}`);
      return await r.text();
    } catch (err) {
      if (attempt >= 3) throw err;
      await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
    }
  }
}

async function cachedFile(filename) {
  const localPath = path.join(CORPUS_ROOT, filename);
  try {
    const stat = await fs.stat(localPath);
    if (stat.size > 0) return await fs.readFile(localPath, 'utf8');
  } catch {
    // download below
  }
  const url = `https://raw.githubusercontent.com/Werneror/Poetry/${WERNEROR_COMMIT}/${encodeURIComponent(filename)}`;
  console.log(`Downloading ${filename} ...`);
  const text = await fetchText(url);
  await fs.writeFile(localPath + '.tmp', text, 'utf8');
  await fs.rename(localPath + '.tmp', localPath);
  return text;
}

function normalize(text) {
  return String(text || '')
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .toLowerCase();
}

function cleanAuthor(raw) {
  const value = String(raw || '')
    .trim()
    .replace(/\s+/g, '');
  if (!value || /^(?:作者未详|无名氏|佚名|不详|阙名|未知)$/u.test(value)) return '佚名';
  return value;
}

/** RFC-4180 compliant streaming CSV parser returning rows of strings. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const len = src.length;

  for (let i = 0; i < len; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (i + 1 < len && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

/** Split dense single-string poetry content into clean display paragraphs/lines. */
function splitParagraphs(rawContent) {
  const cleaned = String(rawContent || '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!cleaned) return [];
  const rawLines = cleaned
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (rawLines.length >= 2) return rawLines;

  // Split single block on terminal Chinese/ASCII punctuation while keeping closing quotes attached
  const pieces = cleaned
    .split(/(?<=[。！？；?!;][”’」』）】]?)/u)
    .map((s) => s.trim())
    .filter(Boolean);
  if (pieces.length <= 1) return [cleaned];

  // Merge tiny standalone punctuation fragments if any
  const merged = [];
  for (const piece of pieces) {
    if (merged.length > 0 && /^[\p{P}\p{S}]+$/u.test(piece)) {
      merged[merged.length - 1] += piece;
    } else {
      merged.push(piece);
    }
  }
  return merged;
}

function inferGenre(title, dynasty, cipaiSet) {
  const cleanTitle = title.trim();
  const baseTitle = cleanTitle.split(/[·•\s]/)[0];
  if (cipaiSet.has(baseTitle) || cipaiSet.has(cleanTitle)) return '词';
  if (/赋(?:并序|序)?$/.test(cleanTitle)) return '赋';
  if (dynasty === '元' && /^【[^】]+】/.test(cleanTitle)) return '曲';
  return '诗';
}

function makeShortBio(text) {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  const firstSentence = clean.split(/(?<=[。！？])/u)[0]?.trim() || clean;
  return firstSentence.length > 120 ? firstSentence.slice(0, 118) + '…' : firstSentence;
}

/** Extract curated biographies from `app/poets/gallery/gallery-data.ts` and `gallery-supplement.ts`. */
async function loadGalleryBiographies() {
  const byName = new Map();
  const register = (chapterId, poet) => {
    if (!poet?.name || !poet?.bio) return;
    const parts = [];
    const meta = [poet.dynasty, poet.alias, poet.years].filter(Boolean).join(' · ');
    if (meta) parts.push(`${poet.name}（${meta}）。`);
    parts.push(poet.bio.trim());
    if (poet.works) parts.push(`代表作：${poet.works}。`);
    const fullBio = parts.join('');
    const entry = {
      chapterId,
      name: poet.name.trim(),
      allowedDynasties: CHAPTER_TO_CANONICAL_DYNASTIES[chapterId] ?? [],
      shortBio: makeShortBio(poet.bio),
      bio: fullBio,
    };
    const names = [entry.name, ...(AUTHOR_ALIAS_MAP.get(entry.name) ?? [])];
    for (const candidate of names) {
      const norm = normalize(candidate);
      if (!byName.has(norm)) byName.set(norm, []);
      byName.get(norm).push(entry);
    }
  };

  try {
    const galleryDataSrc = await fs.readFile(
      path.resolve('app/poets/gallery/gallery-data.ts'),
      'utf8',
    );
    const startIdx = galleryDataSrc.indexOf('const originalChapters: Chapter[] = ');
    const endIdx = galleryDataSrc.indexOf('\nexport const chapters =', startIdx);
    if (startIdx >= 0 && endIdx > startIdx) {
      const jsonText = galleryDataSrc
        .slice(startIdx + 'const originalChapters: Chapter[] = '.length, endIdx)
        .trim()
        .replace(/;$/, '');
      const parsed = JSON.parse(jsonText);
      for (const ch of parsed) {
        for (const poet of ch.poets ?? []) register(ch.id, poet);
      }
    }
  } catch (err) {
    console.warn('Warning: could not parse gallery-data.ts:', err.message);
  }

  try {
    const suppSrc = await fs.readFile(
      path.resolve('app/poets/gallery/gallery-supplement.ts'),
      'utf8',
    );
    const startIdx = suppSrc.indexOf('export const additions: Record<string, GalleryPoet[]> = ');
    if (startIdx >= 0) {
      const jsonText = suppSrc
        .slice(startIdx + 'export const additions: Record<string, GalleryPoet[]> = '.length)
        .trim()
        .replace(/;$/, '');
      const parsed = JSON.parse(jsonText);
      for (const [chapterId, poets] of Object.entries(parsed)) {
        for (const poet of poets ?? []) register(chapterId, poet);
      }
    }
  } catch (err) {
    console.warn('Warning: could not parse gallery-supplement.ts:', err.message);
  }

  return byName;
}

// 1. Download cipai list + all classical CSV files (cached locally)
const cipaiText = await cachedFile('cipai_2.txt').catch(() => '');
const cipaiSet = new Set(
  cipaiText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 2),
);
console.log(`Loaded ${cipaiSet.size} cipai names.`);

for (const spec of CLASSICAL_FILES) {
  await cachedFile(spec.file);
}
console.log(`All ${CLASSICAL_FILES.length} classical CSV files cached in ${CORPUS_ROOT}`);

const galleryBios = await loadGalleryBiographies();
console.log(`Loaded curated gallery bios for ${galleryBios.size} poet names/aliases.`);

// 2. Connect to PostgreSQL and load existing non-Werneror dedup keys
const pool = new pg.Pool({ connectionString: databaseUrl });
const db = await pool.connect();

try {
  // Load existing (normalized_title, normalized_author) for overlapping dynasties from chinese-poetry
  const overlapDynasties = [...new Set(CLASSICAL_FILES.flatMap((f) => f.overlapDynasties))];
  const existingRows = await db.query(
    `SELECT normalized_title, normalized_author, dynasty
     FROM poetry_library
     WHERE source_commit <> $1 AND dynasty = ANY($2::text[])`,
    [SOURCE_COMMIT_TAG, overlapDynasties],
  );
  const existingPairKeys = new Set();
  for (const row of existingRows.rows) {
    existingPairKeys.add(`${row.normalized_title}|${row.normalized_author}`);
  }
  console.log(
    `Loaded ${existingPairKeys.size} existing non-Werneror (title, author) keys for deduplication.`,
  );

  // 3. Parse CSVs, dedupe, and stage into temp table
  await db.query('BEGIN');
  await db.query(
    'CREATE TEMP TABLE poetry_werneror_import (LIKE poetry_library INCLUDING DEFAULTS) ON COMMIT DROP',
  );

  const seenInRun = new Set();
  const seenIds = new Set();
  const authorPool = new Map(); // key = `${dynasty}:${normName}` -> { name, norm, dynasty, collections: Set }
  const stats = {};
  let totalImported = 0;
  let totalSkippedDup = 0;
  let totalSkippedInvalid = 0;

  for (const spec of CLASSICAL_FILES) {
    const rawCsv = await fs.readFile(path.join(CORPUS_ROOT, spec.file), 'utf8');
    const rows = parseCsv(rawCsv);
    if (rows.length <= 1) continue;

    // Header: 题目,朝代,作者,内容
    let fileInserted = 0;
    const batch = [];

    const flushBatch = async () => {
      if (batch.length === 0) return;
      await db.query(
        `INSERT INTO poetry_werneror_import(
          id, title, author, dynasty, genre, paragraphs, original,
          source_path, source_commit, normalized_title, normalized_author, search_text, collection
        )
        SELECT
          id, title, author, dynasty, genre, paragraphs, original,
          source_path, source_commit, normalized_title, normalized_author, search_text, collection
        FROM jsonb_to_recordset($1::jsonb) AS x(
          id text, title text, author text, dynasty text, genre text,
          paragraphs jsonb, original jsonb, source_path text, source_commit text,
          normalized_title text, normalized_author text, search_text text, collection text
        )`,
        [JSON.stringify(batch)],
      );
      batch.length = 0;
    };

    for (let idx = 1; idx < rows.length; idx++) {
      const cols = rows[idx];
      if (!cols || cols.length < 4) {
        totalSkippedInvalid++;
        continue;
      }
      const title = String(cols[0] || '').trim();
      const rawAuthor = cleanAuthor(cols[2]);
      const override = CANONICAL_AUTHOR_OVERRIDES.get(rawAuthor);
      const author = override?.author ?? rawAuthor;
      const effectiveDynasty = override?.dynasty ?? spec.dynasty;
      const rawContent = String(cols[3] || '').trim();
      if (!title || !rawContent) {
        totalSkippedInvalid++;
        continue;
      }
      const paragraphs = splitParagraphs(rawContent);
      if (paragraphs.length === 0) {
        totalSkippedInvalid++;
        continue;
      }

      const normTitle = normalize(title);
      const normAuthor = normalize(author);
      if (!normTitle) {
        totalSkippedInvalid++;
        continue;
      }

      // Skip if already present in chinese-poetry (preserving higher-quality唐/宋/元/诗经/楚辞/曹操)
      const pairKey = `${normTitle}|${normAuthor}`;
      if (existingPairKeys.has(pairKey)) {
        totalSkippedDup++;
        continue;
      }

      const contentHash = createHash('sha256')
        .update(normalize(paragraphs.join('')))
        .digest('hex')
        .slice(0, 12);
      const runKey = `${effectiveDynasty}|${normTitle}|${normAuthor}|${contentHash}`;
      if (seenInRun.has(runKey)) {
        totalSkippedDup++;
        continue;
      }
      seenInRun.add(runKey);

      const id =
        'cp-' +
        createHash('sha256')
          .update(`werneror:${spec.file}:${normTitle}:${normAuthor}:${contentHash}`)
          .digest('hex')
          .slice(0, 24);
      if (seenIds.has(id)) {
        totalSkippedDup++;
        continue;
      }
      seenIds.add(id);
      const genre = inferGenre(title, effectiveDynasty, cipaiSet);
      const searchText = normalize([title, author, rawAuthor, spec.collection, ...paragraphs].join('\n'));

      batch.push({
        id,
        title,
        author,
        dynasty: effectiveDynasty,
        genre,
        paragraphs,
        original: { title, author: rawAuthor, paragraphs },
        source_path: `werneror/${spec.file}`,
        source_commit: SOURCE_COMMIT_TAG,
        normalized_title: normTitle,
        normalized_author: normAuthor,
        search_text: searchText,
        collection: spec.collection,
      });
      fileInserted++;
      totalImported++;

      if (author !== '佚名' && normAuthor) {
        const aKey = `${effectiveDynasty}:${normAuthor}`;
        let aEntry = authorPool.get(aKey);
        if (!aEntry) {
          aEntry = {
            name: author,
            norm: normAuthor,
            dynasty: effectiveDynasty,
            collections: new Set(),
          };
          authorPool.set(aKey, aEntry);
        }
        aEntry.collections.add(spec.collection);
      }

      if (batch.length >= 1000) await flushBatch();
    }
    await flushBatch();
    stats[spec.file] = fileInserted;
    console.log(
      `Staged ${spec.file} (${spec.dynasty}): +${fileInserted} poems (running total: ${totalImported})`,
    );
  }

  console.log('Merging staged poems into poetry_library ...');
  await db.query('CREATE UNIQUE INDEX ON poetry_werneror_import(id)');
  await db.query(`
    INSERT INTO poetry_library
    SELECT * FROM poetry_werneror_import
    ON CONFLICT (id) DO UPDATE SET
      title = excluded.title,
      author = excluded.author,
      dynasty = excluded.dynasty,
      genre = excluded.genre,
      paragraphs = excluded.paragraphs,
      original = excluded.original,
      source_path = excluded.source_path,
      source_commit = excluded.source_commit,
      normalized_title = excluded.normalized_title,
      normalized_author = excluded.normalized_author,
      search_text = excluded.search_text,
      collection = excluded.collection
  `);
  await db.query(
    `DELETE FROM poetry_library p
     WHERE p.source_commit = $1
       AND NOT EXISTS (SELECT 1 FROM poetry_werneror_import n WHERE n.id = p.id)`,
    [SOURCE_COMMIT_TAG],
  );

  // 4. Upsert Werneror authors into poetry_authors without overwriting richer chinese-poetry bios
  console.log(`Preparing ${authorPool.size} authors for poetry_authors ...`);
  const existingAuthorsRes = await db.query(
    'SELECT id, normalized_name, dynasty, bio, short_bio, sources FROM poetry_authors',
  );
  const existingAuthorMap = new Map();
  for (const row of existingAuthorsRes.rows) {
    existingAuthorMap.set(`${row.dynasty}:${row.normalized_name}`, row);
  }
  const eraEquivalents = {
    魏晋: ['魏晋', '晋', '汉末'],
    南北朝: ['南北朝', '晋'],
    汉: ['汉', '汉末'],
  };

  const authorUpserts = [];
  for (const [aKey, info] of authorPool.entries()) {
    const equivDynasties = eraEquivalents[info.dynasty] ?? [info.dynasty];
    const existing = equivDynasties
      .map((d) => existingAuthorMap.get(`${d}:${info.norm}`))
      .find(Boolean);
    const bioCandidates = galleryBios.get(info.norm) ?? [];
    const matchedGalleryBio = bioCandidates.find((b) => b.allowedDynasties.includes(info.dynasty));

    // If an author already exists with a rich bio (from chinese-poetry), don't duplicate or overwrite;
    // poem_count is refreshed globally below.
    if (existing && existing.bio && existing.bio.trim().length > 0) {
      continue;
    }

    const bio = matchedGalleryBio?.bio ?? '';
    const shortBio = matchedGalleryBio?.shortBio ?? '';
    const sources = [
      ...new Set([
        ...(Array.isArray(existing?.sources) ? existing.sources : []),
        ...info.collections,
      ]),
    ];

    authorUpserts.push({
      id: existing?.id ?? 'pa-' + createHash('sha256').update(aKey).digest('hex').slice(0, 20),
      name: info.name,
      name_original: info.name,
      normalized_name: info.norm,
      dynasty: info.dynasty,
      short_bio: shortBio,
      bio,
      bio_original: bio,
      sources,
      source_commit: existing?.id ? SOURCE_COMMIT_TAG : SOURCE_COMMIT_TAG,
      search_text: normalize([info.name, info.dynasty, shortBio, bio].join('\n')),
    });
  }

  for (let i = 0; i < authorUpserts.length; i += 500) {
    await db.query(
      `INSERT INTO poetry_authors(
        id, name, name_original, normalized_name, dynasty,
        short_bio, bio, bio_original, sources, poem_count, source_commit, search_text
      )
      SELECT
        id, name, name_original, normalized_name, dynasty,
        short_bio, bio, bio_original, sources, 0, source_commit, search_text
      FROM jsonb_to_recordset($1::jsonb) AS x(
        id text, name text, name_original text, normalized_name text, dynasty text,
        short_bio text, bio text, bio_original text, sources jsonb, source_commit text, search_text text
      )
      ON CONFLICT (id) DO UPDATE SET
        short_bio = CASE WHEN poetry_authors.short_bio = '' THEN excluded.short_bio ELSE poetry_authors.short_bio END,
        bio = CASE WHEN poetry_authors.bio = '' THEN excluded.bio ELSE poetry_authors.bio END,
        bio_original = CASE WHEN poetry_authors.bio_original = '' THEN excluded.bio_original ELSE poetry_authors.bio_original END,
        sources = excluded.sources,
        search_text = CASE WHEN poetry_authors.bio = '' THEN excluded.search_text ELSE poetry_authors.search_text END`,
      [JSON.stringify(authorUpserts.slice(i, i + 500))],
    );
  }

  // 5. Recalculate poem_count for EVERY author in poetry_authors (exact dynasty match, then cross-dynasty alias for 晋/魏晋, 汉末/汉)
  console.log('Recalculating poem_count across poetry_authors ...');
  await db.query(`
    WITH counts AS (
      SELECT normalized_author, dynasty, count(*)::integer AS cnt
      FROM poetry_library
      GROUP BY normalized_author, dynasty
    )
    UPDATE poetry_authors a
    SET poem_count = COALESCE(c.cnt, 0)
    FROM counts c
    WHERE a.normalized_name = c.normalized_author
      AND a.dynasty = c.dynasty
  `);

  // Link dynasty label variants within same historical chapter (e.g. 晋 陶渊明 <-> 魏晋 陶渊明, 汉末 曹操 <-> 魏晋 曹操)
  await db.query(`
    WITH era_counts AS (
      SELECT
        normalized_author,
        CASE
          WHEN dynasty IN ('魏晋', '晋', '南北朝') THEN 'weijin'
          WHEN dynasty IN ('汉', '汉末', '秦') THEN 'qinhan'
          ELSE dynasty
        END AS era_bucket,
        count(*)::integer AS cnt
      FROM poetry_library
      GROUP BY 1, 2
    )
    UPDATE poetry_authors a
    SET poem_count = ec.cnt
    FROM era_counts ec
    WHERE a.poem_count = 0
      AND a.normalized_name = ec.normalized_author
      AND (
        CASE
          WHEN a.dynasty IN ('魏晋', '晋', '南北朝') THEN 'weijin'
          WHEN a.dynasty IN ('汉', '汉末', '秦') THEN 'qinhan'
          ELSE a.dynasty
        END
      ) = ec.era_bucket
  `);

  await db.query('CREATE INDEX IF NOT EXISTS poetry_library_dynasty_idx ON poetry_library(dynasty)');
  await db.query('COMMIT');
  await db.query('ANALYZE poetry_library');
  await db.query('ANALYZE poetry_authors');

  const libSummary = await db.query(
    'SELECT dynasty, count(*)::int AS poems FROM poetry_library GROUP BY dynasty ORDER BY poems DESC',
  );
  const authSummary = await db.query(
    'SELECT dynasty, count(*)::int AS authors, coalesce(sum(poem_count),0)::int AS linked_poems FROM poetry_authors GROUP BY dynasty ORDER BY authors DESC',
  );
  console.log(
    JSON.stringify(
      {
        importedPoems: totalImported,
        skippedDuplicates: totalSkippedDup,
        skippedInvalid: totalSkippedInvalid,
        upsertedAuthors: authorUpserts.length,
        libraryByDynasty: libSummary.rows,
        authorsByDynasty: authSummary.rows,
      },
      null,
      2,
    ),
  );
} catch (err) {
  await db.query('ROLLBACK');
  throw err;
} finally {
  db.release();
  await pool.end();
}
