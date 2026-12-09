import { describe, expect, it, vi } from 'vitest';
import { generateWithSeedream } from '@/lib/media/adapters/seedream-adapter';
import type { ImageGenerationOptions, MediaProviderFetch } from '@/lib/media/types';

const png = { base64: 'AQID', mimeType: 'image/png' };
const jpeg = { base64: 'BAUG', mimeType: 'image/jpeg' };

describe('Seedream reference image requests', () => {
  it.each([
    {
      name: 'one inline reference',
      references: [png],
      image: 'data:image/png;base64,AQID',
    },
    {
      name: 'multiple inline references in their original order',
      references: [png, jpeg],
      image: ['data:image/png;base64,AQID', 'data:image/jpeg;base64,BAUG'],
    },
  ])('sends $name in the Ark image field', async ({ references, image }) => {
    let request: Request | undefined;
    const fetchImpl: MediaProviderFetch = async (url, init) => {
      request = new Request(url, init);
      return Response.json({ data: [{ b64_json: 'cmVzdWx0' }] });
    };
    const result = await generateWithSeedream(
      {
        providerId: 'seedream',
        apiKey: 'test-key',
        baseUrl: 'https://gateway.example/ark/v3/',
        model: 'doubao-seedream-5-0-260128',
        fetchImpl,
      },
      {
        prompt: 'Reuse the traveler and landscape',
        referenceImages: references,
        width: 2560,
        height: 1440,
      },
    );

    expect(request?.url).toBe('https://gateway.example/ark/v3/images/generations');
    expect(request?.method).toBe('POST');
    expect(request?.headers.get('authorization')).toBe('Bearer test-key');
    expect(request?.redirect).toBe('manual');
    expect(await request!.json()).toEqual({
      model: 'doubao-seedream-5-0-260128',
      prompt: 'Reuse the traveler and landscape',
      size: '2560x1440',
      watermark: false,
      image,
    });
    expect(result.base64).toBe('cmVzdWx0');
  });

  it.each([undefined, []] satisfies ImageGenerationOptions['referenceImages'][])(
    'keeps text-only generation free of an empty image field (%j)',
    async (referenceImages) => {
      let request: Request | undefined;
      await generateWithSeedream(
        {
          providerId: 'seedream',
          apiKey: 'test-key',
          model: 'doubao-seedream-5-0-260128',
          fetchImpl: async (url, init) => {
            request = new Request(url, init);
            return Response.json({ data: [{ url: 'https://cdn.example/scene.png' }] });
          },
        },
        { prompt: 'A landscape', referenceImages },
      );
      expect(await request!.json()).toEqual({
        model: 'doubao-seedream-5-0-260128',
        prompt: 'A landscape',
        size: '2K',
        watermark: false,
      });
    },
  );

  it('preserves provider errors instead of returning a successful reference generation', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ error: { message: 'Invalid image input' } }, { status: 400 }),
    );
    await expect(
      generateWithSeedream(
        {
          providerId: 'seedream',
          apiKey: 'test-key',
          model: 'doubao-seedream-5-0-260128',
          fetchImpl,
        },
        { prompt: 'A landscape', referenceImages: [png] },
      ),
    ).rejects.toThrow('Seedream generation failed (400)');
  });
});
