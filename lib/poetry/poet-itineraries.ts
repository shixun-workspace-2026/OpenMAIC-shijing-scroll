/**
 * Curated Classical Poet Life Itineraries for 诗境舆图「诗人行迹」模式.
 *
 * Every stop binds to an authoritative landmark in `POETRY_GEO_LANDMARKS`
 * (guaranteed accurate WGS84 coordinates + bundled real-world scenic photos),
 * and maps cleanly into `PoetryGeographyAnalysis` so `ChinaScrollMap` renders
 * numbered stops and directed migration routes with zero duplication.
 */

import {
  CHINA_ADMIN_COORDS,
  POETRY_GEO_LANDMARKS,
  resolveGeoAnchor,
  cityGeoAnchor,
  HISTORICAL_CITY_NAMES,
  type GeoCategory,
  type GeoPlaceResult,
  type GeoRouteSegment,
  type PoetryGeographyAnalysis,
  type SceneryTheme,
} from './geo-gazetteer';
import { enrichYearLabelWithEra } from './chinese-era-calendar';

export type PoetLifeStage = 'youth' | 'travel' | 'official' | 'exile' | 'recluse';

export const POET_STAGE_META: Record<
  PoetLifeStage,
  { readonly label: string; readonly color: string; readonly bg: string }
> = {
  youth: { label: '早年启程', color: '#466c55', bg: 'rgba(70, 108, 85, 0.12)' },
  travel: { label: '漫游壮游', color: '#8a622a', bg: 'rgba(138, 98, 42, 0.13)' },
  official: { label: '入仕宦游', color: '#2e5d4a', bg: 'rgba(46, 93, 74, 0.14)' },
  exile: { label: '贬谪流离', color: '#9a3b2e', bg: 'rgba(154, 59, 46, 0.12)' },
  recluse: { label: '晚年归隐', color: '#4a5a68', bg: 'rgba(74, 90, 104, 0.12)' },
};

export interface PoetItineraryPoem {
  readonly title: string;
  readonly verse: string;
}

export interface VerifiedItineraryWork {
  readonly poemId: string;
  readonly title: string;
  readonly paragraphs: readonly string[];
  readonly collection: string;
}

export interface PoetItineraryStop {
  readonly id: string;
  readonly landmarkId?: string;
  readonly placeName?: string;
  readonly modernName?: string;
  readonly province?: string;
  readonly region?: string;
  readonly lng?: number;
  readonly lat?: number;
  readonly category?: GeoCategory;
  readonly landform?: string;
  readonly climate?: string;
  readonly sceneryTheme?: SceneryTheme;
  readonly visitLabel?: string;
  readonly visitCues?: readonly string[];
  readonly locationNote?: string;
  readonly scenicQuery?: string;
  /** Match a biographical event independently of places named for other people. */
  readonly biographyEvents?: readonly {
    readonly context: readonly string[];
    readonly actions: readonly string[];
  }[];
  readonly yearLabel: string;
  readonly stage: PoetLifeStage;
  readonly stageNote: string;
  readonly event: string;
  readonly poems: readonly PoetItineraryPoem[];
  readonly relatedWorks?: readonly VerifiedItineraryWork[];
}

export interface PoetItinerary {
  readonly id: string;
  readonly name: string;
  readonly dynasty: string;
  readonly epithet: string;
  readonly lifespan: string;
  readonly summary: string;
  readonly stops: readonly PoetItineraryStop[];
  readonly relatedWorksStatus?: 'verified' | 'unavailable';
}

export const POET_ITINERARIES: readonly PoetItinerary[] = [
  {
    id: 'libai',
    name: '李白',
    dynasty: '唐',
    epithet: '诗仙 · 仗剑远游',
    lifespan: '701—762',
    summary: '二十五岁辞亲出蜀，一生漫游大江南北，曾供奉翰林，终老江南山水间。',
    stops: [
      {
        id: 'libai-1-emei',
        landmarkId: 'emei-mountain',
        yearLabel: '开元十二至十三年（724—725年）',
        stage: 'youth',
        stageNote: '仗剑去国，辞亲远游',
        event: '青年李白自蜀中出发，夜发清溪、顺岷江出三峡，开启一生壮游。',
        poems: [
          { title: '峨眉山月歌', verse: '峨眉山月半轮秋，影入平羌江水流。' },
          { title: '渡荆门送别', verse: '山随平野尽，江入大荒流。' },
        ],
      },
      {
        id: 'libai-2-huanghelou',
        landmarkId: 'yellow-crane-tower',
        yearLabel: '开元十五—十八年',
        stage: 'travel',
        stageNote: '江汉交游，送别孟浩然',
        event: '往来江夏、安陆之间，于黄鹤楼送别孟浩然东下扬州，留下千古绝唱。',
        poems: [
          { title: '黄鹤楼送孟浩然之广陵', verse: '孤帆远影碧空尽，唯见长江天际流。' },
        ],
      },
      {
        id: 'libai-3-changan',
        landmarkId: 'changan-xian',
        yearLabel: '天宝元—三年 · 742—744年',
        stage: 'official',
        stageNote: '奉诏入京，供奉翰林',
        event: '玄宗召入长安供奉翰林，曾作《清平调》，后因不合权贵赐金放还。',
        poems: [
          { title: '行路难', verse: '长风破浪会有时，直挂云帆济沧海。' },
          { title: '清平调', verse: '云想衣裳花想容，春风拂槛露华浓。' },
        ],
      },
      {
        id: 'libai-4-tianmu',
        landmarkId: 'tianmu-mountain',
        yearLabel: '天宝四年至五年（745—746年）',
        stage: 'travel',
        stageNote: '梦游吴越，傲岸不羁',
        event: '离开长安后漫游齐鲁、吴越，以梦游天姥寄托对权贵的蔑视与自由向往。',
        poems: [
          { title: '梦游天姥吟留别', verse: '安能摧眉折腰事权贵，使我不得开心颜！' },
        ],
      },
      {
        id: 'libai-5-lushan',
        landmarkId: 'lushan-jiujiang',
        yearLabel: '天宝至乾元年间',
        stage: 'travel',
        stageNote: '隐居庐山，观瀑抒怀',
        event: '多次登临庐山，钟爱五老峰与香炉峰瀑布，写下豪放飘逸的山水名篇。',
        poems: [
          { title: '望庐山瀑布', verse: '飞流直下三千尺，疑是银河落九天。' },
        ],
      },
      {
        id: 'libai-yongwang',
        placeName: '浔阳',
        modernName: '江西省九江市一带',
        province: CHINA_ADMIN_COORDS.九江.province,
        region: CHINA_ADMIN_COORDS.九江.region,
        lng: CHINA_ADMIN_COORDS.九江.lng,
        lat: CHINA_ADMIN_COORDS.九江.lat,
        category: 'city',
        sceneryTheme: CHINA_ADMIN_COORDS.九江.theme,
        yearLabel: '至德元年至二年（756—757年）',
        stage: 'official',
        visitLabel: '入永王幕府',
        stageNote: '入永王幕府，兵败系浔阳',
        // 王琦《李太白年谱》至德元载、二载：受辟为府僚佐，后系寻阳狱。
        // https://zh.wikisource.org/zh-hans/李太白全集/卷三十五
        event: '安史之乱中，李白受永王璘征辟为僚佐，随军东下；永王兵败后，李白系浔阳狱。本期以浔阳（今九江）为地理锚点，原传中的江陵另作永王职任地点查看。',
        biographyEvents: [{
          context: ['永王'],
          actions: ['辟为僚佐', '辟为府僚佐', '辟白为僚佐', '辟白为府僚佐', '李白入幕', '白入幕'],
        }],
        poems: [],
      },
      {
        id: 'libai-6-baidi',
        landmarkId: 'baidi-city',
        yearLabel: '乾元二年 · 759年',
        stage: 'exile',
        stageNote: '流放夜郎，遇赦东还',
        event: '坐永王案长流夜郎，行至白帝城忽闻大赦，顺江疾返江陵，写下轻快畅绝的《早发白帝城》。',
        poems: [
          { title: '早发白帝城', verse: '两岸猿声啼不住，轻舟已过万重山。' },
        ],
      },
      {
        id: 'libai-7-caishi',
        placeName: '当涂',
        modernName: '安徽省马鞍山市当涂县一带',
        province: '安徽省', region: '皖江', lng: 118.49, lat: 31.57,
        category: 'city', sceneryTheme: 'lake',
        yearLabel: '宝应元年 · 762年',
        stage: 'recluse',
        stageNote: '流寓宣城当涂，终老江畔',
        event: '晚年往返宣城、当涂采石矶一带，依族叔李阳冰，病逝于当涂。',
        poems: [
          { title: '独坐敬亭山', verse: '相看两不厌，只有敬亭山。' },
          { title: '望天门山', verse: '天门中断楚江开，碧水东流至此回。' },
        ],
      },
    ],
  },
  {
    id: 'dufu',
    name: '杜甫',
    dynasty: '唐',
    epithet: '诗圣 · 沉郁顿挫',
    lifespan: '712—770',
    summary: '早年裘马轻狂漫游齐赵，安史之乱后漂泊秦陇、巴蜀、荆湘，以诗记录时代沧桑。',
    stops: [
      {
        id: 'dufu-1-luoyang',
        landmarkId: 'luoyang',
        yearLabel: '开元至天宝初',
        stage: 'youth',
        stageNote: '河洛成长，初遇李白',
        event: '生于河南巩县，早年常居洛阳并漫游齐鲁，天宝三年在洛阳与李白相识结伴。',
        poems: [{ title: '望岳', verse: '会当凌绝顶，一览众山小。' }],
      },
      {
        id: 'dufu-2-changan',
        landmarkId: 'changan-xian',
        yearLabel: '天宝五—至德二年 · 746—757年',
        stage: 'exile',
        stageNote: '困守长安，陷贼忧国',
        event: '旅食京华十年，历经安史之乱陷身长安，目睹国破家亡，写下《春望》。',
        poems: [{ title: '春望', verse: '国破山河在，城春草木深。' }],
      },
      {
        id: 'dufu-3-chengdu',
        landmarkId: 'chengdu-caotang',
        yearLabel: '上元元—广德二年 · 760—764年',
        stage: 'recluse',
        stageNote: '营建浣花草堂，暂得安居',
        event: '辗转入蜀定居成都西郊浣花溪畔，留下大量明丽清新的草堂诗作。',
        poems: [
          { title: '春夜喜雨', verse: '随风潜入夜，润物细无声。' },
          { title: '绝句四首 三', verse: '两个黄鹂鸣翠柳，一行白鹭上青天。' },
        ],
      },
      {
        id: 'dufu-zizhou',
        placeName: '梓州',
        modernName: '四川省三台县一带',
        province: '四川省',
        region: '四川盆地',
        lng: 105.09,
        lat: 31.09,
        category: 'city',
        sceneryTheme: 'mountain',
        yearLabel: '宝应元年至二年（762—763年）',
        stage: 'exile',
        stageNote: '寓居梓州，闻官军收复河南河北',
        event: '杜甫寓居梓州期间听闻安史之乱平定，写下《闻官军收河南河北》。',
        poems: [],
      },
      {
        id: 'dufu-chengdu-return',
        landmarkId: 'chengdu-caotang',
        yearLabel: '广德二年至永泰元年（764—765年）',
        stage: 'official',
        stageNote: '重返成都，佐严武幕府',
        event: '严武镇成都，奏为参谋，杜甫重返成都后再度寓居浣花溪。 ',
        visitCues: ['镇成都', '奏为参谋'],
        poems: [],
      },
      {
        id: 'dufu-4-baidi',
        landmarkId: 'baidi-city',
        yearLabel: '大历元—三年 · 766—768年',
        stage: 'exile',
        stageNote: '寓居夔州，律诗巅峰',
        event: '晚年滞留夔州白帝城一带两年，贫病交加却创作爆发，写就七律第一《登高》。',
        poems: [{ title: '登高', verse: '无边落木萧萧下，不尽长江滚滚来。' }],
      },
      {
        id: 'dufu-5-yueyang',
        landmarkId: 'dongting-yueyang',
        yearLabel: '大历三年冬 · 768年',
        stage: 'exile',
        stageNote: '出峡登岳阳楼，以舟为家',
        event: '乘舟出三峡至洞庭湖，登岳阳楼远眺关山戎马，孤舟漂泊仍系念天下。',
        poems: [{ title: '登岳阳楼', verse: '吴楚东南坼，乾坤日夜浮。' }],
      },
      {
        id: 'dufu-6-changsha',
        landmarkId: 'changsha-xiaoxiang',
        yearLabel: '大历四—五年 · 769—770年',
        stage: 'exile',
        stageNote: '漂泊潭州衡州，卒于湘江舟中',
        event: '沿湘江南下潭州（今长沙），暮春重逢李龟年，同年冬病逝于湘江孤舟。',
        poems: [{ title: '江南逢李龟年', verse: '正是江南好风景，落花时节又逢君。' }],
      },
    ],
  },
  {
    id: 'sushi',
    name: '苏轼',
    dynasty: '北宋',
    epithet: '东坡居士 · 旷达豪放',
    lifespan: '1037—1101',
    summary: '自蜀入汴，两度知杭，历经黄州、惠州、儋州三贬，愈挫愈旷达，诗文词画皆登绝顶。',
    stops: [
      {
        id: 'sushi-1-chengdu',
        placeName: '眉山', modernName: '四川省眉山市一带', province: '四川省', region: '岷江流域',
        lng: 103.85, lat: 30.08, category: 'city', sceneryTheme: 'jiangnan',
        yearLabel: '景祐至嘉祐初 · 1037—1056年',
        stage: 'youth',
        stageNote: '眉山读书，出蜀赴试',
        event: '生于蜀中眉山，随父苏洵、弟苏辙出蜀入京，一举名动天下。',
        poems: [],
      },
      {
        id: 'sushi-2-bianliang',
        landmarkId: 'bianliang-kaifeng',
        yearLabel: '嘉祐二年 · 1057年',
        stage: 'official',
        stageNote: '汴京登科，欧阳修激赏',
        event: '二十一岁在东京汴梁进士及第，获主考官欧阳修高度赞誉，开启仕途。',
        poems: [],
      },
      {
        id: 'sushi-3-hangzhou',
        landmarkId: 'hangzhou-xihu',
        yearLabel: '熙宁四年至七年（1071—1074年）',
        stage: 'official',
        stageNote: '初任杭州通判，访察民情',
        event: '熙宁四年到任杭州通判，访察民情、关注水利，留下《饮湖上初晴后雨》等西湖诗篇；熙宁七年改知密州。',
        visitCues: ['通判杭州'],
        poems: [{ title: '饮湖上初晴后雨', verse: '欲把西湖比西子，淡妆浓抹总相宜。' }],
      },

      {
        id: 'sushi-mizhou',
        placeName: '密州',
        modernName: '山东省诸城市一带',
        province: '山东省',
        region: '齐鲁',
        lng: 119.4167,
        lat: 35.9931,
        category: 'city',
        yearLabel: '熙宁七年至九年（1074—1076年）',
        stage: 'official',
        stageNote: '任密州知州',
        event: '任密州知州，写下《江城子·密州出猎》《江城子·乙卯正月二十日夜记梦》等作品。',
        visitCues: ['知密州', '任密州'],
        poems: [
          { title: '江城子·乙卯正月二十日夜记梦', verse: '十年生死两茫茫，不思量，自难忘。' },
          { title: '江城子·密州出猎', verse: '老夫聊发少年狂，左牵黄，右擎苍。' },
        ],
      },
      {
        id: 'sushi-4-chibi',
        landmarkId: 'chibi',
        yearLabel: '元丰三—七年 · 1080—1084年',
        stage: 'exile',
        stageNote: '乌台诗案贬黄州，自号东坡',
        event: '贬谪黄州团练副使，躬耕东坡、夜游赤壁，完成精神蜕变与创作巅峰。',
        poems: [
          { title: '念奴娇·赤壁怀古', verse: '大江东去，浪淘尽，千古风流人物。' },
          { title: '定风波', verse: '竹杖芒鞋轻胜马，谁怕？一蓑烟雨任平生。' },
        ],
      },
      {
        id: 'sushi-5-lushan',
        landmarkId: 'lushan-jiujiang',
        yearLabel: '元丰七年 · 1084年',
        stage: 'travel',
        stageNote: '量移汝州，道经庐山',
        event: '离开黄州途经九江游历庐山，写下极富哲理的《题西林壁》。',
        poems: [{ title: '题西林壁', verse: '不识庐山真面目，只缘身在此山中。' }],
      },
      {
        id: 'sushi-hangzhou-return',
        landmarkId: 'hangzhou-xihu',
        yearLabel: '元祐四年至六年（1089—1091年）',
        stage: 'official',
        stageNote: '再知杭州，疏湖筑苏堤',
        // 苏轼年谱：1089年到任，1090年疏湖建堤，1091年离任。
        // https://www.wcai.net/poetry/sudongpo/nianpu1.htm
        event: '元祐四年再知杭州，疏浚西湖、重修六井，并在此次任期修筑苏堤；元祐六年被召还京。',
        visitCues: ['知杭州'],
        poems: [],
      },
      {
        id: 'sushi-6-lingnan',
        placeName: '惠州', modernName: '广东省惠州市一带', province: '广东省', region: '岭南',
        lng: 114.42, lat: 23.11, category: 'city', sceneryTheme: 'jiangnan',
        yearLabel: '绍圣元年至四年（1094—1097年）',
        stage: 'exile',
        stageNote: '贬居惠州，随遇而安',
        event: '绍圣元年到达惠州贬所，关心当地民生，留下荔枝诗等作品；绍圣四年再贬儋州。',
        poems: [{ title: '惠州一绝', verse: '日啖荔枝三百颗，不辞长作岭南人。' }],
      },
      {
        id: 'sushi-danzhou',
        placeName: '儋州',
        modernName: '海南省儋州市',
        province: '海南省',
        region: '海南岛',
        lng: 109.5763,
        lat: 19.5175,
        category: 'city',
        sceneryTheme: 'frontier',
        yearLabel: '绍圣四年至元符三年（1097—1100年）',
        stage: 'exile',
        stageNote: '再贬儋州，居海南',
        event: '再贬儋州，居海南期间讲学著述，留下具有代表性的岭南作品。',
        poems: [],
      },
    ],
  },
  {
    id: 'liuzongyuan',
    name: '柳宗元',
    dynasty: '唐',
    epithet: '柳柳州 · 孤峭清寒',
    lifespan: '773—819',
    summary: '早年长安锐意革新，永贞失败后贬谪永州十年、晚年移任柳州刺史，山水诗文独步千古。',
    stops: [
      {
        id: 'liu-1-changan',
        landmarkId: 'changan-xian',
        yearLabel: '贞元九—永贞元年 · 793—805年',
        stage: 'official',
        stageNote: '进士登第，参与永贞革新',
        event: '二十一岁中进士，历任校书郎、监察御史里行、礼部员外郎，投身王叔文革新。',
        poems: [{ title: '行路难', verse: '君不见夸父逐日窥虞渊，跳踉北海超昆仑。' }],
      },
      {
        id: 'liu-2-yongzhou',
        landmarkId: 'yongzhou-xiaoshui',
        yearLabel: '永贞元—元和十年 · 805—815年',
        stage: 'exile',
        stageNote: '贬永州司马十年，寄情山水',
        event: '革新失败贬至永州零陵，居愚溪畔十年，写就《江雪》《渔翁》与《永州八记》。',
        poems: [
          { title: '江雪', verse: '孤舟蓑笠翁，独钓寒江雪。' },
          { title: '渔翁', verse: '烟销日出不见人，欸乃一声山水绿。' },
        ],
      },
      {
        id: 'liu-3-liuzhou',
        landmarkId: 'liuzhou-liujiang',
        yearLabel: '元和十—十四年 · 815—819年',
        stage: 'exile',
        stageNote: '移任柳州刺史，惠政一方',
        event: '远贬广西柳州任刺史，释奴婢、兴文教、凿井种树，深得民心，病逝于任上。',
        poems: [
          { title: '登柳州城楼寄漳汀封连四州', verse: '城上高楼接大荒，海天愁思正茫茫。' },
        ],
      },
    ],
  },
  {
    id: 'wangwei',
    name: '王维',
    dynasty: '唐',
    epithet: '诗佛 · 诗中有画',
    lifespan: '701—761',
    summary: '早岁长安折桂，中年奉使出塞凉州，晚年退隐终南辋川，开创空灵静谧的山水诗境。',
    stops: [
      {
        id: 'wang-1-changan',
        landmarkId: 'changan-xian',
        yearLabel: '开元九年 · 721年',
        stage: 'youth',
        stageNote: '京兆状元，少年成名',
        event: '年少游学长安，通音律、善丹青，二十一岁状元及第，授大乐丞。',
        poems: [{ title: '九月九日忆山东兄弟', verse: '独在异乡为异客，每逢佳节倍思亲。' }],
      },
      {
        id: 'wang-2-weicheng',
        landmarkId: 'weicheng-xianyang',
        yearLabel: '开元至天宝年间',
        stage: 'official',
        stageNote: '渭城送别，阳关三叠',
        event: '在长安西北渭城设宴送别友人元二出使安西，谱成传唱千年的《阳关三叠》。',
        poems: [{ title: '送元二使安西', verse: '劝君更尽一杯酒，西出阳关无故人。' }],
      },
      {
        id: 'wang-3-juyan',
        landmarkId: 'juyan-frontier',
        yearLabel: '开元二十五年 · 737年',
        stage: 'official',
        stageNote: '奉使出塞，河西慰军',
        event: '以监察御史身份出塞慰问河西节度使，行经凉州、居延大漠，写下雄浑边塞名篇。',
        poems: [{ title: '使至塞上', verse: '大漠孤烟直，长河落日圆。' }],
      },
      {
        id: 'wang-4-zhongnan',
        landmarkId: 'zhongnan-mountain',
        yearLabel: '天宝至乾元年间',
        stage: 'recluse',
        stageNote: '半官半隐，营建辋川别业',
        event: '晚年隐居终南山麓辋川别业，弹琴赋诗、礼佛参禅，写下《山居秋暝》《鹿柴》。',
        poems: [
          { title: '山居秋暝', verse: '明月松间照，清泉石上流。' },
          { title: '终南别业', verse: '行到水穷处，坐看云起时。' },
        ],
      },
    ],
  },
  {
    id: 'baijuyi',
    name: '白居易',
    dynasty: '唐',
    epithet: '诗魔 · 讽谕闲适',
    lifespan: '772—846',
    summary: '长安谏言讽谕，贬官江州作《琵琶行》，主政杭苏修堤惠民，晚年归隐洛阳香山。',
    stops: [
      {
        id: 'bai-1-changan',
        landmarkId: 'changan-xian',
        yearLabel: '贞元十六—元和九年',
        stage: 'official',
        stageNote: '进士及第，翰林谏官',
        event: '居长安为左拾遗、翰林学士，写下《长恨歌》与大量关切民生的《新乐府》。',
        poems: [
          { title: '赋得古原草送别', verse: '野火烧不尽，春风吹又生。' },
          { title: '长恨歌', verse: '在天愿作比翼鸟，在地愿为连理枝。' },
        ],
      },
      {
        id: 'bai-2-jiujiang',
        placeName: '江州', modernName: '江西省九江市一带', province: '江西省', region: '赣北',
        lng: 116, lat: 29.71, category: 'city', sceneryTheme: 'jiangnan',
        yearLabel: '元和十—十三年 · 815—818年',
        stage: 'exile',
        stageNote: '贬江州司马，浔阳听琵琶',
        event: '因直谏被贬九江（江州），秋夜浔阳江头送客闻琵琶声，写就《琵琶行》，并筑庐山草堂。',
        poems: [
          { title: '琵琶行', verse: '同是天涯沦落人，相逢何必曾相识！' },
          { title: '大林寺桃花', verse: '人间四月芳菲尽，山寺桃花始盛开。' },
        ],
      },
      {
        id: 'bai-3-hangzhou',
        landmarkId: 'hangzhou-xihu',
        yearLabel: '长庆二—四年 · 822—824年',
        stage: 'official',
        stageNote: '杭州刺史，筑堤蓄水',
        event: '外任杭州刺史，兴修西湖水利、筑白沙堤，留下《钱塘湖春行》《忆江南》。',
        poems: [{ title: '钱塘湖春行', verse: '乱花渐欲迷人眼，浅草才能没马蹄。' }],
      },
      {
        id: 'bai-4-suzhou',
        landmarkId: 'gusu-suzhou',
        yearLabel: '宝历元—二年 · 825—826年',
        stage: 'official',
        stageNote: '苏州刺史，开凿山塘河',
        event: '调任苏州刺史，疏浚七里山塘河方便百姓出行，深得姑苏民众敬爱。',
        poems: [{ title: '忆江南', verse: '江南忆，其次忆吴宫。吴酒一杯春竹叶，吴娃双舞醉芙蓉。' }],
      },
      {
        id: 'bai-5-luoyang',
        landmarkId: 'luoyang',
        yearLabel: '大和三—会昌六年 · 829—846年',
        stage: 'recluse',
        stageNote: '分司东都，自号香山居士',
        event: '晚年定居洛阳履道里，与刘禹锡唱和，自号香山居士，安享诗酒晚年。',
        poems: [{ title: '问刘十九', verse: '晚来天欲雪，能饮一杯无？' }],
      },
    ],
  },
  {
    id: 'menghaoran',
    name: '孟浩然',
    dynasty: '唐',
    epithet: '孟襄阳 · 清淡自然',
    lifespan: '689—740',
    summary: '隐居襄阳鹿门山，四十岁入京求仕不遇，漫游吴越洞庭，归老故园写就千古《春晓》。',
    stops: [
      {
        id: 'meng-1-xiangyang',
        landmarkId: 'lumen-mountain',
        yearLabel: '早年及晚年归隐',
        stage: 'recluse',
        stageNote: '隐居鹿门山，淡泊明志',
        event: '长期隐居襄阳涧南园与鹿门山，清淡自然、诗名满天下。',
        poems: [
          { title: '春晓', verse: '春眠不觉晓，处处闻啼鸟。' },
          { title: '过故人庄', verse: '绿树村边合，青山郭外斜。' },
        ],
      },
      {
        id: 'meng-2-changan',
        landmarkId: 'changan-xian',
        yearLabel: '开元十六—十七年 · 728—729年',
        stage: 'official',
        stageNote: '入京应试，与王维交好',
        event: '四十岁赴长安应进士试落第，诗才震动京师，与王维结为忘年交。',
        poems: [{ title: '岁暮归南山', verse: '不才明主弃，多病故人疏。' }],
      },
      {
        id: 'meng-3-hangzhou',
        landmarkId: 'hangzhou-xihu',
        yearLabel: '开元十八—二十年',
        stage: 'travel',
        stageNote: '漫游吴越，宿建德江',
        event: '出京后沿江东下扬州、钱塘、建德江、会稽一带漫游山水，写下清绝旅愁诗。',
        poems: [{ title: '宿建德江', verse: '野旷天低树，江清月近人。' }],
      },
      {
        id: 'meng-4-dongting',
        landmarkId: 'dongting-yueyang',
        yearLabel: '开元二十一年 · 733年',
        stage: 'travel',
        stageNote: '临洞庭湖，干谒张九龄',
        event: '南游湘楚登临洞庭湖，气势浑雄地写下《望洞庭湖赠张丞相》。',
        poems: [{ title: '望洞庭湖赠张丞相', verse: '气蒸云梦泽，波撼岳阳城。' }],
      },
    ],
  },
  {
    id: 'dumu',
    name: '杜牧',
    dynasty: '唐',
    epithet: '小杜 · 俊爽清丽',
    lifespan: '803—852',
    summary: '生于京兆世家，青年幕游扬州江南十年，历任黄池睦湖诸州刺史，诗风俊爽精警。',
    stops: [
      {
        id: 'dumu-1-changan',
        landmarkId: 'changan-xian',
        yearLabel: '大和二年 · 828年',
        stage: 'youth',
        stageNote: '京兆进士，《阿房宫赋》名世',
        event: '生于长安万年县世家，二十六岁进士及第，才华横溢、心怀经世济民之志。',
        poems: [{ title: '过华清宫', verse: '一骑红尘妃子笑，无人知是荔枝来。' }],
      },
      {
        id: 'dumu-2-yangzhou',
        landmarkId: 'guangling-yangzhou',
        yearLabel: '大和七—九年 · 833—835年',
        stage: 'official',
        stageNote: '淮南入幕，十年扬州梦',
        event: '入淮南节度使牛僧孺幕府，流连扬州二十四桥与江南烟水，留下风流清丽的名句。',
        poems: [
          { title: '寄扬州韩绰判官', verse: '二十四桥明月夜，玉人何处教吹箫？' },
          { title: '遣怀', verse: '十年一觉扬州梦，赢得青楼薄幸名。' },
        ],
      },
      {
        id: 'dumu-3-xuancheng',
        placeName: '宣州', modernName: '安徽省宣城市一带', province: '安徽省', region: '皖南',
        lng: 118.76, lat: 30.94, category: 'city', sceneryTheme: 'mountain',
        yearLabel: '宣州团练判官时期（具体起讫待考）',
        stage: 'official',
        stageNote: '任宣州团练判官',
        // 《旧唐书》卷147：宣州判官、黄池睦三郡与湖州为不同职任。
        // https://zh.wikisource.org/zh-hans/舊唐書/卷147
        event: '复任宣州团练判官，后迁左补阙等职。黄州、池州、睦州刺史另列行迹，不再合并为宣州一站。',
        poems: [
          { title: '山行', verse: '停车坐爱枫林晚，霜叶红于二月花。' },
          { title: '江南春', verse: '南朝四百八十寺，多少楼台烟雨中。' },
        ],
      },
      {
        id: 'dumu-4-qinhuai',
        landmarkId: 'qinhuai',
        yearLabel: '开成至会昌年间',
        stage: 'travel',
        stageNote: '夜泊秦淮，咏史怀古',
        event: '往来金陵秦淮河畔，借六朝兴废讽喻晚唐时局，写出深沉警醒的咏史绝唱。',
        poems: [{ title: '泊秦淮', verse: '商女不知亡国恨，隔江犹唱后庭花。' }],
      },
      ...(['黄州', '池州', '睦州', '湖州'] as const).map((name, index): PoetItineraryStop => {
        const key = name === '黄州' ? '黄冈' : name === '睦州' ? '建德' : name;
        const city = CHINA_ADMIN_COORDS[key];
        return { id: `dumu-prefecture-${index + 1}`, placeName: name,
          modernName: city.province + key + '一带', province: city.province, region: city.region,
          lng: city.lng, lat: city.lat, category: 'city', sceneryTheme: city.theme,
          yearLabel: `出守${name}时期（具体起讫待考）`, stage: 'official',
          stageNote: `任${name}刺史`, event: `据《旧唐书》卷147，杜牧曾任${name}刺史。`, poems: [] };
      }),
    ],
  },
  {
    id: 'xinqiji',
    name: '辛弃疾',
    dynasty: '南宋',
    epithet: '词中之龙 · 铁马冰河',
    lifespan: '1140—1207',
    summary: '生于沦陷区历城，二十三岁率众归宋，纵横江淮荆湘，晚年退居上饶带湖仍志在恢复中原。',
    stops: [
      {
        id: 'xin-1-bianliang',
        placeName: '历城', modernName: '山东省济南市历城区一带', province: '山东省', region: '齐鲁',
        lng: 117.12, lat: 36.65, category: 'city', sceneryTheme: 'capital',
        yearLabel: '绍兴三十一—三十二年 · 1161—1162年',
        stage: 'youth',
        stageNote: '齐鲁起义，率众南归',
        event: '生于山东历城，二十一岁起兵抗金，单骑擒叛将张安国，率部渡淮归南宋。',
        poems: [{ title: '破阵子', verse: '醉里挑灯看剑，梦回吹角连营。' }],
      },
      {
        id: 'xin-2-jinling',
        landmarkId: 'jinling-nanjing',
        yearLabel: '乾道四年 · 1168年',
        stage: 'official',
        stageNote: '建康通判，登赏心亭',
        event: '任建康府通判，登赏心亭遥望故国山河，慷慨悲歌《水龙吟·登建康赏心亭》。',
        poems: [{ title: '水龙吟·登建康赏心亭', verse: '把吴钩看了，栏杆拍遍，无人会，登临意。' }],
      },
      {
        id: 'xin-3-changsha',
        landmarkId: 'changsha-xiaoxiang',
        yearLabel: '淳熙六—七年 · 1179—1180年',
        stage: 'official',
        stageNote: '湖南安抚，创建飞虎军',
        event: '任湖南安抚使驻节潭州（今长沙），整军经武创建精锐飞虎军，威震荆湘。',
        poems: [{ title: '摸鱼儿', verse: '更能消、几番风雨，匆匆春又归去。' }],
      },
      {
        id: 'xin-4-jingkou',
        landmarkId: 'jingkou-zhenjiang',
        yearLabel: '嘉泰四—开禧元年 · 1204—1205年',
        stage: 'official',
        stageNote: '镇江知府，北固亭怀古',
        event: '六十五岁复起知镇江府，登北固亭遥望中原，写下气吞山河的《永遇乐》。',
        poems: [
          { title: '永遇乐·京口北固亭怀古', verse: '金戈铁马，气吞万里如虎。' },
          { title: '南乡子·登京口北固亭有怀', verse: '年少万兜鍪，坐断东南战未休。' },
        ],
      },
      {
        id: 'xin-5-lushan',
        placeName: '上饶', modernName: '江西省上饶市一带（带湖、瓢泉分处不同地点）',
        province: '江西省', region: '赣东', lng: 117.94, lat: 28.45,
        category: 'city', sceneryTheme: 'mountain',
        locationNote: '带湖与瓢泉为不同时段的居所；此站使用上饶地区参考落点，不以南昌滕王阁代替。',
        yearLabel: '淳熙八—开禧三年',
        stage: 'recluse',
        stageNote: '退居赣东带湖瓢泉，诗酒田园',
        event: '前后退居江西上饶带湖、铅山瓢泉近二十年，写下大量雄奇豪放又清新活泼的词作。',
        poems: [
          { title: '西江月·夜行黄沙道中', verse: '稻花香里说丰年，听取蛙声一片。' },
          { title: '青玉案·元夕', verse: '众里寻他千百度，蓦然回首，那人却在，灯火阑珊处。' },
        ],
      },
    ],
  },
  {
    id: 'liqingzhao',
    name: '李清照',
    dynasty: '宋',
    epithet: '易安居士 · 婉约宗主',
    lifespan: '1084—约1155',
    summary: '早岁齐鲁汴京词风明丽，靖康之变后随夫南渡金陵、临安、会稽，国破家亡词风转入沉痛苍凉。',
    stops: [
      {
        id: 'liqz-1-taishan',
        placeName: '济南', modernName: '山东省济南市一带', province: '山东省', region: '齐鲁',
        lng: 117.12, lat: 36.65, category: 'city', sceneryTheme: 'lake',
        yearLabel: '元祐至崇宁初 · 1084—1101年',
        stage: 'youth',
        stageNote: '齐鲁明湖，少女明丽词风',
        event: '生于济南章丘书香门第，早年泛舟溪亭、才情横溢，词作清新活泼。',
        poems: [{ title: '如梦令', verse: '争渡，争渡，惊起一滩鸥鹭。' }],
      },
      {
        id: 'liqz-2-bianliang',
        landmarkId: 'bianliang-kaifeng',
        yearLabel: '建中靖国元—靖康元年 · 1101—1126年',
        stage: 'official',
        stageNote: '汴京结缡，金石书画佳话',
        event: '嫁与赵明诚居汴京及青州，夫妻共研金石书画、赌书泼茶，成就千古佳话。',
        poems: [{ title: '醉花阴', verse: '莫道不销魂，帘卷西风，人比黄花瘦。' }],
      },
      {
        id: 'liqz-3-jinling',
        landmarkId: 'jinling-nanjing',
        yearLabel: '建炎元—三年 · 1127—1129年',
        stage: 'exile',
        stageNote: '靖康南渡，痛失夫君',
        event: '战乱南渡至江宁（今南京），途经乌江咏项羽讽刺南宋偏安，不久赵明诚病逝。',
        poems: [{ title: '夏日绝句', verse: '生当作人杰，死亦为鬼雄。' }],
      },
      {
        id: 'liqz-4-hangzhou',
        landmarkId: 'hangzhou-xihu',
        yearLabel: '绍兴元—二十五年 · 1131—1155年',
        stage: 'exile',
        stageNote: '寓居临安会稽，孤寂晚年',
        event: '漂泊越州（绍兴）、金华与临安（杭州），整理《金石录》遗稿，写下沉痛绝唱《声声慢》。',
        poems: [
          { title: '声声慢', verse: '寻寻觅觅，冷冷清清，凄凄惨惨戚戚。' },
          { title: '武陵春', verse: '只恐双溪舴艋舟，载不动许多愁。' },
        ],
      },
    ],
  },
];

export function findPoetItinerary(nameOrId: string | null | undefined): PoetItinerary | null {
  const key = (nameOrId ?? '').trim().toLowerCase();
  if (!key) return null;
  return (
    POET_ITINERARIES.find(
      (item) => item.id.toLowerCase() === key || item.name.toLowerCase() === key,
    ) ?? null
  );
}

/** Reground old generated rows while retaining stop IDs used by existing deep links. */
export function normalizeStoredItinerary(itinerary: PoetItinerary): PoetItinerary {
  return {
    ...itinerary,
    stops: itinerary.stops.map(stop => {
      const yearLabel = enrichYearLabelWithEra(stop.yearLabel, itinerary.dynasty);
      const oldLandmark = POETRY_GEO_LANDMARKS.find(entry => entry.id === stop.landmarkId);
      const name = stop.placeName || oldLandmark?.name;
      if (!name) return yearLabel === stop.yearLabel ? stop : { ...stop, yearLabel };
      const anchor = resolveGeoAnchor({ ancientName: name, modernName: stop.modernName,
        province: stop.province, category: stop.category });
      const city = cityGeoAnchor(name, stop.province);
      return {
        ...stop, yearLabel, placeName: name, landmarkId: anchor?.landmark?.id,
        lng: anchor?.lng, lat: anchor?.lat,
        modernName: city ? city.province + (HISTORICAL_CITY_NAMES[name] || name) + '一带' :
          stop.modernName || anchor?.landmark?.modernName || name,
        province: anchor?.province || stop.province, region: anchor?.region || stop.region,
        category: city ? 'city' : anchor?.landmark?.category || stop.category,
        landform: anchor?.landmark?.landform || '', climate: anchor?.landmark?.climate || '',
        locationNote: anchor?.locationNote || stop.locationNote || (!anchor ? '具体位置待考，保留该站与原文。' : undefined),
        scenicQuery: anchor?.landmark?.scenicQuery || stop.scenicQuery,
      };
    }),
  };
}

/**
 * Convert a curated `PoetItinerary` into a `PoetryGeographyAnalysis` so
 * `ChinaScrollMap` renders all stops, ordered routes, and scenic photos natively.
 */
export function itineraryToGeographyAnalysis(itinerary: PoetItinerary): PoetryGeographyAnalysis {
  const places: GeoPlaceResult[] = [];
  const routes: GeoRouteSegment[] = [];

  itinerary.stops.forEach((stop, index) => {
    const landmark = stop.landmarkId
      ? POETRY_GEO_LANDMARKS.find((item) => item.id === stop.landmarkId)
      : undefined;
    const name = stop.placeName ?? landmark?.name ?? '';
    const lng = landmark?.lng ?? stop.lng ?? null;
    const lat = landmark?.lat ?? stop.lat ?? null;
    if (!name) return;

    const modernName = landmark?.modernName ?? stop.modernName ?? name;
    const province = landmark?.province ?? stop.province ?? '';
    const region = landmark?.region ?? stop.region ?? province;
    const category = landmark?.category ?? stop.category ?? 'city';
    const landform = landmark?.landform ?? stop.landform ?? '';
    const climate = landmark?.climate ?? stop.climate ?? '';
    const sceneryTheme = landmark?.sceneryTheme ?? stop.sceneryTheme ?? 'mountain';

    const stageMeta = POET_STAGE_META[stop.stage];
    places.push({
      id: stop.id,
      ancientName: `${index + 1}. ${name}`,
      modernName,
      province,
      region,
      category,
      matchedPhrase: stop.stageNote,
      confidence: 'explicit',
      lng,
      lat,
      coordSource: lng !== null && lat !== null
        ? landmark
          ? 'gazetteer'
          : 'admin-fallback'
        : 'none',
      landform,
      climateSeason: climate,
      sceneryTags: [stop.yearLabel, stageMeta.label, region].filter(Boolean),
      geoExplanation: landform
        ? `${stop.event}（今${modernName}，${landform}）`
        : `${stop.event}（今${modernName}）`,
      historicalNote: `${stop.yearLabel} · ${stageMeta.label}：${stop.stageNote}`,
      scenicQuery: stop.scenicQuery || landmark?.scenicQuery || name,
      locationNote: stop.locationNote || landmark?.locationNote,
      sceneryPrompt: '',
      sceneryTheme,
    });

    const previous = places.at(-2);
    if (
      previous &&
      previous.lng !== null &&
      previous.lat !== null &&
      lng !== null &&
      lat !== null
    ) {
      routes.push({
        fromIndex: places.length - 2,
        toIndex: places.length - 1,
        label: stop.yearLabel.split('·')[0]?.trim() || `第 ${places.length} 站`,
        distanceNote: `${places[places.length - 2].ancientName} → ${name}`,
      });
    }
  });

  const firstPoem = itinerary.stops[0]?.poems[0];
  return {
    query: `${itinerary.name}一生行迹`,
    poem: {
      title: `${itinerary.name}生平行迹图（${itinerary.lifespan}）`,
      author: `${itinerary.dynasty} · ${itinerary.name}`,
      dynasty: itinerary.dynasty,
      verses: firstPoem ? [firstPoem.verse] : [itinerary.summary],
    },
    summary: itinerary.summary,
    places,
    routes,
    cached: true,
  };
}
