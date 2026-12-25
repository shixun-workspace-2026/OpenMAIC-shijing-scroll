import type { CSSProperties } from 'react';
import { additions } from './gallery-supplement';

export type GalleryPoet = {
  name: string;
  dynasty: string;
  alias: string;
  years: string;
  born: number | null;
  works: string;
  bio: string;
  quote?: [string, string];
  source?: { name: string; href: string };
  portrait?: {
    src: string;
    title: string;
    source: string;
    width: number;
    height: number;
    crop: CSSProperties;
  };
};

type Chapter = {
  id: string;
  name: string;
  intro: string;
  desktop: [number, number];
  phone: [number, number];
  poets: GalleryPoet[];
};

export const galleryPath = '/poets/gallery';

const originalChapters: Chapter[] = [
  {
    "id": "xianqin",
    "name": "先秦",
    "intro": "从屈原到宋玉，读楚辞里的江水、香草与秋声。",
    "desktop": [
      7,
      18.4
    ],
    "phone": [
      13.5,
      16.5
    ],
    "poets": [
      {
        "name": "屈原",
        "dynasty": "战国 · 楚",
        "alias": "名平，字原",
        "years": "约前340—约前278",
        "born": -340,
        "works": "《离骚》《天问》",
        "bio": "楚辞代表作家。作品常以香草、美人寄托志意。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E5%B1%88%E5%8E%9F.webp",
          "title": "《历代圣贤半身像·屈原》",
          "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E5%B1%88%E5%8E%9F_(Qu_Yuan).png",
          "width": 1750,
          "height": 2000,
          "crop": {
            "width": "151.52%",
            "height": "173.16%",
            "left": "-3.03%",
            "top": "-66.02%"
          }
        }
      },
      {
        "name": "宋玉",
        "dynasty": "战国 · 楚",
        "alias": "",
        "years": "生卒不详",
        "born": null,
        "works": "《九辩》（传）",
        "bio": "楚国辞赋作家。传世作品的归属有异说。"
      }
    ]
  },
  {
    "id": "qinhan",
    "name": "秦汉",
    "intro": "从司马相如的苑囿到张衡的田园，读汉赋的铺陈与收束。",
    "desktop": [
      21.6,
      20.8
    ],
    "phone": [
      32,
      34
    ],
    "poets": [
      {
        "name": "司马相如",
        "dynasty": "西汉",
        "alias": "字长卿",
        "years": "约前179—约前118",
        "born": -179,
        "works": "《子虚赋》《上林赋》",
        "bio": "汉赋代表作家，长于铺陈苑囿、山川和田猎场面。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E5%8F%B8%E9%A9%AC%E7%9B%B8%E5%A6%82.webp",
          "title": "罗哲《圣哲画像记·司马长卿像》局部",
          "source": "https://commons.wikimedia.org/wiki/File:NLC511-027032013013335-17800_%E8%81%96%E5%93%B2%E7%95%AB%E5%83%8F%E8%A8%98.pdf",
          "width": 960,
          "height": 1372,
          "crop": {
            "width": "232.56%",
            "height": "332.36%",
            "left": "-84.88%",
            "top": "-91.25%"
          }
        }
      },
      {
        "name": "张衡",
        "dynasty": "东汉",
        "alias": "字平子",
        "years": "78—139",
        "born": 78,
        "works": "《二京赋》《归田赋》",
        "bio": "辞赋家。《归田赋》写归隐生活与自然景物。"
      }
    ]
  },
  {
    "id": "weijin",
    "name": "三国两晋南北朝",
    "intro": "从曹植的建安诗歌，到陶渊明的田园与谢灵运的山水。",
    "desktop": [
      10,
      76.4
    ],
    "phone": [
      25,
      79
    ],
    "poets": [
      {
        "name": "曹植",
        "dynasty": "三国 · 魏",
        "alias": "字子建",
        "years": "192—232",
        "born": 192,
        "works": "《白马篇》《洛神赋》",
        "bio": "建安文学作家，诗赋兼擅。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E6%9B%B9%E6%A4%8D.webp",
          "title": "传顾恺之《洛神赋图》曹植局部",
          "source": "https://commons.wikimedia.org/wiki/File:Portrait_Cao_Zhi.jpg",
          "width": 250,
          "height": 418,
          "crop": {
            "width": "103.09%",
            "height": "172.37%",
            "left": "-3.09%",
            "top": "-25.84%"
          }
        }
      },
      {
        "name": "陶渊明",
        "dynasty": "东晋",
        "alias": "字元亮",
        "years": "约365—427",
        "born": 365,
        "works": "《归园田居》《饮酒》",
        "bio": "以田园诗著称，常从日常生活中写出归隐自得之意。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E9%99%B6%E6%B8%8A%E6%98%8E.webp",
          "title": "《历代圣贤半身像·陶渊明》",
          "source": "https://commons.wikimedia.org/wiki/File:Portraits_of_Famous_Men_-_Tao_Yuanming.jpg",
          "width": 2616,
          "height": 3816,
          "crop": {
            "width": "129.87%",
            "height": "189.44%",
            "left": "-13.64%",
            "top": "-73.14%"
          }
        }
      },
      {
        "name": "谢灵运",
        "dynasty": "南朝 · 宋",
        "alias": "世称谢康乐",
        "years": "385—433",
        "born": 385,
        "works": "《登池上楼》《石壁精舍还湖中作》",
        "bio": "早期山水诗的重要作家。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/xie-lingyun-hq.webp",
          "title": "《历代圣贤半身像·谢灵运》",
          "source": "https://commons.wikimedia.org/wiki/File:%E6%AD%B7%E4%BB%A3%E8%81%96%E8%B3%A2%E5%8D%8A%E8%BA%AB%E5%83%8F_%E5%86%8A_%E8%AC%9D%E9%9D%88%E9%81%8B_(Xie_Lingyun).png",
          "width": 600,
          "height": 600,
          "crop": {
            "inset": 0,
            "width": "100%",
            "height": "100%",
            "objectFit": "cover"
          }
        }
      }
    ]
  },
  {
    "id": "suitang",
    "name": "隋唐",
    "intro": "从李白的远游，到杜甫笔下的世事，再到白居易的长篇叙事。",
    "desktop": [
      94.5,
      30
    ],
    "phone": [
      83,
      25
    ],
    "poets": [
      {
        "name": "李白",
        "dynasty": "唐 · 盛唐",
        "alias": "字太白，号青莲居士",
        "years": "701—762",
        "born": 701,
        "works": "《将进酒》《蜀道难》《静夜思》",
        "bio": "诗歌想象开阔，常用山水、明月与行旅写胸中意气。",
        "quote": [
          "长风破浪会有时，直挂云帆济沧海。",
          "《行路难·其一》"
        ],
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E6%9D%8E%E7%99%BD.webp",
          "title": "清宫殿藏本《唐名臣像·唐翰林供奉李白》",
          "source": "https://commons.wikimedia.org/wiki/File:Libai_touxiang.jpg",
          "width": 480,
          "height": 698,
          "crop": {
            "width": "100.00%",
            "height": "145.42%",
            "left": "0.00%",
            "top": "-7.88%"
          }
        }
      },
      {
        "name": "杜甫",
        "dynasty": "唐 · 盛唐",
        "alias": "字子美，自号少陵野老",
        "years": "712—770",
        "born": 712,
        "works": "《春望》《登高》《茅屋为秋风所破歌》",
        "bio": "常从个人经历写到时代变动。律诗尤见章法与声律。",
        "quote": [
          "无边落木萧萧下，不尽长江滚滚来。",
          "《登高》"
        ],
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E6%9D%9C%E7%94%AB.webp",
          "title": "清宫殿藏本《唐名臣像·杜甫》",
          "source": "https://commons.wikimedia.org/wiki/File:Dufu.jpg",
          "width": 1480,
          "height": 2048,
          "crop": {
            "width": "108.70%",
            "height": "150.41%",
            "left": "-4.35%",
            "top": "-26.71%"
          }
        }
      },
      {
        "name": "白居易",
        "dynasty": "唐 · 中唐",
        "alias": "字乐天，号香山居士",
        "years": "772—846",
        "born": 772,
        "works": "《长恨歌》《琵琶行》《钱塘湖春行》",
        "bio": "与元稹同倡新乐府。长篇叙事诗以明白流畅见长。",
        "quote": [
          "野火烧不尽，春风吹又生。",
          "《赋得古原草送别》"
        ],
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E7%99%BD%E5%B1%85%E6%98%93.webp",
          "title": "《晚笑堂画传·白居易》",
          "source": "https://commons.wikimedia.org/wiki/File:Bai_Juyi.jpg",
          "width": 837,
          "height": 1564,
          "crop": {
            "width": "181.82%",
            "height": "339.74%",
            "left": "-81.82%",
            "top": "-2.32%"
          }
        }
      }
    ]
  },
  {
    "id": "wudai",
    "name": "五代十国",
    "intro": "从冯延巳到李煜，读南唐词里的春愁与故国。",
    "desktop": [
      22.7,
      42.4
    ],
    "phone": [
      28,
      52
    ],
    "poets": [
      {
        "name": "冯延巳",
        "dynasty": "南唐",
        "alias": "又作冯延己",
        "years": "903—960",
        "born": 903,
        "works": "《鹊踏枝·谁道闲情抛掷久》",
        "bio": "南唐词人，词多写细微的离愁与闲情。"
      },
      {
        "name": "李煜",
        "dynasty": "南唐",
        "alias": "字重光，世称李后主",
        "years": "937—978",
        "born": 937,
        "works": "《虞美人·春花秋月何时了》《相见欢·无言独上西楼》",
        "bio": "前后期词风有别，后期作品多追怀故国。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E6%9D%8E%E7%85%9C.webp",
          "title": "《三才图会·李后主》",
          "source": "https://commons.wikimedia.org/wiki/File:Li_Yu_scth.jpg",
          "width": 500,
          "height": 745,
          "crop": {
            "width": "133.33%",
            "height": "198.67%",
            "left": "-27.33%",
            "top": "-55.29%"
          }
        }
      }
    ]
  },
  {
    "id": "songyuan",
    "name": "宋元",
    "intro": "从东坡词、易安词，到关汉卿笔下的元杂剧。",
    "desktop": [
      91,
      55
    ],
    "phone": [
      87,
      53
    ],
    "poets": [
      {
        "name": "苏轼",
        "dynasty": "北宋",
        "alias": "字子瞻，号东坡居士",
        "years": "1037—1101",
        "born": 1037,
        "works": "《念奴娇·赤壁怀古》《水调歌头·明月几时有》",
        "bio": "诗、词、文与书画兼擅，常将个人经历写入山水与日常。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E8%8B%8F%E8%BD%BC.webp",
          "title": "《晚笑堂画传·苏轼》",
          "source": "https://commons.wikimedia.org/wiki/File:Su_Shi.jpg",
          "width": 1131,
          "height": 1454,
          "crop": {
            "width": "204.08%",
            "height": "262.36%",
            "left": "-33.67%",
            "top": "-10.34%"
          }
        }
      },
      {
        "name": "李清照",
        "dynasty": "两宋之际",
        "alias": "号易安居士",
        "years": "1084—约1155",
        "born": 1084,
        "works": "《声声慢·寻寻觅觅》《如梦令·常记溪亭日暮》",
        "bio": "以词著称，作品善于用细节和声律写心境。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E6%9D%8E%E6%B8%85%E7%85%A7.webp",
          "title": "清姜壎《李清照小像》局部",
          "source": "https://commons.wikimedia.org/wiki/File:Song_dynasty_poet_Li_Qingzhao.jpg",
          "width": 171,
          "height": 700,
          "crop": {
            "width": "101.01%",
            "height": "413.49%",
            "left": "-1.01%",
            "top": "-281.21%"
          }
        }
      },
      {
        "name": "关汉卿",
        "dynasty": "元",
        "alias": "号已斋叟",
        "years": "生卒年有异说",
        "born": null,
        "works": "《窦娥冤》《四块玉·闲适》",
        "bio": "元代杂剧作家，也写散曲。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E5%85%B3%E6%B1%89%E5%8D%BF.webp",
          "title": "1958年纪念邮票《关汉卿像》绘像局部",
          "source": "https://commons.wikimedia.org/wiki/File:Ji50%2C_3-2%2C_Portrait_of_Guan_Hanqing%2C_1958.jpg",
          "width": 2880,
          "height": 3706,
          "crop": {
            "width": "175.44%",
            "height": "225.76%",
            "left": "-23.68%",
            "top": "-24.50%"
          }
        }
      }
    ]
  },
  {
    "id": "mingqing",
    "name": "明清",
    "intro": "从杨慎笔下的江山，到纳兰性德的悼亡词与龚自珍的己亥诗。",
    "desktop": [
      85.6,
      82
    ],
    "phone": [
      84,
      79
    ],
    "poets": [
      {
        "name": "杨慎",
        "dynasty": "明",
        "alias": "字用修，号升庵",
        "years": "1488—1559",
        "born": 1488,
        "works": "《临江仙·滚滚长江东逝水》",
        "bio": "诗、词与著述均有传世作品。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E6%9D%A8%E6%85%8E.webp",
          "title": "清钱杜《杨升庵小像》",
          "source": "https://commons.wikimedia.org/wiki/File:%E6%A5%8A%E6%85%8E.jpg",
          "width": 436,
          "height": 596,
          "crop": {
            "width": "185.19%",
            "height": "253.14%",
            "left": "-38.89%",
            "top": "-42.40%"
          }
        }
      },
      {
        "name": "纳兰性德",
        "dynasty": "清",
        "alias": "字容若，号楞伽山人",
        "years": "1655—1685",
        "born": 1655,
        "works": "《长相思·山一程》《木兰花·拟古决绝词柬友》",
        "bio": "以词著称，作品常从行旅、怀旧与离别写起。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E7%BA%B3%E5%85%B0%E6%80%A7%E5%BE%B7.webp",
          "title": "清禹之鼎《纳兰容若像》局部",
          "source": "https://commons.wikimedia.org/wiki/File:Yu_Zhiding's_portrait_of_Nalan_Xingde_cropped.jpg",
          "width": 250,
          "height": 400,
          "crop": {
            "width": "142.86%",
            "height": "228.57%",
            "left": "-5.71%",
            "top": "-6.69%"
          }
        }
      },
      {
        "name": "龚自珍",
        "dynasty": "清",
        "alias": "字璱人，号定庵",
        "years": "1792—1841",
        "born": 1792,
        "works": "《己亥杂诗》",
        "bio": "诗文常寄托对时事的观察与思考。",
        "portrait": {
          "src": "/poetry/poet-gallery/portraits/%E9%BE%9A%E8%87%AA%E7%8F%8D.webp",
          "title": "清人绘《龚自珍像》局部",
          "source": "https://commons.wikimedia.org/wiki/File:Gong_Zizhen.jpg",
          "width": 433,
          "height": 574,
          "crop": {
            "width": "100.00%",
            "height": "132.56%",
            "left": "0.00%",
            "top": "-8.99%"
          }
        }
      }
    ]
  }
];

export const chapters = originalChapters.map((chapter) => ({
  ...chapter,
  poets: [...chapter.poets, ...(additions[chapter.id] ?? [])],
}));
