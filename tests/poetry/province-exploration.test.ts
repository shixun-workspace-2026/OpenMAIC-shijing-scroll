import { describe, expect, it } from 'vitest';
import {
  canonicalProvinceName,
  provinceLandmarks,
  provinceSearchTerms,
} from '@/lib/poetry/province-exploration';

describe('province discovery geography', () => {
  it.each([
    ['江苏', '江苏省'],
    ['广西', '广西壮族自治区'],
    ['香港', '香港特别行政区'],
    ['新疆维吾尔自治区', '新疆维吾尔自治区'],
  ])('normalizes %s', (input, expected) => {
    expect(canonicalProvinceName(input)).toBe(expected);
  });
  it('does not substitute a nearby province for an unknown name', () => {
    expect(canonicalProvinceName('江南')).toBeNull();
    expect(provinceLandmarks('江南')).toEqual([]);
  });
  it('collects only landmarks belonging to the chosen modern province', () => {
    const places = provinceLandmarks('江苏');
    expect(places.some((place) => place.name === '寒山寺')).toBe(true);
    expect(places.every((place) => place.province === '江苏省')).toBe(true);
    expect(places.some((place) => place.name === '黄鹤楼')).toBe(false);
  });
  it('uses exact ancient place aliases instead of broader discovery hints', () => {
    const terms = provinceSearchTerms('江苏').map((item) => item.term);
    expect(terms).toContain('姑苏');
    expect(terms).toContain('广陵');
    expect(terms).toContain('金陵');
    expect(terms).not.toContain('江南');
    expect(terms).not.toContain('黄鹤楼');
    expect(terms).not.toContain('凤凰台');
    expect(terms).not.toContain('金山');
  });
});
