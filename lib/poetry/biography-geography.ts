import characters from '@/data/feihualing-characters.json';
import { FEATURED_GEO_POEMS, buildPoetryMapHref } from './geo-gazetteer';
import { poems as catalogPoems } from './catalog';
import { CHINA_ADMIN_COORDS, HISTORICAL_CITY_NAMES, UNLOCATED_GEO_NAMES, cityGeoAnchor, POETRY_GEO_LANDMARKS, type GeoLandmarkEntry } from './geo-gazetteer';
import { POET_ITINERARIES, findPoetItinerary, type PoetItinerary } from './poet-itineraries';

const simplify = (text: string) =>
  Array.from(text, (c) => (characters as Record<string, string>)[c] ?? c).join('');
export interface BiographyPlace {
  id: string;
  name: string;
  modernName: string;
  province: string;
  region: string;
  lng: number | null;
  lat: number | null;
  category: GeoLandmarkEntry['category'];
  landform: string;
  climate: string;
  sceneryTheme: GeoLandmarkEntry['sceneryTheme'];
  locationNote?: string;
}
export const sameBiographyDynasty = (a: string, b: string) =>
  a === b ||
  (['宋', '北宋', '南宋'].includes(a) &&
    (a === '宋' || b === '宋') &&
    ['宋', '北宋', '南宋'].includes(b));
const provinces = new Set([
  '河北',
  '山西',
  '内蒙古',
  '辽宁',
  '吉林',
  '黑龙江',
  '江苏',
  '浙江',
  '安徽',
  '福建',
  '江西',
  '山东',
  '河南',
  '湖北',
  '湖南',
  '广东',
  '广西',
  '海南',
  '四川',
  '贵州',
  '云南',
  '西藏',
  '陕西',
  '甘肃',
  '青海',
  '宁夏',
  '新疆',
  '台湾',
]);
const historicalRegions: Record<string, { modernName: string; province: string }> = {
  夜郎: { modernName: '古夜郎相关地域，具体指代需结合年代与上下文判断', province: '' },
  荆门: { modernName: '古荆门需区分荆门山与今荆门市，暂不指定坐标', province: '' },
};

/** Preserve the geographic scale of city/province aliases instead of substituting a scenic site. */
export function biographyPlace(name: string): BiographyPlace | null {
  const key = simplify(name);
  const historical = historicalRegions[key];
  const uncertain = historical ?? (UNLOCATED_GEO_NAMES[key]
    ? { modernName: UNLOCATED_GEO_NAMES[key], province: '' } : null);
  if (uncertain)
    return {
      id: `bio-region-${key}`,
      name: key,
      ...uncertain,
      region: key,
      lng: null,
      lat: null,
      category: 'city',
      landform: '',
      climate: '',
      sceneryTheme: 'capital',
      locationNote: '范围或具体指代尚待考证，未使用相邻景点代替定位。',
    };
  const historicalCity = HISTORICAL_CITY_NAMES[key];
  const anchor = historicalCity ? cityGeoAnchor(key) : null;
  if (anchor) return {
    id: 'bio-city-' + key, name: key,
    modernName: anchor.province + historicalCity + '一带（古城治所近似定位）',
    province: anchor.province, region: anchor.region, lng: anchor.lng, lat: anchor.lat,
    category: 'city', landform: '', climate: '', sceneryTheme: anchor.sceneryTheme,
    locationNote: '古今行政范围不同，此处为城市级参考点，并非附近景区坐标。',
  };
  const admin = CHINA_ADMIN_COORDS[key];
  if (admin)
    return {
      id: `bio-admin-${key}`,
      name: key,
      modernName: provinces.has(key) ? admin.province : `${admin.province}${key}`,
      province: admin.province,
      region: admin.region,
      lng: admin.lng,
      lat: admin.lat,
      category: 'city',
      landform: '',
      climate: '',
      sceneryTheme: admin.theme,
    };
  const entry =
    POETRY_GEO_LANDMARKS.find((p) => p.name === key) ??
    POETRY_GEO_LANDMARKS.find((p) => p.ancientNames.includes(key));
  if (!entry) return null;
  return {
    ...entry,
    id: `bio-place-${key}`,
    name: key,
    lng: entry.lng,
    lat: entry.lat,
    modernName: entry.modernName,
  };
}

export type BiographyRelation = '籍贯与出生地' | '生平事件' | '地理提及';
export interface BiographyMention {
  start: number;
  end: number;
  text: string;
  place: BiographyPlace;
  relation: BiographyRelation;
  stopId?: string;
}
const eventWords =
  /通判|流放|刺史|太守|团练判官|种竹植树|镇成都|任|知|授|贬|谪|迁|徙|居|游|赴|至|入|出|还|归|登|过|往|寓|卒|生于|重返|移|长流|隐|辟/;
const cityNames: Record<string, readonly string[]> = {
  'changan-xian': ['京兆', '西京', '西安', '京师'],
  'chengdu-caotang': ['成都', '锦官城'],
  'hangzhou-xihu': ['杭州', '钱塘', '临安'],
  'yellow-crane-tower': ['江夏', '武昌', '武汉'],
  'baidi-city': ['夔州', '奉节'],
  'dongting-yueyang': ['岳州', '岳阳', '巴陵'],
  'xiangyang-lumen': ['襄阳', '襄州', '鹿门山'],
  'liuzhou-liujiang': ['柳州'],
  'yongzhou-xiaoshui': ['永州', '零陵'],
  'xuancheng-jingting': ['宣州'],
  chibi: ['黄州'],
  'lumen-mountain': ['鹿门山'],
  'gusu-suzhou': ['吴郡'], 'jingkou-zhenjiang': ['润州'],
};
const originWords = /人[，,。；;]|籍贯|祖籍|生于|出生|本贯/;
const metadataWords = /主要作品(?:有|为|包括)|代表作(?:有|为|包括)|著有|辑有|版本|刻本|刊本|卷数|为底本|校以|参校资料|诗文的专著|(?:集|诗|文|词)[一二三四五六七八九十百\d]+卷/;
const otherPeople = [...new Set([
  ...POET_ITINERARIES.map(p=>p.name), '苏洵', '苏辙', '贺知章', '李阳冰', '阳冰', '永王璘', '严武',
])];
function subjectOf(clause: string, poet: string): 'self' | 'other' | undefined {
  const action = clause.search(eventWords);
  const prefix = action < 0 ? clause : clause.slice(0, action);
  const names = [poet, poet.slice(1)].filter(Boolean);
  if (poet === '李白') names.push('白');
  if (poet === '杜甫') names.push('甫');
  const own = Math.max(...names.map(name=>prefix.lastIndexOf(name)));
  const foreign = Math.max(...otherPeople.filter(name=>name!==poet).map(name=>prefix.lastIndexOf(name)));
  if (own >= 0 && own > foreign) return 'self';
  if (foreign >= 0 || /友人|其父|其兄|其弟|父亲|兄长|族人|族叔|门人|同僚/.test(prefix)) return 'other';
  if (/[赵钱孙李周吴郑王陈沈韩杨朱秦许何吕施张孔曹严金魏陶姜谢章苏潘葛范彭鲁韦马杜刘柳白孟陆辛黄欧曾晏温元贾卢罗骆][\p{Script=Han}]{1,2}$/u.test(prefix)) return 'other';
  return undefined;
}
function isLifeAction(sentence: string, poet: string, dateContext = sentence): boolean {
  if (!eventWords.test(sentence) || metadataWords.test(sentence)) return false;
  if (/送.{0,16}(?:赴|之|往)|梦游|梦中|传说|相传/.test(sentence)) return false;
  if (/(?:未(?:曾|尝|能)?|不曾|并未|尚未|拒绝|辞谢|欲|拟)(?:再|复|尝)?(?:任|知|授|贬|谪|迁|徙|居|游|赴|至|入|出|还|归|登|过|往|寓|移|长流|辟)/.test(sentence)) return false;
  // The ensuing documented appointment concerns Du Fu despite Yan Wu's first subject.
  if (poet==='杜甫' && /严武镇成都[，,]奏为参谋/.test(dateContext) && !/未奏|拒|辞/.test(dateContext)) return true;
  const current = subjectOf(sentence, poet);
  if (current) return current === 'self';
  const position = dateContext.indexOf(sentence);
  let inherited: 'self' | 'other' | undefined;
  for (const clause of dateContext.slice(0,Math.max(0,position)).split(/[，,；;：:]/u)) {
    inherited = subjectOf(clause,poet) ?? inherited;
  }
  return inherited !== 'other';
}

export function resolveBiographyStop(
  itinerary: PoetItinerary | null,
  place: BiographyPlace,
  sentence: string,
  dateContext = sentence,
): string | undefined {
  if (!itinerary || !isLifeAction(sentence,itinerary.name,dateContext)) return;
  const matching = itinerary.stops.filter((stop) => {
    const entry = POETRY_GEO_LANDMARKS.find(p=>p.id===stop.landmarkId);
    const equivalent = [entry?.name, ...(entry?.ancientNames ?? []), ...(entry ? cityNames[entry.id] ?? [] : []), stop.placeName];
    return equivalent.some(n=>n && simplify(n)===place.name) &&
      (entry?.name===place.name || stop.placeName===place.name ||
       (entry && cityNames[entry.id]?.includes(place.name)) ||
       simplify(stop.event+stop.stageNote).includes(place.name));
  });
  const kind = /贬|谪|流放|长流/.test(sentence) ? 'exile' :
    /任|刺史|太守|供奉|通判/.test(sentence) ? 'official' : null;
  let candidates = kind ? matching.filter(stop=>stop.stage===kind) : matching;
  if (!candidates.length && kind==='official') {
    candidates = matching.filter(stop=>/刺史|太守|通判/.test(stop.event+stop.stageNote));
  }
  if (itinerary.id==='dufu' && place.name==='成都' && sentence.includes('初居')) {
    candidates = candidates.filter(stop=>stop.id==='dufu-3-chengdu');
  }
  const yearDigits: Record<string, string> = { 一:'1',二:'2',三:'3',四:'4',五:'5',六:'6',七:'7',八:'8',九:'9' };
  const yearText = dateContext.replace(/[一二三四五六七八九〇○零Ｏ]{4}/gu, digits =>
    [...digits].map(digit => yearDigits[digit] ?? '0').join(''));
  const years = yearText.match(/\d{3,4}/g) ?? [];
  const era = dateContext.match(/(?:开元|天宝|元丰|元祐|绍圣|乾元|熙宁|永贞|元和)[一二三四五六七八九十元]+年/)?.[0];
  if ((sentence.match(new RegExp(place.name,'gu'))?.length ?? 0)>1 && !years.length && !era) return;
  const dated = candidates.filter(stop=>{
    const [start,end=start] = (stop.yearLabel.match(/\d{3,4}/g) ?? []).map(Number);
    return years.some(y=>Number(y)>=start && Number(y)<=end) || Boolean(era && stop.yearLabel.includes(era));
  });
  const byRole = candidates.filter(stop=>stop.visitCues?.some(cue=>sentence.includes(cue)));
  if (years.length && candidates.some(stop=>/\d{3,4}/.test(stop.yearLabel))) {
    candidates = dated;
  } else if (dated.length) candidates = dated;
  if (byRole.length) candidates = candidates.filter(stop=>byRole.includes(stop));
  return candidates.length===1 ? candidates[0].id : undefined;
}

const aliases = [
  ...new Set([
    ...Object.keys(CHINA_ADMIN_COORDS),
    ...Object.keys(historicalRegions),
    ...Object.keys(UNLOCATED_GEO_NAMES).filter(name => !/^(?:边塞|大漠|长河|塞上|帝京|南山|龙城|西山)$/u.test(name)),
    ...Object.keys(HISTORICAL_CITY_NAMES),
    ...POETRY_GEO_LANDMARKS.flatMap((p) => [p.name, ...p.ancientNames]),
  ]),
]
  .filter((n) => n.length >= 2)
  .sort((a, b) => b.length - a.length);

export function biographyGeography(text: string, poet: string, dynasty?: string, stored?: PoetItinerary | null) {
  const found = stored?.name === poet ? stored : findPoetItinerary(poet);
  const itinerary =
    found && (!dynasty || sameBiographyDynasty(found.dynasty, dynasty)) ? found : null;
  const itineraryPlaces = new Map<string, BiographyPlace>();
  for (const stop of itinerary?.stops ?? []) {
    const key = simplify(stop.placeName ?? '');
    if (key.length < 2 || itineraryPlaces.has(key)) continue;
    itineraryPlaces.set(key, {
      id: `bio-itinerary-${key}`, name: key, modernName: stop.modernName ?? key,
      province: stop.province ?? '', region: stop.region ?? '',
      lng: stop.lng ?? null, lat: stop.lat ?? null, category: stop.category ?? 'city',
      landform: stop.landform ?? '', climate: stop.climate ?? '',
      sceneryTheme: stop.sceneryTheme ?? 'mountain', locationNote: stop.locationNote,
    });
  }
  const matchingNames = [...new Set([...aliases, ...itineraryPlaces.keys()])].sort((a,b) => b.length-a.length);
  let inBibliography = false;
  return (text.match(/[^。！？!?\n]+[。！？!?\n]?/gu) ?? []).map((sentence, index) => {
    const normalized = simplify(sentence);
    // An appointment can concern the poet while a nearby place describes the
    // employer's jurisdiction. Keep the event separate from geographic mentions.
    const metaStart = inBibliography ? 0 : normalized.search(metadataWords);
    if (metaStart >= 0) inBibliography = true;
    const eventText = normalized.slice(0, metaStart < 0 ? undefined : metaStart).replace(/《[^》]*》/gu, '');
    const eventStopIds = (itinerary?.stops ?? [])
      .filter((stop) => stop.biographyEvents?.some((rule) =>
        rule.context.every((cue) => eventText.includes(cue)) &&
        rule.actions.some((cue) => {
          const position = eventText.indexOf(cue);
          const otherSubject = otherPeople.some(name => name !== poet &&
            new RegExp('辟' + name + '为').test(eventText));
          return position >= 0 && !otherSubject && !/友人|其父|其弟|其兄/.test(eventText) && !/未|不|拒|辞|传说|相传|梦中/.test(
            eventText.slice(Math.max(0, position - 4), position),
          );
        }),
      ))
      .map((stop) => stop.id);
    const mentions: BiographyMention[] = [];
    // Work titles are not biographical visits or ordinary geographic mentions.
    const titles = [...sentence.matchAll(/《[^》]*》/gu)].map((m) => [
      m.index!,
      m.index! + m[0].length,
    ]);
    for (let offset = 0; offset < normalized.length; ) {
      if ((metaStart >= 0 && offset >= metaStart) || titles.some(([a, b]) => offset >= a && offset < b)) {
        offset++;
        continue;
      }
      const capital = normalized.startsWith('京师', offset) && dynasty === '唐';
      const alias = capital ? '京师' : matchingNames.find((n) => normalized.startsWith(n, offset));
      const capitalPlace = capital ? biographyPlace('长安') : null;
      const place = capitalPlace ? { ...capitalPlace, name: '京师' } : alias ? biographyPlace(alias) ?? itineraryPlaces.get(alias) ?? null : null;
      if (!alias || !place) {
        offset++;
        continue;
      }
      if (
        /自号|号曰|号称|别号/.test(normalized.slice(Math.max(0, offset - 4), offset)) ||
        /居士|先生/.test(normalized.slice(offset + alias.length, offset + alias.length + 2))
      ) {
        offset += alias.length;
        continue;
      }
      const before = normalized.slice(0,offset);
      const next = normalized.slice(offset).search(/[，,；;：:]/u);
      const clause = normalized.slice(Math.max(before.lastIndexOf('，'),before.lastIndexOf(','),before.lastIndexOf('；'),before.lastIndexOf(';'))+1, next<0 ? undefined : offset+next);
      const relation: BiographyRelation = originWords.test(clause+'，') ? '籍贯与出生地' :
        isLifeAction(clause,poet,normalized) ? '生平事件' : '地理提及';
      mentions.push({
        start: offset,
        end: offset + alias.length,
        text: sentence.slice(offset, offset + alias.length),
        place,
        relation,
        stopId:
          relation === '生平事件'
            ? resolveBiographyStop(itinerary, place, clause, normalized)
            : undefined,
      });
      offset += alias.length;
    }
    if (metaStart < 0) {
      // Expand only an explicit abbreviated prefecture list; preserve original offsets.
      for (const list of normalized.matchAll(/历([黄池睦、]{3,})三州刺史/gu)) {
        const names: Record<string,string> = { 黄:'黄州', 池:'池州', 睦:'睦州' };
        for (let i=0; i<list[1].length; i++) {
          const name = names[list[1][i]];
          const place = name ? biographyPlace(name) : null;
          if (!place) continue;
          const start = list.index!+1+i;
          mentions.push({ start, end:start+1, text:sentence.slice(start,start+1), place,
            relation: isLifeAction(list[0],poet,normalized) ? '生平事件' : '地理提及',
            stopId: resolveBiographyStop(itinerary, place, list[0], normalized) });
        }
      }
      mentions.sort((a,b)=>a.start-b.start);
      // A following explicit poet subject can refer back to a host's city:
      // “族人阳冰为当涂令，白往依之”. Keep the host's appointment a place mention.
      for (const mention of mentions) {
        if (mention.stopId || !itinerary) continue;
        const rest = normalized.slice(mention.end);
        const reference = rest.match(/^[^，,；;]*[，,]([^，,；;。]+依之)/u)?.[1];
        if (!reference || subjectOf(reference, poet) !== 'self' || !isLifeAction(reference, poet)) continue;
        const stopId = resolveBiographyStop(itinerary, mention.place, reference, normalized);
        if (stopId && !eventStopIds.includes(stopId)) eventStopIds.push(stopId);
      }
    }
    return { id: `bio-sentence-${index}`, text: sentence, mentions, eventStopIds };
  });
}

/** Recover a unique period from older links that carried only a place and the quoted sentence. */
export function biographyPeriodFromPlace(
  poet: string,
  dynasty: string,
  excerpt: string,
  name: string,
) {
  const matches = biographyGeography(excerpt, poet, dynasty)
    .flatMap((sentence) => sentence.mentions)
    .filter((mention) => mention.place.name === name);
  if (matches.length !== 1) return undefined;
  const ids = new Set(matches.map((mention) => mention.stopId));
  return ids.size === 1 ? matches[0]?.stopId : undefined;
}

export function biographyPoemLinks(
  sentence: string,
  poet: string,
  from: string,
  works: readonly { title: string; preview: string }[] = [],
) {
  const known = [
    ...catalogPoems
      .filter((p) => p.author === poet)
      .map((p) => ({ title: p.title, verses: p.verses })),
    ...FEATURED_GEO_POEMS.filter((p) => p.poem.author === poet).map((p) => p.poem),
    ...works.map((p) => ({ title: p.title, verses: [p.preview] })),
    ...(findPoetItinerary(poet)?.stops.flatMap((s) =>
      s.poems.map((p) => ({ title: p.title, verses: [p.verse] })),
    ) ?? []),
  ];
  const results = new Map<string, { verse: string; href: string }>();
  for (const poem of known)
    for (const raw of poem.verses)
      for (const verse of raw.match(/[^，。！？；\n]+[，。！？；]?/gu) ?? []) {
        const text = verse.replace(/[\s\p{P}]/gu, '');
        if (text.length < 4 || !simplify(sentence).includes(simplify(text))) continue;
        if (!/山|江|河|湖|海|峡|岭|关|塞|渡|洲|川|地|城/.test(text)) continue;
        results.set(text, {
          verse,
          href: buildPoetryMapHref({
            query: poem.title,
            title: poem.title,
            author: poet,
            verse,
            source: 'poem',
            from,
          }),
        });
      }
  return [...results.values()];
}

export function biographyMapHref(input: {
  poet: string;
  dynasty?: string;
  original?: boolean;
  sentenceId: string;
  excerpt: string;
  mention?: BiographyMention;
  stopIds?: string[];
}) {
  const returnParams = new URLSearchParams();
  if (input.dynasty) returnParams.set('dynasty', input.dynasty);
  if (input.original) returnParams.set('original', '1');
  const from = `/poets/${encodeURIComponent(input.poet)}${returnParams.size ? '?' + returnParams : ''}#${input.sentenceId}`;
  const params = new URLSearchParams({
    source: 'biography',
    bioAuthor: input.poet,
    dynasty: input.dynasty ?? '',
    excerpt: input.excerpt.slice(0, 600),
    from,
  });
  if (input.mention?.stopId || input.stopIds?.length) {
    params.set('mode', 'poet');
    params.set('poet', input.poet);
    params.set('stop', input.mention?.stopId ?? input.stopIds!.at(-1)!);
    if (input.stopIds?.length) params.set('stops', input.stopIds.join(','));
  } else if (input.mention) params.set('bioPlace', input.mention.place.name);
  if (input.mention) params.set('relation', input.mention.relation);
  else if (input.stopIds?.length) params.set('relation', '生平事件');
  return `/map?${params}`;
}
