import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ db: null as unknown as PGlite }));
vi.mock('@/lib/persistence/server-provider', () => ({
  getServerPersistenceProvider: async () => ({ pool: state.db }),
}));
vi.mock('@/lib/server/poetry-geo-photos', () => ({
  ensureGallerySchema: async () => {},
  readGalleryState: async () => ({}),
  curatedPhotos: () => [],
  galleryPhotos: () => [],
}));

describe('province poem discovery query', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.stubEnv('DATABASE_URL', 'postgres://unused/province-test');
    state.db = new PGlite();
    await state.db.exec(`CREATE TABLE poetry_library (
      id text PRIMARY KEY, title text, normalized_title text, author text, dynasty text,
      collection text, paragraphs jsonb, search_text text
    )`);
    const rows = [
      [
        'fengqiao',
        '枫桥夜泊',
        '张继',
        ['月落乌啼霜满天，江枫渔火对愁眠。', '姑苏城外寒山寺，夜半钟声到客船。'],
      ],
      [
        'guangling',
        '黄鹤楼送孟浩然之广陵',
        '李白',
        ['故人西辞黄鹤楼，烟花三月下扬州。', '孤帆远影碧空尽，唯见长江天际流。'],
      ],
      [
        'hubei',
        '黄鹤楼',
        '崔颢',
        ['昔人已乘黄鹤去，此地空余黄鹤楼。', '黄鹤一去不复返，白云千载空悠悠。'],
      ],
      ['author-only', '山中', '姑苏居士', ['松风入窗秋色晚。', '白云出岫水声清。']],
      ['broad-only', '忆江南', '某人', ['江南风景好。', '春来绿满园。']],
      ['wrong-phoenix', '凤凰台', '杜甫', ['亭亭凤凰台，北对西康州。', '西伯今寂寞，凰声亦悠悠。']],
      [
        'right-phoenix',
        '登金陵凤凰台',
        '李白',
        ['凤凰台上凤凰游，凤去台空江自流。', '吴宫花草埋幽径，晋代衣冠成古丘。'],
      ],
      [
        'fengqiao-copy',
        '枫桥夜泊',
        '张继',
        ['月落乌啼霜满天，江枫渔火对愁眠。', '姑苏城外寒山寺，夜半钟声到客船。'],
      ],
      ['verse-only', '夜泊', '某人', ['夜泊姑苏城外水。', '孤帆一片月明中。']],
      ...Array.from({ length: 15 }, (_, index) => [
        `extra-${index.toString().padStart(2, '0')}`,
        `金陵怀古${index}`,
        '某人',
        [`金陵城边秋水长，第${index}阕。`, '故人不见古台荒。'],
      ]),
    ];
    for (const [id, title, author, paragraphs] of rows) {
      await state.db.query('INSERT INTO poetry_library VALUES ($1,$2,$2,$3,$4,$5,$6,$7)', [
        id,
        title,
        author,
        '唐',
        '唐诗',
        JSON.stringify(paragraphs),
        `${title}${author}${(paragraphs as string[]).join('')}`,
      ]);
    }
  });
  afterEach(async () => {
    await state.db.close();
    vi.unstubAllEnvs();
  });

  it('finds ancient aliases, records matched places, and excludes author-name and broad-region matches', async () => {
    const { readProvinceExploration } = await import('@/lib/server/province-exploration');
    const result = await readProvinceExploration('江苏');
    expect(result.province).toBe('江苏省');
    expect(result.poems.find((poem) => poem.id === 'fengqiao')?.placeName).toBe('枫桥');
    expect(result.poems.find((poem) => poem.id === 'guangling')?.matchedPhrase).toBe('广陵');
    expect(
      result.poems.some((poem) =>
        ['hubei', 'author-only', 'broad-only', 'wrong-phoenix'].includes(poem.id),
      ),
    ).toBe(false);
    expect(result.photos).toEqual({});
    expect(result.nextOffset).toBe(12);
    const next = await readProvinceExploration('江苏', result.nextOffset!);
    const ids = [...result.poems, ...next.poems].map((poem) => poem.id);
    expect(ids).toHaveLength(19);
    expect(new Set(ids).size).toBe(19);
    expect(ids).toContain('verse-only');
    expect(ids).toContain('right-phoenix');
    expect([...result.poems, ...next.poems].filter((poem) => poem.author === '张继')).toHaveLength(
      1,
    );
    expect(next.nextOffset).toBeNull();
  });

  it('reports database failure instead of silently returning no works', async () => {
    vi.stubEnv('DATABASE_URL', '');
    const { readProvinceExploration } = await import('@/lib/server/province-exploration');
    await expect(readProvinceExploration('江苏')).rejects.toThrow('诗词库尚未连接');
  });
});
