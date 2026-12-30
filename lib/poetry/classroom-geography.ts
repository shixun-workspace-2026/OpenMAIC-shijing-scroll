import {
  FEATURED_GEO_POEMS,
  HISTORICAL_CITY_NAMES,
  findGeoLandmarksInText,
  buildPoetryMapHref,
  type GeoLandmarkEntry,
  type PoetryGeographyAnalysis,
} from './geo-gazetteer';
import { splitPoemVerses } from './poem-geography';
import { WENGUANJUN_GEOGRAPHY } from './poem-geography-curated';

export const normalizeVerse = (text: string) => text.replace(/[\s\p{P}\p{S}]/gu, '');

/** Text wins over indices; an index only disambiguates identical original lines. */
export function resolveMapVerse(
  verses: readonly string[],
  target: string,
  indexHint?: number,
): number | null {
  const key = normalizeVerse(target);
  if (!key) return null;
  const exact = verses.flatMap((verse, index) => (normalizeVerse(verse) === key ? [index] : []));
  if (indexHint !== undefined && exact.includes(indexHint)) return indexHint;
  if (exact.length === 1) return exact[0];
  if (exact.length) return null;
  const contained = verses.flatMap((verse, index) => {
    const candidate = normalizeVerse(verse);
    return candidate.length >= 4 && key.includes(candidate) ? [index] : [];
  });
  return contained.length === 1 ? contained[0] : null;
}

export function currentClassroomVerses(
  verses: readonly string[],
  speech: string,
  slideText = '',
): string[] {
  const original = splitPoemVerses(verses);
  const match = (text: string) => {
    const normalized = normalizeVerse(text);
    return original.filter((verse) => {
      const key = normalizeVerse(verse);
      return key.length >= 4 && normalized.includes(key);
    });
  };
  const spoken = match(speech);
  return spoken.length ? spoken : match(slideText);
}

/** No title-based inference here: a supplement must actually occur in the lecture. */
export function explicitLectureLandmarks(text: string): GeoLandmarkEntry[] {
  return findGeoLandmarksInText(text, 48).filter((landmark) =>
    [landmark.name, ...landmark.ancientNames].some(
      (alias) => alias.length >= 2 && text.includes(alias),
    ),
  );
}

/**
 * Strip Markdown syntax and leaked internal classroom prefixes from a lecture or
 * AI companion reply so map cards display clean Chinese prose without raw `**`,
 * `- `, `#`, or unclosed trailing brackets.
 */
export function cleanLectureMarkdown(raw?: string): string {
  if (!raw) return '';
  let text = raw
    .replace(/\r\n?/gu, '\n')
    .replace(/当前学习模式[：:][^\n]*?(?=\s+《|\s+当前|\n|$)/gu, '')
    .replace(/当前(?:停驻诗句|镜头画面|讲解主题)[：:]/gu, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/gu, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
    .replace(/```[^\n]*\n?/gu, '')
    .replace(/`([^`]+)`/gu, '$1')
    .replace(/^[ \t]*#{1,6}[ \t]+/gmu, '')
    .replace(/^[ \t]*>[ \t]?/gmu, '')
    .replace(/^[ \t]*(?:[-*+•]|(?:\d+[.、]))[ \t]+/gmu, '')
    .replace(/\*\*|__|~~/gu, '')
    .replace(/(^|\s)\*+(?=\S)/gu, '$1')
    .replace(/(?<=\S)\*+(?=\s|$|[：:，。！？；、])/gu, '')
    .replace(/(?<=\S)[ \t]+[-•][ \t]+(?=\S)/gu, ' ')
    .replace(/[ \t]+/gu, ' ')
    .replace(/\n{2,}/gu, '\n')
    .trim();

  const openPairs: ReadonlyArray<readonly [string, string]> = [
    ['《', '》'],
    ['「', '」'],
    ['『', '』'],
    ['（', '）'],
    ['“', '”'],
  ];
  const hasUnclosedTail = openPairs.some(
    ([open, close]) => text.lastIndexOf(open) > text.lastIndexOf(close),
  );
  if (hasUnclosedTail) {
    const lastBoundary = Math.max(
      text.lastIndexOf('。'),
      text.lastIndexOf('！'),
      text.lastIndexOf('？'),
      text.lastIndexOf('；'),
    );
    if (lastBoundary >= Math.min(20, Math.floor(text.length * 0.3))) {
      text = text.slice(0, lastBoundary + 1).trim();
    } else {
      const earliestUnclosed = Math.min(
        ...openPairs
          .map(([open, close]) => {
            const idx = text.lastIndexOf(open);
            return idx > text.lastIndexOf(close) ? idx : Number.POSITIVE_INFINITY;
          })
          .filter(Number.isFinite),
      );
      if (Number.isFinite(earliestUnclosed) && earliestUnclosed > 0) {
        text = text.slice(0, earliestUnclosed).replace(/[：:，、\s]+$/u, '').trim();
      }
    }
  }

  return text;
}

export function lectureExcerpt(text: string, place?: GeoLandmarkEntry, maxLen = 280): string {
  const cleaned = cleanLectureMarkdown(text);
  if (!cleaned) return '';
  const flat = cleaned.replace(/\n+/gu, ' ').trim();
  if (flat.length <= maxLen) return flat;

  const aliases = place ? [place.name, ...place.ancientNames].filter((a) => a.length >= 2) : [];
  const sentences = cleaned
    .split(/(?<=[。！？；\n])/u)
    .map((s) => s.replace(/\s+/gu, ' ').trim())
    .filter(Boolean);

  if (sentences.length > 0) {
    const hitIdx = aliases.length
      ? sentences.findIndex((sentence) => aliases.some((alias) => sentence.includes(alias)))
      : 0;
    const anchorIdx = hitIdx >= 0 ? hitIdx : 0;
    const anchorSentence = sentences[anchorIdx];

    if (anchorSentence.length <= maxLen) {
      let startIdx = anchorIdx;
      if (
        anchorSentence.length < 28 &&
        startIdx > 0 &&
        sentences[startIdx - 1].length + anchorSentence.length + 1 <= maxLen
      ) {
        startIdx -= 1;
      }
      let endIdx = anchorIdx;
      let total = sentences.slice(startIdx, endIdx + 1).join(' ').length;
      while (endIdx + 1 < sentences.length) {
        const nextLen = total + 1 + sentences[endIdx + 1].length;
        if (nextLen > maxLen) break;
        endIdx += 1;
        total = nextLen;
      }
      return sentences.slice(startIdx, endIdx + 1).join(' ');
    }
  }

  // Fallback for an unusually long punctuation-free stretch: keep the matched place in frame
  // and trim cleanly on available clause/sentence punctuation.
  const hits = aliases.map((alias) => flat.indexOf(alias)).filter((index) => index >= 0);
  const firstHit = hits.length ? Math.min(...hits) : 0;
  const offset = hits.length ? Math.max(0, firstHit - 60) : 0;
  let windowText = flat.slice(offset, offset + maxLen);
  if (offset + maxLen < flat.length) {
    const minCut = Math.max(Math.floor(maxLen * 0.55), firstHit - offset + 12);
    const cutCandidates = [
      windowText.lastIndexOf('。'),
      windowText.lastIndexOf('！'),
      windowText.lastIndexOf('？'),
      windowText.lastIndexOf('；'),
      windowText.lastIndexOf('，'),
    ].filter((idx) => idx >= minCut);
    if (cutCandidates.length > 0) {
      const cut = Math.max(...cutCandidates);
      windowText = windowText.slice(0, cut + 1);
    }
  }
  return cleanLectureMarkdown(windowText);
}

export function hasGeographyKnowledge(text: string): boolean {
  return (
    explicitLectureLandmarks(text).length > 0 ||
    /地形|地貌|气候|季风|水系|流域|海拔|山脉|高原|盆地|冲积|河流|地理|古今地名/u.test(text)
  );
}

export function buildLectureMapHref(input: {
  landmark: GeoLandmarkEntry; text: string; query?: string; from: string;
}) {
  return buildPoetryMapHref({
    placeId: input.landmark.id, query: input.query, from: input.from,
    source: 'lecture', excerpt: lectureExcerpt(input.text, input.landmark),
  });
}

/**
 * Terms that must NOT trigger a standalone location button by bare substring match:
 * - fragments of compound landmarks (黄鹤/滕王/鹳雀 -> require full 黄鹤楼/滕王阁/鹳雀楼)
 * - imagery/allusions/mythical/unlocated terms (蓬莱/沧海/楼兰/天门/巴山/瀚海)
 * - broad macro-regions (江南/江东/关中/巴蜀/荆楚/吴越/岭南/西域/河西/塞北/塞外)
 *   which should be handled via shared poem geography analysis instead.
 */
const EXCLUDED_CLAUSE_GEO_TERMS = new Set([
  '黄鹤', '滕王', '鹳雀',
  '蓬莱', '沧海', '楼兰', '天门', '巴山', '瀚海',
  '江南', '江东', '关中', '巴蜀', '荆楚', '吴越', '岭南', '西域', '河西', '塞北', '塞外',
]);

const VERSE_EXPLICIT_GEO_TERMS: readonly string[] = Array.from(
  new Set([
    ...WENGUANJUN_GEOGRAPHY.places.map((p) => p.ancientName),
    ...FEATURED_GEO_POEMS.flatMap((poem) =>
      poem.places
        .filter((p) => p.confidence === 'explicit' && p.lng !== null && p.lat !== null)
        .map((p) => p.ancientName),
    ),
    ...Object.keys(HISTORICAL_CITY_NAMES),
    // High-frequency specific classical geographic proper nouns (never generic single chars,
    // fragments like 黄鹤/滕王/鹳雀, allusions like 蓬莱/沧海, or macro-regions like 江南/塞北)
    '黄河', '长江', '渭城', '渭水', '终南', '太行', '阴山', '祁连', '天山', '贺兰山', '昆仑',
    '燕山', '碣石', '潇湘', '洞庭', '太湖', '鄱阳', '富春', '剡溪', '若耶',
    '镜湖', '鉴湖', '淮水', '汉水', '岷江', '嘉陵', '湘水', '湘江', '楚江',
    '玉门关', '凉州', '伊州', '阳关', '瓜洲', '钟山', '京口', '金陵', '姑苏',
    '长安', '洛阳', '咸阳', '扬州', '苏州', '杭州', '成都', '襄阳', '江陵', '白帝', '赤壁',
    '岳阳楼', '岳阳', '浔阳', '九江', '黄鹤楼', '滕王阁', '鹳雀楼', '寒山寺', '枫桥', '虎丘', '灵隐',
    '庐山', '泰山', '华山', '衡山', '嵩山', '恒山', '峨眉', '青城', '天姥', '敬亭', '鹿门',
    '临淄', '鄄城', '东阿', '邺城', '许都', '谯郡', '临川',
  ]),
).filter((term) => term.length >= 2 && !EXCLUDED_CLAUSE_GEO_TERMS.has(term));

/**
 * Conservative local heuristic for verses with concrete geographic names.
 * Classroom UI prefers shared whole-poem analysis via `resolveVerseGeographyAction`,
 * while keeping this helper free of fragment/imagery/macro-region false positives.
 */
export function verseHasGeography(verse: string): boolean {
  const clean = verse.trim();
  if (!clean) return false;
  if (explicitLectureLandmarks(clean).length > 0) return true;
  return VERSE_EXPLICIT_GEO_TERMS.some((term) => clean.includes(term));
}

export function classroomPoemTitle(raw: string): string {
  return (raw.match(/《([^》]+)》/)?.[1] ?? raw)
    .replace(/（节选）|\(节选\)/gu, '')
    .replace(/(?:完整朗诵|声画成片|互动课堂|精讲|古诗词|课堂).*$/u, '')
    .trim();
}

export function addLecturePlace(
  analysis: PoetryGeographyAnalysis,
  placeId: string,
  excerpt: string,
) {
  const cleanExcerpt = cleanLectureMarkdown(excerpt).replace(/\n+/gu, ' ').trim();
  const landmark = explicitLectureLandmarks(cleanExcerpt).find((entry) => entry.id === placeId);
  if (!landmark) return { analysis, placeId: null };
  const existing = analysis.places.find(
    (place) =>
      place.id === placeId || [landmark.name, ...landmark.ancientNames].includes(place.ancientName),
  );
  if (existing) return { analysis, placeId: existing.id };
  const id = `lecture-${landmark.id}`;
  return {
    analysis: {
      ...analysis,
      places: [
        ...analysis.places,
        {
          id,
          ancientName: landmark.name,
          modernName: landmark.modernName,
          province: landmark.province,
          region: landmark.region,
          category: landmark.category,
          matchedPhrase: '',
          confidence: 'inferred' as const,
          origin: 'lecture' as const,
          lng: landmark.lng,
          lat: landmark.lat,
          coordSource: 'gazetteer' as const,
          landform: landmark.landform,
          climateSeason: landmark.climate,
          sceneryTags: [],
          geoExplanation: `讲解补充：${cleanExcerpt}`,
          historicalNote: '',
          locationNote: [landmark.locationNote, '此地来自课堂讲解补充，不表示原诗明写该地名。'].filter(Boolean).join(' '),
          scenicQuery: landmark.scenicQuery,
          sceneryPrompt: '',
          sceneryTheme: landmark.sceneryTheme,
          sceneryImageUrl: landmark.defaultImage ?? null,
        },
      ],
    },
    placeId: id,
  };
}
