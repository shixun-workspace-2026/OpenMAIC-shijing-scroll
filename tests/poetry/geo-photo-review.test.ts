import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const model = vi.hoisted(() => ({ vision: true }));
vi.mock('@/lib/server/resolve-model', () => ({
  resolveModel: vi.fn(async () => ({
    model: {},
    modelInfo: { capabilities: { vision: model.vision } },
    serverManaged: true,
  })),
}));
vi.mock('@/lib/server/ssrf-guard', () => ({ validatePublicUrlForSSRF: vi.fn(async () => null) }));
vi.mock('@/lib/server/fetch-with-redirect-validation', () => ({
  fetchWithRedirectValidation: vi.fn(),
}));
vi.mock('@/lib/ai/llm', () => ({ callLLM: vi.fn() }));
import { callLLM } from '@/lib/ai/llm';
import { validatePublicUrlForSSRF } from '@/lib/server/ssrf-guard';
import { fetchWithRedirectValidation } from '@/lib/server/fetch-with-redirect-validation';
import {
  downloadGeoPhoto,
  filterDownloadableGeoPhotos,
  reviewGeoPhotos,
} from '@/lib/server/poetry-geo-photo-review';
import { resolvePhotoProfile, type GeoPhoto } from '@/lib/poetry/geo-photo-policy';
const photo: GeoPhoto = {
  id: 'good',
  imageUrl: 'https://example.com/image.jpg',
  caption: '天姥山',
  poiName: '天姥山',
  source: 'amap',
  pageUrl: '',
  review: 'vision',
};
beforeEach(() => {
  vi.clearAllMocks();
  model.vision = true;
  vi.mocked(validatePublicUrlForSSRF).mockResolvedValue(null);
});
async function imageResponse(width = 800, height = 450) {
  return new Response(
    new Uint8Array(
      await sharp({ create: { width, height, channels: 3, background: '#729477' } })
        .jpeg()
        .toBuffer(),
    ),
    { headers: { 'content-type': 'image/jpeg' } },
  );
}
describe('atlas visual review and bounded media downloads', () => {
  it('checks the public URL before fetching and validates redirects under the strict policy', async () => {
    vi.mocked(validatePublicUrlForSSRF).mockResolvedValueOnce('blocked');
    await expect(downloadGeoPhoto(photo)).rejects.toThrow();
    expect(fetchWithRedirectValidation).not.toHaveBeenCalled();
    vi.mocked(fetchWithRedirectValidation).mockResolvedValueOnce(await imageResponse());
    const result = await downloadGeoPhoto(photo);
    expect(result.contentType).toBe('image/jpeg');
    expect(fetchWithRedirectValidation).toHaveBeenCalledWith(photo.imageUrl, expect.anything(), {
      allowLocalNetworks: false,
    });
  });
  it('rejects HTML disguised as an image and tiny photographs', async () => {
    vi.mocked(fetchWithRedirectValidation).mockResolvedValueOnce(
      new Response('<html>wrong</html>', { headers: { 'content-type': 'image/jpeg' } }),
    );
    await expect(downloadGeoPhoto(photo)).rejects.toThrow();
    vi.mocked(fetchWithRedirectValidation).mockResolvedValueOnce(await imageResponse(200, 100));
    await expect(downloadGeoPhoto(photo)).rejects.toThrow('清晰度');
  });

  it('filters stale or inaccessible candidates before storing them in the gallery', async () => {
    vi.mocked(fetchWithRedirectValidation).mockImplementation(async (url) =>
      String(url).includes('expired') ? new Response('expired', { status: 404 }) : imageResponse(),
    );
    const second = { ...photo, id: 'expired', imageUrl: 'https://example.com/expired.jpg' };
    expect((await filterDownloadableGeoPhotos([photo, second])).map((item) => item.id)).toEqual([
      'good',
    ]);
  });
  it('does not publish candidates when the configured model lacks vision', async () => {
    model.vision = false;
    expect(await reviewGeoPhotos(resolvePhotoProfile('天姥山'), [photo])).toEqual([]);
    expect(callLLM).not.toHaveBeenCalled();
    expect(fetchWithRedirectValidation).not.toHaveBeenCalled();
  });
  it('sends the actual photo pixels and rejects a dominant vehicle verdict', async () => {
    vi.mocked(fetchWithRedirectValidation).mockResolvedValue(await imageResponse());
    vi.mocked(callLLM).mockResolvedValue({
      text: JSON.stringify({
        photos: [
          {
            id: photo.id,
            photograph: true,
            subjectMatches: true,
            excludedDominant: true,
            quality: 0.95,
          },
        ],
      }),
    } as Awaited<ReturnType<typeof callLLM>>);
    expect(await reviewGeoPhotos(resolvePhotoProfile('天姥山'), [photo])).toEqual([]);
    const sent = vi.mocked(callLLM).mock.calls[0][0].messages?.[0].content as Array<{
      type: string;
      image?: Uint8Array;
    }>;
    expect(sent.find((p) => p.type === 'image')?.image?.length).toBeGreaterThan(100);
  });
  it('accepts a matching photo, and fails closed on malformed model output', async () => {
    vi.mocked(fetchWithRedirectValidation).mockImplementation(() => imageResponse());
    vi.mocked(callLLM).mockResolvedValueOnce({
      text: JSON.stringify({
        photos: [
          {
            id: photo.id,
            photograph: true,
            subjectMatches: true,
            excludedDominant: false,
            quality: 0.9,
          },
        ],
      }),
    } as Awaited<ReturnType<typeof callLLM>>);
    expect(
      (await reviewGeoPhotos(resolvePhotoProfile('天姥山'), [photo])).map((p) => p.id),
    ).toEqual(['good']);
    vi.mocked(callLLM).mockResolvedValueOnce({ text: 'not valid JSON' } as Awaited<
      ReturnType<typeof callLLM>
    >);
    expect(await reviewGeoPhotos(resolvePhotoProfile('天姥山'), [photo])).toEqual([]);
  });
});
