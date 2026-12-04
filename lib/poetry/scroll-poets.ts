export const SCROLL_WIDTH = 8246;
export const SCROLL_HEIGHT = 724;
export const SCROLL_PANEL_WIDTH = 1178;

export interface ScrollPoet {
  slug: string;
  name: string;
  dynasty: string;
  verse: string;
  work: string;
  accent: string;
  /** Nameplate anchor in the original, unscaled handscroll. */
  x: number;
  y: number;
}

export const scrollPoets = [
  {
    slug: 'wang-wei',
    name: '王维',
    dynasty: '唐',
    verse: '行到水穷处，坐看云起时。',
    work: '终南别业',
    accent: '#51684c',
    x: 320,
    y: 394,
  },
  {
    slug: 'li-bai',
    name: '李白',
    dynasty: '唐',
    verse: '飞流直下三千尺，疑是银河落九天。',
    work: '望庐山瀑布',
    accent: '#7a463b',
    x: 1152,
    y: 343,
  },
  {
    slug: 'du-fu',
    name: '杜甫',
    dynasty: '唐',
    verse: '无边落木萧萧下，不尽长江滚滚来。',
    work: '登高',
    accent: '#765339',
    x: 1662,
    y: 241,
  },
  {
    slug: 'qu-yuan',
    name: '屈原',
    dynasty: '战国·楚',
    verse: '路曼曼其修远兮，吾将上下而求索。',
    work: '离骚',
    accent: '#3e645d',
    x: 2505,
    y: 297,
  },
  {
    slug: 'cao-zhi',
    name: '曹植',
    dynasty: '三国·魏',
    verse: '翩若惊鸿，婉若游龙。',
    work: '洛神赋',
    accent: '#666047',
    x: 2939,
    y: 304,
  },
  {
    slug: 'wang-bo',
    name: '王勃',
    dynasty: '唐',
    verse: '落霞与孤鹜齐飞，秋水共长天一色。',
    work: '滕王阁序',
    accent: '#88523b',
    x: 3805,
    y: 439,
  },
  {
    slug: 'li-qingzhao',
    name: '李清照',
    dynasty: '宋',
    verse: '知否，知否，应是绿肥红瘦。',
    work: '如梦令·昨夜雨疏风骤',
    accent: '#496450',
    x: 4540,
    y: 315,
  },
  {
    slug: 'su-shi',
    name: '苏轼',
    dynasty: '宋',
    verse: '清风徐来，水波不兴。',
    work: '赤壁赋',
    accent: '#425a71',
    x: 5385,
    y: 388,
  },
  {
    slug: 'xin-qiji',
    name: '辛弃疾',
    dynasty: '宋',
    verse: '醉里挑灯看剑，梦回吹角连营。',
    work: '破阵子·为陈同甫赋壮词以寄之',
    accent: '#82533d',
    x: 6895,
    y: 306,
  },
  {
    slug: 'nalan-xingde',
    name: '纳兰性德',
    dynasty: '清',
    verse: '身向榆关那畔行，夜深千帐灯。',
    work: '长相思·山一程',
    accent: '#475e76',
    x: 7781,
    y: 228,
  },
] as const satisfies readonly ScrollPoet[];

export function getScrollPoet(slug: string): ScrollPoet | undefined {
  return scrollPoets.find((poet) => poet.slug === slug);
}
