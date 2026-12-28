import { describe, expect, it } from 'vitest';
import {
  ADMIN_POETRY_SOURCE,
  BATCH_TEXT_SAMPLE,
  defaultCollectionFor,
  parseBatchPoetryInput,
} from '@/lib/poetry/admin-poetry';
import {
  batchImportAdminPoems,
  createAdminPoem,
  deleteAdminPoem,
  updateAdminPoem,
} from '@/lib/server/admin-poetry';

interface StoredPoem {
  id: string;
  title: string;
  author: string;
  dynasty: string;
  genre: string;
  paragraphs: string[];
  source_path: string;
  normalized_title: string;
  normalized_author: string;
  search_text: string;
  collection: string;
}

interface StoredAuthor {
  id: string;
  name: string;
  normalized_name: string;
  dynasty: string;
  bio: string;
  short_bio: string;
  sources: string[];
  poem_count: number;
}

function createInMemoryPoetryDb() {
  const poems = new Map<string, StoredPoem>();
  const authors = new Map<string, StoredAuthor>();

  const query = async <T = Record<string, unknown>>(
    sql: string,
    values: unknown[] = [],
  ): Promise<{ rows: T[] }> => {
    const clean = sql.replace(/\s+/g, ' ').trim();

    if (clean.startsWith('SELECT id, title, author, dynasty, collection, source_path FROM poetry_library')) {
      const [normAuthor, normTitle, excludeId] = values as [string, string, string];
      const match = [...poems.values()].find(
        (p) =>
          p.normalized_author === normAuthor &&
          p.normalized_title === normTitle &&
          (!excludeId || p.id !== excludeId),
      );
      return { rows: (match ? [match] : []) as T[] };
    }

    if (clean.startsWith('INSERT INTO poetry_library')) {
      const [
        id,
        title,
        author,
        dynasty,
        genre,
        paragraphsJson,
        ,
        sourcePath,
        ,
        normalizedTitle,
        normalizedAuthor,
        searchText,
        collection,
      ] = values as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      const row: StoredPoem = {
        id,
        title,
        author,
        dynasty,
        genre,
        paragraphs: JSON.parse(paragraphsJson) as string[],
        source_path: sourcePath,
        normalized_title: normalizedTitle,
        normalized_author: normalizedAuthor,
        search_text: searchText,
        collection,
      };
      poems.set(id, row);
      return { rows: [row] as T[] };
    }

    if (clean.startsWith('SELECT author, dynasty, collection FROM poetry_library WHERE id = $1')) {
      const prev = poems.get(values[0] as string);
      return { rows: (prev ? [prev] : []) as T[] };
    }

    if (clean.startsWith('UPDATE poetry_library SET')) {
      const [
        id,
        title,
        author,
        dynasty,
        genre,
        paragraphsJson,
        ,
        normalizedTitle,
        normalizedAuthor,
        searchText,
        collection,
      ] = values as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      const existing = poems.get(id);
      if (!existing) return { rows: [] };
      const updated: StoredPoem = {
        ...existing,
        title,
        author,
        dynasty,
        genre,
        paragraphs: JSON.parse(paragraphsJson) as string[],
        normalized_title: normalizedTitle,
        normalized_author: normalizedAuthor,
        search_text: searchText,
        collection,
      };
      poems.set(id, updated);
      return { rows: [updated] as T[] };
    }

    if (clean.startsWith('DELETE FROM poetry_library WHERE id = $1')) {
      const id = values[0] as string;
      const existing = poems.get(id);
      if (!existing) return { rows: [] };
      poems.delete(id);
      return { rows: [existing] as T[] };
    }

    if (clean.startsWith('SELECT count(*)::int AS cnt FROM poetry_library')) {
      const [normAuthor, dynasty] = values as [string, string];
      const cnt = [...poems.values()].filter(
        (p) => p.normalized_author === normAuthor && p.dynasty === dynasty,
      ).length;
      return { rows: [{ cnt }] as T[] };
    }

    if (clean.startsWith('SELECT id, bio, short_bio, sources FROM poetry_authors')) {
      const [normName, dynasty] = values as [string, string];
      const found = [...authors.values()].find(
        (a) => a.normalized_name === normName && a.dynasty === dynasty,
      );
      return { rows: (found ? [found] : []) as T[] };
    }

    if (clean.startsWith('INSERT INTO poetry_authors')) {
      const [id, name, , normName, dynasty, shortBio, bio, , sourcesJson, poemCount] = values as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        number,
      ];
      const row: StoredAuthor = {
        id,
        name,
        normalized_name: normName,
        dynasty,
        short_bio: shortBio,
        bio,
        sources: JSON.parse(sourcesJson) as string[],
        poem_count: poemCount,
      };
      authors.set(id, row);
      return { rows: [row] as T[] };
    }

    if (clean.startsWith('UPDATE poetry_authors SET')) {
      const [id, poemCount, bio, shortBio, sourcesJson] = values as [
        string,
        number,
        string,
        string,
        string,
      ];
      const existing = authors.get(id);
      if (existing) {
        existing.poem_count = poemCount;
        existing.bio = bio;
        existing.short_bio = shortBio;
        existing.sources = JSON.parse(sourcesJson) as string[];
      }
      return { rows: [] };
    }

    throw new Error(`Unexpected SQL in test mock: ${clean}`);
  };

  return { query, poems, authors };
}

describe('admin poetry batch parser', () => {
  it('parses the Ming Dynasty structured text sample cleanly', () => {
    const parsed = parseBatchPoetryInput(BATCH_TEXT_SAMPLE);
    expect(parsed.errors).toEqual([]);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toMatchObject({
      title: '石灰吟',
      author: '于谦',
      dynasty: '明',
      genre: '诗',
      collection: '明诗',
    });
    expect(parsed.items[0]?.paragraphs).toHaveLength(2);
    expect(parsed.items[1]).toMatchObject({
      title: '临江仙·滚滚长江东逝水',
      author: '杨慎',
      dynasty: '明',
      genre: '词',
      collection: '明词',
    });
    expect(parsed.items[1]?.paragraphs).toHaveLength(6);
  });

  it('parses JSON array format with both paragraphs arrays and newline content strings', () => {
    const raw = JSON.stringify([
      {
        title: '桃花庵歌',
        author: '唐寅',
        dynasty: '明',
        genre: '诗',
        content: '桃花坞里桃花庵，桃花庵下桃花仙。\n桃花仙人种桃树，又摘桃花卖酒钱。',
      },
    ]);
    const parsed = parseBatchPoetryInput(raw);
    expect(parsed.errors).toEqual([]);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]?.collection).toBe(defaultCollectionFor('明', '诗'));
    expect(parsed.items[0]?.paragraphs).toEqual([
      '桃花坞里桃花庵，桃花庵下桃花仙。',
      '桃花仙人种桃树，又摘桃花卖酒钱。',
    ]);
  });

  it('reports clear validation errors for missing fields or invalid JSON', () => {
    expect(parseBatchPoetryInput('{bad json').errors[0]).toContain('JSON');
    const missing = parseBatchPoetryInput('标题：无名诗\n正文：\n测试一句');
    expect(missing.items).toHaveLength(0);
    expect(missing.errors[0]).toContain('作者');
  });
});

describe('admin poetry server CRUD & author synchronization', () => {
  it('creates, prevents duplicates, updates, and deletes Ming Dynasty poems while syncing poetry_authors', async () => {
    const db = createInMemoryPoetryDb();

    const created = await createAdminPoem(db, {
      title: '石灰吟',
      author: '于谦',
      dynasty: '明',
      genre: '诗',
      paragraphs: ['千锤万凿出深山，烈火焚烧若等闲。', '粉骨碎身浑不怕，要留清白在人间。'],
      authorBio: '于谦（1398—1457），明代名臣、诗人。',
    });

    expect(created.poem.isManual).toBe(true);
    expect(created.poem.sourcePath).toBe(ADMIN_POETRY_SOURCE);
    expect(created.poem.collection).toBe('明诗');
    expect(db.authors.size).toBe(1);
    const yuqian = [...db.authors.values()][0];
    expect(yuqian?.name).toBe('于谦');
    expect(yuqian?.dynasty).toBe('明');
    expect(yuqian?.poem_count).toBe(1);

    // Duplicate guard rejects same author + title by default
    await expect(
      createAdminPoem(db, {
        title: '石灰吟',
        author: '于谦',
        dynasty: '明',
        genre: '诗',
        paragraphs: ['千锤万凿出深山'],
      }),
    ).rejects.toThrow(/已存在/);

    // Update poem title & verify update returns updated record
    const updated = await updateAdminPoem(db, created.poem.id, {
      title: '石灰吟（修订）',
      author: '于谦',
      dynasty: '明',
      genre: '诗',
      paragraphs: ['千锤万凿出深山，烈火焚烧若等闲。', '粉骨碎身浑不怕，要留清白在人间。'],
    });
    expect(updated?.title).toBe('石灰吟（修订）');

    // Delete poem & verify author poem_count recalculates to 0
    const removed = await deleteAdminPoem(db, created.poem.id);
    expect(removed.deleted).toBe(true);
    expect(yuqian?.poem_count).toBe(0);
  });

  it('batch imports with skip and overwrite modes and syncs author counts', async () => {
    const db = createInMemoryPoetryDb();
    const parsed = parseBatchPoetryInput(BATCH_TEXT_SAMPLE);

    const first = await batchImportAdminPoems(db, parsed.items, 'skip');
    expect(first.createdCount).toBe(2);
    expect(first.skippedCount).toBe(0);
    expect(db.authors.size).toBe(2);

    const secondSkip = await batchImportAdminPoems(db, parsed.items, 'skip');
    expect(secondSkip.createdCount).toBe(0);
    expect(secondSkip.skippedCount).toBe(2);
    expect(secondSkip.duplicates).toHaveLength(2);

    const thirdOverwrite = await batchImportAdminPoems(db, parsed.items, 'overwrite');
    expect(thirdOverwrite.updatedCount).toBe(2);
    expect(thirdOverwrite.createdCount).toBe(0);
    expect(db.poems.size).toBe(2);
  });
});
