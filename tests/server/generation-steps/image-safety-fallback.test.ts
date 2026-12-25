import { describe, expect, it, vi } from 'vitest';

const generateImageMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/media/image-providers', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/media/image-providers')>();
  return {
    ...original,
    generateImage: generateImageMock,
  };
});

vi.mock('@/lib/server/usage-storage', () => ({
  recordGenerationUsage: vi.fn().mockResolvedValue(undefined),
}));

import {
  generateImageStep,
  isContentSafetyRejection,
  softenImagePromptForSafety,
} from '@/lib/server/generation/steps/image';
import type { MediaConnection } from '@/lib/server/model-config/media';
import type { StepContext } from '@/lib/server/generation/steps/context';

const fakeConnection: MediaConnection = {
  origin: 'configuration',
  providerId: 'seedream',
  modelId: 'doubao-seedream-4-0-250828',
  apiKey: 'test-key',
  baseUrl: 'https://ark.cn-beijing.volces.com',
  managed: false,
  userEndpoint: false,
  options: {},
};

const fakeCtx: StepContext = {
  log: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
};

describe('image generation content-safety fallback', () => {
  it('identifies content-safety rejections without matching transient network errors', () => {
    expect(isContentSafetyRejection(new Error('Seedream generation failed (400): SensitiveContent'))).toBe(true);
    expect(isContentSafetyRejection(new Error('OutputImageSensitiveContentDetected'))).toBe(true);
    expect(isContentSafetyRejection(new Error('Request timed out after 300s'))).toBe(false);
  });

  it('softens classical poetry trigger terms at level 1 and preserves scenic motifs at level 2', () => {
    const raw = '寒江独钓：老翁手腕轻压，钓线入水，孤寂的江面飘着寒雪与孤舟。';
    const level1 = softenImagePromptForSafety(raw, 1);
    expect(level1).not.toContain('手腕');
    expect(level1).not.toContain('钓线');
    expect(level1).not.toContain('老翁');
    expect(level1).toContain('宋代淡彩水墨');

    const level2 = softenImagePromptForSafety(raw, 2);
    expect(level2).toContain('冬日飞雪');
    expect(level2).toContain('清澄江水');
    expect(level2).toContain('一叶轻舟');
    expect(level2).not.toContain('手腕');
  });

  it('automatically retries with level 1 and level 2 softened prompts on safety rejection', async () => {
    generateImageMock.mockReset();
    generateImageMock
      .mockRejectedValueOnce(new Error('Seedream generation failed (400): InputTextSensitiveContentDetected'))
      .mockRejectedValueOnce(new Error('Seedream generation failed (400): OutputImageSensitiveContentDetected'))
      .mockResolvedValueOnce({ url: 'https://example.com/safe.png', width: 1024, height: 576 });

    const result = await generateImageStep(
      {
        connection: fakeConnection,
        options: {
          prompt: '老翁手腕轻压，钓线入水，独钓寒江雪。',
          aspectRatio: '16:9',
          referenceImages: [{ bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/png' }],
        },
      },
      fakeCtx,
    );

    expect(result.url).toBe('https://example.com/safe.png');
    expect(generateImageMock).toHaveBeenCalledTimes(3);
    // Retries omit referenceImages and soften the prompt
    expect(generateImageMock.mock.calls[1][1].referenceImages).toBeUndefined();
    expect(generateImageMock.mock.calls[1][1].prompt).not.toContain('手腕');
    expect(generateImageMock.mock.calls[2][1].prompt).toContain('宋代淡彩水墨山水长卷');
  });

  it('does not swallow non-safety errors', async () => {
    generateImageMock.mockReset();
    generateImageMock.mockRejectedValueOnce(new Error('ECONNRESET'));

    await expect(
      generateImageStep(
        {
          connection: fakeConnection,
          options: { prompt: '空山新雨后', aspectRatio: '16:9' },
        },
        fakeCtx,
      ),
    ).rejects.toThrow('ECONNRESET');
    expect(generateImageMock).toHaveBeenCalledTimes(1);
  });
});
