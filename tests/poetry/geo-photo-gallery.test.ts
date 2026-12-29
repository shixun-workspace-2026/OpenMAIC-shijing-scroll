import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/server/poetry-geo-photo-review', () => ({
  reviewGeoPhotos: vi.fn(),
  downloadGeoPhoto: vi.fn(),
}));
import {
  collectPhotoCandidates,
  galleryPhotos,
  photoId,
  validateGallerySelection,
} from '@/lib/server/poetry-geo-photos';
import { resolvePhotoProfile } from '@/lib/poetry/geo-photo-policy';
import type { GeoPhoto } from '@/lib/poetry/geo-photo-policy';
const p = (name: string): GeoPhoto => ({
  id: photoId(`https://example.com/${name}`),
  imageUrl: `https://example.com/${name}`,
  caption: name,
  source: 'amap',
  pageUrl: '',
  poiName: '寒山寺',
  review: 'human',
});
describe('reviewed atlas gallery', () => {
  it('collects multiple exact-place candidates while rejecting similarly named hotels and wrong cities', async () => {
    vi.stubEnv('AMAP_WEB_KEY', 'test-key');
    const fetcher = vi.fn(async () =>
      Response.json({
        status: '1',
        pois: [
          {
            id: 'temple',
            name: '寒山寺',
            cityname: '苏州市',
            pname: '江苏省',
            photos: [{ url: 'https://example.com/a.jpg' }, { url: 'https://example.com/b.jpg' }],
          },
          {
            id: 'hotel',
            name: '寒山寺酒店',
            cityname: '苏州市',
            pname: '江苏省',
            photos: [{ url: 'https://example.com/hotel.jpg' }],
          },
          {
            id: 'other',
            name: '寒山寺',
            cityname: '另一个市',
            pname: '江苏省',
            photos: [{ url: 'https://example.com/wrong-city.jpg' }],
          },
          {
            id: 'unrelated',
            name: '天平山',
            cityname: '苏州市',
            pname: '江苏省',
            photos: [{ url: 'https://example.com/other.jpg' }],
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetcher);
    try {
      const result = await collectPhotoCandidates(resolvePhotoProfile('寒山寺', '江苏省苏州市'));
      expect(result.map((p) => p.imageUrl)).toEqual([
        'https://example.com/a.jpg',
        'https://example.com/b.jpg',
      ]);
      expect(result.every((p) => p.pageUrl.includes('/detail/temple'))).toBe(true);
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
  it('keeps explicit empty selection and blocks curated images', () => {
    const a = p('a'),
      b = p('b');
    expect(
      galleryPhotos({ selected: [], reviewed: [b], blocked: [], expiresAt: Date.now() + 1000 }, [
        a,
      ]),
    ).toEqual([]);
    expect(
      galleryPhotos(
        { selected: null, reviewed: [b], blocked: [a.id], expiresAt: Date.now() + 1000 },
        [a],
      ),
    ).toEqual([]);
  });
  it('prefers curated images, expires automatic results and preserves manual order', () => {
    const a = p('a'),
      b = p('b');
    expect(
      galleryPhotos({ selected: null, reviewed: [b], blocked: [], expiresAt: 0 }, [a]),
    ).toEqual([a]);
    expect(galleryPhotos({ selected: null, reviewed: [b], blocked: [], expiresAt: 0 }, [])).toEqual(
      [],
    );
    expect(
      galleryPhotos({ selected: [b, a], reviewed: [], blocked: [], expiresAt: 0 }, [a]),
    ).toEqual([b, a]);
  });
  it('uses stable image identities independent of ordering', () => {
    const a = p('a'),
      b = p('b');
    expect(photoId(a.imageUrl)).toBe(a.id);
    expect([a, b].find((p) => p.id === b.id)).toEqual([b, a].find((p) => p.id === b.id));
    expect(photoId(a.imageUrl)).not.toBe(photoId(b.imageUrl));
  });
  it('refuses unknown IDs, duplicate selections, and selection/block conflicts while allowing more than four selections', () => {
    const a = p('a');
    expect(() => validateGallerySelection([a], ['unknown'], [])).toThrow();
    expect(() => validateGallerySelection([a], [a.id, a.id], [])).toThrow();
    expect(() => validateGallerySelection([a], [a.id], [a.id])).toThrow();
    expect(validateGallerySelection([a], [a.id], [])).toEqual([a]);

    const six = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(p);
    const validated = validateGallerySelection(
      six,
      six.map((item) => item.id),
      [],
    );
    expect(validated).toHaveLength(6);
    expect(
      galleryPhotos({ selected: validated, reviewed: [], blocked: [], expiresAt: 0 }, []),
    ).toHaveLength(6);
  });
});
