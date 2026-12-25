import { SCHOLAR_USER_AVATAR } from '@/lib/poetry/yunjian';

export interface PresetAvatarOption {
  readonly id: string;
  readonly label: string;
  readonly subtitle: string;
  readonly src: string;
}

export const PRESET_AVATARS: readonly PresetAvatarOption[] = [
  {
    id: 'default-scholar',
    label: '默然书生',
    subtitle: '诗境默认水墨',
    src: SCHOLAR_USER_AVATAR,
  },
  {
    id: 'yunjian-female',
    label: '云间女史',
    subtitle: '执扇清谈',
    src: '/poetry/characters/yunjian/female-avatar.png',
  },
  {
    id: 'yunjian-male',
    label: '青衫先生',
    subtitle: '竹扇雅士',
    src: '/poetry/characters/yunjian/male-avatar.png',
  },
  {
    id: 'wang-wei',
    label: '摩诘诗佛',
    subtitle: '空山新雨',
    src: '/poetry/poet-gallery/portraits/wang-wei-front.webp',
  },
  {
    id: 'meng-haoran',
    label: '襄阳逸士',
    subtitle: '春晓闲情',
    src: '/poetry/poet-gallery/portraits/meng-haoran-front.webp',
  },
  {
    id: 'du-mu',
    label: '樊川词客',
    subtitle: '烟笼寒水',
    src: '/poetry/poet-gallery/portraits/du-mu.webp',
  },
  {
    id: 'li-shangyin',
    label: '玉溪诗人',
    subtitle: '锦瑟华年',
    src: '/poetry/poet-gallery/portraits/li-shangyin.webp',
  },
  {
    id: 'ouyang-xiu',
    label: '醉翁居士',
    subtitle: '山水之间',
    src: '/poetry/poet-gallery/portraits/ouyang-xiu.webp',
  },
  {
    id: 'xue-tao',
    label: '浣花才女',
    subtitle: '薛涛红笺',
    src: '/poetry/poet-gallery/portraits/xue-tao.webp',
  },
  {
    id: 'xie-daoyun',
    label: '咏絮才女',
    subtitle: '柳絮因风',
    src: '/poetry/poet-gallery/portraits/xie-daoyun.webp',
  },
  {
    id: 'lin-bu',
    label: '梅妻鹤子',
    subtitle: '疏影横斜',
    src: '/poetry/poet-gallery/portraits/lin-bu-front.webp',
  },
  {
    id: 'motuan',
    label: '水墨墨团',
    subtitle: '案头伴读',
    src: '/poetry/characters/motuan/idle.png',
  },
] as const;

const PRESET_AVATAR_SET = new Set<string>(PRESET_AVATARS.map((item) => item.src));
const UPLOADED_AVATAR_PATTERN = /^\/api\/auth\/avatar\/[a-zA-Z0-9_-]{1,64}(?:\?v=\d{1,16})?$/;

export const GENDER_OPTIONS = ['', '男', '女', '其他'] as const;
export type ProfileGender = (typeof GENDER_OPTIONS)[number];

export const GENDER_LABELS: Readonly<Record<ProfileGender, string>> = {
  '': '保密',
  男: '男',
  女: '女',
  其他: '其他',
};

export const MBTI_OPTIONS = [
  'INTJ',
  'INTP',
  'ENTJ',
  'ENTP',
  'INFJ',
  'INFP',
  'ENFJ',
  'ENFP',
  'ISTJ',
  'ISFJ',
  'ESTJ',
  'ESFJ',
  'ISTP',
  'ISFP',
  'ESTP',
  'ESFP',
] as const;
export type ProfileMbti = (typeof MBTI_OPTIONS)[number];

export const MBTI_LABELS: Readonly<Record<ProfileMbti, string>> = {
  INTJ: 'INTJ · 建筑师',
  INTP: 'INTP · 逻辑学家',
  ENTJ: 'ENTJ · 指挥官',
  ENTP: 'ENTP · 辩论家',
  INFJ: 'INFJ · 提倡者',
  INFP: 'INFP · 调停者',
  ENFJ: 'ENFJ · 主人公',
  ENFP: 'ENFP · 竞选者',
  ISTJ: 'ISTJ · 物流师',
  ISFJ: 'ISFJ · 守卫者',
  ESTJ: 'ESTJ · 总经理',
  ESFJ: 'ESFJ · 执政官',
  ISTP: 'ISTP · 鉴赏家',
  ISFP: 'ISFP · 探险家',
  ESTP: 'ESTP · 企业家',
  ESFP: 'ESFP · 表演者',
};

export const ZODIAC_OPTIONS = [
  '白羊座',
  '金牛座',
  '双子座',
  '巨蟹座',
  '狮子座',
  '处女座',
  '天秤座',
  '天蝎座',
  '射手座',
  '摩羯座',
  '水瓶座',
  '双鱼座',
] as const;
export type ProfileZodiac = (typeof ZODIAC_OPTIONS)[number];

export const CHINA_REGION_TREE: ReadonlyArray<{
  readonly province: string;
  readonly cities: readonly string[];
}> = [
  { province: '北京', cities: ['东城', '西城', '朝阳', '海淀', '丰台', '通州'] },
  { province: '上海', cities: ['黄浦', '徐汇', '静安', '浦东', '长宁', '闵行'] },
  { province: '浙江', cities: ['杭州', '宁波', '温州', '绍兴', '嘉兴', '湖州', '金华'] },
  { province: '江苏', cities: ['南京', '苏州', '无锡', '扬州', '常州', '南通', '徐州'] },
  { province: '广东', cities: ['广州', '深圳', '珠海', '佛山', '东莞', '惠州', '潮州'] },
  { province: '四川', cities: ['成都', '绵阳', '乐山', '宜宾', '眉山', '泸州'] },
  { province: '陕西', cities: ['西安', '咸阳', '宝鸡', '延安', '汉中'] },
  { province: '湖北', cities: ['武汉', '宜昌', '襄阳', '荆州', '黄冈'] },
  { province: '湖南', cities: ['长沙', '岳阳', '衡阳', '常德', '湘潭'] },
  { province: '河南', cities: ['郑州', '洛阳', '开封', '南阳', '安阳'] },
  { province: '山东', cities: ['济南', '青岛', '曲阜', '烟台', '临沂', '泰安'] },
  { province: '安徽', cities: ['合肥', '芜湖', '黄山', '宣城', '安庆'] },
  { province: '福建', cities: ['福州', '厦门', '泉州', '漳州', '武夷山'] },
  { province: '江西', cities: ['南昌', '九江', '景德镇', '上饶', '赣州'] },
  { province: '重庆', cities: ['渝中', '江北', '南岸', '沙坪坝', '奉节'] },
  { province: '天津', cities: ['和平', '南开', '河西', '滨海'] },
  { province: '河北', cities: ['石家庄', '保定', '邯郸', '承德', '秦皇岛'] },
  { province: '山西', cities: ['太原', '大同', '运城', '平遥'] },
  { province: '云南', cities: ['昆明', '大理', '丽江', '香格里拉'] },
  { province: '广西', cities: ['南宁', '桂林', '柳州', '北海'] },
  { province: '甘肃', cities: ['兰州', '敦煌', '天水', '张掖'] },
  { province: '辽宁', cities: ['沈阳', '大连', '鞍山'] },
  { province: '黑龙江', cities: ['哈尔滨', '齐齐哈尔', '牡丹江'] },
  { province: '港澳台', cities: ['香港', '澳门', '台北', '台南'] },
  { province: '诗意雅称', cities: ['江南', '长安', '姑苏', '金陵', '钱塘', '海外'] },
] as const;

export const REGION_SUGGESTIONS = [
  '北京',
  '上海',
  '浙江 · 杭州',
  '江苏 · 苏州',
  '江苏 · 南京',
  '陕西 · 西安',
  '四川 · 成都',
  '广东 · 深圳',
] as const;

export function parseRegionSelection(raw: string): { province: string; city: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { province: '', city: '' };
  const sep = trimmed.split(/\s*[·・/\-\s]\s*/).filter(Boolean);
  if (sep.length >= 2) {
    const matched = CHINA_REGION_TREE.find((item) => item.province === sep[0]);
    if (matched) {
      return {
        province: matched.province,
        city: matched.cities.includes(sep[1]!) ? sep[1]! : '',
      };
    }
  }
  for (const item of CHINA_REGION_TREE) {
    if (item.province === trimmed) return { province: item.province, city: '' };
    if (item.cities.includes(trimmed)) return { province: item.province, city: trimmed };
  }
  return { province: '', city: '' };
}

export function formatRegionPair(province: string, city: string): string {
  const p = province.trim();
  const c = city.trim();
  if (!p) return c;
  if (!c) return p;
  if (p === '诗意雅称' || p === '港澳台') return c;
  return `${p} · ${c}`;
}

export function daysInCalendarMonth(year: number, month: number): number {
  if (!month) return 31;
  const y = year || 2000;
  return new Date(y, month, 0).getDate();
}

export function parseBirthdayParts(raw: string): { year: string; month: string; day: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) return { year: '', month: '', day: '' };
  return {
    year: match[1]!,
    month: String(Number(match[2]!)),
    day: String(Number(match[3]!)),
  };
}

export function composeBirthdayString(year: string, month: string, day: string): string {
  if (!year || !month || !day) return '';
  const y = Number(year);
  const m = Number(month);
  const maxDay = daysInCalendarMonth(y, m);
  const d = Math.min(Number(day), maxDay);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export const MAX_AVATAR_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_SIGNATURE_LENGTH = 120;
export const MAX_REGION_LENGTH = 40;
export const POETRY_CODE_PREFIX = 'SJ-';

export function isAllowedAvatarPath(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return PRESET_AVATAR_SET.has(trimmed) || UPLOADED_AVATAR_PATTERN.test(trimmed);
}

export function isValidBirthday(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const nowYear = new Date().getFullYear();
  if (year < 1900 || year > nowYear) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return false;
  }
  return check.getTime() <= Date.now() + 24 * 60 * 60 * 1000;
}

export function inferZodiacFromBirthday(birthday: string): ProfileZodiac | '' {
  if (!isValidBirthday(birthday) || !birthday.trim()) return '';
  const [, monthStr, dayStr] = birthday.trim().split('-');
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!month || !day) return '';
  const md = month * 100 + day;
  if (md >= 321 && md <= 419) return '白羊座';
  if (md >= 420 && md <= 520) return '金牛座';
  if (md >= 521 && md <= 621) return '双子座';
  if (md >= 622 && md <= 722) return '巨蟹座';
  if (md >= 723 && md <= 822) return '狮子座';
  if (md >= 823 && md <= 922) return '处女座';
  if (md >= 923 && md <= 1023) return '天秤座';
  if (md >= 1024 && md <= 1122) return '天蝎座';
  if (md >= 1123 && md <= 1221) return '射手座';
  if (md >= 1222 || md <= 119) return '摩羯座';
  if (md >= 120 && md <= 218) return '水瓶座';
  return '双鱼座';
}

export function formatBirthdayMonthDay(birthday?: string | null): string {
  const trimmed = birthday?.trim();
  if (!trimmed || !isValidBirthday(trimmed)) return '';
  const parts = trimmed.split('-');
  if (parts.length !== 3) return '';
  return `${Number(parts[1])}月${Number(parts[2])}日`;
}

/** Deterministic fallback SJ-XXXXXX poetry code for legacy rows before backfill completes. */
export function deriveFallbackPoetryCode(userId: string): string {
  let hash = 2166136261;
  for (let i = 0; i < userId.length; i += 1) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = 100000 + ((hash >>> 0) % 900000);
  return `${POETRY_CODE_PREFIX}${num}`;
}

export interface ProfileTraitItem {
  readonly key: string;
  readonly label: string;
}

export function buildProfileTraits(
  profile: {
    gender?: string | null;
    mbti?: string | null;
    zodiac?: string | null;
    birthday?: string | null;
    region?: string | null;
  },
  options?: { fullBirthday?: boolean },
): ProfileTraitItem[] {
  const items: ProfileTraitItem[] = [];
  const gender = profile.gender?.trim();
  if (gender) items.push({ key: 'gender', label: gender });
  const mbti = profile.mbti?.trim();
  if (mbti) items.push({ key: 'mbti', label: mbti });
  const zodiac = profile.zodiac?.trim();
  if (zodiac) items.push({ key: 'zodiac', label: zodiac });
  const birthday = profile.birthday?.trim();
  if (birthday) {
    const label = options?.fullBirthday ? birthday : formatBirthdayMonthDay(birthday);
    if (label) items.push({ key: 'birthday', label: `生辰 ${label}` });
  }
  const region = profile.region?.trim();
  if (region) items.push({ key: 'region', label: region });
  return items;
}
