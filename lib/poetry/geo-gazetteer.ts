/**
 * Authoritative Chinese Classical Poetry Historical-to-Modern Gazetteer.
 *
 * Combines curated Tang/Song high-frequency landmarks (ancient aliases -> modern
 * places + WGS84 coordinates + geomorphology/climate metadata) with China
 * provincial/municipal fallback coordinates so LLM-extracted places are always
 * grounded to accurate map positions without third-party geocoding keys.
 */

import importedChinaAdminCoords from './china-admin-coords.json';

export type GeoCategory = 'city' | 'landmark' | 'mountain' | 'water' | 'frontier';

export type SceneryTheme = 'jiangnan' | 'gorge' | 'capital' | 'frontier' | 'lake' | 'mountain';

export interface GeoLandmarkEntry {
  readonly id: string;
  readonly name: string;
  readonly ancientNames: readonly string[];
  /** Nearby sites and wider regions: discovery only, never coordinate aliases. */
  readonly relatedNames?: readonly string[];
  readonly modernName: string;
  readonly province: string;
  readonly region: string;
  readonly lng: number;
  readonly lat: number;
  readonly category: GeoCategory;
  readonly landform: string;
  readonly climate: string;
  readonly sceneryTheme: SceneryTheme;
  readonly defaultImage?: string;
  readonly locationNote?: string;
  readonly scenicQuery?: string;
  readonly referenceLandmarkId?: string;
  /** Optional explicit 3D archetype override for admin-created custom landmarks. */
  readonly preferredArchetype?: string;
}

export interface GeoPlaceResult {
  readonly id: string;
  readonly ancientName: string;
  readonly modernName: string;
  readonly province: string;
  readonly region: string;
  readonly category: GeoCategory;
  readonly matchedPhrase: string;
  readonly confidence: 'explicit' | 'inferred' | 'mythical';
  readonly lng: number | null;
  readonly lat: number | null;
  readonly coordSource: 'gazetteer' | 'admin-fallback' | 'none';
  readonly landform: string;
  readonly climateSeason: string;
  readonly sceneryTags: readonly string[];
  readonly geoExplanation: string;
  readonly historicalNote: string;
  readonly scenicQuery?: string;
  readonly sceneryPrompt: string;
  readonly sceneryTheme: SceneryTheme;
  readonly sceneryImageUrl?: string | null;
  /** Regional / approximate anchors must not be presented as precise landmarks. */
  readonly locationNote?: string;
  readonly origin?: 'poem' | 'lecture';
}

export interface GeoRouteSegment {
  readonly fromIndex: number;
  readonly toIndex: number;
  readonly label: string;
  readonly distanceNote: string;
  readonly kind?: 'journey' | 'imagined';
  readonly verseIndices?: readonly number[];
  readonly relationId?: string;
}

export interface PoemVerseGeography {
  readonly verseIndex: number;
  readonly mentions: readonly {
    readonly placeId: string;
    readonly phrase: string;
    readonly role: string;
  }[];
}

export interface PoemSpatialRelation {
  readonly id: string;
  readonly kind: 'journey' | 'imagined' | 'message' | 'gaze' | 'reference';
  readonly placeIds: readonly string[];
  readonly verseIndices: readonly number[];
  readonly label: string;
  readonly evidence: string;
}

export interface PoetryGeographyAnalysis {
  readonly query: string;
  readonly poem: {
    readonly id?: string;
    readonly title: string;
    readonly author: string;
    readonly dynasty: string;
    readonly verses: readonly string[];
  };
  readonly summary: string;
  readonly places: readonly GeoPlaceResult[];
  readonly routes: readonly GeoRouteSegment[];
  readonly cached?: boolean;
  readonly geographyVersion?: number;
  readonly verseGeography?: readonly PoemVerseGeography[];
  readonly relations?: readonly PoemSpatialRelation[];
  readonly expressionNotes?: readonly {
    readonly phrase: string;
    readonly kind: 'office' | 'generic' | 'natural' | 'other';
    readonly explanation: string;
  }[];
}

export const GEO_CATEGORY_META: Record<
  GeoCategory,
  { readonly label: string; readonly color: string; readonly ring: string }
> = {
  city: { label: '城池古都', color: '#a83b2d', ring: 'rgba(168, 59, 45, 0.24)' },
  landmark: { label: '名胜古迹', color: '#b84a32', ring: 'rgba(184, 74, 50, 0.24)' },
  mountain: { label: '名山峻岭', color: '#2b5b4c', ring: 'rgba(43, 91, 76, 0.24)' },
  water: { label: '江河湖海', color: '#2b5e7a', ring: 'rgba(43, 94, 122, 0.24)' },
  frontier: { label: '关隘边塞', color: '#8f5d2e', ring: 'rgba(143, 93, 46, 0.24)' },
};

export const SCENERY_THEME_META: Record<
  SceneryTheme,
  {
    readonly title: string;
    readonly gradient: string;
    readonly accent: string;
    readonly subtitle: string;
  }
> = {
  jiangnan: {
    title: '江南水乡',
    gradient: 'linear-gradient(155deg, #d7e3dc 0%, #ede9dc 48%, #c7d5ce 100%)',
    accent: '#2b5b4c',
    subtitle: '烟雨运河 · 粉墙黛瓦 · 湿润温婉',
  },
  gorge: {
    title: '峡江山水',
    gradient: 'linear-gradient(155deg, #c9d8dc 0%, #ebe5d5 46%, #b4c7be 100%)',
    accent: '#234e5c',
    subtitle: '两岸猿声 · 轻舟急流 · 层峦叠翠',
  },
  capital: {
    title: '古都风华',
    gradient: 'linear-gradient(155deg, #e7d9c4 0%, #f4eee1 50%, #d9c5a9 100%)',
    accent: '#8c3b2b',
    subtitle: '朱雀长街 · 宫阙城郭 · 雄浑气象',
  },
  frontier: {
    title: '大漠边塞',
    gradient: 'linear-gradient(155deg, #e8d2b2 0%, #f3e6cf 48%, #cfac7e 100%)',
    accent: '#8a5526',
    subtitle: '长河落日 · 孤烟戈壁 · 苍茫雄阔',
  },
  lake: {
    title: '烟波湖海',
    gradient: 'linear-gradient(155deg, #c9dce3 0%, #eaf0ee 50%, #b5ccd4 100%)',
    accent: '#2b5e7a',
    subtitle: '水天一色 · 烟波浩渺 · 帆影清风',
  },
  mountain: {
    title: '名山幽谷',
    gradient: 'linear-gradient(155deg, #cedbd0 0%, #eef0e6 50%, #b7c8b8 100%)',
    accent: '#2f5945',
    subtitle: '松风飞瀑 · 云海绝壁 · 空灵清远',
  },
};

const BASE_GEO_LANDMARKS: readonly GeoLandmarkEntry[] = [
  // 江南与吴越
  {
    id: 'hanshan-temple',
    name: '寒山寺',
    ancientNames: ['寒山寺', '枫桥寺'],
    modernName: '江苏省苏州市姑苏区寒山寺',
    province: '江苏省',
    region: '江南水乡',
    lng: 120.5683,
    lat: 31.3112,
    category: 'landmark',
    landform: '太湖平原京杭运河水网',
    climate: '亚热带季风气候，秋夜湿润清冷易起白霜与江雾',
    sceneryTheme: 'jiangnan',
    defaultImage: '/poetry/fengqiao-night.webp',
  },
  {
    id: 'fengqiao',
    name: '枫桥',
    ancientNames: ['枫桥', '封桥', '江枫'],
    modernName: '江苏省苏州市姑苏区枫桥景区',
    province: '江苏省',
    region: '江南水乡',
    lng: 120.5665,
    lat: 31.3145,
    category: 'landmark',
    landform: '江南运河河道与古桥码头',
    climate: '秋夜江面水汽丰沛，钟声沿水面传播尤为清越',
    sceneryTheme: 'jiangnan',
    defaultImage: '/poetry/fengqiao-night.webp',
  },
  {
    id: 'gusu-suzhou',
    name: '姑苏',
    ancientNames: ["姑苏","姑苏城","吴郡","平江","苏州"],
    relatedNames: ["吴中","姑苏台"],
    modernName: '江苏省苏州市',
    province: '江苏省',
    region: '江南水乡',
    lng: 120.5853,
    lat: 31.2989,
    category: 'city',
    landform: '太湖冲积平原，河港纵横',
    climate: '温和湿润，四季分明，春雨绵绵秋夜微霜',
    sceneryTheme: 'jiangnan',
    defaultImage: '/poetry/fengqiao-night.webp',
  },
  {
    id: 'jinling-nanjing',
    name: '金陵',
    ancientNames: ["金陵","建康","建业","白下","升州","江宁","南京"],
    relatedNames: ["石头城","冶城"],
    modernName: '江苏省南京市',
    province: '江苏省',
    region: '江南六朝古都',
    lng: 118.7969,
    lat: 32.0603,
    category: 'city',
    landform: '宁镇丘陵与长江下游冲积平原，钟山龙蟠、石城虎踞',
    climate: '湿润季风气候，春雨杏花、秋江烟波',
    sceneryTheme: 'jiangnan',
  },
  {
    id: 'qinhuai',
    name: '秦淮河',
    ancientNames: ["秦淮","秦淮河","十里秦淮"],
    relatedNames: ["乌衣巷","朱雀桥","桃叶渡","凤凰台"],
    modernName: '江苏省南京市秦淮河',
    province: '江苏省',
    region: '江南水乡',
    lng: 118.7892,
    lat: 32.0209,
    category: 'water',
    landform: '长江支流平原水系',
    climate: '夜雾轻笼，烟水迷蒙',
    sceneryTheme: 'jiangnan',
  },
  {
    id: 'guangling-yangzhou',
    name: '广陵',
    ancientNames: ["广陵","扬州","维扬","江都"],
    relatedNames: ["邗沟","二十四桥","瘦西湖"],
    modernName: '江苏省扬州市',
    province: '江苏省',
    region: '江淮运河名城',
    lng: 119.4129,
    lat: 32.3942,
    category: 'city',
    landform: '长江与京杭大运河交汇冲积平原',
    climate: '春三月烟花柳絮纷飞，气候温润',
    sceneryTheme: 'jiangnan',
  },
  {
    id: 'jingkou-zhenjiang',
    name: '京口',
    ancientNames: ["京口","润州","镇江"],
    relatedNames: ["北固山","北固楼","金山","甘露寺"],
    modernName: '江苏省镇江市',
    province: '江苏省',
    region: '江南运河渡口',
    lng: 119.4528,
    lat: 32.2044,
    category: 'city',
    landform: '长江南岸临江丘陵与运河渡口',
    climate: '江风浩荡，春绿江南岸',
    sceneryTheme: 'jiangnan',
  },
  {
    id: 'hangzhou-xihu',
    name: '杭州西湖',
    ancientNames: ["西湖","西子湖","钱塘湖"],
    relatedNames: ["钱塘","临安","余杭","杭州","孤山","白堤","苏堤"],
    modernName: '浙江省杭州市西湖',
    province: '浙江省',
    region: '江南吴越',
    lng: 120.1487,
    lat: 30.2427,
    category: 'water',
    landform: '三面云山一面城的潟湖盆地',
    climate: '晴方好、雨亦奇，山色空蒙烟雨多',
    sceneryTheme: 'lake',
  },
  {
    id: 'shaoxing-kuaiji',
    name: '会稽',
    ancientNames: ["会稽","越州","山阴","绍兴"],
    relatedNames: ["镜湖","鉴湖","兰亭","若耶溪","剡溪"],
    modernName: '浙江省绍兴市',
    province: '浙江省',
    region: '浙东诗路',
    lng: 120.5802,
    lat: 30.0298,
    category: 'city',
    landform: '宁绍平原与会稽山麓水网',
    climate: '温润多雨，溪山清秀',
    sceneryTheme: 'jiangnan',
  },
  {
    id: 'tianmu-mountain',
    name: '天姥山',
    ancientNames: ["天姥山","天姥"],
    relatedNames: ["沃洲山"],
    modernName: '浙江省绍兴市新昌县天姥山',
    province: '浙江省',
    region: '浙东唐诗之路',
    lng: 121.0281,
    lat: 29.4136,
    category: 'mountain',
    landform: '浙东低山丘陵与云雾峰峦',
    climate: '山地多云雾，烟涛微茫',
    sceneryTheme: 'mountain',
  },
  {
    id: 'xuancheng-jingting',
    name: '宣城敬亭山',
    ancientNames: ["敬亭山"],
    relatedNames: ["宣城","宣州","谢朓楼","宛溪","泾县","桃花潭"],
    modernName: '安徽省宣城市敬亭山',
    province: '安徽省',
    region: '皖南山水',
    lng: 118.7588,
    lat: 30.9854,
    category: 'mountain',
    landform: '皖南丘陵孤峰与溪谷',
    climate: '四季温和，山间孤云闲适',
    sceneryTheme: 'mountain',
  },
  {
    id: 'caishi-niuzhu',
    name: '采石矶',
    ancientNames: ["牛渚","采石","采石矶"],
    relatedNames: ["天门山"],
    modernName: '安徽省马鞍山市采石矶',
    province: '安徽省',
    region: '长江下游',
    lng: 118.4608,
    lat: 31.6634,
    category: 'landmark',
    landform: '临江绝壁矶头',
    climate: '秋江清朗，江月澄澈',
    sceneryTheme: 'gorge',
  },
  {
    id: 'chuzhou-zuiweng',
    name: '滁州琅琊山',
    ancientNames: ["琅琊山"],
    relatedNames: ["滁州","醉翁亭"],
    modernName: '安徽省滁州市琅琊山',
    province: '安徽省',
    region: '江淮丘陵',
    lng: 118.2735,
    lat: 32.2814,
    category: 'mountain',
    landform: '江淮低山林壑',
    climate: '林木蔚然，朝暮晦明变化丰富',
    sceneryTheme: 'mountain',
  },

  // 荆楚、巴蜀与长江三峡
  {
    id: 'baidi-city',
    name: '白帝城',
    ancientNames: ["白帝城","白帝"],
    relatedNames: ["夔州","奉节","瞿塘峡","白帝山"],
    modernName: '重庆市奉节县白帝城',
    province: '重庆市',
    region: '长江三峡',
    lng: 109.5724,
    lat: 31.0442,
    category: 'landmark',
    landform: '长江三峡瞿塘峡口高耸江岬',
    climate: '峡谷多朝霞彩云，江流湍急落差大',
    sceneryTheme: 'gorge',
  },
  {
    id: 'jiangling-jingzhou',
    name: '江陵',
    ancientNames: ['江陵', '荆州', '南郡'],
    modernName: '湖北省荆州市',
    province: '湖北省',
    region: '江汉平原',
    lng: 112.2397,
    lat: 30.3352,
    category: 'city',
    landform: '长江出三峡后的冲积平原重镇',
    climate: '温润多水，顺流东下舟行迅疾',
    sceneryTheme: 'lake',
  },
  {
    id: 'wushan-three-gorges',
    name: '巫山三峡',
    ancientNames: ["巫峡"],
    relatedNames: ["巫山","三峡","巴东","神女峰"],
    modernName: '重庆市巫山县长江三峡',
    province: '重庆市',
    region: '长江三峡',
    lng: 109.8789,
    lat: 31.0748,
    category: 'mountain',
    landform: '深切峡谷与奇峰绝壁',
    climate: '峡谷云雨频生，朝云暮雨',
    sceneryTheme: 'gorge',
  },
  {
    id: 'xiangyang-lumen',
    name: '襄阳',
    ancientNames: ["襄阳","襄州"],
    relatedNames: ["鹿门山","岘山","汉水","汉江"],
    modernName: '湖北省襄阳市',
    province: '湖北省',
    region: '汉江流域',
    lng: 112.1224,
    lat: 32.0089,
    category: 'city',
    landform: '汉江中游丘陵与河谷盆地',
    climate: '南北过渡带，春晨温暖多夜雨，鸟啼花落',
    sceneryTheme: 'jiangnan',
  },
  {
    id: 'yellow-crane-tower',
    name: '黄鹤楼',
    ancientNames: ['黄鹤楼'],
    modernName: '湖北省武汉市武昌区黄鹤楼',
    province: '湖北省',
    region: '江汉交汇',
    lng: 114.3025,
    lat: 30.5446,
    category: 'landmark',
    landform: '蛇山矶头临长江汉水交汇处',
    climate: '江面宽阔，烟波江上多云雾',
    sceneryTheme: 'lake',
  },
  {
    id: 'chibi',
    name: '赤壁',
    ancientNames: ["赤壁","赤鼻矶"],
    relatedNames: ["黄州","东坡"],
    modernName: '湖北省黄冈市黄州东坡赤壁',
    province: '湖北省',
    region: '长江中游',
    lng: 114.8721,
    lat: 30.4539,
    category: 'landmark',
    landform: '江岸赤色砾岩矶头',
    climate: '江涛拍岸，秋月清风',
    sceneryTheme: 'gorge',
  },
  {
    id: 'dongting-yueyang',
    name: '岳阳楼',
    ancientNames: ["岳阳楼", "洞庭湖岳阳楼"],
    relatedNames: ["洞庭","洞庭湖","岳州","巴陵","君山","岳阳"],
    modernName: '湖南省岳阳市岳阳楼',
    province: '湖南省',
    region: '湘北湖区',
    lng: 113.0956,
    lat: 29.3834,
    category: 'landmark',
    landform: '洞庭湖东岸、岳阳古城西门楼阁',
    climate: '水天一色，气蒸云梦泽，波撼岳阳城',
    sceneryTheme: 'lake',
  },
  {
    id: 'dongting-lake', name: '洞庭湖', ancientNames: ['洞庭', '洞庭湖'],
    relatedNames: ['岳阳楼', '君山', '岳阳'],
    modernName: '湖南省洞庭湖湖区', province: '湖南省', region: '湘北湖区',
    lng: 112.95, lat: 29.31, category: 'water',
    landform: '长江中游大型通江湖泊平原', climate: '湖面开阔，水天相接',
    sceneryTheme: 'lake', scenicQuery: '洞庭湖',
    // Lake reference coordinate: https://en.wikipedia.org/wiki/Dongting_Lake
    locationNote: '湖区示意落点，用于浏览洞庭湖；不代表岳阳楼或具体码头的位置。',
  },
  {
    id: 'changsha-xiaoxiang',
    name: '潇湘长沙',
    ancientNames: ["长沙","潭州"],
    relatedNames: ["岳麓山","橘子洲","潇湘","湘江","衡阳","衡山","南岳"],
    modernName: '湖南省长沙市',
    province: '湖南省',
    region: '潇湘流域',
    lng: 112.9388,
    lat: 28.2282,
    category: 'city',
    landform: '湘江河谷与丘陵山地',
    climate: '湿润多烟雨，秋霜枫林尽染',
    sceneryTheme: 'lake',
  },
  {
    id: 'lushan-jiujiang',
    name: '庐山',
    ancientNames: ["庐山","匡庐"],
    relatedNames: ["香炉峰","五老峰","琵琶亭"],
    modernName: '江西省九江市庐山',
    province: '江西省',
    region: '赣北长江南岸',
    lng: 115.9896,
    lat: 29.5632,
    category: 'mountain',
    landform: '地垒式断块名山，飞瀑云海广布',
    climate: '山地垂直气候明显，云雾缭绕、瀑布丰沛',
    sceneryTheme: 'mountain',
  },
  {
    id: 'tengwang-pavilion',
    name: '滕王阁',
    ancientNames: ["滕王阁"],
    relatedNames: ["洪都","豫章","南昌","赣江"],
    modernName: '江西省南昌市滕王阁',
    province: '江西省',
    region: '赣江流域',
    lng: 115.8812,
    lat: 28.6815,
    category: 'landmark',
    landform: '赣江东岸冲积平原',
    climate: '秋日天高水阔，落霞孤鹜齐飞',
    sceneryTheme: 'lake',
  },
  {
    id: 'chengdu-caotang',
    name: '成都锦官城',
    ancientNames: ["锦官城","锦城","益州","成都","蜀都"],
    relatedNames: ["浣花溪","杜甫草堂","锦江","万里桥"],
    modernName: '四川省成都市',
    province: '四川省',
    region: '天府巴蜀',
    lng: 104.0668,
    lat: 30.5728,
    category: 'city',
    landform: '成都冲积平原，西望岷山雪岭',
    climate: '盆地湿润多夜雨，春雨润物细无声',
    sceneryTheme: 'jiangnan',
  },
  {
    id: 'emei-mountain',
    name: '峨眉山',
    ancientNames: ["峨眉山","峨眉"],
    relatedNames: ["青衣江","平羌","嘉州","乐山"],
    modernName: '四川省乐山市峨眉山',
    province: '四川省',
    region: '川西山地',
    lng: 103.3347,
    lat: 29.5245,
    category: 'mountain',
    landform: '四川盆地西南缘高山，半轮秋月映江',
    climate: '高海拔多云海清月，江峡澄净',
    sceneryTheme: 'mountain',
  },
  {
    id: 'shudao-jianmen',
    name: '蜀道剑门关',
    ancientNames: ["剑门关","剑门","剑阁"],
    relatedNames: ["蜀道","秦蜀古道","巴山","广元"],
    modernName: '四川省广元市剑阁县剑门关',
    province: '四川省',
    region: '秦巴山地',
    lng: 105.5675,
    lat: 32.1955,
    category: 'frontier',
    landform: '秦巴险峻断崖峡谷与古栈道',
    climate: '山高谷深、多秋雨雾霭',
    sceneryTheme: 'gorge',
  },

  // 关中、中原与齐鲁
  {
    id: 'changan-xian',
    name: '长安',
    ancientNames: ["长安","京兆","西京","西安"],
    relatedNames: ["帝京","曲江","乐游原","慈恩寺","大雁塔","杏园","灞桥","灞陵"],
    modernName: '陕西省西安市',
    province: '陕西省',
    region: '关中平原',
    lng: 108.9402,
    lat: 34.3416,
    category: 'city',
    landform: '八百里秦川关中盆地，南倚秦岭、北临渭水',
    climate: '暖温带半湿润气候，春风得意、秋高气爽',
    sceneryTheme: 'capital',
  },
  {
    id: 'weicheng-xianyang',
    name: '渭城',
    ancientNames: ["渭城","咸阳"],
    relatedNames: ["渭水","渭河","咸阳桥"],
    modernName: '陕西省咸阳市渭城区',
    province: '陕西省',
    region: '关中丝路起点',
    lng: 108.7089,
    lat: 34.3296,
    category: 'city',
    landform: '渭河北岸台地，唐代西出长安第一驿站',
    climate: '春日朝雨轻尘，客舍柳色清新',
    sceneryTheme: 'capital',
  },
  {
    id: 'zhongnan-mountain',
    name: '终南山',
    ancientNames: ["终南山","终南"],
    relatedNames: ["南山","秦岭","太白山","蓝田","辋川","骊山","华清宫"],
    modernName: '陕西省西安市秦岭终南山',
    province: '陕西省',
    region: '秦岭北麓',
    lng: 108.9652,
    lat: 34.0124,
    category: 'mountain',
    landform: '中国南北地理分界线秦岭主脉，峰峦雄奇',
    climate: '山间松风清泉、阴晴异态，秋夜明月照松林',
    sceneryTheme: 'mountain',
  },
  {
    id: 'huashan',
    name: '华山',
    ancientNames: ["华山","西岳","太华山"],
    relatedNames: ["潼关"],
    modernName: '陕西省渭南市华阴市华山',
    province: '陕西省',
    region: '关中东门',
    lng: 110.0892,
    lat: 34.4785,
    category: 'mountain',
    landform: '花岗岩绝壁奇峰',
    climate: '高峻风烈，云海险峰',
    sceneryTheme: 'mountain',
  },
  {
    id: 'guanqu-tower',
    name: '鹳雀楼',
    ancientNames: ["鹳雀楼"],
    relatedNames: ["蒲州","永济","河中"],
    modernName: '山西省运城市永济市鹳雀楼',
    province: '山西省',
    region: '黄河中游',
    lng: 110.2958,
    lat: 34.8439,
    category: 'landmark',
    landform: '黄河东岸台地，背倚中条山、面向奔腾黄河',
    climate: '视野开阔，白日依山尽、黄河入海流',
    sceneryTheme: 'capital',
  },
  {
    id: 'luoyang',
    name: '洛阳',
    ancientNames: ["洛阳","东都","神都","洛城"],
    relatedNames: ["洛水","天津桥","龙门","邙山"],
    modernName: '河南省洛阳市',
    province: '河南省',
    region: '中原河洛',
    lng: 112.454,
    lat: 34.6197,
    category: 'city',
    landform: '伊洛河谷盆地，群山环抱',
    climate: '四季分明，春花牡丹盛放、秋风笛韵悠长',
    sceneryTheme: 'capital',
  },
  {
    id: 'bianliang-kaifeng',
    name: '汴京',
    ancientNames: ["汴京","汴梁","东京","大梁","开封"],
    relatedNames: ["陈留"],
    modernName: '河南省开封市',
    province: '河南省',
    region: '中原腹地',
    lng: 114.3076,
    lat: 34.7973,
    category: 'city',
    landform: '黄河下游冲积平原与汴河水运枢纽',
    climate: '温带季风气候，市井繁华',
    sceneryTheme: 'capital',
  },
  {
    id: 'taishan',
    name: '泰山',
    ancientNames: ["泰山","东岳","岱宗","岱岳"],
    relatedNames: ["齐鲁","泰安"],
    modernName: '山东省泰安市泰山',
    province: '山东省',
    region: '齐鲁大地',
    lng: 117.1066,
    lat: 36.2562,
    category: 'mountain',
    landform: '华北平原东缘拔地而起的雄伟断块山',
    climate: '登顶一览众山小，云海日出壮阔',
    sceneryTheme: 'mountain',
  },
  {
    id: 'youzhou-beijing',
    name: '幽州',
    ancientNames: ["幽州","蓟城","燕京","北京"],
    relatedNames: ["幽州台","渔阳"],
    modernName: '北京市',
    province: '北京市',
    region: '华北燕山南麓',
    lng: 116.4074,
    lat: 39.9042,
    category: 'city',
    landform: '华北平原北端与燕山山前过渡带',
    climate: '高爽苍茫，登台望远天地悠悠',
    sceneryTheme: 'capital',
  },

  // 河西走廊与西域边塞
  {
    id: 'liangzhou-wuwei',
    name: '凉州',
    ancientNames: ["凉州","武威","姑臧"],
    relatedNames: ["河西","河西走廊","祁连山"],
    modernName: '甘肃省武威市',
    province: '甘肃省',
    region: '河西走廊',
    lng: 102.638,
    lat: 37.9283,
    category: 'city',
    landform: '祁连山雪水绿洲与戈壁廊道',
    climate: '温带大陆性干旱气候，沙场苍凉、昼夜温差大',
    sceneryTheme: 'frontier',
  },
  {
    id: 'yangguan',
    name: '阳关',
    ancientNames: ['阳关', '阳关故址', '寿昌城'],
    modernName: '甘肃省敦煌市阳关遗址',
    province: '甘肃省',
    region: '河西西端丝路关隘',
    lng: 94.0604,
    lat: 39.9206,
    category: 'frontier',
    landform: '敦煌西南戈壁绿洲关隘，丝绸之路南道咽喉',
    climate: '极端干旱，西出阳关即茫茫大漠戈壁',
    sceneryTheme: 'frontier',
  },
  {
    id: 'yumenguan',
    name: '玉门关',
    ancientNames: ["玉门关","玉门","玉关"],
    relatedNames: ["敦煌","沙州"],
    modernName: '甘肃省敦煌市玉门关遗址',
    province: '甘肃省',
    region: '河西走廊西端',
    lng: 93.8641,
    lat: 40.3536,
    category: 'frontier',
    landform: '疏勒河畔荒漠戈壁夯土关城',
    climate: '深居内陆，季风难至，春风不度、荒凉辽阔',
    sceneryTheme: 'frontier',
  },
  {
    id: 'juyan-frontier',
    name: '居延塞外',
    ancientNames: ["居延","居延海"],
    relatedNames: ["萧关","边塞","大漠","长河","塞上","银川","灵州"],
    modernName: '宁夏/内蒙古交界黄河边塞与居延地区',
    province: '宁夏回族自治区',
    region: '西北黄河边塞',
    lng: 106.2309,
    lat: 38.4872,
    category: 'frontier',
    landform: '黄河上游冲积平原紧邻腾格里大漠戈壁',
    climate: '天高风劲、日落浑圆，大漠孤烟直上云霄',
    sceneryTheme: 'frontier',
  },
  {
    id: 'luntai-xinjiang',
    name: '轮台天山',
    ancientNames: ["轮台"],
    relatedNames: ["天山","北庭","交河","楼兰","安西","龟兹","瀚海","伊州"],
    modernName: '新疆维吾尔自治区天山南北古丝路',
    province: '新疆维吾尔自治区',
    region: '西域边塞',
    lng: 84.2485,
    lat: 41.7765,
    category: 'mountain',
    landform: '天山雪峰与戈壁瀚海',
    climate: '风雪早至、北风卷地，八月即飞雪',
    sceneryTheme: 'frontier',
  },
  {
    id: 'yinshan-frontier',
    name: '阴山',
    ancientNames: ["阴山"],
    relatedNames: ["敕勒川","龙城","受降城","单于台","云中","大同"],
    modernName: '内蒙古自治区阴山山脉',
    province: '内蒙古自治区',
    region: '北方草原塞外',
    lng: 110.8,
    lat: 41.0,
    category: 'mountain',
    landform: '草原与农耕交错带山脉',
    climate: '苍穹辽阔、风吹草低、边风凛冽',
    sceneryTheme: 'frontier',
  },

  // 岭南与西南
  {
    id: 'guilin-lijiang',
    name: '桂林漓江',
    ancientNames: ["漓江","桂水"],
    relatedNames: ["桂林","桂州"],
    modernName: '广西壮族自治区桂林市漓江',
    province: '广西壮族自治区',
    region: '岭南喀斯特山水',
    lng: 110.2991,
    lat: 25.2742,
    category: 'water',
    landform: '喀斯特峰林与碧绿江流',
    climate: '温热湿润，江作青罗带，山如碧玉簪',
    sceneryTheme: 'mountain',
  },
  {
    id: 'yongzhou-xiaoshui',
    name: '永州潇水',
    ancientNames: ["永州","零陵"],
    relatedNames: ["潇水","愚溪","西山"],
    modernName: '湖南省永州市零陵区（潇湘合流处）',
    province: '湖南省',
    region: '潇湘山水',
    lng: 111.6134,
    lat: 26.4203,
    category: 'water',
    landform: '湘南丘陵与潇水清流、幽壑深潭',
    climate: '湿润多雨，冬雪清寒，柳宗元贬谪十年写就《江雪》与《永州八记》',
    sceneryTheme: 'mountain',
  },
  {
    id: 'liuzhou-liujiang',
    name: '柳州柳江',
    ancientNames: ["柳州"],
    relatedNames: ["龙城","柳江","柳州城楼","鹅山"],
    modernName: '广西壮族自治区柳州市柳江沿岸',
    province: '广西壮族自治区',
    region: '桂中喀斯特山水',
    lng: 109.4281,
    lat: 24.3264,
    category: 'water',
    landform: '柳江曲折绕城与喀斯特孤峰丘陵',
    climate:
      '亚热带湿润气候，春雨丰沛、山瘴林密，柳宗元晚年任柳州刺史写就《登柳州城楼寄漳汀封连四州》',
    sceneryTheme: 'mountain',
  },
  {
    id: 'guangzhou-lingnan',
    name: '岭南广州',
    ancientNames: ["广府","番禺","广州"],
    relatedNames: ["岭南"],
    modernName: '广东省广州市',
    province: '广东省',
    region: '岭南珠江三角洲',
    lng: 113.2644,
    lat: 23.1291,
    category: 'city',
    landform: '珠江三角洲与低山丘陵',
    climate: '终年温暖湿润，四季常绿、荔枝丰饶',
    sceneryTheme: 'jiangnan',
  },
{"id":"hangzhou-city","name":"杭州","ancientNames":["杭州","钱塘","临安","余杭"],"modernName":"浙江省杭州市","province":"浙江省","region":"江南吴越","lng":120.15,"lat":30.28,"category":"city","landform":"","climate":"","sceneryTheme":"lake"},
{"id":"xuancheng-city","name":"宣州","ancientNames":["宣州","宣城"],"modernName":"安徽省宣城市","province":"安徽省","region":"皖南","lng":118.76,"lat":30.94,"category":"city","landform":"","climate":"","sceneryTheme":"mountain"},
{"id":"chuzhou-city","name":"滁州","ancientNames":["滁州"],"modernName":"安徽省滁州市","province":"安徽省","region":"江淮","lng":118.32,"lat":32.3,"category":"city","landform":"","climate":"","sceneryTheme":"mountain"},
{"id":"jiujiang-city","name":"浔阳","ancientNames":["浔阳","寻阳","江州","九江"],"modernName":"江西省九江市一带","province":"江西省","region":"赣北","lng":116,"lat":29.71,"category":"city","landform":"","climate":"","sceneryTheme":"jiangnan"},
{"id":"jiangxia-city","name":"江夏","ancientNames":["江夏","武昌","武汉"],"modernName":"湖北省武汉市一带","province":"湖北省","region":"荆楚","lng":114.3,"lat":30.59,"category":"city","landform":"","climate":"","sceneryTheme":"lake"},
{"id":"huizhou-city","name":"惠州","ancientNames":["惠州"],"modernName":"广东省惠州市一带","province":"广东省","region":"岭南","lng":114.42,"lat":23.11,"category":"city","landform":"","climate":"","sceneryTheme":"jiangnan"},
{"id":"danzhou-city","name":"儋州","ancientNames":["儋州"],"modernName":"海南省儋州市","province":"海南省","region":"海南岛","lng":109.5763,"lat":19.5175,"category":"city","landform":"","climate":"","sceneryTheme":"frontier"},
{"id":"chaozhou-city","name":"潮州","ancientNames":["潮州"],"modernName":"广东省潮州市","province":"广东省","region":"韩江","lng":116.62,"lat":23.66,"category":"city","landform":"","climate":"","sceneryTheme":"jiangnan"},
{"id":"dangtu-city","name":"当涂","ancientNames":["当涂"],"modernName":"安徽省马鞍山市当涂县","province":"安徽省","region":"皖江","lng":118.49,"lat":31.57,"category":"city","landform":"","climate":"","sceneryTheme":"lake"},
{"id":"meishan-city","name":"眉山","ancientNames":["眉山"],"modernName":"四川省眉山市","province":"四川省","region":"岷江","lng":103.85,"lat":30.08,"category":"city","landform":"","climate":"","sceneryTheme":"jiangnan"},
{"id":"nanchang-city","name":"洪都","ancientNames":["洪都","豫章","南昌"],"modernName":"江西省南昌市","province":"江西省","region":"赣鄱","lng":115.86,"lat":28.68,"category":"city","landform":"","climate":"","sceneryTheme":"lake"},
{"id":"fengjie-city","name":"夔州","ancientNames":["夔州","奉节"],"modernName":"重庆市奉节县一带","province":"重庆市","region":"三峡","lng":109.46,"lat":31.02,"category":"city","landform":"","climate":"","sceneryTheme":"gorge"},
{"id":"yueyang-city","name":"岳州","ancientNames":["岳州","巴陵","岳阳"],"modernName":"湖南省岳阳市","province":"湖南省","region":"洞庭","lng":113.13,"lat":29.36,"category":"city","landform":"","climate":"","sceneryTheme":"lake"},
{"id":"lumen-mountain","name":"鹿门山","ancientNames":["鹿门山"],"modernName":"湖北省襄阳市鹿门山","province":"湖北省","region":"汉江","lng":112.24,"lat":31.88,"category":"mountain","landform":"","climate":"","sceneryTheme":"mountain"},
{"id":"tianmen-mountain","name":"天门山","ancientNames":["天门山"],"modernName":"安徽省马鞍山市当涂县与芜湖市长江两岸","province":"安徽省","region":"长江下游","lng":118.36,"lat":31.65,"category":"mountain","landform":"","climate":"","sceneryTheme":"gorge"},
{"id":"huangzhou-city","name":"黄州","ancientNames":["黄州","黄冈"],"modernName":"湖北省黄冈市","province":"湖北省","region":"鄂东","lng":114.87,"lat":30.45,"category":"city","landform":"","climate":"","sceneryTheme":"lake"},
{"id":"guilin-city","name":"桂州","ancientNames":["桂州","桂林"],"modernName":"广西壮族自治区桂林市","province":"广西壮族自治区","region":"桂北","lng":110.3,"lat":25.27,"category":"city","landform":"","climate":"","sceneryTheme":"mountain"},
{"id":"dunhuang-city","name":"沙州","ancientNames":["沙州","敦煌"],"modernName":"甘肃省敦煌市","province":"甘肃省","region":"河西","lng":94.66,"lat":40.14,"category":"city","landform":"","climate":"","sceneryTheme":"frontier"},
{"id":"leshan-city","name":"嘉州","ancientNames":["嘉州","乐山"],"modernName":"四川省乐山市","province":"四川省","region":"川西","lng":103.77,"lat":29.55,"category":"city","landform":"","climate":"","sceneryTheme":"mountain"}
];


/** Nearby reference points are explicit local associations, not equivalent place names. */
const NEARBY_REFERENCE_NAMES: Readonly<Record<string, readonly string[]>> = {
  'gusu-suzhou': ['姑苏台'], 'jinling-nanjing': ['石头城', '冶城'],
  qinhuai: ['乌衣巷', '朱雀桥', '桃叶渡', '凤凰台'],
  'guangling-yangzhou': ['二十四桥', '瘦西湖'],
  'jingkou-zhenjiang': ['北固山', '北固楼', '金山', '甘露寺'],
  'hangzhou-xihu': ['孤山', '白堤', '苏堤'],
  'shaoxing-kuaiji': ['镜湖', '鉴湖', '兰亭', '若耶溪'],
  'xuancheng-jingting': ['谢朓楼', '宛溪'], 'chuzhou-zuiweng': ['醉翁亭'],
  'baidi-city': ['白帝山', '瞿塘峡'], 'xiangyang-lumen': ['岘山'],
  'dongting-yueyang': ['君山'],
  'changsha-xiaoxiang': ['岳麓山', '橘子洲'],
  'lushan-jiujiang': ['香炉峰', '五老峰'], 'jiujiang-city': ['琵琶亭'],
  'chengdu-caotang': ['浣花溪', '杜甫草堂', '锦江', '万里桥'],
  'changan-xian': ['曲江', '乐游原', '慈恩寺', '大雁塔', '杏园', '灞桥', '灞陵'],
  'weicheng-xianyang': ['咸阳桥'], 'yongzhou-xiaoshui': ['潇水', '愚溪'],
  'liuzhou-liujiang': ['柳江', '柳州城楼', '鹅山'],
};
export const POETRY_GEO_LANDMARKS: readonly GeoLandmarkEntry[] = [
  ...BASE_GEO_LANDMARKS,
  ...BASE_GEO_LANDMARKS.flatMap(reference =>
    (NEARBY_REFERENCE_NAMES[reference.id] ?? []).map(name => ({
      ...reference, id: 'nearby-' + reference.id + '-' + name,
      name, ancientNames: [name], relatedNames: [],
      modernName: reference.modernName + '附近（参考落点）',
      category: 'landmark' as const, scenicQuery: reference.name,
      referenceLandmarkId: reference.id,
      locationNote: '附近参考：' + reference.name + '。地图使用附近参考落点，保留原地名「' + name + '」，并非原址精确坐标。',
    })),
  ),
];

/** Standard provincial, prefecture-level municipal & historic county fallback coordinates (WGS84 / DataV). */
export const CHINA_ADMIN_COORDS: Readonly<
  Record<
    string,
    { lng: number; lat: number; province: string; region: string; theme: SceneryTheme }
  >
> = {
  ...(importedChinaAdminCoords as Readonly<
    Record<
      string,
      { lng: number; lat: number; province: string; region: string; theme: SceneryTheme }
    >
  >),
  滁州: { lng:118.32, lat:32.3, province:'安徽省', region:'江淮', theme:'mountain' },
  奉节: { lng:109.46, lat:31.02, province:'重庆市', region:'三峡', theme:'gorge' },
  永济: { lng:110.45, lat:34.87, province:'山西省', region:'河东', theme:'capital' },
  泰安: { lng:117.09, lat:36.2, province:'山东省', region:'齐鲁', theme:'mountain' },
  衡阳: { lng:112.57, lat:26.89, province:'湖南省', region:'湘南', theme:'lake' },
  广元: { lng:105.84, lat:32.44, province:'四川省', region:'蜀北', theme:'mountain' },
  儋州: { lng: 109.5763, lat: 19.5175, province: '海南省', region: '海南岛', theme: 'frontier' },
  惠州: { lng: 114.42, lat: 23.11, province: '广东省', region: '岭南', theme: 'jiangnan' },
  潮州: { lng: 116.62, lat: 23.66, province: '广东省', region: '韩江流域', theme: 'jiangnan' },
  眉山: { lng: 103.85, lat: 30.08, province: '四川省', region: '岷江流域', theme: 'jiangnan' },
  当涂: { lng: 118.49, lat: 31.57, province: '安徽省', region: '皖江', theme: 'lake' },
  黄冈: { lng: 114.87, lat: 30.45, province: '湖北省', region: '鄂东', theme: 'lake' },
  池州: { lng: 117.49, lat: 30.66, province: '安徽省', region: '皖江', theme: 'mountain' },
  建德: { lng: 119.28, lat: 29.48, province: '浙江省', region: '浙西', theme: 'lake' },
  诸城: { lng: 119.4167, lat: 35.9931, province: '山东省', region: '齐鲁', theme: 'capital' },
  三台: { lng: 105.09, lat: 31.09, province: '四川省', region: '四川盆地', theme: 'mountain' },
  北京: { lng: 116.41, lat: 39.9, province: '北京市', region: '华北', theme: 'capital' },
  天津: { lng: 117.2, lat: 39.08, province: '天津市', region: '华北', theme: 'lake' },
  上海: { lng: 121.47, lat: 31.23, province: '上海市', region: '江南', theme: 'jiangnan' },
  重庆: { lng: 106.55, lat: 29.56, province: '重庆市', region: '巴蜀', theme: 'gorge' },
  河北: { lng: 114.51, lat: 38.04, province: '河北省', region: '燕赵', theme: 'capital' },
  石家庄: { lng: 114.51, lat: 38.04, province: '河北省', region: '燕赵', theme: 'capital' },
  邯郸: { lng: 114.49, lat: 36.61, province: '河北省', region: '燕赵', theme: 'capital' },
  山西: { lng: 112.55, lat: 37.87, province: '山西省', region: '三晋', theme: 'mountain' },
  太原: { lng: 112.55, lat: 37.87, province: '山西省', region: '三晋', theme: 'mountain' },
  长治: { lng: 113.12, lat: 36.2, province: '山西省', region: '上党三晋', theme: 'mountain' },
  运城: { lng: 111.01, lat: 35.03, province: '山西省', region: '河东', theme: 'capital' },
  大同: { lng: 113.3, lat: 40.08, province: '山西省', region: '塞北', theme: 'frontier' },
  内蒙古: {
    lng: 111.75,
    lat: 40.84,
    province: '内蒙古自治区',
    region: '塞外草原',
    theme: 'frontier',
  },
  辽宁: { lng: 123.43, lat: 41.8, province: '辽宁省', region: '辽东', theme: 'frontier' },
  吉林: { lng: 125.32, lat: 43.82, province: '吉林省', region: '东北', theme: 'mountain' },
  黑龙江: { lng: 126.53, lat: 45.8, province: '黑龙江省', region: '东北', theme: 'frontier' },
  江苏: { lng: 118.8, lat: 32.06, province: '江苏省', region: '江南', theme: 'jiangnan' },
  苏州: { lng: 120.59, lat: 31.3, province: '江苏省', region: '江南', theme: 'jiangnan' },
  南京: { lng: 118.8, lat: 32.06, province: '江苏省', region: '江南', theme: 'jiangnan' },
  扬州: { lng: 119.41, lat: 32.39, province: '江苏省', region: '江淮', theme: 'jiangnan' },
  瓜洲渡: { lng: 119.376, lat: 32.253, province: '江苏省', region: '江淮运河渡口', theme: 'jiangnan' },
  瓜洲: { lng: 119.376, lat: 32.253, province: '江苏省', region: '江淮运河渡口', theme: 'jiangnan' },
  镇江: { lng: 119.45, lat: 32.2, province: '江苏省', region: '江南', theme: 'jiangnan' },
  无锡: { lng: 120.31, lat: 31.49, province: '江苏省', region: '江南', theme: 'jiangnan' },
  常州: { lng: 119.97, lat: 31.81, province: '江苏省', region: '江南', theme: 'jiangnan' },
  南通: { lng: 120.89, lat: 31.98, province: '江苏省', region: '江海', theme: 'jiangnan' },
  淮安: { lng: 119.02, lat: 33.61, province: '江苏省', region: '江淮', theme: 'jiangnan' },
  泰州: { lng: 119.92, lat: 32.46, province: '江苏省', region: '江淮', theme: 'jiangnan' },
  徐州: { lng: 117.28, lat: 34.2, province: '江苏省', region: '淮海', theme: 'capital' },
  浙江: { lng: 120.15, lat: 30.28, province: '浙江省', region: '江南吴越', theme: 'jiangnan' },
  杭州: { lng: 120.15, lat: 30.28, province: '浙江省', region: '江南吴越', theme: 'lake' },
  绍兴: { lng: 120.58, lat: 30.03, province: '浙江省', region: '浙东', theme: 'jiangnan' },
  嘉兴: { lng: 120.76, lat: 30.75, province: '浙江省', region: '江南', theme: 'jiangnan' },
  湖州: { lng: 120.09, lat: 30.89, province: '浙江省', region: '江南', theme: 'jiangnan' },
  宁波: { lng: 121.55, lat: 29.87, province: '浙江省', region: '浙东沿海', theme: 'lake' },
  温州: { lng: 120.7, lat: 28.0, province: '浙江省', region: '浙南山水', theme: 'mountain' },
  安徽: { lng: 117.23, lat: 31.82, province: '安徽省', region: '江淮皖南', theme: 'mountain' },
  合肥: { lng: 117.23, lat: 31.82, province: '安徽省', region: '江淮', theme: 'jiangnan' },
  黄山: { lng: 118.34, lat: 29.71, province: '安徽省', region: '皖南', theme: 'mountain' },
  宣城: { lng: 118.76, lat: 30.94, province: '安徽省', region: '皖南', theme: 'mountain' },
  安庆: { lng: 117.06, lat: 30.54, province: '安徽省', region: '皖江', theme: 'lake' },
  福建: { lng: 119.3, lat: 26.08, province: '福建省', region: '八闽', theme: 'mountain' },
  福州: { lng: 119.3, lat: 26.08, province: '福建省', region: '八闽', theme: 'lake' },
  泉州: { lng: 118.68, lat: 24.87, province: '福建省', region: '闽南', theme: 'lake' },
  江西: { lng: 115.86, lat: 28.68, province: '江西省', region: '赣鄱', theme: 'mountain' },
  南昌: { lng: 115.86, lat: 28.68, province: '江西省', region: '赣鄱', theme: 'lake' },
  九江: { lng: 116.0, lat: 29.71, province: '江西省', region: '赣北', theme: 'mountain' },
  上饶: { lng: 117.94, lat: 28.45, province: '江西省', region: '赣东', theme: 'mountain' },
  山东: { lng: 117.12, lat: 36.65, province: '山东省', region: '齐鲁', theme: 'mountain' },
  济南: { lng: 117.12, lat: 36.65, province: '山东省', region: '齐鲁', theme: 'lake' },
  曲阜: { lng: 116.99, lat: 35.58, province: '山东省', region: '齐鲁', theme: 'capital' },
  烟台: { lng: 121.45, lat: 37.46, province: '山东省', region: '胶东', theme: 'lake' },
  河南: { lng: 113.63, lat: 34.75, province: '河南省', region: '中原', theme: 'capital' },
  中原: { lng: 113.63, lat: 34.75, province: '河南省', region: '中原', theme: 'capital' },
  郑州: { lng: 113.63, lat: 34.75, province: '河南省', region: '中原', theme: 'capital' },
  洛阳: { lng: 112.45, lat: 34.62, province: '河南省', region: '河洛', theme: 'capital' },
  开封: { lng: 114.31, lat: 34.8, province: '河南省', region: '中原', theme: 'capital' },
  南阳: { lng: 112.53, lat: 32.99, province: '河南省', region: '宛洛', theme: 'mountain' },
  湖北: { lng: 114.3, lat: 30.59, province: '湖北省', region: '荆楚', theme: 'lake' },
  武汉: { lng: 114.3, lat: 30.59, province: '湖北省', region: '荆楚', theme: 'lake' },
  襄阳: { lng: 112.12, lat: 32.01, province: '湖北省', region: '汉江', theme: 'jiangnan' },
  荆州: { lng: 112.24, lat: 30.34, province: '湖北省', region: '荆楚', theme: 'lake' },
  宜昌: { lng: 111.29, lat: 30.69, province: '湖北省', region: '三峡', theme: 'gorge' },
  湖南: { lng: 112.94, lat: 28.23, province: '湖南省', region: '潇湘', theme: 'lake' },
  长沙: { lng: 112.94, lat: 28.23, province: '湖南省', region: '潇湘', theme: 'lake' },
  岳阳: { lng: 113.13, lat: 29.36, province: '湖南省', region: '洞庭', theme: 'lake' },
  永州: { lng: 111.61, lat: 26.42, province: '湖南省', region: '潇湘', theme: 'mountain' },
  广东: { lng: 113.26, lat: 23.13, province: '广东省', region: '岭南', theme: 'jiangnan' },
  广州: { lng: 113.26, lat: 23.13, province: '广东省', region: '岭南', theme: 'jiangnan' },
  广西: { lng: 108.37, lat: 22.82, province: '广西壮族自治区', region: '岭南', theme: 'mountain' },
  桂林: {
    lng: 110.3,
    lat: 25.27,
    province: '广西壮族自治区',
    region: '桂北山水',
    theme: 'mountain',
  },
  柳州: {
    lng: 109.43,
    lat: 24.33,
    province: '广西壮族自治区',
    region: '桂中山水',
    theme: 'mountain',
  },
  海南: { lng: 110.2, lat: 20.04, province: '海南省', region: '天涯海角', theme: 'lake' },
  四川: { lng: 104.07, lat: 30.57, province: '四川省', region: '巴蜀', theme: 'mountain' },
  成都: { lng: 104.07, lat: 30.57, province: '四川省', region: '巴蜀', theme: 'jiangnan' },
  乐山: { lng: 103.77, lat: 29.55, province: '四川省', region: '川西', theme: 'mountain' },
  绵阳: { lng: 104.68, lat: 31.47, province: '四川省', region: '蜀北', theme: 'mountain' },
  贵州: { lng: 106.63, lat: 26.65, province: '贵州省', region: '黔贵', theme: 'mountain' },
  云南: { lng: 102.83, lat: 24.88, province: '云南省', region: '彩云之南', theme: 'mountain' },
  西藏: { lng: 91.17, lat: 29.65, province: '西藏自治区', region: '雪域高原', theme: 'mountain' },
  陕西: { lng: 108.94, lat: 34.34, province: '陕西省', region: '关中三秦', theme: 'capital' },
  西安: { lng: 108.94, lat: 34.34, province: '陕西省', region: '关中', theme: 'capital' },
  咸阳: { lng: 108.71, lat: 34.33, province: '陕西省', region: '关中', theme: 'capital' },
  宝鸡: { lng: 107.24, lat: 34.36, province: '陕西省', region: '关中西部', theme: 'frontier' },
  大散关: { lng: 107.018, lat: 34.267, province: '陕西省', region: '秦蜀咽喉', theme: 'frontier' },
  散关: { lng: 107.018, lat: 34.267, province: '陕西省', region: '秦蜀咽喉', theme: 'frontier' },
  渭南: { lng: 109.51, lat: 34.5, province: '陕西省', region: '关中东部', theme: 'mountain' },
  汉中: { lng: 107.02, lat: 33.07, province: '陕西省', region: '汉中盆地', theme: 'mountain' },
  延安: { lng: 109.49, lat: 36.59, province: '陕西省', region: '陕北', theme: 'frontier' },
  甘肃: { lng: 103.83, lat: 36.06, province: '甘肃省', region: '陇右河西', theme: 'frontier' },
  兰州: { lng: 103.83, lat: 36.06, province: '甘肃省', region: '陇右', theme: 'frontier' },
  敦煌: { lng: 94.66, lat: 40.14, province: '甘肃省', region: '河西走廊', theme: 'frontier' },
  酒泉: { lng: 98.49, lat: 39.73, province: '甘肃省', region: '河西走廊', theme: 'frontier' },
  武威: { lng: 102.64, lat: 37.93, province: '甘肃省', region: '河西走廊', theme: 'frontier' },
  青海: { lng: 101.78, lat: 36.62, province: '青海省', region: '青藏高原', theme: 'frontier' },
  宁夏: {
    lng: 106.23,
    lat: 38.49,
    province: '宁夏回族自治区',
    region: '塞上江南',
    theme: 'frontier',
  },
  新疆: { lng: 87.62, lat: 43.83, province: '新疆维吾尔自治区', region: '西域', theme: 'frontier' },
  台湾: { lng: 121.56, lat: 25.03, province: '台湾省', region: '东南海岛', theme: 'lake' },
  香港: { lng: 114.17, lat: 22.32, province: '香港特别行政区', region: '岭南', theme: 'lake' },
  澳门: { lng: 113.54, lat: 22.2, province: '澳门特别行政区', region: '岭南', theme: 'lake' },
};

function cleanName(text: string): string {
  return text.replace(/[\s，。、·（）()]/gu, '').trim();
}

export interface GeoAnchorMatch {
  readonly lng: number;
  readonly lat: number;
  readonly province: string;
  readonly region: string;
  readonly coordSource: 'gazetteer' | 'admin-fallback';
  readonly sceneryTheme: SceneryTheme;
  readonly defaultImage?: string;
  readonly landmark?: GeoLandmarkEntry;
  readonly locationNote?: string;
}


/** Historical urban seats are approximate city anchors, distinct from nearby scenic sites. */
export const HISTORICAL_CITY_NAMES: Readonly<Record<string, string>> = {
  广陵: '扬州', 润州: '镇江', 钱塘: '杭州', 临安: '杭州', 吴郡: '苏州',
  浔阳: '九江', 寻阳: '九江', 江州: '九江', 江夏: '武汉', 武昌: '武汉',
  锦官城: '成都', 夷陵: '宜昌', 黄州: '黄冈', 密州: '诸城', 梓州: '三台',
  宣州: '宣城', 睦州: '建德', 潭州: '长沙', 京兆: '西安',
  洪都: '南昌', 豫章: '南昌', 嘉州: '乐山', 沙州: '敦煌',
  岳州: '岳阳', 巴陵: '岳阳', 桂州: '桂林', 夔州: '奉节',
  蒲州: '永济', 河中: '永济', 云中: '大同',
  // 建安 / 魏晋 / 齐鲁 / 中原 / 燕赵 / 三晋 / 古九州
  冀州: '衡水', 豫州: '洛阳', 司州: '洛阳', 交州: '南宁',
  邺城: '临漳', 邺都: '临漳', 许都: '许昌', 颍川: '许昌', 谯郡: '亳州', 谯县: '亳州',
  陈郡: '淮阳', 陈州: '淮阳', 陈留: '开封', 宛城: '南阳', 沛郡: '沛县', 下邳: '邳州',
  东郡: '濮阳', 河内: '焦作', 弘农: '三门峡', 汝南: '驻马店', 梁国: '商丘', 济阴: '菏泽',
  齐州: '济南', 历下: '济南', 齐郡: '淄博', 济州: '济宁', 任城: '济宁', 鲁郡: '曲阜',
  郓州: '东平', 曹州: '菏泽', 濮州: '鄄城', 博州: '聊城', 登州: '蓬莱', 胶东: '烟台',
  沂州: '临沂', 琅琊: '临沂', 琅邪: '临沂', 东海郡: '连云港', 海州: '连云港', 泰山郡: '泰安',
  汴州: '开封', 汴梁: '开封', 汴京: '开封', 东京: '开封', 大梁: '开封',
  东都: '洛阳', 神都: '洛阳', 汝州: '平顶山', 颍州: '阜阳', 宋州: '商丘', 睢阳: '商丘',
  相州: '安阳', 魏州: '大名', 滑州: '滑县', 卫州: '新乡', 怀州: '焦作',
  陕州: '三门峡', 虢州: '三门峡', 邓州: '南阳', 蔡州: '驻马店', 光州: '信阳', 申州: '信阳',
  幽州: '北京', 范阳: '涿州', 涿郡: '涿州', 燕京: '北京', 大都: '北京',
  真定: '正定', 常山: '正定', 恒州: '正定', 镇州: '正定', 深州: '衡水',
  赵州: '赵县', 易州: '易县', 瀛州: '沧州', 莫州: '沧州', 河间: '沧州', 渤海: '沧州',
  邢州: '邢台', 巨鹿: '邢台', 贝州: '邢台', 清河: '邢台', 洺州: '邯郸', 广平: '邯郸', 磁州: '磁县',
  并州: '太原', 晋阳: '太原', 河东: '运城', 解州: '运城', 绛州: '运城',
  晋州: '临汾', 平阳: '临汾', 汾州: '吕梁', 代州: '忻州', 雁门: '忻州',
  上党: '长治', 潞州: '长治', 泽州: '晋城', 代郡: '大同', 云州: '大同',
  // 江南 / 吴越 / 赣鄱 / 皖江 / 八闽
  建业: '南京', 建康: '南京', 秣陵: '南京', 江宁: '南京',
  吴兴: '湖州', 毗陵: '常州', 晋陵: '常州', 丹徒: '镇江', 曲阿: '丹阳',
  江都: '扬州', 维扬: '扬州', 淮阴: '淮安', 楚州: '淮安', 海陵: '泰州', 彭城: '徐州',
  平江: '苏州', 秀州: '嘉兴', 明州: '宁波', 四明: '宁波', 庆元: '宁波',
  越中: '绍兴', 婺州: '金华', 括州: '丽水', 处州: '丽水', 永嘉: '温州',
  严州: '建德', 新安: '歙县', 徽州: '歙县', 歙州: '歙县',
  庐州: '合肥', 寿春: '寿县', 寿州: '寿县', 濠州: '凤阳', 舒州: '安庆', 和州: '和县',
  吉州: '吉安', 庐陵: '吉安', 饶州: '鄱阳', 信州: '上饶', 虔州: '赣州', 袁州: '宜春', 筠州: '宜春',
  建州: '建瓯', 崇安: '武夷山', 汀州: '长汀', 温陵: '泉州', 刺桐: '泉州',
  // 荆楚 / 潇湘 / 岭南
  郢州: '荆州', 南郡: '荆州', 鄂州: '武汉', 汉阳: '武汉', 蕲州: '蕲春', 安州: '孝感', 德安: '孝感',
  峡州: '宜昌', 归州: '宜昌', 朗州: '常德', 鼎州: '常德', 澧州: '常德', 武陵: '常德', 辰州: '怀化',
  衡州: '衡阳', 道州: '道县', 邵州: '邵阳', 桂阳: '郴州',
  番禺: '广州', 韶州: '韶关', 英州: '英德', 循州: '惠州', 端州: '肇庆', 高州: '茂名',
  琼州: '海口', 崖州: '三亚', 苍梧: '梧州', 邕州: '南宁', 龙城: '柳州', 宜州: '河池', 象州: '来宾', 昭州: '贺州',
  // 巴蜀 / 关中 / 陇右 / 西域
  益州: '成都', 蜀郡: '成都', 巴郡: '重庆', 绵州: '绵阳', 汉州: '德阳', 眉州: '眉山', 嘉定: '乐山',
  戎州: '宜宾', 叙州: '宜宾', 果州: '南充', 阆州: '阆中', 利州: '广元', 剑州: '剑阁',
  遂州: '遂宁', 渝州: '重庆', 恭州: '重庆', 忠州: '忠县', 涪州: '涪陵',
  西京: '西安', 镐京: '西安', 雍州: '西安', 奉天: '咸阳', 岐州: '凤翔',
  华州: '渭南', 同州: '渭南', 兴元: '汉中', 梁州: '汉中', 南郑: '汉中', 延州: '延安', 鄜州: '延安', 绥州: '榆林',
  朔方: '榆林', 夏州: '榆林', 胜州: '包头', 丰州: '包头',
  秦州: '天水', 陇西: '定西', 凉州: '武威', 甘州: '张掖', 肃州: '酒泉', 瓜州: '酒泉',
  灵州: '银川', 灵武: '银川', 金城: '兰州', 湟州: '西宁',
  庭州: '昌吉', 轮台: '昌吉', 伊州: '哈密', 西州: '吐鲁番', 龟兹: '阿克苏', 疏勒: '喀什', 于阗: '和田',
};

/** Keep related names visible without borrowing another site's coordinates. */
export const UNLOCATED_GEO_NAMES: Readonly<Record<string, string>> = Object.fromEntries([
  ...POETRY_GEO_LANDMARKS.flatMap(entry => (entry.relatedNames ?? []).filter(name =>
    !Object.hasOwn(CHINA_ADMIN_COORDS, name) && !Object.hasOwn(HISTORICAL_CITY_NAMES, name) &&
    !POETRY_GEO_LANDMARKS.some(site => site.name === name || site.ancientNames.includes(name)),
  ).map(name => [name, `「${name}」与${entry.name}相关，但属于独立地点或较大地域，需结合上下文确定范围。`])),
  ['夜郎', '古夜郎存在不同时代与地域指代，需结合原文考证，暂不指定单点坐标。'],
  ['荆门', '需区分古荆门山与今荆门市，暂不指定单点坐标。'],
]);
const provinceKeys = new Set([
  '河北','山西','内蒙古','辽宁','吉林','黑龙江','江苏','浙江','安徽','福建',
  '江西','山东','河南','湖北','湖南','广东','广西','海南','四川','贵州','云南',
  '西藏','陕西','甘肃','青海','宁夏','新疆','台湾','中原',
]);
const STANDARD_PROVINCES = new Set([
  '北京', '天津', '上海', '重庆',
  '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江',
  '江苏', '浙江', '安徽', '福建', '江西', '山东',
  '河南', '湖北', '湖南', '广东', '广西', '海南',
  '四川', '贵州', '云南', '西藏', '陕西', '甘肃', '青海', '宁夏', '新疆',
  '台湾', '香港', '澳门',
]);
const normalizedProvince = (name: string) =>
  name.replace(/省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区/gu, '');

/**
 * Extract all standard Chinese provinces mentioned in an input string.
 * - Single standard province ("广东省") -> Set{"广东"} (enforces strict province check)
 * - Multi-province string ("江苏、浙江" / "江苏省、浙江省") -> Set{"江苏", "浙江"} (accepts any listed province)
 * - Macro-region / non-standard label ("江南" / "关中" / "巴蜀") -> null (does not block concrete city/landmark matches)
 */
function extractAllowedProvinces(province?: string): Set<string> | null {
  const raw = (province ?? '').trim();
  if (!raw) return null;
  const tokens = raw
    .split(/[\s、,，/／;；|&和及与至到\-—–~～()（）]+/u)
    .map((t) => normalizedProvince(t.trim()))
    .filter(Boolean);
  const matched = new Set<string>();
  for (const tok of tokens) {
    if (STANDARD_PROVINCES.has(tok)) {
      matched.add(tok);
    } else {
      for (const prov of STANDARD_PROVINCES) {
        if (tok.includes(prov)) matched.add(prov);
      }
    }
  }
  return matched.size > 0 ? matched : null;
}

function provinceMatches(candidateProvince: string, inputProvince?: string): boolean {
  const allowed = extractAllowedProvinces(inputProvince);
  if (!allowed) return true;
  return allowed.has(normalizedProvince(candidateProvince));
}

export function cityGeoAnchor(name: string, province = ''): GeoAnchorMatch | null {
  const key = HISTORICAL_CITY_NAMES[name] ?? name.replace(/(?:市|区|县)$/u, '');
  const hit = CHINA_ADMIN_COORDS[key] ?? CHINA_ADMIN_COORDS[name];
  if (!hit || provinceKeys.has(key)) return null;
  if (!provinceMatches(hit.province, province)) return null;
  return { lng: hit.lng, lat: hit.lat, province: hit.province, region: hit.region,
    coordSource: 'admin-fallback', sceneryTheme: hit.theme };
}

/**
 * Ground an extracted ancient/modern place name onto authoritative WGS84 coordinates.
 * Never invents coordinates; falls back cleanly from landmark gazetteer to province/city table.
 */
export function resolveGeoAnchor(input: {
  ancientName?: string;
  modernName?: string;
  province?: string;
  category?: GeoCategory;
}): GeoAnchorMatch | null {
  const candidates = [input.ancientName, input.modernName]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(cleanName);

  const cleanedAncient = cleanName(input.ancientName ?? '');
  if (Object.hasOwn(UNLOCATED_GEO_NAMES, cleanedAncient)) return null;
  const city = cityGeoAnchor(cleanedAncient);
  if (city) return provinceMatches(city.province, input.province) ? city : null;

  // 1. Exact alias match in curated poetry landmark gazetteer
  for (const cand of candidates) {
    for (const entry of POETRY_GEO_LANDMARKS) {
      if (
        provinceMatches(entry.province, input.province) &&
        (
        cleanName(entry.name) === cand ||
        entry.ancientNames.some((alias) => cleanName(alias) === cand)
        )
      ) {
        return {
          lng: entry.lng,
          lat: entry.lat,
          province: entry.province,
          region: entry.region,
          coordSource: 'gazetteer',
          sceneryTheme: entry.sceneryTheme,
          defaultImage: entry.defaultImage,
          landmark: entry, locationNote: entry.locationNote,
        };
      }
    }
  }

  // 2. Substring match against curated landmarks (prefer longest alias match)
  let bestEntry: GeoLandmarkEntry | null = null;
  let bestScore = 0;
  const combined = cleanName(`${input.ancientName ?? ''} ${input.modernName ?? ''}`);
  for (const entry of POETRY_GEO_LANDMARKS) {
    if (!provinceMatches(entry.province, input.province)) continue;
    for (const alias of [entry.name, ...entry.ancientNames]) {
      const normalized = cleanName(alias);
      if (normalized.length < 2) continue;
      if (combined.includes(normalized) && normalized.length > bestScore) {
        bestScore = normalized.length;
        bestEntry = entry;
      }
    }
  }
  if (bestEntry) {
    return {
      lng: bestEntry.lng,
      lat: bestEntry.lat,
      province: bestEntry.province,
      region: bestEntry.region,
      coordSource: 'gazetteer',
      sceneryTheme: bestEntry.sceneryTheme,
      defaultImage: bestEntry.defaultImage,
      landmark: bestEntry, locationNote: bestEntry.locationNote,
    };
  }

  // 3. Match a historical city alias or concrete city/county inside ancientName or modernName
  const historicalKeys = Object.keys(HISTORICAL_CITY_NAMES).sort((a, b) => b.length - a.length);
  for (const key of historicalKeys) {
    if (!cleanedAncient.includes(key)) continue;
    const anchor = cityGeoAnchor(key, input.province);
    if (anchor) return anchor;
  }

  // Prefer a named city/county in the modern address or ancient name over a province of equal length.
  const modern = cleanName(input.modernName ?? '');
  const keys = Object.keys(CHINA_ADMIN_COORDS).sort((a, b) => b.length - a.length);
  const nonProvinceKeys = keys.filter((key) => !provinceKeys.has(key));
  for (const key of nonProvinceKeys) {
    if (!modern.includes(key)) continue;
    const anchor = cityGeoAnchor(key, input.province);
    if (anchor) return anchor;
  }
  for (const key of nonProvinceKeys) {
    if (!cleanedAncient.includes(key)) continue;
    const anchor = cityGeoAnchor(key, input.province);
    if (anchor) return anchor;
  }
  const adminHaystack = cleanName(
    (input.modernName ?? '') + ' ' + (input.province ?? '') + ' ' + (input.ancientName ?? ''),
  );
  for (const key of keys) {
    if (!adminHaystack.includes(key)) continue;
    const hit = CHINA_ADMIN_COORDS[key];
    if (!provinceMatches(hit.province, input.province)) continue;
    return { lng: hit.lng, lat: hit.lat, province: hit.province, region: hit.region,
      coordSource: 'admin-fallback', sceneryTheme: hit.theme };
  }

  return null;
}

/**
 * Fast, zero-latency detector for classical/modern geography terms mentioned in
 * a teacher's narration, Q&A reply, or poem text. Returns deduplicated landmarks
 * ordered by first appearance in the text.
 */
export function findGeoLandmarksInText(text: string, limit = 3): GeoLandmarkEntry[] {
  const source = text.trim();
  if (!source) return [];

  // Build candidate alias list sorted longest-first so "寒山寺" beats shorter overlaps
  const matches: Array<{ index: number; length: number; entry: GeoLandmarkEntry }> = [];
  for (const entry of POETRY_GEO_LANDMARKS) {
    const aliases = Array.from(new Set([entry.name, ...entry.ancientNames])).filter(
      (a) => a.length >= 2,
    );
    let bestIdx = -1;
    let bestLen = 0;
    for (const alias of aliases) {
      const idx = source.indexOf(alias);
      if (
        idx >= 0 &&
        (bestIdx < 0 || idx < bestIdx || (idx === bestIdx && alias.length > bestLen))
      ) {
        bestIdx = idx;
        bestLen = alias.length;
      }
    }
    if (bestIdx >= 0 && !matches.some(match => match.index <= bestIdx && match.index + match.length > bestIdx && match.length > bestLen)) {
      matches.push({ index: bestIdx, length: bestLen, entry });
    }
  }

  // Also check if a featured poem title (like 《春晓》) is mentioned even without explicit place words
  if (matches.length === 0) {
    for (const featured of FEATURED_GEO_POEMS) {
      if (source.includes(featured.poem.title)) {
        const primaryId = featured.places[0]?.id;
        const entry = POETRY_GEO_LANDMARKS.find((l) => l.id === primaryId);
        if (entry) {
          matches.push({ index: 0, length: featured.poem.title.length, entry });
          break;
        }
      }
    }
  }

  matches.sort((a, b) => a.index - b.index || b.length - a.length);
  const out: GeoLandmarkEntry[] = [];
  const seen = new Set<string>();
  for (const m of matches) {
    if (seen.has(m.entry.id)) continue;
    seen.add(m.entry.id);
    out.push(m.entry);
    if (out.length >= limit) break;
  }
  return out;
}

export function buildPoetryMapHref(options: {
  readonly poemId?: string;
  readonly placeId?: string;
  readonly query?: string;
  readonly from?: string;
  readonly title?: string;
  readonly author?: string;
  readonly verse?: string;
  readonly verseIndex?: number;
  readonly source?: 'poem' | 'lecture';
  readonly excerpt?: string;
}): string {
  const params = new URLSearchParams();
  if (options.placeId) params.set('place', options.placeId);
  if (options.poemId) params.set('poemId', options.poemId);
  if (options.query) params.set('q', options.query);
  if (options.from) params.set('from', options.from);
  if (options.title) params.set('title', options.title);
  if (options.author) params.set('author', options.author);
  if (options.verse) params.set('verse', options.verse);
  if (options.verseIndex !== undefined) params.set('verseIndex', String(options.verseIndex));
  if (options.source) params.set('source', options.source);
  if (options.excerpt) params.set('excerpt', options.excerpt.slice(0, 360));
  const qs = params.toString();
  return qs ? `/map?${qs}` : '/map';
}

/**
 * Curated instant-load showcase analyses so users immediately experience
 * rich geography + routes + imagery on first visit without waiting or spending tokens.
 */
export const FEATURED_GEO_POEMS: readonly PoetryGeographyAnalysis[] = [
  {
    query: '姑苏城外寒山寺，夜半钟声到客船。',
    poem: {
      title: '枫桥夜泊',
      author: '张继',
      dynasty: '唐',
      verses: ['月落乌啼霜满天，', '江枫渔火对愁眠。', '姑苏城外寒山寺，', '夜半钟声到客船。'],
    },
    summary: '秋夜泊舟江南运河枫桥，以姑苏城外的寒山寺钟声勾勒出太湖水网清冷深远的夜泊意境。',
    places: [
      {
        id: 'hanshan-temple',
        ancientName: '寒山寺',
        modernName: '江苏省苏州市姑苏区寒山寺',
        province: '江苏省',
        region: '江南水乡',
        category: 'landmark',
        matchedPhrase: '姑苏城外寒山寺',
        confidence: 'explicit',
        lng: 120.5683,
        lat: 31.3112,
        coordSource: 'gazetteer',
        landform: '太湖平原京杭运河水网',
        climateSeason: '江南深秋寒夜，近水面易起白霜与轻雾',
        sceneryTags: ['寒山寺', '运河夜泊', '秋霜渔火', '夜半钟声'],
        geoExplanation:
          '寒山寺紧邻京杭大运河故道与枫桥古渡，地处低平水网区，秋夜气温骤降时河面形成逆温层，使寺内钟声能沿水面清晰远传至停泊的客船。',
        historicalNote: '始建于南朝梁代，原名妙利普明塔院，唐代高僧寒山曾住持于此而更名寒山寺。',
        sceneryPrompt:
          '江南深秋夜色，京杭运河古渡停泊孤舟与微弱渔火，岸边红枫霜露，远处寒山寺飞檐隐现于薄雾月色中，淡彩水墨国风画卷。',
        sceneryTheme: 'jiangnan',
        sceneryImageUrl: '/poetry/fengqiao-night.webp',
      },
      {
        id: 'gusu-suzhou',
        ancientName: '姑苏城',
        modernName: '江苏省苏州市',
        province: '江苏省',
        region: '江南水乡',
        category: 'city',
        matchedPhrase: '姑苏城外',
        confidence: 'explicit',
        lng: 120.5853,
        lat: 31.2989,
        coordSource: 'gazetteer',
        landform: '太湖冲积平原，河港纵横交错',
        climateSeason: '亚热带季风气候，秋夜湿润微凉',
        sceneryTags: ['姑苏古城', '阊门运河', '江南水巷'],
        geoExplanation:
          '「姑苏」源于城西南姑苏山，唐代苏州城西阊门外正是南来北往的运河水驿要冲，行旅商客常夜泊城外枫桥候潮待旦。',
        historicalNote: '春秋吴国都城，隋代改称苏州，唐代已是江南财赋与水运重镇。',
        sceneryPrompt:
          '唐代姑苏城外运河夜色，古城墙远影与拱桥流水，淡雅青灰与暖黄渔火相映，国风淡彩水墨。',
        sceneryTheme: 'jiangnan',
        sceneryImageUrl: '/poetry/fengqiao-night.webp',
      },
    ],
    routes: [],
    cached: true,
  },
  {
    query: '朝辞白帝彩云间，千里江陵一日还。',
    poem: {
      title: '早发白帝城',
      author: '李白',
      dynasty: '唐',
      verses: ['朝辞白帝彩云间，', '千里江陵一日还。', '两岸猿声啼不住，', '轻舟已过万重山。'],
    },
    summary:
      '沿长江三峡顺流东下，从高山云巅的白帝城直抵江汉平原重镇江陵，展现三峡巨大落差与急流气势。',
    places: [
      {
        id: 'baidi-city',
        ancientName: '白帝城',
        modernName: '重庆市奉节县白帝城',
        province: '重庆市',
        region: '长江三峡',
        category: 'landmark',
        matchedPhrase: '朝辞白帝彩云间',
        confidence: 'explicit',
        lng: 109.5724,
        lat: 31.0442,
        coordSource: 'gazetteer',
        landform: '长江瞿塘峡西口高耸江岬，地势险峻',
        climateSeason: '峡谷清晨水汽升腾，朝阳映出绚丽彩云',
        sceneryTags: ['瞿塘峡口', '朝霞彩云', '绝壁古城'],
        geoExplanation:
          '白帝城雄踞白帝山顶，扼守长江三峡第一峡——瞿塘峡入口，因山势高峻、峡谷晨雾缭绕，从江面仰望仿佛置身彩云之间。',
        historicalNote: '西汉末公孙述筑城，唐代属夔州，是出川入楚的水路咽喉。',
        scenicQuery: '白帝城·瞿塘峡景区',
        sceneryPrompt:
          '清晨长江瞿塘峡口，高耸白帝山巅古城隐现于金色朝霞与彩云之间，山下碧江奔涌，一叶轻舟启航，青绿水墨国风画卷。',
        sceneryTheme: 'gorge',
      },
      {
        id: 'jiangling-jingzhou',
        ancientName: '江陵',
        modernName: '湖北省荆州市',
        province: '湖北省',
        region: '江汉平原',
        category: 'city',
        matchedPhrase: '千里江陵一日还',
        confidence: 'explicit',
        lng: 112.2397,
        lat: 30.3352,
        coordSource: 'gazetteer',
        landform: '长江冲出三峡后进入开阔的江汉冲积平原',
        climateSeason: '江阔水缓，春江水涨行舟迅疾',
        sceneryTags: ['江陵古城', '三峡东出', '江汉水路'],
        geoExplanation:
          '白帝城至江陵水程约七百至一千二百里（唐代古里），三峡段河道狭窄、水位落差极大，顺水轻舟日行千里成为可能。',
        historicalNote: '楚国故都郢都所在，唐代置江陵府，为长江中游政治与水运中心。',
        sceneryPrompt:
          '长江冲出峡谷后豁然开朗的江汉平原，远方江陵古城轮廓与轻舟江面，淡墨青绿国风画卷。',
        sceneryTheme: 'lake',
      },
    ],
    routes: [
      {
        fromIndex: 0,
        toIndex: 1,
        label: '顺长江三峡东下',
        distanceNote: '水程约千里（今约 330 公里）',
      },
    ],
    cached: true,
  },
  {
    query: '大漠孤烟直，长河落日圆。',
    poem: {
      title: '使至塞上',
      author: '王维',
      dynasty: '唐',
      verses: [
        '单车欲问边，属国过居延。',
        '征蓬出汉塞，归雁入胡天。',
        '大漠孤烟直，长河落日圆。',
        '萧关逢候骑，都护在燕然。',
      ],
    },
    summary:
      '王维奉命出塞宣慰河西边军，途经萧关、居延与黄河上游大漠，绘出中国诗歌最雄浑的塞外地理画卷。',
    places: [
      {
        id: 'juyan-frontier',
        ancientName: '居延 · 塞上长河',
        modernName: '宁夏/内蒙古交界黄河边塞与居延地区',
        province: '宁夏回族自治区',
        region: '西北黄河边塞',
        category: 'frontier',
        matchedPhrase: '大漠孤烟直，长河落日圆',
        confidence: 'explicit',
        lng: 106.2309,
        lat: 38.4872,
        coordSource: 'gazetteer',
        landform: '腾格里沙漠边缘紧邻宽阔平缓的黄河上游河谷',
        climateSeason: '西北干旱区空气通透、风平黄昏，落日浑圆、烽烟笔直',
        sceneryTags: ['大漠戈壁', '黄河落日', '孤烟烽燧'],
        geoExplanation:
          '「长河」即横贯塞上的黄河，「大漠」为紧邻河岸的荒漠戈壁；黄昏无风时边塞烽烟笔直升腾，低空水汽稀薄让地平线上的落日格外硕大浑圆。',
        historicalNote: '唐玄宗开元二十五年（737 年），王维以监察御史身份出使凉州河西节度使幕府。',
        scenicQuery: '',
        sceneryPrompt:
          '苍茫西北大漠黄昏，宽阔平静的黄河蜿蜒流过金色沙海，一缕孤烟笔直升入晴空，硕大浑圆的夕阳低垂地平线，淡彩国风工笔画卷。',
        sceneryTheme: 'frontier',
      },
    ],
    routes: [],
    cached: true,
  },
  {
    query: '飞流直下三千尺，疑是银河落九天。',
    poem: {
      title: '望庐山瀑布',
      author: '李白',
      dynasty: '唐',
      verses: ['日照香炉生紫烟，', '遥看瀑布挂前川。', '飞流直下三千尺，', '疑是银河落九天。'],
    },
    summary: '聚焦赣北断块名山庐山香炉峰，借助山地陡崖与丰沛降水展现瀑布凌空倾泻的地质奇观。',
    places: [
      {
        id: 'lushan-jiujiang',
        ancientName: '庐山 · 香炉峰',
        modernName: '江西省九江市庐山香炉峰',
        province: '江西省',
        region: '赣北长江南岸',
        category: 'mountain',
        matchedPhrase: '日照香炉生紫烟',
        confidence: 'explicit',
        lng: 115.9896,
        lat: 29.5632,
        coordSource: 'gazetteer',
        landform: '拔地千米的断块山与陡峭悬崖峡谷',
        climateSeason: '临长江与鄱阳湖，水汽充沛、云雾易生',
        sceneryTags: ['香炉峰', '悬崖飞瀑', '日照紫烟'],
        geoExplanation:
          '庐山北临长江、东濒鄱阳湖，湿润气流沿陡峻山体剧烈抬升，在香炉峰一带凝成缭绕云雾，日光折射呈淡紫色，丰沛溪水从断层悬崖直泻而下形成壮观瀑布。',
        historicalNote: '庐山自东晋慧远、陶渊明以来便是江南文化名山，李白曾五游庐山。',
        scenicQuery: '庐山香炉峰',
        sceneryPrompt:
          '朝阳映照庐山香炉峰，山岚云雾泛起淡紫金光，一道银白飞瀑自绝壁直泻深潭，青绿山水国风长卷质感。',
        sceneryTheme: 'mountain',
      },
    ],
    routes: [],
    cached: true,
  },
  {
    query: '劝君更尽一杯酒，西出阳关无故人。',
    poem: {
      title: '送元二使安西',
      author: '王维',
      dynasty: '唐',
      verses: ['渭城朝雨浥轻尘，', '客舍青青柳色新。', '劝君更尽一杯酒，', '西出阳关无故人。'],
    },
    summary: '从关中渭城春雨柳色，一路西望河西走廊尽头的阳关大漠，跨越两千余公里的地理与气候巨变。',
    places: [
      {
        id: 'weicheng-xianyang',
        ancientName: '渭城',
        modernName: '陕西省咸阳市渭城区',
        province: '陕西省',
        region: '关中丝路起点',
        category: 'city',
        matchedPhrase: '渭城朝雨浥轻尘',
        confidence: 'explicit',
        lng: 108.7089,
        lat: 34.3296,
        coordSource: 'gazetteer',
        landform: '关中渭河北岸平原驿道',
        climateSeason: '关中仲春细雨润尘，柳色青翠',
        sceneryTags: ['渭城驿站', '朝雨轻尘', '折柳送别'],
        geoExplanation:
          '渭城位于长安西北、渭水北岸，是唐代赴西域的必经第一程；春日细雨打湿黄土驿道浮尘，新柳含烟，反衬出即将远行西北荒漠的离情。',
        historicalNote: '秦都咸阳旧址，汉改渭城，唐代送别西行友人的著名驿站。',
        sceneryPrompt:
          '唐代渭城春晨细雨，青石驿道微湿，古朴客舍旁翠柳低垂，两位文人举杯惜别，淡彩水墨国风画卷。',
        sceneryTheme: 'capital',
      },
      {
        id: 'yangguan',
        ancientName: '阳关',
        modernName: '甘肃省敦煌市阳关遗址',
        province: '甘肃省',
        region: '河西走廊西端',
        category: 'frontier',
        matchedPhrase: '西出阳关无故人',
        confidence: 'explicit',
        lng: 94.0604,
        lat: 39.9206,
        coordSource: 'gazetteer',
        landform: '敦煌西南戈壁边缘关隘，丝路南道门户',
        climateSeason: '极度干旱荒凉，出关即是无垠西域大漠',
        sceneryTags: ['丝路关隘', '古烽燧', '西域戈壁'],
        geoExplanation:
          '阳关因在玉门关之南得名，向西越过阳关便进入塔克拉玛干沙漠边缘与西域诸国，人烟稀少、音讯难通，故有「无故人」的苍茫之叹。',
        historicalNote: '汉武帝列河西四郡时置关，为中原通往安西都护府的咽喉。',
        sceneryPrompt:
          '敦煌阳关古烽燧矗立于苍茫戈壁沙丘之上，远方丝绸古道蜿蜒伸向天际，孤骑西行，苍浑淡彩国风画卷。',
        sceneryTheme: 'frontier',
      },
    ],
    routes: [
      {
        fromIndex: 0,
        toIndex: 1,
        label: '丝绸之路西行赴安西',
        distanceNote: '跨越关中至河西走廊约 1700 公里',
      },
    ],
    cached: true,
  },
  {
    query: '春眠不觉晓，处处闻啼鸟。',
    poem: {
      title: '春晓',
      author: '孟浩然',
      dynasty: '唐',
      verses: ['春眠不觉晓，', '处处闻啼鸟。', '夜来风雨声，', '花落知多少。'],
    },
    summary: '全诗未直写地名，结合孟浩然生平与物候特征，指向其隐居的湖北襄阳鹿门山春晨夜雨之景。',
    places: [
      {
        id: 'xiangyang-lumen',
        ancientName: '襄阳 · 鹿门山',
        modernName: '湖北省襄阳市鹿门山',
        province: '湖北省',
        region: '汉江流域',
        category: 'mountain',
        matchedPhrase: '春眠不觉晓',
        confidence: 'inferred',
        lng: 112.1224,
        lat: 32.0089,
        coordSource: 'gazetteer',
        landform: '汉江中游低山林壑与田园村落',
        climateSeason: '南北过渡带仲春，夜间暖湿气流交汇多春雨，晨起晴暖鸟鸣',
        sceneryTags: ['襄阳春晨', '夜雨落花', '林间鸟啼'],
        geoExplanation:
          '襄阳地处秦岭淮河以南的汉江谷地，春季冷暖空气交替频繁，夜间常有潇潇春雨，次日天明林间群鸟齐鸣、落英满地，正是《春晓》最真切的自然底色。',
        historicalNote: '孟浩然为襄州襄阳人，中年后长期隐居襄阳城南鹿门山，多写汉江山水田园诗。',
        scenicQuery: '鹿门山风景区',
        sceneryPrompt:
          '襄阳春晨小院，夜雨初歇，温暖晨光透过木窗洒向庭院，湿润青石板上散落粉色落花，枝头春鸟轻啼，淡雅工笔水墨画卷。',
        sceneryTheme: 'jiangnan',
      },
    ],
    routes: [],
    cached: true,
  },
];
