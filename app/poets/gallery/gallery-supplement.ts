import type { GalleryPoet } from './gallery-data';

export const dynastiesByChapter: Record<string, readonly string[]> = {
  xianqin: ['先秦', '夏', '商', '周', '西周', '东周', '春秋', '战国'],
  qinhan: ['秦', '秦代', '汉', '两汉', '西汉', '东汉', '汉末'],
  weijin: [
    '三国',
    '曹魏',
    '蜀汉',
    '东吴',
    '晋',
    '西晋',
    '东晋',
    '魏晋',
    '南北朝',
    '南朝',
    '北朝',
    '刘宋',
    '南齐',
    '南梁',
    '南陈',
    '北魏',
    '东魏',
    '西魏',
    '北齐',
    '北周',
  ],
  suitang: ['隋', '唐', '隋代', '唐代'],
  wudai: [
    '五代',
    '五代十国',
    '后梁',
    '后唐',
    '后晋',
    '后汉',
    '后周',
    '前蜀',
    '后蜀',
    '南唐',
    '吴越',
    '南汉',
    '北汉',
    '南平',
    '马楚',
    '杨吴',
    '闽',
  ],
  songyuan: ['宋', '北宋', '南宋', '宋代', '辽', '金', '元', '元代'],
  mingqing: ['明', '清', '明代', '清代', '南明'],
};

export const additions: Record<string, GalleryPoet[]> = {
  "xianqin": [
    {
      "name": "荀况",
      "dynasty": "战国 · 赵",
      "alias": "亦称荀子",
      "born": -313,
      "years": "约前313—约前238",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/xun-kuang.webp",
        "title": "元代《至圣先贤半身像·荀况》",
        "source": "https://commons.wikimedia.org/wiki/File:%E8%87%B3%E8%81%96%E5%85%88%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A-088-%E8%8D%80%E6%B3%81.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《荀子·成相》《荀子·赋篇》",
      "bio": "战国儒学大家与辞赋先驱，现存最早以「赋」名篇者之一。《成相》以明快韵语论治国用人。",
      "quote": [
        "不积跬步，无以至千里；不积小流，无以成江海。",
        "《荀子·劝学》"
      ],
      "source": {
        "name": "中国哲学书电子化计划《荀子·成相》",
        "href": "https://ctext.org/xunzi/cheng-xiang/zhs"
      }
    },
    {
      "name": "周公旦",
      "dynasty": "西周",
      "alias": "姬姓，名旦",
      "born": null,
      "years": "西周初年",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zhou-gong.webp",
        "title": "《历代圣贤半身像·周公》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E5%91%A8%E5%85%AC_(Duke_of_Zhou).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《诗经·豳风·鸱鸮》（传）",
      "bio": "周初礼乐制度的奠基者，旧传《诗经·豳风·鸱鸮》等篇为其所作，开周代诗教风雅之先。",
      "quote": [
        "迨天之未阴雨，彻彼桑土，绸缪牖户。",
        "《诗经·豳风·鸱鸮》"
      ]
    },
    {
      "name": "孔子",
      "dynasty": "春秋 · 鲁",
      "alias": "名丘，字仲尼",
      "born": -551,
      "years": "前551—前479",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/kong-zi.webp",
        "title": "《历代圣贤半身像·孔子》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E5%AD%94%E5%AD%90_(Kongzi).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "编定《诗经》，传《猗兰操》《龟山操》",
      "bio": "儒家学派创始人。提出「诗可以兴，可以观，可以群，可以怨」，深刻塑造中国古典诗学传统。",
      "quote": [
        "诗三百，一言以蔽之，曰：思无邪。",
        "《论语·为政》"
      ]
    },
    {
      "name": "老子",
      "dynasty": "春秋 · 楚",
      "alias": "姓李，名耳，字聃",
      "born": null,
      "years": "春秋晚期",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/lao-zi.webp",
        "title": "《历代圣贤半身像·老子》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E8%80%81%E5%AD%90_(Laozi).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《道德经》",
      "bio": "道家学派创始人。《道德经》五千言多用韵语对仗，凝练玄远，堪称先秦哲理韵诗典范。",
      "quote": [
        "大音希声，大象无形。",
        "《道德经·第四十一章》"
      ]
    },
    {
      "name": "左丘明",
      "dynasty": "春秋 · 鲁",
      "alias": "鲁国太史",
      "born": null,
      "years": "约前502—约前422",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zuo-qiuming.webp",
        "title": "元代《至圣先贤半身像·左丘明》",
        "source": "https://commons.wikimedia.org/wiki/File:%E8%87%B3%E8%81%96%E5%85%88%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A-087-%E5%B7%A6%E4%B8%98%E6%98%8E.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《左传》（采录先秦歌谣与赋诗）",
      "bio": "春秋史家。《左传》详记列国行人「赋诗言志」之风，并保存大量珍贵的先秦民谣与古辞。"
    },
    {
      "name": "庄周",
      "dynasty": "战国 · 宋",
      "alias": "世称庄子",
      "born": -369,
      "years": "约前369—约前286",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zhuang-zhou.webp",
        "title": "古绘《庄子像》",
        "source": "https://commons.wikimedia.org/wiki/File:Zhuangzi.png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《逍遥游》《齐物论》《秋水》",
      "bio": "战国道家代表，行文汪洋恣肆、富于诗性想象与韵律美，深刻影响屈原以后历代浪漫诗风。",
      "quote": [
        "北冥有鱼，其名为鲲。鲲之大，不知其几千里也。",
        "《庄子·逍遥游》"
      ]
    },
    {
      "name": "孟轲",
      "dynasty": "战国 · 邹",
      "alias": "字子舆，世称孟子",
      "born": -372,
      "years": "约前372—前289",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/meng-ke.webp",
        "title": "元代《至圣先贤半身像·孟轲》",
        "source": "https://commons.wikimedia.org/wiki/File:Half_Portraits_of_the_Great_Sage_and_Virtuous_Men_of_Old_-_Meng_Ke_(%E5%AD%9F%E8%BB%BB).jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《孟子》（论诗《万章》等篇）",
      "bio": "战国大儒，首倡「以意逆志」「知人论世」的读诗之法，其散文雄辩丰沛，富有韵致气势。",
      "quote": [
        "故说诗者，不以文害辞，不以辞害志；以意逆志，是为得之。",
        "《孟子·万章上》"
      ]
    },
    {
      "name": "伍子胥",
      "dynasty": "春秋 · 楚/吴",
      "alias": "名员，字子胥",
      "born": -559,
      "years": "前559—前484",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wu-zixu.webp",
        "title": "古绘《伍子胥像》",
        "source": "https://commons.wikimedia.org/wiki/File:Wu_Yun_(Wu_Zixu).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《吴越春秋》所录《渔父歌》源流",
      "bio": "春秋名臣。其奔吴渡江与渔父相和的故事，留下《河上歌》等古歌辞，传颂于吴越文学传统。"
    },
    {
      "name": "尹吉甫",
      "dynasty": "西周",
      "alias": "兮甲，周宣王重臣",
      "born": null,
      "years": "西周晚期",
      "works": "《诗经·大雅·崧高》《烝民》《韩奕》",
      "bio": "西周宣王时大臣，《诗经》中明确署名作诗的早期诗人之一，《烝民》被誉为「吉甫作诵，穆如清风」。",
      "quote": [
        "吉甫作诵，穆如清风。",
        "《诗经·大雅·烝民》"
      ]
    },
    {
      "name": "许穆夫人",
      "dynasty": "春秋 · 卫",
      "alias": "姬姓，卫国公女",
      "born": null,
      "years": "春秋前期",
      "works": "《诗经·鄘风·载驰》",
      "bio": "中国文学史上第一位留下可考事迹的女诗人。卫国遭狄人攻破时，赋《载驰》抒写忧国归援之志。",
      "quote": [
        "载驰载驱，归唁卫侯。驱马悠悠，言至于漕。",
        "《诗经·鄘风·载驰》"
      ]
    }
  ],
  "qinhan": [
    {
      "name": "刘邦",
      "dynasty": "西汉",
      "alias": "字季，汉高祖",
      "born": -256,
      "years": "约前256—前195",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/liu-bang.webp",
        "title": "宫廷旧藏《汉高祖像》",
        "source": "https://commons.wikimedia.org/wiki/File:Liu_Bang_(Emperor_Gaozu_of_Han).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《大风歌》《鸿鹄歌》",
      "bio": "西汉开国皇帝。还乡宴饮沛宫时击筑而歌，《大风歌》短短三句，豪情与忧思并见。",
      "quote": [
        "大风起兮云飞扬，威加海内兮归故乡，安得猛士兮守四方！",
        "《大风歌》"
      ],
      "source": {
        "name": "《史记·高祖本纪》及作品索引",
        "href": "https://zh.wikisource.org/zh-hans/Author%3A%E5%8A%89%E9%82%A6"
      }
    },
    {
      "name": "项羽",
      "dynasty": "秦末 · 西楚",
      "alias": "名籍，字羽，西楚霸王",
      "born": -232,
      "years": "前232—前202",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/xiang-yu.webp",
        "title": "清绘《项羽像》",
        "source": "https://commons.wikimedia.org/wiki/File:Xiang_Yu.png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《垓下歌》",
      "bio": "秦末军事统帅。垓下被围夜饮帐中，慷慨悲歌《垓下歌》，苍凉悲壮，成为楚声绝唱。",
      "quote": [
        "力拔山兮气盖世，时不利兮骓不逝。",
        "《垓下歌》"
      ]
    },
    {
      "name": "贾谊",
      "dynasty": "西汉",
      "alias": "世称贾生、贾太傅",
      "born": -200,
      "years": "前200—前168",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/jia-yi.webp",
        "title": "古绘《贾谊像》",
        "source": "https://commons.wikimedia.org/wiki/File:Jia_Yi.png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《吊屈原赋》《鵩鸟赋》《过秦论》",
      "bio": "西汉政论家与辞赋家，上承楚辞、下开汉赋。《吊屈原赋》寄托怀才不遇之愤。",
      "quote": [
        "凤漂漂其高逝兮，夫固自引而远去。",
        "《吊屈原赋》"
      ]
    },
    {
      "name": "刘彻",
      "dynasty": "西汉",
      "alias": "汉武帝",
      "born": -156,
      "years": "前156—前87",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/liu-che.webp",
        "title": "宫廷旧藏《汉武帝像》",
        "source": "https://commons.wikimedia.org/wiki/File:Liu_Che_(Emperor_Wu_of_Han).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《秋风辞》《落叶哀蝉曲》《瓠子歌》",
      "bio": "西汉皇帝，设乐府采诗，大力延揽辞赋之士。《秋风辞》写盛年欢宴中的光阴之叹，情韵深长。",
      "quote": [
        "秋风起兮白云飞，草木黄落兮雁南归。",
        "《秋风辞》"
      ]
    },
    {
      "name": "司马迁",
      "dynasty": "西汉",
      "alias": "字子长，太史公",
      "born": -145,
      "years": "约前145—约前86",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/sima-qian.webp",
        "title": "《历代圣贤半身像·司马迁》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E5%8F%B8%E9%A6%AC%E9%81%B7_(Sima_Qian).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《悲士不遇赋》《史记》",
      "bio": "西汉大史学家、文学家。《史记》被鲁迅赞为「史家之绝唱，无韵之离骚」，亦存《悲士不遇赋》。",
      "quote": [
        "桃李不言，下自成蹊。",
        "《史记·李将军列传》"
      ]
    },
    {
      "name": "东方朔",
      "dynasty": "西汉",
      "alias": "字曼倩",
      "born": -154,
      "years": "约前154—约前93",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/dongfang-shuo.webp",
        "title": "《历代圣贤半身像·东方朔》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E6%9D%B1%E6%96%B9%E6%9C%94_(Dongfang_Shuo).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《答客难》《七谏》《诫子诗》",
      "bio": "汉武帝侍臣，诙谐善讽。《答客难》开汉代设论体先河，亦工骚体辞赋与散文。"
    },
    {
      "name": "苏武",
      "dynasty": "西汉",
      "alias": "字子卿",
      "born": -140,
      "years": "前140—前60",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/su-wu.webp",
        "title": "清绘《苏武像》",
        "source": "https://commons.wikimedia.org/wiki/File:Su_Wu.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《留别妻》（旧题苏武诗四首）",
      "bio": "出使匈奴持节牧羊十九年不屈。旧题《苏李诗》情真意切，被视为早期五言古诗名篇。",
      "quote": [
        "结发为夫妻，恩爱两不疑。",
        "《留别妻》（旧题）"
      ]
    },
    {
      "name": "卓文君",
      "dynasty": "西汉",
      "alias": "蜀郡临邛人",
      "born": null,
      "years": "西汉中期",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zhuo-wenjun.webp",
        "title": "清《画丽珠萃秀·卓文君》",
        "source": "https://commons.wikimedia.org/wiki/File:%E7%95%AB%E9%BA%97%E7%8F%A0%E8%90%83%E7%A7%80_Gathering_Gems_of_Beauty_(%E6%BC%A2%E5%8D%93%E6%96%87%E5%90%9B)_2.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《白头吟》（旧题）",
      "bio": "汉代才女，与司马相如琴挑相知。旧题《白头吟》写情真挚决绝，名句流传千古。",
      "quote": [
        "愿得一心人，白头不相离。",
        "《白头吟》（旧题）"
      ]
    },
    {
      "name": "刘向",
      "dynasty": "西汉",
      "alias": "字子政",
      "born": -77,
      "years": "前77—前6",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/liu-xiang.webp",
        "title": "元代《至圣先贤半身像·刘向》",
        "source": "https://commons.wikimedia.org/wiki/File:%E8%87%B3%E8%81%96%E5%85%88%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A-096-%E5%8A%89%E5%90%91_%E8%A3%81%E5%89%AA.png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "编定《楚辞》、作《九叹》",
      "bio": "西汉经学家、目录学家与辞赋家。辑录屈原、宋玉等人作品成《楚辞》十六卷，并自撰《九叹》。"
    },
    {
      "name": "班婕妤",
      "dynasty": "西汉",
      "alias": "左曹越骑校尉班况之女",
      "born": -48,
      "years": "约前48—约前2",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/ban-jieyu.webp",
        "title": "古绘《班婕妤像》",
        "source": "https://commons.wikimedia.org/wiki/File:Consort_Ban.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《自悼赋》《怨歌行》（旧题）",
      "bio": "汉代著名女辞赋家，退居长信宫后作《自悼赋》，语言清婉沉静，旧题《怨歌行》以团扇寄慨。",
      "quote": [
        "新裂齐纨素，鲜洁如霜雪。裁为合欢扇，团团似明月。",
        "《怨歌行》（旧题）"
      ],
      "source": {
        "name": "中国哲学书电子化计划《全汉文》卷十一",
        "href": "https://ctext.org/wiki.pl?chapter=931335&if=gb&remap=gb"
      }
    },
    {
      "name": "扬雄",
      "dynasty": "西汉",
      "alias": "字子云",
      "born": -53,
      "years": "前53—18",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/yang-xiong.webp",
        "title": "《历代圣贤半身像·扬雄》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E6%8F%9A%E9%9B%84_(Yang_Xiong).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《甘泉赋》《长杨赋》《羽猎赋》",
      "bio": "西汉辞赋四大家之一，学识渊博。大赋铺采摛文而寓讽谏，亦善模仿骚体作《反离骚》。"
    },
    {
      "name": "班固",
      "dynasty": "东汉",
      "alias": "字孟坚",
      "born": 32,
      "years": "32—92",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/ban-gu.webp",
        "title": "《晚笑堂画传·班固》",
        "source": "https://commons.wikimedia.org/wiki/File:Ban_Gu.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《两都赋》《咏史》《汉书》",
      "bio": "东汉史学家与辞赋大家。《两都赋》开京都大赋典范，其《咏史》诗是现存较早的文人五言诗。"
    },
    {
      "name": "蔡琰",
      "dynasty": "东汉末",
      "alias": "字文姬，蔡邕之女",
      "born": 177,
      "years": "约177—约249",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/cai-yan.webp",
        "title": "清《画丽珠萃秀·蔡文姬》",
        "source": "https://commons.wikimedia.org/wiki/File:%E7%95%AB%E9%BA%97%E7%8F%A0%E8%90%83%E7%A7%80_Gathering_Gems_of_Beauty_(%E6%BC%A2%E8%94%A1%E6%96%87%E5%A7%AC)_2.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《悲愤诗》《胡笳十八拍》（传）",
      "bio": "东汉末年著名女诗人，精音律善辞章。《悲愤诗》以亲历战乱与归汉别子写就，苍凉动人。",
      "quote": [
        "生逢乱世兮，颠沛流离。",
        "《悲愤诗》节意"
      ]
    },
    {
      "name": "孔融",
      "dynasty": "东汉末",
      "alias": "字文举，建安七子之首",
      "born": 153,
      "years": "153—208",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/kong-rong.webp",
        "title": "清绘《孔融像》",
        "source": "https://commons.wikimedia.org/wiki/File:Kong_Rong_Qing_Portrait.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《杂诗》《临终诗》",
      "bio": "建安七子之首，诗风刚直峻洁，善用乐府旧题与五言杂诗直抒胸臆。"
    }
  ],
  "weijin": [
    {
      "name": "曹操",
      "dynasty": "汉末 · 曹魏",
      "alias": "字孟德，魏武帝",
      "born": 155,
      "years": "155—220",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/cao-cao.webp",
        "title": "明《三才图会·曹操》",
        "source": "https://commons.wikimedia.org/wiki/File:Cao_Cao_scth.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《观沧海》《短歌行》《龟虽寿》《蒿里行》",
      "bio": "建安文学的领袖，开创「建安风骨」。其乐府诗古直悲凉、气魄雄浑，《观沧海》开山水写景新境。",
      "quote": [
        "老骥伏枥，志在千里；烈士暮年，壮心不已。",
        "《龟虽寿》"
      ]
    },
    {
      "name": "曹丕",
      "dynasty": "三国 · 魏",
      "alias": "字子桓，魏文帝",
      "born": 187,
      "years": "187—226",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/cao-pi.webp",
        "title": "传阎立本《历代帝王图·魏文帝曹丕》",
        "source": "https://commons.wikimedia.org/wiki/File:Cao_Pi_Tang.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《燕歌行》《典论·论文》",
      "bio": "三曹之一。《燕歌行》是现存最早完整的文人七言诗，《典论·论文》开创中国文学自觉批评之先。",
      "quote": [
        "秋风萧瑟天气凉，草木摇落露为霜。",
        "《燕歌行》"
      ]
    },
    {
      "name": "诸葛亮",
      "dynasty": "三国 · 蜀汉",
      "alias": "字孔明，号卧龙",
      "born": 181,
      "years": "181—234",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zhuge-liang.webp",
        "title": "《历代圣贤半身像·诸葛亮》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E8%AB%B8%E8%91%9B%E4%BA%AE_(Zhuge_Liang).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《梁父吟》（旧题）《出师表》《诫子书》",
      "bio": "蜀汉丞相，文章质朴恳切。旧题《梁父吟》传为隐居隆中时好吟之作，后世诗家反复追怀。",
      "quote": [
        "非淡泊无以明志，非宁静无以致远。",
        "《诫子书》"
      ]
    },
    {
      "name": "阮籍",
      "dynasty": "三国 · 魏",
      "alias": "字嗣宗，竹林七贤之一",
      "born": 210,
      "years": "210—263",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/ruan-ji.webp",
        "title": "孙位《高逸图》阮籍像（上海博物馆藏）",
        "source": "https://commons.wikimedia.org/wiki/File:Ruan_Ji_or_scholar._Sun_Wei._ShanghaiMuseum.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《咏怀诗》八十二首",
      "bio": "正始诗坛代表，竹林七贤核心人物。《咏怀诗》借幽微意象与寄托，写出易代之际的深沉忧愤。",
      "quote": [
        "夜中不能寐，起坐弹鸣琴。薄帷鉴明月，清风吹我襟。",
        "《咏怀·其一》"
      ],
      "source": {
        "name": "武汉出版社《长江诗歌》阮籍选篇",
        "href": "https://www.whcbs.com/Upload/BookReadFile/202004/bf3eb37ddeec4f7d84aafe8a841801df.pdf#page=40"
      }
    },
    {
      "name": "陆机",
      "dynasty": "西晋",
      "alias": "字士衡，世称陆平原",
      "born": 261,
      "years": "261—303",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/lu-ji.webp",
        "title": "古绘《陆机像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E4%BD%9A%E5%90%8D_%E9%99%86%E6%9C%BA%E3%80%81%E9%99%86%E4%BA%91%E4%BA%8C%E5%83%8F%E9%A1%B5_(%E9%99%86%E6%9C%BA).jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《文赋》《赴洛道中作》",
      "bio": "太康诗坛领袖，诗文华丽工整，善用对偶。《文赋》细论文学构思与语言艺术，影响深远。",
      "quote": [
        "精骛八极，心游万仞。",
        "《文赋》"
      ]
    },
    {
      "name": "王羲之",
      "dynasty": "东晋",
      "alias": "字逸少，世称王右军、书圣",
      "born": 303,
      "years": "303—361",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wang-xizhi.webp",
        "title": "《历代圣贤半身像·王羲之》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E7%8E%8B%E7%BE%B2%E4%B9%8B_(Wang_Xizhi).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《兰亭集序》《兰亭诗》",
      "bio": "东晋大书法家兼诗文名家。永和九年修禊兰亭，群贤赋诗，其《兰亭集序》由山水之乐转入生死之叹。",
      "quote": [
        "群贤毕至，少长咸集。此地有崇山峻岭，茂林修竹。",
        "《兰亭集序》"
      ]
    },
    {
      "name": "谢道韫",
      "dynasty": "东晋",
      "alias": "安西将军谢奕之女，谢安侄女",
      "born": 340,
      "years": "约340—约399",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/xie-daoyun.webp",
        "title": "古绘《谢道韫像》",
        "source": "https://commons.wikimedia.org/wiki/File:Xie_Daoyun.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《咏雪联句》《泰山吟》《拟嵇中散咏松诗》",
      "bio": "东晋才女，以「未若柳絮因风起」蜚声文坛，后世以「咏絮才」赞誉女诗人。",
      "quote": [
        "未若柳絮因风起。",
        "《世说新语·言语》"
      ]
    },
    {
      "name": "鲍照",
      "dynasty": "南朝 · 宋",
      "alias": "字明远，世称鲍参军",
      "born": 414,
      "years": "约414—466",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/bao-zhao.webp",
        "title": "古绘《鲍照像》",
        "source": "https://commons.wikimedia.org/wiki/File:Chinese_poet_Bao_Zhao_of_the_Northern_and_Southern_Dynasties.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《拟行路难》《芜城赋》",
      "bio": "南朝最富激情的诗人，与谢灵运、颜延之合称「元嘉三大家」。其七言乐府俊逸豪放，启李白先声。",
      "quote": [
        "泻水置平地，各自东西南北流。",
        "《拟行路难·其四》"
      ]
    },
    {
      "name": "萧统",
      "dynasty": "南朝 · 梁",
      "alias": "字德施，昭明太子",
      "born": 501,
      "years": "501—531",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/xiao-tong.webp",
        "title": "古绘《昭明太子萧统像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%98%AD%E6%98%8E%E5%A4%AA%E5%AD%90%E5%83%8F.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "编纂《昭明文选》，作《陶渊明集序》及诗篇",
      "bio": "南朝梁代文学家，主持编定现存最早的诗文总集《文选》，极大推动魏晋六朝诗文流传。"
    },
    {
      "name": "庾信",
      "dynasty": "南朝梁至北周",
      "alias": "字子山，世称庾开府",
      "born": 513,
      "years": "513—581",
      "works": "《哀江南赋》《拟咏怀》二十七首",
      "bio": "南北朝诗文集大成者，前期绮艳清丽，出使羁留北方后转为苍劲悲慨，杜甫盛赞「庾信文章老更成」。",
      "quote": [
        "庾信平生最萧瑟，暮年诗赋动江关。",
        "杜甫《咏怀古迹》评语"
      ],
      "source": {
        "name": "田晓菲《庾信的“记忆宫殿”》",
        "href": "https://scholar.harvard.edu/files/xtian/files/2017_yu_xin_memory_palace_chinese_01.pdf#page=2"
      }
    }
  ],
  "suitang": [
    {
      "name": "王维",
      "dynasty": "唐 · 盛唐",
      "alias": "字摩诘，世称王右丞、诗佛",
      "born": 701,
      "years": "约701—761",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wang-wei-front.webp",
        "title": "狩野常信《三十六诗仙图·王维》",
        "source": "https://commons.wikimedia.org/wiki/File:Tang_dynasty_poet_Wang_Wei.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《山居秋暝》《使至塞上》《送元二使安西》《鹿柴》",
      "bio": "盛唐山水田园诗派代表，诗画兼擅。苏轼赞其「诗中有画，画中有诗」，静谧空灵中见禅意。",
      "quote": [
        "明月松间照，清泉石上流。",
        "《山居秋暝》"
      ]
    },
    {
      "name": "王勃",
      "dynasty": "唐 · 初唐",
      "alias": "字子安，初唐四杰之首",
      "born": 650,
      "years": "约650—约676",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wang-bo.jpg",
        "title": "《晚笑堂竹庄画传》王勃绘像",
        "source": "https://commons.wikimedia.org/wiki/File:Wang_Bo.jpg",
        "width": 2103,
        "height": 3156,
        "crop": {
          "width": "168%",
          "height": "auto",
          "left": "-34%",
          "top": "-4%",
          "mixBlendMode": "multiply"
        }
      },
      "works": "《滕王阁序》《送杜少府之任蜀州》",
      "bio": "初唐四杰之首，才气横溢。五律《送杜少府之任蜀州》一洗送别悲戚，开盛唐开朗气象。",
      "quote": [
        "海内存知己，天涯若比邻。",
        "《送杜少府之任蜀州》"
      ],
      "source": {
        "name": "《滕王阁序》诸本",
        "href": "https://zh.wikisource.org/zh-hans/%E6%BB%95%E7%8E%8B%E9%96%A3%E5%BA%8F"
      }
    },
    {
      "name": "骆宾王",
      "dynasty": "唐 · 初唐",
      "alias": "字观光，初唐四杰之一",
      "born": 626,
      "years": "约626—684",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/luo-binwang.webp",
        "title": "《晚笑堂画传·骆宾王》",
        "source": "https://commons.wikimedia.org/wiki/File:Luo_Binwang.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《咏鹅》《在狱咏蝉》《于易水送人》",
      "bio": "初唐四杰之一，七岁作《咏鹅》，长于七言歌行与五律。《在狱咏蝉》托物言志，清越沉痛。",
      "quote": [
        "露重飞难进，风多响易沉。无人信高洁，谁为表予心？",
        "《在狱咏蝉》"
      ]
    },
    {
      "name": "陈子昂",
      "dynasty": "唐 · 初唐",
      "alias": "字伯玉，世称陈拾遗",
      "born": 661,
      "years": "约661—702",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/chen-ziang.webp",
        "title": "古绘《陈子昂像》",
        "source": "https://commons.wikimedia.org/wiki/File:Tang_dynasty_poet_Chen_Zi%27ang.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《登幽州台歌》《感遇》三十八首",
      "bio": "初唐诗歌革新先驱，力倡汉魏风骨。《登幽州台歌》以苍茫时空抒发孤高之慨，震动唐诗史。",
      "quote": [
        "前不见古人，后不见来者。念天地之悠悠，独怆然而涕下！",
        "《登幽州台歌》"
      ]
    },
    {
      "name": "张九龄",
      "dynasty": "唐 · 盛唐",
      "alias": "字子寿，世称张曲江",
      "born": 678,
      "years": "678—740",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zhang-jiuling.webp",
        "title": "《晚笑堂画传·张九龄》",
        "source": "https://commons.wikimedia.org/wiki/File:Zhang_Jiuling.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《望月怀远》《感遇》十二首",
      "bio": "开元名相、盛唐诗人。诗风清淡高雅，善以托兴寄寓情思，《望月怀远》清朗隽永。",
      "quote": [
        "海上生明月，天涯共此时。",
        "《望月怀远》"
      ]
    },
    {
      "name": "孟浩然",
      "dynasty": "唐 · 盛唐",
      "alias": "名浩，字浩然，世称孟襄阳",
      "born": 689,
      "years": "689—740",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/meng-haoran-front.webp",
        "title": "狩野常信《三十六诗仙图·孟浩然》",
        "source": "https://commons.wikimedia.org/wiki/File:Tang_dynasty_poet_Meng_Haoran.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《春晓》《过故人庄》《望洞庭湖赠张丞相》《宿建德江》",
      "bio": "盛唐山水田园诗派重要代表，与王维并称「王孟」。诗风清淡自然，如淡水无痕而余韵悠长。",
      "quote": [
        "气蒸云梦泽，波撼岳阳城。",
        "《望洞庭湖赠张丞相》"
      ]
    },
    {
      "name": "王昌龄",
      "dynasty": "唐 · 盛唐",
      "alias": "字少伯，世称王江宁、七绝圣手",
      "born": 698,
      "years": "约698—约756",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wang-changling.webp",
        "title": "古绘《王昌龄像》",
        "source": "https://commons.wikimedia.org/wiki/File:Tang_dynasty_poet_Wang_Changling.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《出塞》《从军行》《芙蓉楼送辛渐》",
      "bio": "盛唐七绝圣手，善写边塞壮志、宫怨闺情与送别高情，音节铿锵、气象浑厚。",
      "quote": [
        "洛阳亲友如相问，一片冰心在玉壶。",
        "《芙蓉楼送辛渐》"
      ]
    },
    {
      "name": "高适",
      "dynasty": "唐 · 盛唐",
      "alias": "字达夫，世称高常侍",
      "born": 704,
      "years": "约704—765",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/gao-shi-front.webp",
        "title": "狩野常信《三十六诗仙图·高适》",
        "source": "https://commons.wikimedia.org/wiki/File:Tang_dynasty_poet_Gao_Shi.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《燕歌行》《别董大》",
      "bio": "盛唐边塞诗大家，与岑参并称「高岑」。作品多写军旅实景与侠气豪情，慷慨悲壮。",
      "quote": [
        "莫愁前路无知己，天下谁人不识君。",
        "《别董大》"
      ]
    },
    {
      "name": "岑参",
      "dynasty": "唐 · 盛唐",
      "alias": "世称岑嘉州",
      "born": 715,
      "years": "约715—770",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/cen-shen.webp",
        "title": "古绘《岑参像》",
        "source": "https://commons.wikimedia.org/wiki/File:Tang_dynasty_poet_Cen_Shen.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《白雪歌送武判官归京》《逢入京使》《走马川行》",
      "bio": "盛唐边塞诗代表，两度出塞西域。善以奇丽想象摹写大漠风雪与军营豪气，奇峭奔放。",
      "quote": [
        "忽如一夜春风来，千树万树梨花开。",
        "《白雪歌送武判官归京》"
      ]
    },
    {
      "name": "韩愈",
      "dynasty": "唐 · 中唐",
      "alias": "字退之，世称韩昌黎",
      "born": 768,
      "years": "768—824",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/han-yu.webp",
        "title": "元代《至圣先贤半身像·韩愈》",
        "source": "https://commons.wikimedia.org/wiki/File:%E8%87%B3%E8%81%96%E5%85%88%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A-110-%E9%9F%93%E6%84%88.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《早春呈水部张十八员外》《左迁至蓝关示侄孙湘》《师说》",
      "bio": "唐宋八大家之首，古文运动领袖。诗歌以文为诗、奇崛雄健，亦不乏清新细腻之作。",
      "quote": [
        "天街小雨润如酥，草色遥看近却无。",
        "《早春呈水部张十八员外》"
      ]
    },
    {
      "name": "刘禹锡",
      "dynasty": "唐 · 中唐",
      "alias": "字梦得，世称诗豪",
      "born": 772,
      "years": "772—842",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/liu-yuxi-front.webp",
        "title": "狩野常信《三十六诗仙图·刘禹锡》",
        "source": "https://commons.wikimedia.org/wiki/File:Tang_dynasty_poet_Liu_Yuxi.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《酬乐天扬州初逢席上见赠》《陋室铭》《乌衣巷》《秋词》",
      "bio": "中唐豪杰诗人，与白居易唱和称「刘白」。屡遭贬谪而风骨愈劲，诗风雄爽明朗、哲思隽永。",
      "quote": [
        "沉舟侧畔千帆过，病树前头万木春。",
        "《酬乐天扬州初逢席上见赠》"
      ]
    },
    {
      "name": "柳宗元",
      "dynasty": "唐 · 中唐",
      "alias": "字子厚，世称柳河东",
      "born": 773,
      "years": "773—819",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/liu-zongyuan.webp",
        "title": "古绘《柳宗元像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%9F%B3%E5%AE%97%E5%85%83%E8%82%96%E5%83%8F.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《江雪》《渔翁》《永州八记》",
      "bio": "唐宋八大家之一。贬谪永州、柳州期间创作大量山水散文与清峭孤洁的五言绝句，境界高寒。",
      "quote": [
        "孤舟蓑笠翁，独钓寒江雪。",
        "《江雪》"
      ]
    },
    {
      "name": "元稹",
      "dynasty": "唐 · 中唐",
      "alias": "字微之，世称元才子",
      "born": 779,
      "years": "779—831",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/yuan-zhen.webp",
        "title": "《晚笑堂画传·元稹》",
        "source": "https://commons.wikimedia.org/wiki/File:Yuan_Chen.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《离思》《遣悲怀》《行宫》",
      "bio": "与白居易同倡新乐府运动，世称「元白」。其悼亡诗情意缠绵沉痛，五绝《行宫》凝练含蓄。",
      "quote": [
        "曾经沧海难为水，除却巫山不是云。",
        "《离思·其四》"
      ]
    },
    {
      "name": "李贺",
      "dynasty": "唐 · 中唐",
      "alias": "字长吉，世称诗鬼",
      "born": 790,
      "years": "790—816",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/li-he.webp",
        "title": "《晚笑堂画传·李贺》",
        "source": "https://commons.wikimedia.org/wiki/File:Drawing_of_the_Chinese_poet_Li_He.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《雁门太守行》《李凭箜篌引》《马诗》",
      "bio": "中唐最具奇幻色彩的诗人。善以瑰丽冷艳的意象写壮志与幽思，构思奇谲，独树一帜。",
      "quote": [
        "黑云压城城欲摧，甲光向日金鳞开。",
        "《雁门太守行》"
      ]
    },
    {
      "name": "薛涛",
      "dynasty": "唐 · 中唐",
      "alias": "字洪度，世称薛校书",
      "born": 768,
      "years": "约768—832",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/xue-tao.webp",
        "title": "古绘《薛涛像》",
        "source": "https://commons.wikimedia.org/wiki/File:Xue_Tao.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《春望词》《送友人》《罚赴边有怀上韦令公》",
      "bio": "唐代著名女诗人，居成都浣花溪，制「薛涛笺」。诗风清婉明秀，与元稹、白居易等皆有唱和。",
      "quote": [
        "风花日将老，佳期犹渺渺。",
        "《春望词·其二》"
      ]
    },
    {
      "name": "杜牧",
      "dynasty": "唐 · 晚唐",
      "alias": "字牧之，号樊川居士",
      "born": 803,
      "years": "803—852",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/du-mu.webp",
        "title": "《晚笑堂画传·杜牧》",
        "source": "https://commons.wikimedia.org/wiki/File:Du_Mu.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《泊秦淮》《山行》《清明》《江南春》《赤壁》",
      "bio": "晚唐诗坛巨擘，与李商隐并称「小李杜」。七绝俊爽风流、咏史精警，写江南烟雨尤为绝妙。",
      "quote": [
        "停车坐爱枫林晚，霜叶红于二月花。",
        "《山行》"
      ]
    },
    {
      "name": "李商隐",
      "dynasty": "唐 · 晚唐",
      "alias": "字义山，号玉溪生",
      "born": 813,
      "years": "约813—约858",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/li-shangyin.webp",
        "title": "清绘《李商隐像》",
        "source": "https://commons.wikimedia.org/wiki/File:Li_Shangyin.GIF",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《锦瑟》《无题》《夜雨寄北》《登乐游原》",
      "bio": "晚唐最具艺术魅力的诗人。善以绵密典故与朦胧意象写深情与身世之感，辞藻清丽幽微。",
      "quote": [
        "何当共剪西窗烛，却话巴山夜雨时。",
        "《夜雨寄北》"
      ]
    },
    {
      "name": "温庭筠",
      "dynasty": "唐 · 晚唐",
      "alias": "原名岐，字飞卿",
      "born": 812,
      "years": "约812—约866",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wen-tingyun.webp",
        "title": "《晚笑堂画传·温庭筠》",
        "source": "https://commons.wikimedia.org/wiki/File:Wen_Tingyun.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《商山早行》《菩萨蛮·小山重叠金明灭》《望江南》",
      "bio": "晚唐诗人、花间词派鼻祖。词风秾艳精工，开启五代文人填词之盛；《商山早行》白描精绝。",
      "quote": [
        "鸡声茅店月，人迹板桥霜。",
        "《商山早行》"
      ]
    }
  ],
  "wudai": [
    {
      "name": "李璟",
      "dynasty": "南唐",
      "alias": "字伯玉，南唐中主",
      "born": 916,
      "years": "916—961",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/li-jing.webp",
        "title": "古绘《南唐中主李璟像》",
        "source": "https://commons.wikimedia.org/wiki/File:Li_Jing_of_Southern_Tang.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《摊破浣溪沙·菡萏香销翠叶残》《摊破浣溪沙·手卷真珠上玉钩》",
      "bio": "南唐第二代君主，李煜之父。所作《摊破浣溪沙》凄婉沉郁，王国维赞「众芳芜秽，美人迟暮之感」。",
      "quote": [
        "细雨梦回鸡塞远，小楼吹彻玉笙寒。",
        "《摊破浣溪沙》"
      ],
      "source": {
        "name": "南开大学转载叶嘉莹讲《唐宋词》",
        "href": "https://news.nankai.edu.cn/mtnk/system/2024/07/15/030062598.shtml"
      }
    },
    {
      "name": "韩熙载",
      "dynasty": "南唐",
      "alias": "字叔言，世称韩文靖",
      "born": 902,
      "years": "902—970",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/han-xizai.webp",
        "title": "《唐名臣像·南唐韩熙载》",
        "source": "https://commons.wikimedia.org/wiki/File:%E5%94%90%E5%90%8D%E8%87%A3%E5%83%8F-22-%E5%8D%97%E5%94%90%E9%9F%93%E7%86%99%E8%BC%89.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《感怀诗》《浣溪沙》",
      "bio": "南唐名臣、诗文名家，名画《韩熙载夜宴图》主角。文才风流，善诗文音律，晚年借声色自晦。"
    },
    {
      "name": "花蕊夫人",
      "dynasty": "后蜀",
      "alias": "费氏，后蜀孟昶妃",
      "born": null,
      "years": "约940—约976",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/huarui-furen.webp",
        "title": "清《百美新咏·花蕊夫人》",
        "source": "https://commons.wikimedia.org/wiki/File:Huarui_Furen.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《述国亡诗》《宫词》百首",
      "bio": "五代著名女诗人，工于宫词，笔触细腻明丽。后蜀亡国入宋后所作《述国亡诗》慷慨凛然，传颂千古。",
      "quote": [
        "十四万人齐解甲，更无一个是男儿！",
        "《述国亡诗》"
      ]
    },
    {
      "name": "钱镠",
      "dynasty": "吴越",
      "alias": "字具美，吴越武肃王",
      "born": 852,
      "years": "852—932",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/qian-liu.webp",
        "title": "旧藏《吴越武肃王钱镠像》",
        "source": "https://commons.wikimedia.org/wiki/File:Qian_Liu_(King_Wusu_of_Wuyue).jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《巡衣锦军制还乡歌》、「陌上花开」尺牍",
      "bio": "吴越国创立者，保境安民。写给王妃「陌上花开，可缓缓归矣」九字，衍生苏轼《陌上花》等名作。",
      "quote": [
        "陌上花开，可缓缓归矣。",
        "致吴越王妃书"
      ]
    },
    {
      "name": "韦庄",
      "dynasty": "唐末 · 前蜀",
      "alias": "字端己，花间派名家",
      "born": 836,
      "years": "约836—910",
      "works": "《菩萨蛮·人人尽说江南好》《秦妇吟》《台城》",
      "bio": "唐末前蜀大诗人、词人，与温庭筠并称「温韦」。词风清丽疏朗、直抒情怀，长诗《秦妇吟》名动一时。",
      "quote": [
        "人人尽说江南好，游人只合江南老。",
        "《菩萨蛮·其二》"
      ]
    },
    {
      "name": "欧阳炯",
      "dynasty": "前蜀、后蜀至北宋",
      "alias": "花间词派重要词人",
      "born": 896,
      "years": "896—971",
      "works": "《花间集序》《南乡子·画舸停桡》",
      "bio": "历仕前蜀、后蜀与北宋，为《花间集》作序，其《南乡子》清新明快，富有岭南风物情调。",
      "quote": [
        "二八花钿，胸前如雪脸如莲。",
        "《南乡子》"
      ],
      "source": {
        "name": "《全唐五代词》卷三",
        "href": "https://zh.wikisource.org/zh-hans/%E5%85%A8%E5%94%90%E4%BA%94%E4%BB%A3%E8%A9%9E/%E5%8D%B7%E4%B8%89"
      }
    },
    {
      "name": "罗隐",
      "dynasty": "唐末五代 · 吴越",
      "alias": "字昭谏，号江东生",
      "born": 833,
      "years": "833—909",
      "works": "《自遣》《蜂》《筹笔驿》《雪》",
      "bio": "唐末五代吴越诗人，十举进士不第。诗风犀利讽谕、通俗警拔，《蜂》与《自遣》历代传诵。",
      "quote": [
        "采得百花成蜜后，为谁辛苦为谁甜？",
        "《蜂》"
      ]
    },
    {
      "name": "贯休",
      "dynasty": "唐末 · 前蜀",
      "alias": "俗姓姜，号禅月大师",
      "born": 832,
      "years": "832—912",
      "works": "《献钱尚父》《酷吏词》《禅月集》",
      "bio": "唐末五代著名诗僧、画僧。性情耿介，所作《献钱尚父》一句「一剑霜寒十四州」传为诗坛佳话。",
      "quote": [
        "满堂花醉三千客，一剑霜寒十四州。",
        "《献钱尚父》"
      ]
    },
    {
      "name": "齐己",
      "dynasty": "唐末 · 南平",
      "alias": "俗姓胡，号衡岳沙门",
      "born": 863,
      "years": "约863—937",
      "works": "《早梅》《白莲集》",
      "bio": "五代诗僧，存诗八百余首。因《早梅》「前村深雪里，昨夜一枝开」得郑谷改字，留下「一字师」典故。",
      "quote": [
        "前村深雪里，昨夜一枝开。",
        "《早梅》"
      ]
    }
  ],
  "songyuan": [
    {
      "name": "辛弃疾",
      "dynasty": "南宋",
      "alias": "字幼安，号稼轩，词中之龙",
      "born": 1140,
      "years": "1140—1207",
      "works": "《破阵子·为陈同甫赋壮词以寄之》《永遇乐·京口北固亭怀古》《青玉案·元夕》",
      "bio": "南宋豪放词巅峰，与苏轼并称「苏辛」。早年率义军归宋，词作兼有金戈铁马的壮怀与田园细景的婉转。",
      "quote": [
        "众里寻他千百度。蓦然回首，那人却在，灯火阑珊处。",
        "《青玉案·元夕》"
      ],
      "source": {
        "name": "《破阵子》原词及题录",
        "href": "https://m.12371.gov.cn/content/2021-08/06/content_399973.html"
      }
    },
    {
      "name": "陆游",
      "dynasty": "南宋",
      "alias": "字务观，号放翁",
      "born": 1125,
      "years": "1125—1210",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/lu-you.jpg",
        "title": "顾沅辑《古圣贤像传略》陆游绘像",
        "source": "https://commons.wikimedia.org/wiki/File:%E9%99%B8%E6%B8%B8.jpg",
        "width": 2073,
        "height": 3145,
        "crop": {
          "width": "150%",
          "height": "auto",
          "left": "-26%",
          "top": "-83%"
        }
      },
      "works": "《示儿》《游山西村》《书愤》《钗头凤》",
      "bio": "南宋爱国大诗人，存诗九千三百余首。一生心系收复中原，诗风慷慨沉郁，乡居小诗亦清新可喜。",
      "quote": [
        "山重水复疑无路，柳暗花明又一村。",
        "《游山西村》"
      ],
      "source": {
        "name": "山东教育出版社《示儿》选篇",
        "href": "https://www.sjs.com.cn/Images/attached/file/20140603/20140603151242_2776.pdf#page=23"
      }
    },
    {
      "name": "范仲淹",
      "dynasty": "北宋",
      "alias": "字希文，谥文正",
      "born": 989,
      "years": "989—1052",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/fan-zhongyan.webp",
        "title": "古绘《范仲淹像》",
        "source": "https://commons.wikimedia.org/wiki/File:Fan_Zhongyan.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《渔家傲·秋思》《苏幕遮·怀旧》《岳阳楼记》",
      "bio": "北宋政治家、文学家。《渔家傲·秋思》以边塞苍凉入词，开宋代豪放词之先声。",
      "quote": [
        "先天下之忧而忧，后天下之乐而乐。",
        "《岳阳楼记》"
      ]
    },
    {
      "name": "晏殊",
      "dynasty": "北宋",
      "alias": "字同叔，世称晏元献",
      "born": 991,
      "years": "991—1055",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/yan-shu.webp",
        "title": "明绘《晏殊像》",
        "source": "https://commons.wikimedia.org/wiki/File:Yan_Shu_portrait_with_inscription_(Ming_dynasty)(cropped).png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《浣溪沙·一曲新词酒一杯》《蝶恋花·槛菊愁烟兰泣露》",
      "bio": "北宋婉约词宗师，人称「太平宰相」。词风闲雅温润，在繁华宴乐中透出淡淡的流年哲思。",
      "quote": [
        "无可奈何花落去，似曾相识燕归来。",
        "《浣溪沙》"
      ]
    },
    {
      "name": "林逋",
      "dynasty": "北宋",
      "alias": "字君复，谥和靖先生",
      "born": 967,
      "years": "967—1028",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/lin-bu-front.webp",
        "title": "狩野常信《三十六诗仙图·林逋》",
        "source": "https://commons.wikimedia.org/wiki/File:Song_dynasty_poet_Lin_Bu.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《山园小梅》《长相思·吴山青》",
      "bio": "隐居杭州西湖孤山二十年，梅妻鹤子。《山园小梅》咏梅绝唱，被誉为千古咏梅第一诗。",
      "quote": [
        "疏影横斜水清浅，暗香浮动月黄昏。",
        "《山园小梅》"
      ]
    },
    {
      "name": "欧阳修",
      "dynasty": "北宋",
      "alias": "字永叔，号醉翁、六一居士",
      "born": 1007,
      "years": "1007—1072",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/ouyang-xiu.webp",
        "title": "古绘《欧阳修像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E5%AE%8B%E5%8F%82%E6%94%BF%E6%AC%A7%E9%98%B3%E6%96%87%E5%BF%A0%E5%85%AC%E4%BF%AE.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《醉翁亭记》《生查子·元夕》《蝶恋花·庭院深深深几许》《采桑子》",
      "bio": "北宋文坛领袖，唐宋八大家之一。诗文词皆臻化境，词风深婉流丽，提携苏轼、王安石等后进。",
      "quote": [
        "月上柳梢头，人约黄昏后。",
        "《生查子·元夕》（旧题）"
      ]
    },
    {
      "name": "周敦颐",
      "dynasty": "北宋",
      "alias": "字茂叔，号濂溪先生",
      "born": 1017,
      "years": "1017—1073",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zhou-dunyi.webp",
        "title": "元代《至圣先贤半身像·周敦颐》",
        "source": "https://commons.wikimedia.org/wiki/File:%E8%87%B3%E8%81%96%E5%85%88%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A-111-%E5%91%A8%E6%95%A6%E9%A0%A4.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《爱莲说》《宿山房》",
      "bio": "宋代理学开山祖师。《爱莲说》百余字清雅隽永，以莲寄托君子高洁风范，传诵不绝。",
      "quote": [
        "出淤泥而不染，濯清涟而不妖。",
        "《爱莲说》"
      ]
    },
    {
      "name": "司马光",
      "dynasty": "北宋",
      "alias": "字君实，世称涑水先生",
      "born": 1019,
      "years": "1019—1086",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/sima-guang.webp",
        "title": "元代《至圣先贤半身像·司马光》",
        "source": "https://commons.wikimedia.org/wiki/File:%E8%87%B3%E8%81%96%E5%85%88%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A-116-%E5%8F%B8%E9%A6%AC%E5%85%89.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《客中初夏》《西江月·宝髻松松挽就》《资治通鉴》",
      "bio": "北宋史学巨匠，编纂《资治通鉴》。诗作质朴平淡，居洛阳独乐园时颇多清雅写景小诗。",
      "quote": [
        "更无柳絮因风起，惟有葵花向日倾。",
        "《客中初夏》"
      ]
    },
    {
      "name": "王安石",
      "dynasty": "北宋",
      "alias": "字介甫，号半山",
      "born": 1021,
      "years": "1021—1086",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wang-anshi.webp",
        "title": "《历代圣贤名人像·王安石》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%90%8D%E4%BA%BA%E5%83%8F-29-%E5%AE%8B%E4%B8%9E%E7%9B%B8%E7%8E%8B%E8%8D%86%E5%85%AC%E5%AE%89%E7%9F%B3.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《泊船瓜洲》《元日》《梅花》《桂枝香·金陵怀古》",
      "bio": "北宋改革家、唐宋八大家之一。晚年退居金陵，绝句锤炼精工、清雅含蓄，世称「王荆公体」。",
      "quote": [
        "春风又绿江南岸，明月何时照我还。",
        "《泊船瓜洲》"
      ]
    },
    {
      "name": "苏辙",
      "dynasty": "北宋",
      "alias": "字子由，号颍滨遗老",
      "born": 1039,
      "years": "1039—1112",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/su-zhe.webp",
        "title": "古绘《苏辙像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E5%AE%8B%E9%97%A8%E4%B8%8B%E4%BE%8D%E9%83%8E%E8%8B%8F%E6%96%87%E5%AE%9A%E5%85%AC%E8%BE%99.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《怀渑池寄子瞻兄》《水调歌头·徐州中秋》",
      "bio": "苏轼之弟，唐宋八大家之一。诗文汪洋澹泊，与兄苏轼一生书信诗词唱和，情谊感人至深。"
    },
    {
      "name": "黄庭坚",
      "dynasty": "北宋",
      "alias": "字鲁直，号山谷道人",
      "born": 1045,
      "years": "1045—1105",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/huang-tingjian-color.webp",
        "title": "清绘《黄庭坚像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E9%BB%84%E5%BA%AD%E5%9D%9A.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《寄黄几复》《登快阁》《清平乐·春归何处》",
      "bio": "苏门四学士之首，江西诗派开山祖师，与苏轼并称「苏黄」。诗风生新瘦硬，兼具书画奇才。",
      "quote": [
        "桃李春风一杯酒，江湖夜雨十年灯。",
        "《寄黄几复》"
      ]
    },
    {
      "name": "秦观",
      "dynasty": "北宋",
      "alias": "字少游，号淮海居士",
      "born": 1049,
      "years": "1049—1100",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/qin-guan.webp",
        "title": "古绘《秦观像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E5%AE%8B%E5%A4%AA%E5%8F%B2%E7%A7%A6%E8%A7%82.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《鹊桥仙·纤云弄巧》《踏莎行·郴州旅舍》《满庭芳》",
      "bio": "苏门四学士之一，北宋婉约词代表。词风情韵兼胜、清丽哀婉，被赞「将身世之感打并入艳情」。",
      "quote": [
        "两情若是久长时，又岂在朝朝暮暮。",
        "《鹊桥仙》"
      ]
    },
    {
      "name": "岳飞",
      "dynasty": "南宋",
      "alias": "字鹏举，谥武穆",
      "born": 1103,
      "years": "1103—1142",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/yue-fei.webp",
        "title": "南宋旧传《岳飞像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E5%B2%B3%E9%A3%9B.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《满江红·写怀》《小重山·昨夜寒蛩不住鸣》",
      "bio": "南宋抗金名将。其词作气壮山河、忠愤填膺，《满江红》激越铿锵，《小重山》沉郁苍凉。",
      "quote": [
        "莫等闲、白了少年头，空悲切。",
        "《满江红·写怀》"
      ]
    },
    {
      "name": "朱熹",
      "dynasty": "南宋",
      "alias": "字元晦，号晦庵",
      "born": 1130,
      "years": "1130—1200",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zhu-xi.webp",
        "title": "元代《至圣先贤半身像·朱熹》",
        "source": "https://commons.wikimedia.org/wiki/File:%E8%87%B3%E8%81%96%E5%85%88%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A-117-%E6%9C%B1%E7%86%B9.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《观书有感》《春日》《泛舟》",
      "bio": "南宋理学集大成者，亦擅哲理小诗。善以清浅活水、东风春光寓读书悟道之理，晓畅明净。",
      "quote": [
        "问渠那得清如许？为有源头活水来。",
        "《观书有感·其一》"
      ]
    },
    {
      "name": "文天祥",
      "dynasty": "南宋",
      "alias": "字宋瑞，号文山",
      "born": 1236,
      "years": "1236—1283",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wen-tianxiang.webp",
        "title": "明清旧藏《文天祥像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%96%87%E5%A4%A9%E7%A5%A5%E8%82%96%E5%83%8F.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《过零丁洋》《正气歌》《扬子江》",
      "bio": "南宋状元、民族英雄。国破抗元被俘，狱中所作诗篇浩气凛然，丹心照耀青史。",
      "quote": [
        "人生自古谁无死？留取丹心照汗青。",
        "《过零丁洋》"
      ]
    },
    {
      "name": "赵孟頫",
      "dynasty": "元",
      "alias": "字子昂，号松雪道人",
      "born": 1254,
      "years": "1254—1322",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zhao-mengfu.webp",
        "title": "旧藏《赵孟頫小像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E8%B6%99%E9%AD%8F%E5%85%AC%E5%B0%8F%E5%83%8F.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《岳鄂王墓》《罪出》《赠放烟火者》",
      "bio": "宋末元初诗书画全才。诗风清丽雅正，怀古与题画诗尤见精微，引领元代文人诗画风气。",
      "quote": [
        "南渡君臣轻社稷，中原父老望旌旗。",
        "《岳鄂王墓》"
      ]
    },
    {
      "name": "马致远",
      "dynasty": "元",
      "alias": "号东篱，元曲四大家之一",
      "born": 1250,
      "years": "约1250—约1321",
      "works": "《汉宫秋》《天净沙·秋思》（通行署名）",
      "bio": "元代杂剧与散曲巨匠，人称「曲状元」。《汉宫秋》写昭君出塞，《天净沙·秋思》被誉为「秋思之祖」。",
      "quote": [
        "枯藤老树昏鸦，小桥流水人家，古道西风瘦马。",
        "《天净沙·秋思》"
      ],
      "source": {
        "name": "云南师范大学文学院《秋思之祖的作者之谜与意蕴之美》",
        "href": "https://wxy.ynnu.edu.cn/info/1029/2674.htm"
      }
    }
  ],
  "mingqing": [
    {
      "name": "刘基",
      "dynasty": "明",
      "alias": "字伯温，封诚意伯",
      "born": 1311,
      "years": "1311—1375",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/liu-ji.webp",
        "title": "古绘《诚意伯刘基像》",
        "source": "https://commons.wikimedia.org/wiki/File:Liu_Bowen.png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《郁离子》《题太公钓渭图》《二鬼》",
      "bio": "明初开国功臣与诗文大家，与宋濂、高启并称「明初诗文三大家」。乐府古诗苍劲雄深，寓世情讽谕。"
    },
    {
      "name": "高启",
      "dynasty": "明",
      "alias": "字季迪，号青丘子",
      "born": 1336,
      "years": "1336—1374",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/gao-qi.webp",
        "title": "《吴郡名贤图传赞·高启》",
        "source": "https://commons.wikimedia.org/wiki/File:%E9%AB%98%E5%95%93_%E5%91%89%E9%83%A1%E5%90%8D%E8%B3%A2%E5%9B%B3%E8%B3%9B.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《寻胡隐君》《梅花九首》《登金陵雨花台望大江》",
      "bio": "明初诗坛翘楚，吴中四杰之首。才情清俊，兼擅诸体，咏梅诗与吴中风景绝句尤为清逸。",
      "quote": [
        "雪满山中高士卧，月明林下美人来。",
        "《梅花九首·其一》"
      ]
    },
    {
      "name": "于谦",
      "dynasty": "明",
      "alias": "字廷益，号节庵",
      "born": 1398,
      "years": "1398—1457",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/yu-qian.webp",
        "title": "清顾见龙绘《于谦像》",
        "source": "https://commons.wikimedia.org/wiki/File:Yu_Qian_by_Gu_Jianlong.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《石灰吟》《咏煤炭》《观书》",
      "bio": "明代名臣，北京保卫战中力挽狂澜。诗风质直刚正，《石灰吟》以物喻志，凛然清白。",
      "quote": [
        "粉骨碎身浑不怕，要留清白在人间。",
        "《石灰吟》"
      ]
    },
    {
      "name": "唐寅",
      "dynasty": "明",
      "alias": "字伯虎，号六如居士",
      "born": 1470,
      "years": "1470—1523",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/tang-yin.webp",
        "title": "《吴郡名贤图传赞·唐寅》",
        "source": "https://commons.wikimedia.org/wiki/File:%E5%94%90%E5%AF%85.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《桃花庵歌》《言志》《题画菊》",
      "bio": "明四家与吴中四才子之一，诗书画皆绝。诗风洒脱不羁，于旷达狂放之中藏世态苍凉。",
      "quote": [
        "别人笑我太疯癫，我笑他人看不穿。",
        "《桃花庵歌》"
      ],
      "source": {
        "name": "故宫博物院《唐寅》",
        "href": "https://www.dpm.org.cn/lemmas/242652.html"
      }
    },
    {
      "name": "文徵明",
      "dynasty": "明",
      "alias": "初名壁，字徵明，号衡山居士",
      "born": 1470,
      "years": "1470—1559",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wen-zhengming.webp",
        "title": "明绘《文徵明像》",
        "source": "https://commons.wikimedia.org/wiki/File:Portrait_of_Wen_Zhengming.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《满江红·拂拭残碑》《咏竹》《甫田集》",
      "bio": "吴门画派与吴中诗坛领袖，诗文书画四绝。《满江红》凭吊岳飞，一洗纤弱，苍劲悲壮。",
      "quote": [
        "岂不念，中原蹙？岂不惜，徽钦辱？",
        "《满江红·拂拭残碑》"
      ]
    },
    {
      "name": "王守仁",
      "dynasty": "明",
      "alias": "字伯安，号阳明，世称王阳明",
      "born": 1472,
      "years": "1472—1529",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wang-shouren.webp",
        "title": "古绘《王阳明像》",
        "source": "https://commons.wikimedia.org/wiki/File:Great_philosopher_Wang_Shouren.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《蔽月山房》《泛海》《咏良知四首示诸生》",
      "bio": "明代心学集大成者，兼擅诗文军功。诗风清逸超脱，常借山水明月映照「致良知」心境。",
      "quote": [
        "险夷原不滞胸中，何异浮云过太空。",
        "《泛海》"
      ]
    },
    {
      "name": "戚继光",
      "dynasty": "明",
      "alias": "字元敬，号南塘",
      "born": 1528,
      "years": "1528—1588",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/qi-jiguang.webp",
        "title": "旧藏《戚继光像》",
        "source": "https://commons.wikimedia.org/wiki/File:Qi_Jiguang_Portrait.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《马上作》《过文登营》《凯歌》",
      "bio": "明代抗倭名将与边塞诗人，著《止止堂集》。行军间隙赋诗明志，笔力雄健，忠勇动人。",
      "quote": [
        "封侯非我意，但愿海波平。",
        "《韬钤深处》"
      ]
    },
    {
      "name": "徐渭",
      "dynasty": "明",
      "alias": "字文长，号青藤道士",
      "born": 1521,
      "years": "1521—1593",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/xu-wei.webp",
        "title": "明清旧藏《徐渭像》",
        "source": "https://commons.wikimedia.org/wiki/File:Xu_Wei_portrait.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《题葡萄图》《题墨葡萄诗》《四声猿》",
      "bio": "明代大写意画派鼻祖、奇才诗人兼戏曲家。诗画皆纵横恣肆，落拓不羁中见孤傲真情。",
      "quote": [
        "半生落魄已成翁，独立书斋啸晚风。笔底明珠无处卖，闲抛闲掷野藤中。",
        "《题葡萄图》"
      ]
    },
    {
      "name": "汤显祖",
      "dynasty": "明",
      "alias": "字义仍，号若士、海若",
      "born": 1550,
      "years": "1550—1616",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/tang-xianzu.webp",
        "title": "明清旧藏《汤显祖像》",
        "source": "https://commons.wikimedia.org/wiki/File:%E6%B9%AF%E9%A1%AF%E7%A5%96.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《牡丹亭》《紫钗记》《玉茗堂集》",
      "bio": "明代戏曲巅峰「临川四梦」作者，亦工诗文。以「至情」立意，曲词华美深情，影响后世数百年。",
      "quote": [
        "良辰美景奈何天，赏心乐事谁家院。",
        "《牡丹亭·惊梦》"
      ]
    },
    {
      "name": "顾炎武",
      "dynasty": "清初",
      "alias": "原名绛，字宁人，世称亭林先生",
      "born": 1613,
      "years": "1613—1682",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/gu-yanwu.webp",
        "title": "《清代学者象传·顾炎武》",
        "source": "https://commons.wikimedia.org/wiki/File:Gu_yanwu.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《精卫》《酬王处士九日见怀》《海上》",
      "bio": "明末清初思想家、经学家与诗人。遍游北方山川，诗风苍凉雄浑，寄寓家国兴亡之痛。",
      "quote": [
        "保天下者，匹夫之贱与有责焉耳矣。",
        "《日知录》"
      ]
    },
    {
      "name": "吴伟业",
      "dynasty": "清初",
      "alias": "字骏公，号梅村",
      "born": 1609,
      "years": "1609—1672",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/wu-weiye.webp",
        "title": "《清代学者象传·吴伟业》",
        "source": "https://commons.wikimedia.org/wiki/File:Wu_Weiye.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《圆圆曲》《永和宫词》《过淮阴有感》",
      "bio": "明末清初「江左三大家」之首，创「梅村体」七言歌行。以史笔写兴亡离合，凄艳动人。",
      "quote": [
        "恸哭六军俱缟素，冲冠一怒为红颜。",
        "《圆圆曲》"
      ]
    },
    {
      "name": "郑燮",
      "dynasty": "清",
      "alias": "字克柔，号板桥，扬州八怪之一",
      "born": 1693,
      "years": "1693—1766",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/zheng-xie.webp",
        "title": "《清代学者象传·郑燮》",
        "source": "https://commons.wikimedia.org/wiki/File:Zheng_Xie.png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《竹石》《潍县署中画竹呈年伯包大中丞括》《渔家》",
      "bio": "清代「诗书画三绝」大家，官至潍县知县。题画竹诗劲健爽朗，念兹在兹皆为民间疾苦。",
      "quote": [
        "千磨万击还坚劲，任尔东西南北风。",
        "《竹石》"
      ]
    },
    {
      "name": "袁枚",
      "dynasty": "清",
      "alias": "字子才，号简斋，世称随园先生",
      "born": 1716,
      "years": "1716—1797",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/yuan-mei.webp",
        "title": "《清代学者象传·袁枚》",
        "source": "https://commons.wikimedia.org/wiki/File:Yuan_Mei.png",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《苔》《所见》《小仓山房诗集》《随园诗话》",
      "bio": "清代「性灵派」盟主，辞官筑随园。主张写诗直抒真性情，小诗《苔》《所见》灵动传神。",
      "quote": [
        "苔花如米小，也学牡丹开。",
        "《苔》"
      ],
      "source": {
        "name": "吉林大学文学院推荐书目《袁枚》",
        "href": "https://news.jlu.edu.cn/info/1021/50272.htm"
      }
    },
    {
      "name": "秋瑾",
      "dynasty": "清末",
      "alias": "字璿卿，号竞雄，别署鉴湖女侠",
      "born": 1875,
      "years": "1875—1907",
      "portrait": {
        "src": "/poetry/poet-gallery/portraits/qiu-jin.webp",
        "title": "历史留影《秋瑾像》",
        "source": "https://commons.wikimedia.org/wiki/File:Qiu_Jin2.jpg",
        "width": 600,
        "height": 600,
        "crop": {
          "inset": 0,
          "width": "100%",
          "height": "100%",
          "objectFit": "cover"
        }
      },
      "works": "《满江红·小住京华》《对酒》《黄海舟中日人索句并见日俄战争地图》",
      "bio": "清末民主革命家、女诗人。诗词豪放悲壮、气贯长虹，突破传统闺阁束缚，抒写救国壮志。",
      "quote": [
        "身不得，男儿列，心却比，男儿烈！",
        "《满江红·小住京华》"
      ]
    }
  ]
};
