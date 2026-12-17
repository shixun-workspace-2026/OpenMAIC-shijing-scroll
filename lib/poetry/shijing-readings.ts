// Sources identify the actual text, not the first entry returned for an ambiguous title.
export const readings = [
  {
    id: 'lushan',
    sourceId: 'cp-ce1304b0b8842ce3e2a61718',
    title: '望庐山瀑布',
    author: '唐 · 李白',
    poet: 'li-bai',
    panel: '01',
    lines: [
      ['日照香炉生紫烟，', '香炉指香炉峰。日光照在瀑布附近的水雾上，远望像缕缕紫烟。'],
      ['遥看瀑布挂前川。', '“挂”抓住了远望时瀑布仿佛悬挂在山前的样子。'],
      ['飞流直下三千尺，', '“飞”“直”写瀑布的快和陡，“三千尺”是夸张。'],
      ['疑是银河落九天。', '诗人把亮白的瀑布想成从高空落下的银河。'],
    ],
    question: '哪一个字让远处的瀑布像一匹垂下的白绸？',
    answer: '“挂”。这一个字既写出水势的高，也保留了远望时的静。',
  },
  {
    id: 'rumengling',
    sourceId: 'cp-864a36888437889fd5ce3d13',
    title: '如梦令·昨夜雨疏风骤',
    author: '宋 · 李清照',
    poet: 'li-qingzhao',
    panel: '01',
    lines: [
      ['昨夜雨疏风骤，', '雨点稀疏，风却很急。词从昨夜的风雨写起。'],
      ['浓睡不消残酒。', '醒来仍有酒意。画面转到清晨。'],
      ['试问卷帘人，却道海棠依旧。', '她问起海棠，卷帘人答花还和先前一样。'],
      ['知否，知否？应是绿肥红瘦。', '“绿”指叶，“红”指花。绿叶渐盛，红花在风雨之后凋少。'],
    ],
    question: '“绿肥红瘦”各写了什么？',
    answer: '“绿肥”写叶茂，“红瘦”写花少，也写出词人惜花。',
  },
  {
    id: 'tengwangge',
    sourceId: 'cp-703b34dcf8642764461acb88',
    title: '滕王阁序（节选）',
    author: '唐 · 王勃',
    poet: 'wang-bo',
    panel: '04',
    lines: [
      ['落霞与孤鹜齐飞，', '“鹜”读 wù，指鸭。落霞和一只飞鸟在视野里相逢。'],
      ['秋水共长天一色。', '远处的江面和天空在视野的尽头连成一色。'],
    ],
    question: '这两句里，哪一处最容易让人感觉到画面在动？',
    answer: '可以从“齐飞”说起。孤鹜飞过，水天仍是一片开阔，动静相映。',
  },
] as const;
