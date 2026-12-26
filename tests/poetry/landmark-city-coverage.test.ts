import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHINA_ADMIN_COORDS, POETRY_GEO_LANDMARKS } from '@/lib/poetry/geo-gazetteer';
import { mapLandmarkForPlace } from '@/lib/poetry/map-landmarks';
import { resolveArchetypeLandmarkForPlace } from '@/lib/poetry/landmark-archetypes';

describe('city model coverage across map entry points', () => {
  it('covers collected cities even when a legacy trace entry omits category', () => {
    const cities = POETRY_GEO_LANDMARKS.filter(p => p.category === 'city');
    const audit = cities.map(p => ({ id: p.id, name: p.name,
      typed: !!mapLandmarkForPlace(p),
      trace: !!mapLandmarkForPlace({ id: p.id, name: p.name, lng: p.lng, lat: p.lat }),
    }));
    writeFileSync('D:/work1/output/landmark-city-coverage.json', JSON.stringify(audit, null, 2));
    expect(audit.filter(p => !p.trace)).toEqual([]);
  });
  it('covers Hangzhou and every modern city carried by the search interface', () => {
    for (const [name, p] of Object.entries(CHINA_ADMIN_COORDS)) {
      if (/省$|自治区$/.test(name)) continue;
      expect(mapLandmarkForPlace({ name, category: 'city', lng: p.lng, lat: p.lat }), name).toBeDefined();
    }
    expect(mapLandmarkForPlace({ name: '杭州', lng: 120.15, lat: 30.28 })).toBeDefined();
  });
  it('uses the shared city gate for Changan and keeps its aliases consistent', () => {
    for (const name of ['长安', '西安', '京兆']) {
      expect(resolveArchetypeLandmarkForPlace({ name, lng: 108.9402, lat: 34.3416 })?.archetype).toBe('city-gate');
      expect(mapLandmarkForPlace({ name, lng: 108.9402, lat: 34.3416 })?.focusDistance).toBe(8.8);
    }
  });
  it('preserves distinct sites and deliberate exclusions', () => {
    expect(resolveArchetypeLandmarkForPlace({ name: '杭州西湖', lng: 120.1487, lat: 30.2427 })?.archetype).toBe('ferry-pier');
    for (const name of ['剑外', '蓟北', '黄鹤楼', '鹦鹉洲'])
      expect(mapLandmarkForPlace({ name, lng: 112, lat: 32 })).toBeUndefined();
  });
});
