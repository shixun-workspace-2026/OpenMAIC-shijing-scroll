import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateWithWan } from '@/lib/media/adapters/wan-adapter';

const config = { providerId: 'wan' as const, apiKey: 'test-key', model: 'wan2.6-i2v-flash' };
const options = { prompt: '江面微动', startImage: 'data:image/png;base64,aGVsbG8=' };
const json = (body: unknown) => new Response(JSON.stringify(body));
const fetchMock = vi.fn();

describe('Wan image-to-video', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('submits the first frame silently at 720p and follows the recorded task', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ output: { task_id: 'wan-task', task_status: 'PENDING' } }))
      .mockResolvedValueOnce(
        json({
          output: { task_status: 'SUCCEEDED', video_url: 'https://cdn.example.com/wan.mp4' },
          usage: { duration: 5, SR: 720 },
        }),
      );
    const onSubmitted = vi.fn();
    const promise = generateWithWan(config, options, { onSubmitted });
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(promise).resolves.toEqual({
      url: 'https://cdn.example.com/wan.mp4',
      duration: 5,
      width: 1280,
      height: 720,
    });
    expect(onSubmitted).toHaveBeenCalledWith('wan-task');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      model: 'wan2.6-i2v-flash',
      input: { img_url: options.startImage },
      parameters: { resolution: '720P', duration: 5, audio: false, prompt_extend: false },
    });
    expect(fetchMock.mock.calls[0][1].headers['X-DashScope-Async']).toBe('enable');
    expect(fetchMock.mock.calls[1][0]).toBe('https://dashscope.aliyuncs.com/api/v1/tasks/wan-task');
  });

  it('resumes polling without another paid submission', async () => {
    fetchMock.mockResolvedValue(
      json({ output: { task_status: 'SUCCEEDED', video_url: 'https://cdn.example.com/wan.mp4' } }),
    );
    const promise = generateWithWan(config, options, { resumeTaskId: 'existing-task' });
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(promise).resolves.toHaveProperty('url');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].method).toBe('GET');
  });

  it('rejects unavailable tail-frame control before sending any request', async () => {
    await expect(
      generateWithWan(config, { ...options, endImage: 'https://cdn.example.com/end.png' }),
    ).rejects.toThrow(/first frame only/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a terminal provider failure', async () => {
    fetchMock.mockResolvedValue(
      json({
        output: { task_status: 'FAILED', code: 'InvalidParameter', message: 'Invalid image' },
      }),
    );
    const promise = generateWithWan(config, options, { resumeTaskId: 'failed-task' });
    const rejection = expect(promise).rejects.toThrow(/InvalidParameter: Invalid image/);
    await vi.advanceTimersByTimeAsync(15_000);
    await rejection;
  });
});
