/**
 * Historical Chinese Imperial Era-Name (年号) to Gregorian Year lookup & formatter.
 *
 * Used to enrich Gregorian-only `yearLabel` values (such as LLM-generated or cached
 * poet itinerary stops like `1049－约1070`) into classical `年号纪年（公元年份）` format
 * deterministically, avoiding LLM chronological hallucinations while leaving
 * already-formatted era labels untouched.
 */

export type EraDynastyGroup =
  | 'han-west'
  | 'xin'
  | 'han-east'
  | 'wei'
  | 'shu'
  | 'wu'
  | 'jin-west'
  | 'jin-east'
  | 'southern'
  | 'sui'
  | 'tang'
  | 'five-dynasties'
  | 'southern-tang'
  | 'liao'
  | 'song-north'
  | 'song-south'
  | 'jin-jurchen'
  | 'yuan'
  | 'ming'
  | 'later-jin'
  | 'qing';

export interface EraSpan {
  readonly group: EraDynastyGroup;
  readonly name: string;
  /** First Gregorian year of the era (negative = BCE, e.g. -140 = 公元前140年). */
  readonly startYear: number;
  /** Last Gregorian year predominantly assigned to this era. */
  readonly endYear: number;
}

export interface EraYearMatch {
  readonly eraName: string;
  readonly eraYear: number;
  readonly group: EraDynastyGroup;
  readonly startYear: number;
}

/**
 * Authoritative era-name spans covering major classical poetry dynasties:
 * 西汉、新、东汉、曹魏、蜀汉、孙吴、西晋、东晋、南朝（宋齐梁陈）、隋、唐、
 * 五代、南唐、辽、北宋、南宋、金、元、明、清.
 *
 * Where a calendar year saw a mid-year reign change (改元), the year is assigned
 * to the primary reign title used in standard historical chronology (matching
 * curated entries in `poet-itineraries.ts`, e.g. 1094 = 绍圣元年, 1127 = 建炎元年).
 */
export const CHINESE_ERA_SPANS: readonly EraSpan[] = [
  // 西汉（汉武帝建元元年始立年号）
  { group: 'han-west', name: '建元', startYear: -140, endYear: -135 },
  { group: 'han-west', name: '元光', startYear: -134, endYear: -129 },
  { group: 'han-west', name: '元朔', startYear: -128, endYear: -123 },
  { group: 'han-west', name: '元狩', startYear: -122, endYear: -117 },
  { group: 'han-west', name: '元鼎', startYear: -116, endYear: -111 },
  { group: 'han-west', name: '元封', startYear: -110, endYear: -105 },
  { group: 'han-west', name: '太初', startYear: -104, endYear: -101 },
  { group: 'han-west', name: '天汉', startYear: -100, endYear: -97 },
  { group: 'han-west', name: '太始', startYear: -96, endYear: -93 },
  { group: 'han-west', name: '征和', startYear: -92, endYear: -89 },
  { group: 'han-west', name: '后元', startYear: -88, endYear: -87 },
  { group: 'han-west', name: '始元', startYear: -86, endYear: -81 },
  { group: 'han-west', name: '元凤', startYear: -80, endYear: -75 },
  { group: 'han-west', name: '元平', startYear: -74, endYear: -74 },
  { group: 'han-west', name: '本始', startYear: -73, endYear: -70 },
  { group: 'han-west', name: '地节', startYear: -69, endYear: -66 },
  { group: 'han-west', name: '元康', startYear: -65, endYear: -62 },
  { group: 'han-west', name: '神爵', startYear: -61, endYear: -58 },
  { group: 'han-west', name: '五凤', startYear: -57, endYear: -54 },
  { group: 'han-west', name: '甘露', startYear: -53, endYear: -50 },
  { group: 'han-west', name: '黄龙', startYear: -49, endYear: -49 },
  { group: 'han-west', name: '初元', startYear: -48, endYear: -44 },
  { group: 'han-west', name: '永光', startYear: -43, endYear: -39 },
  { group: 'han-west', name: '建昭', startYear: -38, endYear: -34 },
  { group: 'han-west', name: '竟宁', startYear: -33, endYear: -33 },
  { group: 'han-west', name: '建始', startYear: -32, endYear: -29 },
  { group: 'han-west', name: '河平', startYear: -28, endYear: -25 },
  { group: 'han-west', name: '阳朔', startYear: -24, endYear: -21 },
  { group: 'han-west', name: '鸿嘉', startYear: -20, endYear: -17 },
  { group: 'han-west', name: '永始', startYear: -16, endYear: -13 },
  { group: 'han-west', name: '元延', startYear: -12, endYear: -9 },
  { group: 'han-west', name: '绥和', startYear: -8, endYear: -7 },
  { group: 'han-west', name: '建平', startYear: -6, endYear: -3 },
  { group: 'han-west', name: '元寿', startYear: -2, endYear: -1 },
  { group: 'han-west', name: '元始', startYear: 1, endYear: 5 },
  { group: 'han-west', name: '居摄', startYear: 6, endYear: 7 },
  { group: 'han-west', name: '初始', startYear: 8, endYear: 8 },

  // 新 / 更始
  { group: 'xin', name: '始建国', startYear: 9, endYear: 13 },
  { group: 'xin', name: '天凤', startYear: 14, endYear: 19 },
  { group: 'xin', name: '地皇', startYear: 20, endYear: 22 },
  { group: 'xin', name: '更始', startYear: 23, endYear: 24 },

  // 东汉
  { group: 'han-east', name: '建武', startYear: 25, endYear: 55 },
  { group: 'han-east', name: '建武中元', startYear: 56, endYear: 57 },
  { group: 'han-east', name: '永平', startYear: 58, endYear: 75 },
  { group: 'han-east', name: '建初', startYear: 76, endYear: 83 },
  { group: 'han-east', name: '元和', startYear: 84, endYear: 86 },
  { group: 'han-east', name: '章和', startYear: 87, endYear: 88 },
  { group: 'han-east', name: '永元', startYear: 89, endYear: 104 },
  { group: 'han-east', name: '元兴', startYear: 105, endYear: 105 },
  { group: 'han-east', name: '延平', startYear: 106, endYear: 106 },
  { group: 'han-east', name: '永初', startYear: 107, endYear: 113 },
  { group: 'han-east', name: '元初', startYear: 114, endYear: 119 },
  { group: 'han-east', name: '永宁', startYear: 120, endYear: 120 },
  { group: 'han-east', name: '建光', startYear: 121, endYear: 121 },
  { group: 'han-east', name: '延光', startYear: 122, endYear: 125 },
  { group: 'han-east', name: '永建', startYear: 126, endYear: 131 },
  { group: 'han-east', name: '阳嘉', startYear: 132, endYear: 135 },
  { group: 'han-east', name: '永和', startYear: 136, endYear: 141 },
  { group: 'han-east', name: '汉安', startYear: 142, endYear: 143 },
  { group: 'han-east', name: '建康', startYear: 144, endYear: 144 },
  { group: 'han-east', name: '永嘉', startYear: 145, endYear: 145 },
  { group: 'han-east', name: '本初', startYear: 146, endYear: 146 },
  { group: 'han-east', name: '建和', startYear: 147, endYear: 149 },
  { group: 'han-east', name: '和平', startYear: 150, endYear: 150 },
  { group: 'han-east', name: '元嘉', startYear: 151, endYear: 152 },
  { group: 'han-east', name: '永兴', startYear: 153, endYear: 154 },
  { group: 'han-east', name: '永寿', startYear: 155, endYear: 157 },
  { group: 'han-east', name: '延熹', startYear: 158, endYear: 166 },
  { group: 'han-east', name: '永康', startYear: 167, endYear: 167 },
  { group: 'han-east', name: '建宁', startYear: 168, endYear: 171 },
  { group: 'han-east', name: '熹平', startYear: 172, endYear: 177 },
  { group: 'han-east', name: '光和', startYear: 178, endYear: 183 },
  { group: 'han-east', name: '中平', startYear: 184, endYear: 189 },
  { group: 'han-east', name: '初平', startYear: 190, endYear: 193 },
  { group: 'han-east', name: '兴平', startYear: 194, endYear: 195 },
  { group: 'han-east', name: '建安', startYear: 196, endYear: 219 },

  // 三国：曹魏（正统纪年线）
  { group: 'wei', name: '黄初', startYear: 220, endYear: 226 },
  { group: 'wei', name: '太和', startYear: 227, endYear: 232 },
  { group: 'wei', name: '青龙', startYear: 233, endYear: 236 },
  { group: 'wei', name: '景初', startYear: 237, endYear: 239 },
  { group: 'wei', name: '正始', startYear: 240, endYear: 248 },
  { group: 'wei', name: '嘉平', startYear: 249, endYear: 253 },
  { group: 'wei', name: '正元', startYear: 254, endYear: 255 },
  { group: 'wei', name: '甘露', startYear: 256, endYear: 259 },
  { group: 'wei', name: '景元', startYear: 260, endYear: 263 },
  { group: 'wei', name: '咸熙', startYear: 264, endYear: 264 },

  // 三国：蜀汉
  { group: 'shu', name: '章武', startYear: 221, endYear: 222 },
  { group: 'shu', name: '建兴', startYear: 223, endYear: 237 },
  { group: 'shu', name: '延熙', startYear: 238, endYear: 257 },
  { group: 'shu', name: '景耀', startYear: 258, endYear: 262 },
  { group: 'shu', name: '炎兴', startYear: 263, endYear: 263 },

  // 三国：孙吴
  { group: 'wu', name: '黄武', startYear: 222, endYear: 228 },
  { group: 'wu', name: '黄龙', startYear: 229, endYear: 231 },
  { group: 'wu', name: '嘉禾', startYear: 232, endYear: 237 },
  { group: 'wu', name: '赤乌', startYear: 238, endYear: 250 },
  { group: 'wu', name: '太元', startYear: 251, endYear: 251 },
  { group: 'wu', name: '建兴', startYear: 252, endYear: 253 },
  { group: 'wu', name: '五凤', startYear: 254, endYear: 255 },
  { group: 'wu', name: '太平', startYear: 256, endYear: 257 },
  { group: 'wu', name: '永安', startYear: 258, endYear: 263 },
  { group: 'wu', name: '元兴', startYear: 264, endYear: 264 },
  { group: 'wu', name: '甘露', startYear: 265, endYear: 265 },
  { group: 'wu', name: '宝鼎', startYear: 266, endYear: 268 },
  { group: 'wu', name: '建衡', startYear: 269, endYear: 271 },
  { group: 'wu', name: '凤凰', startYear: 272, endYear: 274 },
  { group: 'wu', name: '天册', startYear: 275, endYear: 275 },
  { group: 'wu', name: '天玺', startYear: 276, endYear: 276 },
  { group: 'wu', name: '天纪', startYear: 277, endYear: 280 },

  // 西晋
  { group: 'jin-west', name: '泰始', startYear: 265, endYear: 274 },
  { group: 'jin-west', name: '咸宁', startYear: 275, endYear: 279 },
  { group: 'jin-west', name: '太康', startYear: 280, endYear: 289 },
  { group: 'jin-west', name: '永熙', startYear: 290, endYear: 290 },
  { group: 'jin-west', name: '元康', startYear: 291, endYear: 299 },
  { group: 'jin-west', name: '永康', startYear: 300, endYear: 300 },
  { group: 'jin-west', name: '永宁', startYear: 301, endYear: 301 },
  { group: 'jin-west', name: '太安', startYear: 302, endYear: 303 },
  { group: 'jin-west', name: '永兴', startYear: 304, endYear: 305 },
  { group: 'jin-west', name: '光熙', startYear: 306, endYear: 306 },
  { group: 'jin-west', name: '永嘉', startYear: 307, endYear: 312 },
  { group: 'jin-west', name: '建兴', startYear: 313, endYear: 316 },

  // 东晋
  { group: 'jin-east', name: '建武', startYear: 317, endYear: 317 },
  { group: 'jin-east', name: '大兴', startYear: 318, endYear: 321 },
  { group: 'jin-east', name: '永昌', startYear: 322, endYear: 322 },
  { group: 'jin-east', name: '太宁', startYear: 323, endYear: 325 },
  { group: 'jin-east', name: '咸和', startYear: 326, endYear: 334 },
  { group: 'jin-east', name: '咸康', startYear: 335, endYear: 342 },
  { group: 'jin-east', name: '建元', startYear: 343, endYear: 344 },
  { group: 'jin-east', name: '永和', startYear: 345, endYear: 356 },
  { group: 'jin-east', name: '升平', startYear: 357, endYear: 361 },
  { group: 'jin-east', name: '隆和', startYear: 362, endYear: 362 },
  { group: 'jin-east', name: '兴宁', startYear: 363, endYear: 365 },
  { group: 'jin-east', name: '太和', startYear: 366, endYear: 370 },
  { group: 'jin-east', name: '咸安', startYear: 371, endYear: 372 },
  { group: 'jin-east', name: '宁康', startYear: 373, endYear: 375 },
  { group: 'jin-east', name: '太元', startYear: 376, endYear: 396 },
  { group: 'jin-east', name: '隆安', startYear: 397, endYear: 401 },
  { group: 'jin-east', name: '元兴', startYear: 402, endYear: 404 },
  { group: 'jin-east', name: '义熙', startYear: 405, endYear: 418 },
  { group: 'jin-east', name: '元熙', startYear: 419, endYear: 419 },

  // 南朝（宋、齐、梁、陈）
  { group: 'southern', name: '永初', startYear: 420, endYear: 422 },
  { group: 'southern', name: '景平', startYear: 423, endYear: 423 },
  { group: 'southern', name: '元嘉', startYear: 424, endYear: 453 },
  { group: 'southern', name: '孝建', startYear: 454, endYear: 456 },
  { group: 'southern', name: '大明', startYear: 457, endYear: 464 },
  { group: 'southern', name: '泰始', startYear: 465, endYear: 471 },
  { group: 'southern', name: '泰豫', startYear: 472, endYear: 472 },
  { group: 'southern', name: '元徽', startYear: 473, endYear: 476 },
  { group: 'southern', name: '升明', startYear: 477, endYear: 478 },
  { group: 'southern', name: '建元', startYear: 479, endYear: 482 },
  { group: 'southern', name: '永明', startYear: 483, endYear: 493 },
  { group: 'southern', name: '建武', startYear: 494, endYear: 497 },
  { group: 'southern', name: '永泰', startYear: 498, endYear: 498 },
  { group: 'southern', name: '永元', startYear: 499, endYear: 500 },
  { group: 'southern', name: '中兴', startYear: 501, endYear: 501 },
  { group: 'southern', name: '天监', startYear: 502, endYear: 519 },
  { group: 'southern', name: '普通', startYear: 520, endYear: 526 },
  { group: 'southern', name: '大通', startYear: 527, endYear: 528 },
  { group: 'southern', name: '中大通', startYear: 529, endYear: 534 },
  { group: 'southern', name: '大同', startYear: 535, endYear: 545 },
  { group: 'southern', name: '中大同', startYear: 546, endYear: 546 },
  { group: 'southern', name: '太清', startYear: 547, endYear: 549 },
  { group: 'southern', name: '大宝', startYear: 550, endYear: 551 },
  { group: 'southern', name: '承圣', startYear: 552, endYear: 554 },
  { group: 'southern', name: '绍泰', startYear: 555, endYear: 555 },
  { group: 'southern', name: '太平', startYear: 556, endYear: 556 },
  { group: 'southern', name: '永定', startYear: 557, endYear: 559 },
  { group: 'southern', name: '天嘉', startYear: 560, endYear: 565 },
  { group: 'southern', name: '天康', startYear: 566, endYear: 566 },
  { group: 'southern', name: '光大', startYear: 567, endYear: 568 },
  { group: 'southern', name: '太建', startYear: 569, endYear: 582 },
  { group: 'southern', name: '至德', startYear: 583, endYear: 586 },
  { group: 'southern', name: '祯明', startYear: 587, endYear: 588 },

  // 隋
  { group: 'sui', name: '开皇', startYear: 581, endYear: 600 },
  { group: 'sui', name: '仁寿', startYear: 601, endYear: 604 },
  { group: 'sui', name: '大业', startYear: 605, endYear: 617 },

  // 唐
  { group: 'tang', name: '武德', startYear: 618, endYear: 626 },
  { group: 'tang', name: '贞观', startYear: 627, endYear: 649 },
  { group: 'tang', name: '永徽', startYear: 650, endYear: 655 },
  { group: 'tang', name: '显庆', startYear: 656, endYear: 660 },
  { group: 'tang', name: '龙朔', startYear: 661, endYear: 663 },
  { group: 'tang', name: '麟德', startYear: 664, endYear: 665 },
  { group: 'tang', name: '乾封', startYear: 666, endYear: 667 },
  { group: 'tang', name: '总章', startYear: 668, endYear: 669 },
  { group: 'tang', name: '咸亨', startYear: 670, endYear: 673 },
  { group: 'tang', name: '上元', startYear: 674, endYear: 675 },
  { group: 'tang', name: '仪凤', startYear: 676, endYear: 678 },
  { group: 'tang', name: '调露', startYear: 679, endYear: 679 },
  { group: 'tang', name: '永隆', startYear: 680, endYear: 680 },
  { group: 'tang', name: '开耀', startYear: 681, endYear: 681 },
  { group: 'tang', name: '永淳', startYear: 682, endYear: 682 },
  { group: 'tang', name: '弘道', startYear: 683, endYear: 683 },
  { group: 'tang', name: '光宅', startYear: 684, endYear: 684 },
  { group: 'tang', name: '垂拱', startYear: 685, endYear: 688 },
  { group: 'tang', name: '永昌', startYear: 689, endYear: 689 },
  { group: 'tang', name: '天授', startYear: 690, endYear: 691 },
  { group: 'tang', name: '长寿', startYear: 692, endYear: 693 },
  { group: 'tang', name: '延载', startYear: 694, endYear: 694 },
  { group: 'tang', name: '天册万岁', startYear: 695, endYear: 695 },
  { group: 'tang', name: '万岁通天', startYear: 696, endYear: 696 },
  { group: 'tang', name: '神功', startYear: 697, endYear: 697 },
  { group: 'tang', name: '圣历', startYear: 698, endYear: 699 },
  { group: 'tang', name: '久视', startYear: 700, endYear: 700 },
  { group: 'tang', name: '长安', startYear: 701, endYear: 704 },
  { group: 'tang', name: '神龙', startYear: 705, endYear: 706 },
  { group: 'tang', name: '景龙', startYear: 707, endYear: 709 },
  { group: 'tang', name: '景云', startYear: 710, endYear: 711 },
  { group: 'tang', name: '先天', startYear: 712, endYear: 712 },
  { group: 'tang', name: '开元', startYear: 713, endYear: 741 },
  { group: 'tang', name: '天宝', startYear: 742, endYear: 755 },
  { group: 'tang', name: '至德', startYear: 756, endYear: 757 },
  { group: 'tang', name: '乾元', startYear: 758, endYear: 759 },
  { group: 'tang', name: '上元', startYear: 760, endYear: 761 },
  { group: 'tang', name: '宝应', startYear: 762, endYear: 762 },
  { group: 'tang', name: '广德', startYear: 763, endYear: 764 },
  { group: 'tang', name: '永泰', startYear: 765, endYear: 765 },
  { group: 'tang', name: '大历', startYear: 766, endYear: 779 },
  { group: 'tang', name: '建中', startYear: 780, endYear: 783 },
  { group: 'tang', name: '兴元', startYear: 784, endYear: 784 },
  { group: 'tang', name: '贞元', startYear: 785, endYear: 804 },
  { group: 'tang', name: '永贞', startYear: 805, endYear: 805 },
  { group: 'tang', name: '元和', startYear: 806, endYear: 820 },
  { group: 'tang', name: '长庆', startYear: 821, endYear: 824 },
  { group: 'tang', name: '宝历', startYear: 825, endYear: 826 },
  { group: 'tang', name: '大和', startYear: 827, endYear: 835 },
  { group: 'tang', name: '开成', startYear: 836, endYear: 840 },
  { group: 'tang', name: '会昌', startYear: 841, endYear: 846 },
  { group: 'tang', name: '大中', startYear: 847, endYear: 859 },
  { group: 'tang', name: '咸通', startYear: 860, endYear: 873 },
  { group: 'tang', name: '乾符', startYear: 874, endYear: 879 },
  { group: 'tang', name: '广明', startYear: 880, endYear: 880 },
  { group: 'tang', name: '中和', startYear: 881, endYear: 884 },
  { group: 'tang', name: '光启', startYear: 885, endYear: 887 },
  { group: 'tang', name: '文德', startYear: 888, endYear: 888 },
  { group: 'tang', name: '龙纪', startYear: 889, endYear: 889 },
  { group: 'tang', name: '大顺', startYear: 890, endYear: 891 },
  { group: 'tang', name: '景福', startYear: 892, endYear: 893 },
  { group: 'tang', name: '乾宁', startYear: 894, endYear: 897 },
  { group: 'tang', name: '光化', startYear: 898, endYear: 900 },
  { group: 'tang', name: '天复', startYear: 901, endYear: 903 },
  { group: 'tang', name: '天祐', startYear: 904, endYear: 906 },

  // 五代（中原正统）
  { group: 'five-dynasties', name: '开平', startYear: 907, endYear: 910 },
  { group: 'five-dynasties', name: '乾化', startYear: 911, endYear: 914 },
  { group: 'five-dynasties', name: '贞明', startYear: 915, endYear: 920 },
  { group: 'five-dynasties', name: '龙德', startYear: 921, endYear: 922 },
  { group: 'five-dynasties', name: '同光', startYear: 923, endYear: 925 },
  { group: 'five-dynasties', name: '天成', startYear: 926, endYear: 929 },
  { group: 'five-dynasties', name: '长兴', startYear: 930, endYear: 933 },
  { group: 'five-dynasties', name: '清泰', startYear: 934, endYear: 935 },
  { group: 'five-dynasties', name: '天福', startYear: 936, endYear: 943 },
  { group: 'five-dynasties', name: '开运', startYear: 944, endYear: 946 },
  { group: 'five-dynasties', name: '天福', startYear: 936, endYear: 947 },
  { group: 'five-dynasties', name: '乾祐', startYear: 948, endYear: 950 },
  { group: 'five-dynasties', name: '广顺', startYear: 951, endYear: 953 },
  { group: 'five-dynasties', name: '显德', startYear: 954, endYear: 959 },

  // 南唐
  { group: 'southern-tang', name: '昇元', startYear: 937, endYear: 942 },
  { group: 'southern-tang', name: '保大', startYear: 943, endYear: 957 },
  { group: 'southern-tang', name: '中兴', startYear: 958, endYear: 958 },

  // 辽
  { group: 'liao', name: '神册', startYear: 916, endYear: 921 },
  { group: 'liao', name: '天赞', startYear: 922, endYear: 925 },
  { group: 'liao', name: '天显', startYear: 926, endYear: 937 },
  { group: 'liao', name: '会同', startYear: 938, endYear: 946 },
  { group: 'liao', name: '天禄', startYear: 947, endYear: 950 },
  { group: 'liao', name: '应历', startYear: 951, endYear: 968 },
  { group: 'liao', name: '保宁', startYear: 969, endYear: 978 },
  { group: 'liao', name: '乾亨', startYear: 979, endYear: 982 },
  { group: 'liao', name: '统和', startYear: 983, endYear: 1011 },
  { group: 'liao', name: '开泰', startYear: 1012, endYear: 1020 },
  { group: 'liao', name: '太平', startYear: 1021, endYear: 1030 },
  { group: 'liao', name: '景福', startYear: 1031, endYear: 1031 },
  { group: 'liao', name: '重熙', startYear: 1032, endYear: 1054 },
  { group: 'liao', name: '清宁', startYear: 1055, endYear: 1064 },
  { group: 'liao', name: '咸雍', startYear: 1065, endYear: 1074 },
  { group: 'liao', name: '大康', startYear: 1075, endYear: 1084 },
  { group: 'liao', name: '大安', startYear: 1085, endYear: 1094 },
  { group: 'liao', name: '寿昌', startYear: 1095, endYear: 1100 },
  { group: 'liao', name: '乾统', startYear: 1101, endYear: 1110 },
  { group: 'liao', name: '天庆', startYear: 1111, endYear: 1120 },
  { group: 'liao', name: '保大', startYear: 1121, endYear: 1125 },

  // 北宋
  { group: 'song-north', name: '建隆', startYear: 960, endYear: 962 },
  { group: 'song-north', name: '乾德', startYear: 963, endYear: 967 },
  { group: 'song-north', name: '开宝', startYear: 968, endYear: 975 },
  { group: 'song-north', name: '太平兴国', startYear: 976, endYear: 983 },
  { group: 'song-north', name: '雍熙', startYear: 984, endYear: 987 },
  { group: 'song-north', name: '端拱', startYear: 988, endYear: 989 },
  { group: 'song-north', name: '淳化', startYear: 990, endYear: 994 },
  { group: 'song-north', name: '至道', startYear: 995, endYear: 997 },
  { group: 'song-north', name: '咸平', startYear: 998, endYear: 1003 },
  { group: 'song-north', name: '景德', startYear: 1004, endYear: 1007 },
  { group: 'song-north', name: '大中祥符', startYear: 1008, endYear: 1016 },
  { group: 'song-north', name: '天禧', startYear: 1017, endYear: 1021 },
  { group: 'song-north', name: '乾兴', startYear: 1022, endYear: 1022 },
  { group: 'song-north', name: '天圣', startYear: 1023, endYear: 1031 },
  { group: 'song-north', name: '明道', startYear: 1032, endYear: 1033 },
  { group: 'song-north', name: '景祐', startYear: 1034, endYear: 1037 },
  { group: 'song-north', name: '宝元', startYear: 1038, endYear: 1039 },
  { group: 'song-north', name: '康定', startYear: 1040, endYear: 1040 },
  { group: 'song-north', name: '庆历', startYear: 1041, endYear: 1048 },
  { group: 'song-north', name: '皇祐', startYear: 1049, endYear: 1053 },
  { group: 'song-north', name: '至和', startYear: 1054, endYear: 1055 },
  { group: 'song-north', name: '嘉祐', startYear: 1056, endYear: 1063 },
  { group: 'song-north', name: '治平', startYear: 1064, endYear: 1067 },
  { group: 'song-north', name: '熙宁', startYear: 1068, endYear: 1077 },
  { group: 'song-north', name: '元丰', startYear: 1078, endYear: 1085 },
  { group: 'song-north', name: '元祐', startYear: 1086, endYear: 1093 },
  { group: 'song-north', name: '绍圣', startYear: 1094, endYear: 1097 },
  { group: 'song-north', name: '元符', startYear: 1098, endYear: 1100 },
  { group: 'song-north', name: '建中靖国', startYear: 1101, endYear: 1101 },
  { group: 'song-north', name: '崇宁', startYear: 1102, endYear: 1106 },
  { group: 'song-north', name: '大观', startYear: 1107, endYear: 1110 },
  { group: 'song-north', name: '政和', startYear: 1111, endYear: 1117 },
  { group: 'song-north', name: '重和', startYear: 1118, endYear: 1118 },
  { group: 'song-north', name: '宣和', startYear: 1119, endYear: 1125 },
  { group: 'song-north', name: '靖康', startYear: 1126, endYear: 1126 },

  // 南宋
  { group: 'song-south', name: '建炎', startYear: 1127, endYear: 1130 },
  { group: 'song-south', name: '绍兴', startYear: 1131, endYear: 1162 },
  { group: 'song-south', name: '隆兴', startYear: 1163, endYear: 1164 },
  { group: 'song-south', name: '乾道', startYear: 1165, endYear: 1173 },
  { group: 'song-south', name: '淳熙', startYear: 1174, endYear: 1189 },
  { group: 'song-south', name: '绍熙', startYear: 1190, endYear: 1194 },
  { group: 'song-south', name: '庆元', startYear: 1195, endYear: 1200 },
  { group: 'song-south', name: '嘉泰', startYear: 1201, endYear: 1204 },
  { group: 'song-south', name: '开禧', startYear: 1205, endYear: 1207 },
  { group: 'song-south', name: '嘉定', startYear: 1208, endYear: 1224 },
  { group: 'song-south', name: '宝庆', startYear: 1225, endYear: 1227 },
  { group: 'song-south', name: '绍定', startYear: 1228, endYear: 1233 },
  { group: 'song-south', name: '端平', startYear: 1234, endYear: 1236 },
  { group: 'song-south', name: '嘉熙', startYear: 1237, endYear: 1240 },
  { group: 'song-south', name: '淳祐', startYear: 1241, endYear: 1252 },
  { group: 'song-south', name: '宝祐', startYear: 1253, endYear: 1258 },
  { group: 'song-south', name: '开庆', startYear: 1259, endYear: 1259 },
  { group: 'song-south', name: '景定', startYear: 1260, endYear: 1264 },
  { group: 'song-south', name: '咸淳', startYear: 1265, endYear: 1274 },
  { group: 'song-south', name: '德祐', startYear: 1275, endYear: 1275 },
  { group: 'song-south', name: '景炎', startYear: 1276, endYear: 1277 },
  { group: 'song-south', name: '祥兴', startYear: 1278, endYear: 1279 },

  // 金
  { group: 'jin-jurchen', name: '收国', startYear: 1115, endYear: 1116 },
  { group: 'jin-jurchen', name: '天辅', startYear: 1117, endYear: 1122 },
  { group: 'jin-jurchen', name: '天会', startYear: 1123, endYear: 1137 },
  { group: 'jin-jurchen', name: '天眷', startYear: 1138, endYear: 1140 },
  { group: 'jin-jurchen', name: '皇统', startYear: 1141, endYear: 1148 },
  { group: 'jin-jurchen', name: '天德', startYear: 1149, endYear: 1152 },
  { group: 'jin-jurchen', name: '贞元', startYear: 1153, endYear: 1155 },
  { group: 'jin-jurchen', name: '正隆', startYear: 1156, endYear: 1160 },
  { group: 'jin-jurchen', name: '大定', startYear: 1161, endYear: 1189 },
  { group: 'jin-jurchen', name: '明昌', startYear: 1190, endYear: 1195 },
  { group: 'jin-jurchen', name: '承安', startYear: 1196, endYear: 1200 },
  { group: 'jin-jurchen', name: '泰和', startYear: 1201, endYear: 1208 },
  { group: 'jin-jurchen', name: '大安', startYear: 1209, endYear: 1211 },
  { group: 'jin-jurchen', name: '崇庆', startYear: 1212, endYear: 1212 },
  { group: 'jin-jurchen', name: '贞祐', startYear: 1213, endYear: 1216 },
  { group: 'jin-jurchen', name: '兴定', startYear: 1217, endYear: 1221 },
  { group: 'jin-jurchen', name: '元光', startYear: 1222, endYear: 1223 },
  { group: 'jin-jurchen', name: '正大', startYear: 1224, endYear: 1231 },
  { group: 'jin-jurchen', name: '天兴', startYear: 1232, endYear: 1234 },

  // 元
  { group: 'yuan', name: '中统', startYear: 1260, endYear: 1263 },
  { group: 'yuan', name: '至元', startYear: 1264, endYear: 1294 },
  { group: 'yuan', name: '元贞', startYear: 1295, endYear: 1296 },
  { group: 'yuan', name: '大德', startYear: 1297, endYear: 1307 },
  { group: 'yuan', name: '至大', startYear: 1308, endYear: 1311 },
  { group: 'yuan', name: '皇庆', startYear: 1312, endYear: 1313 },
  { group: 'yuan', name: '延祐', startYear: 1314, endYear: 1320 },
  { group: 'yuan', name: '至治', startYear: 1321, endYear: 1323 },
  { group: 'yuan', name: '泰定', startYear: 1324, endYear: 1327 },
  { group: 'yuan', name: '天历', startYear: 1328, endYear: 1329 },
  { group: 'yuan', name: '至顺', startYear: 1330, endYear: 1332 },
  { group: 'yuan', name: '元统', startYear: 1333, endYear: 1334 },
  { group: 'yuan', name: '至元', startYear: 1335, endYear: 1340 },
  { group: 'yuan', name: '至正', startYear: 1341, endYear: 1368 },

  // 明
  { group: 'ming', name: '洪武', startYear: 1368, endYear: 1398 },
  { group: 'ming', name: '建文', startYear: 1399, endYear: 1402 },
  { group: 'ming', name: '永乐', startYear: 1403, endYear: 1424 },
  { group: 'ming', name: '洪熙', startYear: 1425, endYear: 1425 },
  { group: 'ming', name: '宣德', startYear: 1426, endYear: 1435 },
  { group: 'ming', name: '正统', startYear: 1436, endYear: 1449 },
  { group: 'ming', name: '景泰', startYear: 1450, endYear: 1456 },
  { group: 'ming', name: '天顺', startYear: 1457, endYear: 1464 },
  { group: 'ming', name: '成化', startYear: 1465, endYear: 1487 },
  { group: 'ming', name: '弘治', startYear: 1488, endYear: 1505 },
  { group: 'ming', name: '正德', startYear: 1506, endYear: 1521 },
  { group: 'ming', name: '嘉靖', startYear: 1522, endYear: 1566 },
  { group: 'ming', name: '隆庆', startYear: 1567, endYear: 1572 },
  { group: 'ming', name: '万历', startYear: 1573, endYear: 1619 },
  { group: 'ming', name: '泰昌', startYear: 1620, endYear: 1620 },
  { group: 'ming', name: '天启', startYear: 1621, endYear: 1627 },
  { group: 'ming', name: '崇祯', startYear: 1628, endYear: 1644 },

  // 后金 / 入关前清
  { group: 'later-jin', name: '天命', startYear: 1616, endYear: 1626 },
  { group: 'later-jin', name: '天聪', startYear: 1627, endYear: 1635 },
  { group: 'later-jin', name: '崇德', startYear: 1636, endYear: 1643 },

  // 清（入关后）
  { group: 'qing', name: '顺治', startYear: 1644, endYear: 1661 },
  { group: 'qing', name: '康熙', startYear: 1662, endYear: 1722 },
  { group: 'qing', name: '雍正', startYear: 1723, endYear: 1735 },
  { group: 'qing', name: '乾隆', startYear: 1736, endYear: 1795 },
  { group: 'qing', name: '嘉庆', startYear: 1796, endYear: 1820 },
  { group: 'qing', name: '道光', startYear: 1821, endYear: 1850 },
  { group: 'qing', name: '咸丰', startYear: 1851, endYear: 1861 },
  { group: 'qing', name: '同治', startYear: 1862, endYear: 1874 },
  { group: 'qing', name: '光绪', startYear: 1875, endYear: 1908 },
  { group: 'qing', name: '宣统', startYear: 1909, endYear: 1911 },
];

/** Mainline chronological lineage used as fallback when a poet spans dynasties. */
const MAINLINE_GROUPS: readonly EraDynastyGroup[] = [
  'han-west',
  'xin',
  'han-east',
  'wei',
  'jin-west',
  'jin-east',
  'southern',
  'sui',
  'tang',
  'five-dynasties',
  'song-north',
  'song-south',
  'qing',
  'ming',
  'yuan',
];

const CHINESE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;

export function toChineseEraYear(yearNumber: number): string {
  if (yearNumber <= 1) return '元年';
  if (yearNumber < 10) return `${CHINESE_DIGITS[yearNumber]}年`;
  if (yearNumber === 10) return '十年';
  if (yearNumber < 20) return `十${CHINESE_DIGITS[yearNumber - 10]}年`;
  const tens = Math.floor(yearNumber / 10);
  const ones = yearNumber % 10;
  return `${CHINESE_DIGITS[tens]}十${ones === 0 ? '' : CHINESE_DIGITS[ones]}年`;
}

function preferredDynastyGroups(dynasty = ''): EraDynastyGroup[] {
  const clean = dynasty.replace(/[朝代\s]/g, '');
  if (!clean) return [];
  if (clean.includes('蜀')) return ['shu', 'han-east'];
  if (clean.includes('东吴') || clean.includes('孙吴') || clean === '吴') return ['wu', 'han-east'];
  if (clean.includes('三国')) return ['wei', 'shu', 'wu', 'han-east'];
  if (clean.includes('西汉')) return ['han-west', 'xin'];
  if (clean.includes('东汉')) return ['han-east'];
  if (clean.includes('五代') || clean.includes('后汉')) {
    return ['five-dynasties', 'southern-tang', 'tang', 'song-north'];
  }
  if (clean.includes('汉')) return ['han-west', 'han-east', 'xin'];
  if (clean.includes('魏')) return ['wei', 'han-east', 'jin-west'];
  if (clean.includes('西晋')) return ['jin-west', 'wei'];
  if (clean.includes('东晋')) return ['jin-east', 'southern'];
  if (clean.includes('晋')) return ['jin-west', 'jin-east', 'southern'];
  if (clean.includes('南朝') || clean.includes('南北朝') || clean.includes('六朝') ||
      clean.includes('刘宋') || clean.includes('梁') || clean.includes('陈') || clean.includes('齐')) {
    return ['southern', 'jin-east', 'sui'];
  }
  if (clean.includes('隋')) return ['sui', 'tang', 'southern'];
  if (clean.includes('南唐')) return ['southern-tang', 'five-dynasties', 'song-north'];
  if (clean.includes('唐')) return ['tang', 'five-dynasties'];
  if (clean.includes('辽')) return ['liao', 'song-north'];
  if (clean.includes('北宋')) return ['song-north', 'song-south'];
  if (clean.includes('南宋')) return ['song-south', 'song-north'];
  if (clean.includes('宋')) return ['song-north', 'song-south'];
  if (clean.includes('金')) return ['jin-jurchen', 'yuan', 'song-south'];
  if (clean.includes('元')) return ['yuan', 'song-south', 'ming'];
  if (clean.includes('明')) return ['ming', 'yuan', 'qing'];
  if (clean.includes('清')) return ['qing', 'later-jin', 'ming'];
  return [];
}

function findSpan(year: number, groups: readonly EraDynastyGroup[]): EraSpan | undefined {
  for (const group of groups) {
    const span = CHINESE_ERA_SPANS.find(
      (entry) => entry.group === group && year >= entry.startYear && year <= entry.endYear,
    );
    if (span) return span;
  }
  return undefined;
}

/**
 * Look up the Chinese imperial era name and year number for a given Gregorian year.
 * Negative years represent BCE (e.g. -104 = 公元前104年 -> 太初元年).
 */
export function lookupChineseEraYear(gregorianYear: number, dynasty = ''): EraYearMatch | null {
  if (!Number.isInteger(gregorianYear) || gregorianYear === 0) return null;
  // Historical Chinese reign eras start at 140 BCE (建元元年) and end at 1911 (宣统三年).
  if (gregorianYear < -140 || gregorianYear > 1911) return null;

  const preferred = preferredDynastyGroups(dynasty);
  const span =
    (preferred.length > 0 ? findSpan(gregorianYear, preferred) : undefined) ??
    findSpan(gregorianYear, MAINLINE_GROUPS);

  if (!span) return null;

  // Handle BCE -> CE boundary cleanly (there is no year 0 in Gregorian chronology).
  const offset =
    span.startYear < 0 && gregorianYear > 0
      ? gregorianYear - span.startYear
      : gregorianYear - span.startYear + 1;

  return {
    eraName: span.name,
    eraYear: offset,
    group: span.group,
    startYear: span.startYear,
  };
}

interface ParsedGregorianRange {
  readonly startYear: number;
  readonly endYear: number;
  readonly normalizedGregorian: string;
  readonly trailingSuffix: string;
}

const TRAILING_QUALIFIER_RE =
  /^(?:(?:约|年约|时年|享年)?(?:\d{1,3}(?:\s*[—–\-－~～至到]\s*(?:约)?\d{1,3})?|[一二三四五六七八九十百两]+)(?:余|多)?岁(?:左右|前后)?|早年|少年|青年|壮年|中年|晚年|暮年|临终|卒年)$/u;

/**
 * Split off an optional trailing age or life-stage qualifier (e.g. `· 约53岁`,
 * `（53岁）`, `，45—49岁`) so the leading Gregorian year/range can still be
 * enriched with its Chinese imperial era name.
 */
function splitGregorianAndQualifier(rawLabel: string): { core: string; suffix: string } {
  const trimmed = rawLabel.trim();

  // Case 1: Separated by middle dot / comma / pipe, e.g. `207年 · 约53岁`
  const sepMatch = trimmed.match(/^(.+?)\s*[·•|，,]\s*([^·•|，,]+)$/);
  if (sepMatch) {
    const [, left, right] = sepMatch;
    const cleanRight = right.trim();
    if (TRAILING_QUALIFIER_RE.test(cleanRight)) {
      return { core: left.trim(), suffix: ` · ${cleanRight}` };
    }
  }

  // Case 2: Trailing parenthesized age/stage, e.g. `207年（约53岁）`
  const parenMatch = trimmed.match(/^(.+?)\s*[（(]\s*([^（）()]+?)\s*[）)]$/);
  if (parenMatch) {
    const [, left, inner] = parenMatch;
    const cleanInner = inner.trim();
    if (TRAILING_QUALIFIER_RE.test(cleanInner)) {
      return { core: left.trim(), suffix: ` · ${cleanInner}` };
    }
  }

  return { core: trimmed, suffix: '' };
}

/**
 * Parse a purely Gregorian-year label (e.g. `1049－约1070`, `约1078—1079`, `1085年`,
 * `1085年前后`, `207年 · 约53岁`, `207年秋`).
 * Returns `null` if the label already carries an era name, descriptive prose, or non-year text.
 */
function parsePureGregorianLabel(rawLabel: string): ParsedGregorianRange | null {
  const { core: trimmed, suffix: trailingSuffix } = splitGregorianAndQualifier(rawLabel);
  if (!trimmed) return null;

  // If the core string already contains anything outside Gregorian year syntax, leave it untouched.
  const stripped = trimmed
    .replace(/公元/g, '')
    .replace(/(?:前)?\d{1,4}(?:年[春夏秋冬])?/g, '')
    .replace(/[约前后左右年初末间至到—–－\-~～·、，,（）()\s]/g, '');
  if (stripped.length > 0) return null;

  const tokenRegex = /(约)?(公元)?(前)?(\d{1,4})(年[春夏秋冬]?|[春夏秋冬])?/g;
  const matches = [...trimmed.matchAll(tokenRegex)];
  if (matches.length === 0 || matches.length > 2) return null;

  const toYear = (m: RegExpMatchArray) => {
    const n = Number(m[4]);
    return m[3] ? -n : n;
  };

  const startYear = toYear(matches[0]);
  const endYear = matches.length === 2 ? toYear(matches[1]) : startYear;
  if (matches.length === 2 && startYear > endYear) return null;

  // Normalize display string for the parenthesized Gregorian part.
  const hasApproxOrSeasonSuffix = /(?:前后|左右|年[春夏秋冬])$/.test(trimmed);
  let normalized = trimmed
    .replace(/^（(.+)）$/, '$1')
    .replace(/^\((.+)\)$/, '$1')
    .replace(/[－–\-~～]/g, '—')
    .replace(/\s*—\s*/g, '—')
    .replace(/\s*至\s*/g, '—')
    .trim();

  if (!hasApproxOrSeasonSuffix && !normalized.endsWith('年')) {
    normalized = `${normalized}年`;
  }

  return { startYear, endYear, normalizedGregorian: normalized, trailingSuffix };
}

/**
 * Enrich a Gregorian-only `yearLabel` with historically accurate Chinese imperial era names.
 *
 * Examples:
 * - `1049－约1070` (宋) -> `皇祐元年至熙宁三年（1049—约1070年）`
 * - `约1078－1079` (宋) -> `元丰元年至二年（约1078—1079年）`
 * - `207年 · 约53岁` (汉末) -> `建安十二年（207年） · 约53岁`
 * - `1085` (宋) -> `元丰八年（1085年）`
 * - `开元十二至十三年（724—725年）` -> unchanged
 */
export function enrichYearLabelWithEra(yearLabel: string, dynasty = ''): string {
  const trimmed = (yearLabel ?? '').trim();
  if (!trimmed) return trimmed;

  const parsed = parsePureGregorianLabel(trimmed);
  if (!parsed) return trimmed;

  const startEra = lookupChineseEraYear(parsed.startYear, dynasty);
  const endEra =
    parsed.endYear === parsed.startYear
      ? startEra
      : lookupChineseEraYear(parsed.endYear, dynasty);

  if (!startEra || !endEra) return trimmed;

  const startText = `${startEra.eraName}${toChineseEraYear(startEra.eraYear)}`;
  let eraRange: string;
  if (parsed.startYear === parsed.endYear) {
    eraRange = startText;
  } else if (startEra.eraName === endEra.eraName && startEra.startYear === endEra.startYear) {
    eraRange = `${startText}至${toChineseEraYear(endEra.eraYear)}`;
  } else {
    eraRange = `${startText}至${endEra.eraName}${toChineseEraYear(endEra.eraYear)}`;
  }

  return `${eraRange}（${parsed.normalizedGregorian}）${parsed.trailingSuffix}`;
}
