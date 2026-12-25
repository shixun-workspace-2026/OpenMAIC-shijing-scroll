import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn() }));
vi.mock('@/lib/persistence/server-provider', () => ({ getServerPersistenceProvider: async () => ({ pool: {} }) }));
vi.mock('@/lib/server/poetry-map-cache', () => ({ readPoetryMapCache: mocks.read, writePoetryMapCache: mocks.write }));
import { readStoredPoetItinerary, writeStoredPoetItinerary, poetItineraryCacheKey } from '@/lib/server/poetry-itinerary-cache';
import { biographyGeography } from '@/lib/poetry/biography-geography';
import type { PoetItinerary } from '@/lib/poetry/poet-itineraries';
import { normalizeStoredItinerary, itineraryToGeographyAnalysis } from '@/lib/poetry/poet-itineraries';
import { chronologyStopKey } from '@/lib/poetry/poet-chronology';
const itinerary: PoetItinerary = { id: 'dyn-韦应物', name: '韦应物', dynasty: '唐', epithet: '', lifespan: '', summary: '',
  stops: [{ id: 'wei-chuzhou', placeName: '滁州', stage: 'official', stageNote: '任滁州刺史', event: '任滁州刺史', yearLabel: '781—785年', poems: [] }] };
describe('shared cached poet itinerary', () => {
  it('recognizes a cached poet and city outside the static featured dictionaries', () => {
    const dynamic: PoetItinerary = { ...itinerary, id: 'dynamic-case', name: '测试作者',
      stops: [{ ...itinerary.stops[0], id: 'independent-stop', placeName: '测试古城',
        event: '任测试古城太守', stageNote: '任太守', lng: 115.2, lat: 28.1 }] };
    const mention = biographyGeography('任测试古城太守。', dynamic.name, '唐', dynamic)[0].mentions[0];
    expect(mention.place.name).toBe('测试古城');
    expect(mention.stopId).toBe('independent-stop');
    expect(biographyGeography('友人任测试古城太守。', dynamic.name, '唐', dynamic)[0].mentions[0].stopId).toBeUndefined();
  });
  it('corrects old city-to-scenery cache bindings and keeps the period link and works', () => {
    const old = { ...itinerary, stops: [{ ...itinerary.stops[0], landmarkId: 'chuzhou-zuiweng',
      modernName: '安徽省滁州市琅琊山', lng: 118.2735, lat: 32.2814 }] };
    const corrected = normalizeStoredItinerary(old);
    expect(corrected.stops[0].id).toBe('wei-chuzhou');
    expect(corrected.stops[0].landmarkId).toBeUndefined();
    expect(corrected.stops[0].modernName).not.toContain('琅琊山');
    expect(itineraryToGeographyAnalysis(corrected).places[0]).toMatchObject({ lng: 118.32, lat: 32.3 });
    expect(chronologyStopKey(corrected, 'wei-chuzhou')).toBe('dyn-韦应物-chuzhou');
  });
  beforeEach(() => { vi.stubEnv('DATABASE_URL', 'postgresql://unused'); mocks.read.mockReset().mockResolvedValue(null); mocks.write.mockReset(); });
  it('reuses a legacy cached itinerary in biography without generation', async () => {
    mocks.read.mockImplementation(async (_pool, key) => key === 'poet-itinerary:v1:韦应物' ? itinerary : null);
    const value = await readStoredPoetItinerary('韦应物', '唐');
    expect(value).toMatchObject({ ...itinerary, stops: [{ ...itinerary.stops[0], lng: 118.32, lat: 32.3 }] });
    expect(biographyGeography('任滁州刺史。', '韦应物', '唐', value)[0].mentions[0].stopId).toBe('wei-chuzhou');
    expect(await readStoredPoetItinerary('韦应物', '宋')).toBeNull();
  });
  it('writes qualified identity keys and reads dynamic IDs used by chronology', async () => {
    await writeStoredPoetItinerary(itinerary);
    expect(mocks.write.mock.calls.map(call => call[1])).toContain(poetItineraryCacheKey('韦应物', '唐'));
    mocks.read.mockResolvedValue(itinerary);
    expect(await readStoredPoetItinerary('dyn-韦应物', '唐')).toMatchObject({ id: itinerary.id,
      name: itinerary.name, stops: [{ id: itinerary.stops[0].id, lng: 118.32, lat: 32.3 }] });
  });
  it('resolves a curated poet by the ID used by the chronology API', async () => {
    expect((await readStoredPoetItinerary('dufu'))?.name).toBe('杜甫');
    expect(mocks.read).not.toHaveBeenCalled();
    expect(await readStoredPoetItinerary('dufu', '宋')).toBeNull();
  });
});
