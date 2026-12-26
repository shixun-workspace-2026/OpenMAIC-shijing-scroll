import { expect, it } from 'vitest';
import { searchMapPlaces } from '@/lib/poetry/place-search';
import { relatedPoemPlaceTerms } from '@/lib/poetry/related-poem-places';

it('keeps Yueyang Tower and Dongting Lake as independent search targets', () => {
  const tower = searchMapPlaces('岳阳楼')[0];
  const lake = searchMapPlaces('洞庭湖')[0];
  expect(tower).toMatchObject({ title: '岳阳楼', landmark: { id: 'dongting-yueyang', category: 'landmark' } });
  expect(lake).toMatchObject({ title: '洞庭湖', landmark: { id: 'dongting-lake', category: 'water' } });
  if (tower.kind === 'landmark' && lake.kind === 'landmark') {
    expect(tower.landmark.lng).not.toBe(lake.landmark.lng);
  }
  expect(searchMapPlaces('洞庭')[0]).toMatchObject({ title: '洞庭湖' });
  expect(searchMapPlaces('洞庭湖岳阳楼')[0]).toMatchObject({ title: '岳阳楼' });
});

it('labels a nearby match as an association instead of an ancient name', () => {
  const tower = searchMapPlaces('洞庭湖').find((item) => item.kind === 'landmark' && item.landmark.id === 'dongting-yueyang');
  expect(tower).toMatchObject({ matchedRelation: 'nearby' });
});

it('uses genuine aliases for related poems without borrowing nearby-place names', () => {
  expect(relatedPoemPlaceTerms('洞庭湖岳阳楼')).toContain('岳阳楼');
  expect(relatedPoemPlaceTerms('岳阳楼')).not.toContain('洞庭');
  expect(relatedPoemPlaceTerms('岳阳楼')).not.toContain('巴陵');
  expect(relatedPoemPlaceTerms('洞庭湖')).toEqual(['洞庭湖', '洞庭']);
});
