import { describe, expect, it } from 'vitest';
import {
  enrichYearLabelWithEra,
  lookupChineseEraYear,
  toChineseEraYear,
} from '@/lib/poetry/chinese-era-calendar';
import {
  normalizeStoredItinerary,
  type PoetItinerary,
} from '@/lib/poetry/poet-itineraries';

describe('chinese-era-calendar', () => {
  it('formats Chinese era year numbers idiomatically', () => {
    expect(toChineseEraYear(1)).toBe('元年');
    expect(toChineseEraYear(2)).toBe('二年');
    expect(toChineseEraYear(10)).toBe('十年');
    expect(toChineseEraYear(12)).toBe('十二年');
    expect(toChineseEraYear(20)).toBe('二十年');
    expect(toChineseEraYear(25)).toBe('二十五年');
    expect(toChineseEraYear(61)).toBe('六十一年');
  });

  it('enriches all 7 cached Qin Guan Gregorian stops accurately', () => {
    expect(enrichYearLabelWithEra('1049－约1070', '宋')).toBe('皇祐元年至熙宁三年（1049—约1070年）');
    expect(enrichYearLabelWithEra('约1078－1079', '宋')).toBe('元丰元年至二年（约1078—1079年）');
    expect(enrichYearLabelWithEra('约1079－1084', '宋')).toBe('元丰二年至七年（约1079—1084年）');
    expect(enrichYearLabelWithEra('约1085－1094', '宋')).toBe('元丰八年至绍圣元年（约1085—1094年）');
    expect(enrichYearLabelWithEra('1095－1096', '宋')).toBe('绍圣二年至三年（1095—1096年）');
    expect(enrichYearLabelWithEra('1097－1098', '宋')).toBe('绍圣四年至元符元年（1097—1098年）');
    expect(enrichYearLabelWithEra('1098－1100', '宋')).toBe('元符元年至三年（1098—1100年）');
  });

  it('covers Han, Wei-Jin, Tang, Song, Jin, Yuan, Ming, and Qing eras accurately', () => {
    expect(enrichYearLabelWithEra('前104—前101年', '西汉')).toBe('太初元年至四年（前104—前101年）');
    expect(enrichYearLabelWithEra('208年', '东汉')).toBe('建安十三年（208年）');
    expect(enrichYearLabelWithEra('353年', '东晋')).toBe('永和九年（353年）');
    expect(enrichYearLabelWithEra('724—725', '唐')).toBe('开元十二年至十三年（724—725年）');
    expect(enrichYearLabelWithEra('756—757年', '唐')).toBe('至德元年至二年（756—757年）');
    expect(enrichYearLabelWithEra('1046年', '北宋')).toBe('庆历六年（1046年）');
    expect(enrichYearLabelWithEra('1131—1155', '南宋')).toBe('绍兴元年至二十五年（1131—1155年）');
    expect(enrichYearLabelWithEra('1341—1367', '元')).toBe('至正元年至二十七年（1341—1367年）');
    expect(enrichYearLabelWithEra('1368—1398', '明')).toBe('洪武元年至三十一年（1368—1398年）');
    expect(enrichYearLabelWithEra('1736—1795', '清')).toBe('乾隆元年至六十年（1736—1795年）');
  });

  it('disambiguates overlapping reign years by poet dynasty and supports cross-dynasty fallback', () => {
    expect(lookupChineseEraYear(1644, '明')?.eraName).toBe('崇祯');
    expect(lookupChineseEraYear(1644, '明')?.eraYear).toBe(17);
    expect(lookupChineseEraYear(1644, '清')?.eraName).toBe('顺治');
    expect(lookupChineseEraYear(1644, '清')?.eraYear).toBe(1);

    expect(lookupChineseEraYear(1276, '宋')?.eraName).toBe('景炎');
    expect(lookupChineseEraYear(1276, '元')?.eraName).toBe('至元');
    expect(lookupChineseEraYear(1205, '金')?.eraName).toBe('泰和');
    expect(lookupChineseEraYear(1205, '宋')?.eraName).toBe('开禧');

    expect(lookupChineseEraYear(234, '蜀汉')?.eraName).toBe('建兴');
    expect(lookupChineseEraYear(234, '魏')?.eraName).toBe('青龙');

    // Early Ming poet born during late Yuan
    expect(enrichYearLabelWithEra('1350—1374', '明')).toBe('至正十年至洪武七年（1350—1374年）');
  });

  it('preserves labels that already have era names, prose labels, or pre-era years', () => {
    expect(enrichYearLabelWithEra('开元十二至十三年（724—725年）', '唐')).toBe(
      '开元十二至十三年（724—725年）',
    );
    expect(enrichYearLabelWithEra('贞元九年（793）至贞元末年', '唐')).toBe(
      '贞元九年（793）至贞元末年',
    );
    expect(enrichYearLabelWithEra('早年及晚年归隐', '唐')).toBe('早年及晚年归隐');
    expect(enrichYearLabelWithEra('宣州团练判官时期（具体起讫待考）', '唐')).toBe(
      '宣州团练判官时期（具体起讫待考）',
    );
    // Pre-Qin (before 140 BCE) has no imperial era name
    expect(enrichYearLabelWithEra('前340—前278年', '先秦')).toBe('前340—前278年');
  });

  it('enriches Gregorian labels that carry trailing age or season qualifiers', () => {
    expect(enrichYearLabelWithEra('207年 · 约53岁', '汉末')).toBe('建安十二年（207年） · 约53岁');
    expect(enrichYearLabelWithEra('207年（约53岁）', '东汉')).toBe('建安十二年（207年） · 约53岁');
    expect(enrichYearLabelWithEra('1080—1084年 · 45—49岁', '宋')).toBe(
      '元丰三年至七年（1080—1084年） · 45—49岁',
    );
    expect(enrichYearLabelWithEra('207年秋 · 约53岁', '汉末')).toBe(
      '建安十二年（207年秋） · 约53岁',
    );
    // Already carrying an era name plus age stays untouched
    expect(enrichYearLabelWithEra('建安十二年（207年） · 约53岁', '汉末')).toBe(
      '建安十二年（207年） · 约53岁',
    );
  });

  it('automatically enriches cached itineraries during normalizeStoredItinerary', () => {
    const cachedQinGuan: PoetItinerary = {
      id: 'dyn-秦观',
      name: '秦观',
      dynasty: '宋',
      epithet: '淮海居士',
      lifespan: '1049－1100',
      summary: '北宋词人',
      stops: [
        {
          id: '秦观-1-gaoyou',
          placeName: '高邮',
          modernName: '江苏省扬州市',
          province: '江苏省',
          yearLabel: '1049－约1070',
          stage: 'youth',
          stageNote: '出生于高邮军',
          event: '秦观出生于高邮',
          poems: [],
        },
        {
          id: '秦观-2-xuzhou',
          placeName: '徐州',
          modernName: '江苏省徐州市',
          province: '江苏省',
          yearLabel: '约1078－1079',
          stage: 'travel',
          stageNote: '游学拜访苏轼',
          event: '作《黄楼赋》',
          poems: [],
        },
      ],
    };

    const normalized = normalizeStoredItinerary(cachedQinGuan);
    expect(normalized.stops[0]?.yearLabel).toBe('皇祐元年至熙宁三年（1049—约1070年）');
    expect(normalized.stops[1]?.yearLabel).toBe('元丰元年至二年（约1078—1079年）');
  });
});
