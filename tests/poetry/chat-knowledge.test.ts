import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { getScrollPoet } from '@/lib/poetry/scroll-poets';
import { poetKnowledgeWithEvidence } from '@/lib/server/poet-knowledge';
import { lessonPoetryKnowledge, retrieveChatPoetry } from '@/lib/server/poetry-chat-knowledge';

vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({ pool }),
}));

const db = new PGlite();
const pool = {
  query: (sql: string, values?: unknown[]) => db.query(sql, values),
} as unknown as Pool;

beforeAll(async () => {
  await db.exec(`
    CREATE TABLE poetry_library (id text, title text, author text, normalized_title text,
      normalized_author text, paragraphs jsonb);
    CREATE TABLE poetry_annotations (id text, title text, author text, normalized_title text,
      normalized_author text, remark text, translation text, appreciation text, source text);
  `);
  await db.query('INSERT INTO poetry_library VALUES ($1,$2,$3,$4,$5,$6)', [
    'water',
    '望庐山瀑布水二首',
    '李白',
    '望庐山瀑布水二首',
    '李白',
    JSON.stringify([
      '西登香炉峰',
      '一',
      '二',
      '三',
      '四',
      '五',
      '日照香炉生紫烟',
      '飞流直下三千尺',
    ]),
  ]);
  await db.exec(`
    INSERT INTO poetry_library VALUES
      ('other','望庐山瀑布','其他作者','望庐山瀑布','其他作者','["错误作者原文"]'),
      ('exact','静夜思','李白','静夜思','李白','["床前明月光"]'),
      ('long','静夜思续篇','李白','静夜思续篇','李白','["较低优先级文本"]');
    INSERT INTO poetry_annotations VALUES
      ('a','望庐山瀑布','李白','望庐山瀑布','李白','香炉：香炉峰。','阳光照耀香炉峰。','以银河比喻瀑布。','fixture-source'),
      ('b','望庐山瀑布','其他作者','望庐山瀑布','其他作者','错误注释','','','other-source');
  `);
});
afterAll(() => db.close());

describe('poet knowledge title aliases and annotation evidence', () => {
  it.each(['请解释《望庐山瀑布》', '请讲讲望庐山瀑布'])(
    'retrieves the longer collection title and late paragraphs: %s',
    async (question) => {
      const result = await poetKnowledgeWithEvidence(pool, getScrollPoet('li-bai')!, question);
      expect(result.promptText).toContain('日照香炉生紫烟');
      expect(result.promptText).toContain('香炉：香炉峰。');
      expect(result.promptText).not.toContain('错误');
      expect(result.evidence.some((e) => e.source.includes('poetry_library'))).toBe(true);
      expect(
        result.evidence.some(
          (e) => e.source.includes('poetry_annotations') && e.source.includes('fixture-source'),
        ),
      ).toBe(true);
    },
  );

  it('ranks an exact title before prefix matches', async () => {
    const result = await poetKnowledgeWithEvidence(pool, getScrollPoet('li-bai')!, '《静夜思》');
    const poems = result.evidence.filter((e) => e.source.includes('poetry_library'));
    expect(poems[0]?.title).toContain('《静夜思》');
  });

  it('does not retrieve unrelated titles on greetings or made-up titles', async () => {
    for (const question of ['你好', '《不存在的月亮诗》']) {
      const result = await poetKnowledgeWithEvidence(pool, getScrollPoet('li-bai')!, question);
      expect(
        result.evidence.filter((e) => /poetry_library|poetry_annotations/.test(e.source)),
      ).toEqual([]);
    }
  });

  it('asks for the author instead of mixing same-title annotations', async () => {
    const result = await retrieveChatPoetry(pool, { question: '《望庐山瀑布》' });
    expect(result.evidence).toEqual([]);
    expect(result.promptText).toContain('确认作者');
  });

  it('detects ambiguity even when the first two exact results share one author', async () => {
    await db.exec(`INSERT INTO poetry_library VALUES
      ('s1','送别','甲','送别','甲','["甲诗一"]'),
      ('s2','送别','甲','送别','甲','["甲诗二"]'),
      ('s3','送别','乙','送别','乙','["乙诗"]')`);
    const result = await retrieveChatPoetry(pool, { question: '《送别》' });
    expect(result.evidence).toEqual([]);
    expect(result.promptText).toContain('确认作者');
  });

  it('retrieves annotations using the lesson title and author for a follow-up question', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://isolated-chat-test');
    try {
      const result = await lessonPoetryKnowledge(
        '这里的香炉是什么意思？',
        '《望庐山瀑布》\n作者：李白\n日照香炉生紫烟',
      );
      expect(result.promptText).toContain('香炉：香炉峰。');
      expect(result.evidence.some((e) => e.source.includes('poetry_annotations'))).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('prefers an explicitly asked title over the classroom title', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://isolated-chat-test');
    try {
      const result = await lessonPoetryKnowledge('解释《静夜思》', '《望庐山瀑布》\n作者：李白');
      expect(result.promptText).toContain('床前明月光');
      expect(result.promptText).not.toContain('香炉峰');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('uses a question author instead of the author of a different classroom poem', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://isolated-chat-test');
    try {
      const result = await lessonPoetryKnowledge('解释李白《静夜思》', '《登高》\n作者：杜甫');
      expect(result.promptText).toContain('床前明月光');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('detects poet names mentioned in bio/career questions without guillemets and attaches itinerary evidence', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://isolated-chat-test');
    try {
      const result = await lessonPoetryKnowledge(
        '杜牧一生都在哪些地方做过官?',
        '《山行》\n远上寒山石径斜，白云生处有人家。',
      );
      expect(result.evidence.some((e) => e.source.includes('poet-itineraries'))).toBe(true);
      expect(result.promptText).toContain('杜牧');
      expect(result.promptText).toContain('扬州');
      expect(result.promptText).toContain('湖州');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('keeps poem evidence available when the annotations table is not installed', async () => {
    await db.exec('ALTER TABLE poetry_annotations RENAME TO annotations_saved');
    try {
      const result = await poetKnowledgeWithEvidence(
        pool,
        getScrollPoet('li-bai')!,
        '《望庐山瀑布》',
      );
      expect(result.promptText).toContain('日照香炉生紫烟');
      expect(result.evidence.some((e) => e.source.includes('poetry_annotations'))).toBe(false);
    } finally {
      await db.exec('ALTER TABLE annotations_saved RENAME TO poetry_annotations');
    }
  });
});
