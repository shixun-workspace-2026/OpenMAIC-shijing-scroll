import { describe, expect, it } from 'vitest';
import {
  addLecturePlace,
  cleanLectureMarkdown,
  currentClassroomVerses,
  explicitLectureLandmarks,
  hasGeographyKnowledge,
  lectureExcerpt,
  resolveMapVerse,
  verseHasGeography,
} from '@/lib/poetry/classroom-geography';
import {
  buildPoetryMapHref,
  FEATURED_GEO_POEMS,
  POETRY_GEO_LANDMARKS,
  type PoetryGeographyAnalysis,
} from '@/lib/poetry/geo-gazetteer';
import { WENGUANJUN_GEOGRAPHY } from '@/lib/poetry/poem-geography-curated';
import {
  preparePoemGeography,
  resolveVerseGeographyAction,
  verseMapSelection,
} from '@/lib/poetry/poem-geography';

describe('classroom to verse geography links', () => {
  const verses = WENGUANJUN_GEOGRAPHY.poem.verses;
  it('keeps exact verse text, author, source and return path in an encoded link', () => {
    const url = new URL(
      buildPoetryMapHref({
        query: '闻官军收河南河北',
        title: '闻官军收河南河北',
        author: '杜甫',
        verse: verses[6],
        source: 'poem',
        from: '/classroom/test',
      }),
      'http://localhost',
    );
    expect(url.searchParams.get('verse')).toBe(verses[6]);
    expect(url.searchParams.get('author')).toBe('杜甫');
    expect(url.searchParams.get('source')).toBe('poem');
    expect(url.searchParams.get('from')).toBe('/classroom/test');
    expect(resolveMapVerse(verses, url.searchParams.get('verse')!, 0)).toBe(6);
  });
  it('uses original text rather than mismatched indices and refuses ambiguous guesses', () => {
    expect(resolveMapVerse(verses, ' 即从巴峡穿巫峡。 ', 0)).toBe(6);
    expect(resolveMapVerse(verses, '不存在的诗句', 6)).toBeNull();
    expect(resolveMapVerse(['相思。', '相思。'], '相思')).toBeNull();
    expect(resolveMapVerse(['相思。', '相思。'], '相思', 1)).toBe(1);
    expect(resolveMapVerse(verses, verses[6] + verses[7])).toBeNull();
  });
  it('prefers the current speech over an entire slide and leaves multiple matches selectable', () => {
    expect(
      currentClassroomVerses(
        verses,
        '我们来读「即从巴峡穿巫峡」，这里有两处地名。',
        verses.join(''),
      ),
    ).toEqual([verses[6]]);
    expect(currentClassroomVerses(verses, '接着讲归乡方向', verses[6] + verses[7])).toEqual([
      verses[6],
      verses[7],
    ]);
    expect(currentClassroomVerses(verses, '普通讲解', '')).toEqual([]);
  });
  it('does not infer lecture landmarks merely from a poem title', () => {
    expect(explicitLectureLandmarks('今天学习《春晓》')).toEqual([]);
    expect(hasGeographyKnowledge('此处是山地垂直气候，降水充沛')).toBe(true);
    expect(hasGeographyKnowledge('这句表达了喜悦心情')).toBe(false);
  });
  it('adds a grounded lecture supplement without claiming it appears in the verse', () => {
    const landmark = POETRY_GEO_LANDMARKS.find((entry) => entry.ancientNames.includes('剑门关'))!;
    const excerpt = '剑外指剑门关以南的蜀地。';
    const result = addLecturePlace(WENGUANJUN_GEOGRAPHY, landmark.id, excerpt);
    expect(result.analysis.places).toHaveLength(7);
    const extra = result.analysis.places.at(-1)!;
    expect(extra.confidence).toBe('inferred');
    expect(extra.geoExplanation).toContain(excerpt);
    const prepared = preparePoemGeography(result.analysis);
    expect(verseMapSelection(prepared, null).placeIds).toHaveLength(6);
    expect(verseMapSelection(prepared, null).placeIds).not.toContain(extra.id);
    expect(
      prepared.verseGeography
        ?.flatMap((entry) => entry.mentions)
        .some((mention) => mention.placeId === extra.id),
    ).toBe(false);
    expect(
      addLecturePlace(WENGUANJUN_GEOGRAPHY, landmark.id, '讲解中没有对应名称').placeId,
    ).toBeNull();
    expect(WENGUANJUN_GEOGRAPHY.places).toHaveLength(6);
  });
  it('retains the chosen place even when it appears late in a long lecture', () => {
    const landmark = POETRY_GEO_LANDMARKS.find((entry) => entry.name === '泰山')!;
    const excerpt = lectureExcerpt('前文'.repeat(400) + '泰山位于山东，山地地形显著。', landmark);
    expect(excerpt.length).toBeLessThanOrEqual(360);
    expect(excerpt).toContain('泰山');
  });
  it('only flags verses with actual locatable geographic names and skips fragments, allusions, and macro-regions', () => {
    // Generic landscape imagery, allusions, fragments, and macro-regions must NOT trigger bare keyword hits
    expect(verseHasGeography('远上寒山石径斜，')).toBe(false);
    expect(verseHasGeography('蓬莱文章建安骨，')).toBe(false);
    expect(verseHasGeography('黄鹤一去不复返，')).toBe(false);
    expect(verseHasGeography('沧海月明珠有泪，')).toBe(false);
    expect(verseHasGeography('不破楼兰终不还。')).toBe(false);
    expect(verseHasGeography('能不忆江南？')).toBe(false);
    expect(verseHasGeography('白云生处有人家。')).toBe(false);
    expect(verseHasGeography('停车坐爱枫林晚，')).toBe(false);
    expect(verseHasGeography('霜叶红于二月花。')).toBe(false);
    expect(verseHasGeography('白日依山尽，')).toBe(false);
    expect(verseHasGeography('空山不见人，')).toBe(false);
    // Concrete geographic names MUST match
    expect(verseHasGeography('故人西辞黄鹤楼，')).toBe(true);
    expect(verseHasGeography('姑苏城外寒山寺，')).toBe(true);
    expect(verseHasGeography('朝辞白帝彩云间，')).toBe(true);
    expect(verseHasGeography('千里江陵一日还。')).toBe(true);
    expect(verseHasGeography('黄河入海流。')).toBe(true);
    expect(verseHasGeography('西出阳关无故人。')).toBe(true);
    expect(verseHasGeography('即从巴峡穿巫峡，')).toBe(true);
  });

  it('resolves unified classroom/map verse geography actions from shared whole-poem analysis', () => {
    // Pending analysis shows no clickable entry
    expect(resolveVerseGeographyAction(null, 0)).toEqual({ kind: 'none' });

    // 《春晓》 only has a background-inferred place -> NO verse gets a location button
    const chunxiao = preparePoemGeography(
      FEATURED_GEO_POEMS.find((p) => p.poem.title === '春晓')!,
    );
    expect(resolveVerseGeographyAction(chunxiao, 0)).toEqual({ kind: 'none' });
    expect(resolveVerseGeographyAction(chunxiao, 1)).toEqual({ kind: 'none' });

    // 《枫桥夜泊》: lines 0-1 have no place; line 2 (姑苏城外寒山寺) has concrete places
    const fengqiao = preparePoemGeography(
      FEATURED_GEO_POEMS.find((p) => p.poem.title === '枫桥夜泊')!,
    );
    expect(resolveVerseGeographyAction(fengqiao, 0)).toEqual({ kind: 'none' });
    expect(resolveVerseGeographyAction(fengqiao, 2)).toMatchObject({
      kind: 'place',
      label: '查看本句地理',
    });

    // 《闻官军收河南河北》: line 6 (即从巴峡穿巫峡) has an evidenced route; line 1 has none
    const wenguanjun = preparePoemGeography(WENGUANJUN_GEOGRAPHY);
    expect(resolveVerseGeographyAction(wenguanjun, 1)).toEqual({ kind: 'none' });
    expect(resolveVerseGeographyAction(wenguanjun, 6)).toMatchObject({
      kind: 'route',
      label: '查看本句行旅',
    });

    // Mythical/unlocated/lecture places must never produce a clickable verse pin
    const mixedAnalysis = preparePoemGeography({
      query: '测试诗',
      poem: {
        title: '测试诗',
        author: '佚名',
        dynasty: '唐',
        verses: [
          '蓬莱文章建安骨，',
          '黄鹤一去不复返，',
          '故人西辞黄鹤楼，',
          '能不忆江南。',
        ],
      },
      summary: '测试',
      places: [
        {
          id: 'penglai-myth',
          ancientName: '蓬莱',
          modernName: '神话仙山',
          province: '',
          region: '',
          category: 'mountain',
          matchedPhrase: '蓬莱',
          confidence: 'mythical',
          lng: 120.75,
          lat: 37.82,
          coordSource: 'gazetteer',
          landform: '',
          climateSeason: '',
          sceneryTags: [],
          geoExplanation: '',
          historicalNote: '',
          sceneryPrompt: '',
          sceneryTheme: 'mountain',
        },
        {
          id: 'yellow-crane-tower',
          ancientName: '黄鹤楼',
          modernName: '湖北省武汉市黄鹤楼',
          province: '湖北省',
          region: '江汉交汇',
          category: 'landmark',
          matchedPhrase: '黄鹤楼',
          confidence: 'explicit',
          lng: 114.3025,
          lat: 30.5446,
          coordSource: 'gazetteer',
          landform: '',
          climateSeason: '',
          sceneryTags: [],
          geoExplanation: '',
          historicalNote: '',
          sceneryPrompt: '',
          sceneryTheme: 'lake',
        },
        {
          id: 'jiangnan-region',
          ancientName: '江南',
          modernName: '今长江下游南岸江南一带',
          province: '江苏省',
          region: '江南吴越',
          category: 'city',
          matchedPhrase: '江南',
          confidence: 'explicit',
          lng: 120.15,
          lat: 30.28,
          coordSource: 'admin-fallback',
          locationNote: '泛指江南一带历史地域。',
          landform: '',
          climateSeason: '',
          sceneryTags: [],
          geoExplanation: '',
          historicalNote: '',
          sceneryPrompt: '',
          sceneryTheme: 'jiangnan',
        },
      ],
      routes: [],
      cached: true,
    } satisfies PoetryGeographyAnalysis);

    expect(resolveVerseGeographyAction(mixedAnalysis, 0)).toEqual({ kind: 'none' });
    expect(resolveVerseGeographyAction(mixedAnalysis, 1)).toEqual({ kind: 'none' });
    expect(resolveVerseGeographyAction(mixedAnalysis, 2)).toMatchObject({
      kind: 'place',
      label: '查看本句地理',
      placeIds: ['yellow-crane-tower'],
    });
    expect(resolveVerseGeographyAction(mixedAnalysis, 3)).toMatchObject({
      kind: 'region',
      label: '查看相关区域',
      regionId: 'jiangnan',
    });
  });

  it('strips Markdown markers and trims lecture excerpts on complete sentence boundaries', () => {
    const rawMarkdown = [
      '- **令狐楚幕**：早年令狐楚镇河阳、天平、宣武时，都曾表署他为巡官。',
      '- **王茂元幕**：王茂元镇河阳，爱其才，表为掌书记，并把女儿嫁给他。',
      '- **剑南东川幕**：柳仲郢节度剑南东川（治所在今四川三台一带），辟他为判官、检校工部员外郎。这正是《夜雨寄北》里“巴山”所对应的蜀地背景。',
      '**朝中官职**',
      '- 后来还朝，补**太学博士**。晚年客居荥阳（今河南荥阳）去世。',
      '顺带说一句：关于《夜雨寄北》的写作地点学界仍有讨论。',
    ].join('\n');

    const cleaned = cleanLectureMarkdown(rawMarkdown);
    expect(cleaned).not.toContain('**');
    expect(cleaned).not.toMatch(/(?:^|\n)\s*-\s+/);
    expect(cleaned).toContain('王茂元幕：王茂元镇河阳');
    expect(cleaned).toContain('补太学博士。');

    // Already-truncated legacy URL excerpts with broken "*...**" and unclosed "《"
    const legacyTruncated =
      '*令狐楚幕**：早年表署为巡官。 - **王茂元幕**：表为掌书记。 **朝中官职** - 后来还朝，补**太学博士**。晚年客居荥阳去世。 顺带说一句：关于《夜雨寄北';
    const legacyClean = cleanLectureMarkdown(legacyTruncated);
    expect(legacyClean).not.toContain('*');
    expect(legacyClean).not.toContain(' - ');
    expect(legacyClean).not.toContain('关于《夜雨寄北');
    expect(legacyClean.endsWith('晚年客居荥阳去世。')).toBe(true);

    // Sentence-aligned excerpt keeps matched landmark sentence intact with no raw Markdown
    const landmark = POETRY_GEO_LANDMARKS.find((entry) => entry.name === '成都') ?? {
      ...POETRY_GEO_LANDMARKS[0],
      name: '剑南东川',
      ancientNames: ['剑南东川'],
    };
    const excerpt = lectureExcerpt(rawMarkdown, landmark, 160);
    expect(excerpt).not.toContain('**');
    expect(excerpt).toContain('剑南东川');
    expect(/[。！？；]$/u.test(excerpt)).toBe(true);
  });
});
