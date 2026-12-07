export interface RecitationReference {
  reader: string;
  url: string;
  format?: '讲读';
}

export const scrollMusic = [
  {
    title: '流水',
    instrument: '古琴',
    src: '/poetry/scroll/music/liu-shui.ogg',
    artist: 'Charlie Huang',
    source: 'https://commons.wikimedia.org/wiki/File:Liu_Shui.ogg',
    license: 'CC BY 2.5',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.5/',
  },
  {
    title: '阳关三叠',
    instrument: '古琴',
    src: '/poetry/scroll/music/yangguan.ogg',
    artist: 'Charlie Huang',
    source: 'https://commons.wikimedia.org/wiki/File:Guqin-Yangguan_Sandie.ogg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  },
  {
    title: '竹笛小段',
    instrument: '竹笛',
    src: '/poetry/scroll/music/dizi.ogg',
    artist: 'Gorgoroth6669',
    source: 'https://commons.wikimedia.org/wiki/File:DiZi_Chinese_Flute_Sample.ogg',
    license: 'CC0 1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
] as const;

export const recitationReferences: Partial<Record<string, RecitationReference>> = {
  'wang-wei': {
    reader: '方明',
    url: 'https://www.yasong.net/45882.html',
  },
  'li-bai': {
    reader: '濮存昕、苏民',
    url: 'https://www.qtfm.cn/channels/114472/programs/3133763/',
  },
  'du-fu': {
    reader: '张妙阳',
    url: 'https://www.qtfm.cn/channels/326892/programs/13255340/',
  },
  'qu-yuan': {
    reader: '路英',
    url: 'https://www.qtfm.cn/channels/114472/programs/3133748/',
  },
  'wang-bo': {
    reader: '李光复',
    url: 'https://tv.cctv.com/2025/04/23/VIDERwQCxMcnc5NhrjCNYeoL250423.shtml',
  },
  'li-qingzhao': {
    reader: '季冠霖',
    url: 'https://www.thepaper.cn/newsDetail_forward_25370833',
  },
  'su-shi': {
    reader: '方明',
    url: 'https://www.yasong.net/41407.html',
  },
  'xin-qiji': {
    reader: '张纪中',
    url: 'https://app.xinhuanet.com/news/article.html?articleId=2fd2d252-6777-4e2d-a378-9bcd6862b818',
  },
  'nalan-xingde': {
    reader: '王崧舟',
    url: 'https://tv.cctv.com/2020/03/10/VIDEkM9tDY8FJR4ez8LX07eE200310.shtml',
    format: '讲读',
  },
};

export function localRecitationSource(slug: string) {
  return slug === 'du-fu' ? '/poetry/scroll/ink/du-fu.wav' : `/poetry/scroll/voice/${slug}.wav`;
}
