/**
 * Import human-curated classical Chinese poetry annotations, translations,
 * appreciations, and thematic tags from `chinese-gushiwen` JSON files into the
 * PostgreSQL `poetry_annotations` table. Zero AI model calls.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import pg from 'pg';

const sourceDir = path.resolve(process.argv[2] || '../output/chinese-gushiwen/guwen');
const openccDir = path.resolve(process.argv[3] || '../output/poetry-library');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

async function loadOpenCC(dir) {
  const charMap = new Map();
  const phraseMap = new Map();
  try {
    const chars = await fs.readFile(path.join(dir, 'TSCharacters.txt'), 'utf8');
    const phrases = await fs.readFile(path.join(dir, 'TSPhrases.txt'), 'utf8');
    for (const [dict, text] of [
      [charMap, chars],
      [phraseMap, phrases],
    ]) {
      for (const line of text.split('\n')) {
        if (!line || line.startsWith('#')) continue;
        const [from, choices] = line.trim().split('\t');
        if (from && choices) dict.set(from, choices.split(' ')[0]);
      }
    }
  } catch {
    // Source dataset is already simplified Chinese; OpenCC is optional normalization.
  }
  const phrasePattern = phraseMap.size
    ? new RegExp(
        [...phraseMap.keys()]
          .sort((a, b) => b.length - a.length)
          .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('|'),
        'gu',
      )
    : null;
  return (text) => {
    const base = String(text || '');
    const phrased = phrasePattern ? base.replace(phrasePattern, (s) => phraseMap.get(s) ?? s) : base;
    if (!charMap.size) return phrased.trim();
    return [...phrased]
      .map((c) => charMap.get(c) ?? c)
      .join('')
      .trim();
  };
}

function normalizeKey(text) {
  return String(text || '')
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .toLowerCase();
}

function cleanBlock(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/^[\u3000\t ]+/gm, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanDynasty(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value === '唐代') return '唐';
  if (value === '宋代') return '宋';
  if (value === '元代') return '元';
  if (value === '明代') return '明';
  if (value === '清代') return '清';
  if (value === '两汉') return '汉';
  if (value === '魏晋') return '晋';
  if (value === '南北朝') return '南北朝';
  if (value === '隋代') return '隋';
  if (value === '五代') return '五代';
  return value.replace(/代$/, '');
}

const NOISY_TAG_RE = /^(?:早教|小学|初中|高中|课本|必背|语文|年级|选修|人教|部编|统编|苏教)/;

function cleanTags(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const tag = String(item || '').trim();
    if (!tag || tag.length > 14 || NOISY_TAG_RE.test(tag) || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 10) break;
  }
  return out;
}

function richnessScore(item) {
  return (
    (item.remark ? 1000 + Math.min(item.remark.length, 2000) : 0) +
    (item.appreciation ? 800 + Math.min(item.appreciation.length, 2000) : 0) +
    (item.translation ? 600 + Math.min(item.translation.length, 2000) : 0) +
    item.tags.length * 20
  );
}

const toSimplified = await loadOpenCC(openccDir);
const files = (await fs.readdir(sourceDir)).filter((f) => f.endsWith('.json')).sort();
if (!files.length) throw new Error(`No .json files found in ${sourceDir}`);

const deduped = new Map();
let rawCount = 0;

for (const file of files) {
  const rawText = (await fs.readFile(path.join(sourceDir, file), 'utf8')).trim();
  if (!rawText) continue;
  const rows = rawText.startsWith('[')
    ? JSON.parse(rawText)
    : rawText
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line));

  for (const row of rows) {
    rawCount++;
    const title = toSimplified(row.title || '');
    const author = toSimplified(row.writer || row.author || '');
    if (!title) continue;
    const remark = cleanBlock(row.remark || row.notes || '');
    const translation = cleanBlock(row.translation || '');
    const appreciation = cleanBlock(row.shangxi || row.appreciation || '');
    const tags = cleanTags(row.type || row.tags || []);
    if (!remark && !translation && !appreciation && tags.length === 0) continue;

    const normalizedTitle = normalizeKey(title);
    const normalizedAuthor = normalizeKey(author);
    if (!normalizedTitle) continue;

    const key = `${normalizedTitle}::${normalizedAuthor}`;
    const candidate = {
      id: `pa_${createHash('sha1').update(key).digest('hex').slice(0, 16)}`,
      title,
      author,
      dynasty: cleanDynasty(toSimplified(row.dynasty || '')),
      normalizedTitle,
      normalizedAuthor,
      tags,
      remark,
      translation,
      appreciation,
      source: 'chinese-gushiwen',
    };

    const existing = deduped.get(key);
    if (!existing || richnessScore(candidate) > richnessScore(existing)) {
      deduped.set(key, candidate);
    }
  }
}

const records = [...deduped.values()];
const withRemark = records.filter((r) => r.remark).length;
const withTranslation = records.filter((r) => r.translation).length;
const withAppreciation = records.filter((r) => r.appreciation).length;
console.log(
  `Parsed ${rawCount} raw entries -> ${records.length} unique annotated poems ` +
    `(remark=${withRemark}, translation=${withTranslation}, appreciation=${withAppreciation})`,
);

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS poetry_annotations (
      id                TEXT PRIMARY KEY,
      title             TEXT NOT NULL,
      author            TEXT NOT NULL,
      dynasty           TEXT NOT NULL DEFAULT '',
      normalized_title  TEXT NOT NULL,
      normalized_author TEXT NOT NULL,
      tags              TEXT[] NOT NULL DEFAULT '{}',
      remark            TEXT NOT NULL DEFAULT '',
      translation       TEXT NOT NULL DEFAULT '',
      appreciation      TEXT NOT NULL DEFAULT '',
      source            TEXT NOT NULL DEFAULT 'chinese-gushiwen',
      updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS poetry_annotations_title_author_idx
      ON poetry_annotations (normalized_title, normalized_author);
    CREATE INDEX IF NOT EXISTS poetry_annotations_title_idx
      ON poetry_annotations (normalized_title);
  `);

  const batchSize = 250;
  for (let i = 0; i < records.length; i += batchSize) {
    const batch = records.slice(i, i + batchSize);
    const values = [];
    const placeholders = batch.map((item, idx) => {
      const base = idx * 11;
      values.push(
        item.id,
        item.title,
        item.author,
        item.dynasty,
        item.normalizedTitle,
        item.normalizedAuthor,
        item.tags,
        item.remark,
        item.translation,
        item.appreciation,
        item.source,
      );
      return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10},$${base + 11})`;
    });
    await pool.query(
      `
      INSERT INTO poetry_annotations (
        id, title, author, dynasty, normalized_title, normalized_author,
        tags, remark, translation, appreciation, source
      )
      VALUES ${placeholders.join(',')}
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        author = EXCLUDED.author,
        dynasty = EXCLUDED.dynasty,
        tags = EXCLUDED.tags,
        remark = EXCLUDED.remark,
        translation = EXCLUDED.translation,
        appreciation = EXCLUDED.appreciation,
        source = EXCLUDED.source,
        updated_at = NOW()
      `,
      values,
    );
  }

  const countRes = await pool.query('SELECT count(*)::int AS total FROM poetry_annotations');
  console.log(`Imported into PostgreSQL poetry_annotations: total=${countRes.rows[0].total}`);
} finally {
  await pool.end();
}
