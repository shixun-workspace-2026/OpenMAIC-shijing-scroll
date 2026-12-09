/** Alibaba Cloud Wan image-to-video, using DashScope's asynchronous task API. */
import type {
  VideoGenerationConfig,
  VideoGenerationOptions,
  VideoGenerationResult,
} from '../types';
import { mediaFetchFor } from '../media-fetch';
import { probeAuth } from '../probe-auth';
import { runPolledTask, type PolledTaskControl } from '../polled-task';
import { assertNotRedirected } from '../redirect-guard';
import { requireModel } from '../require-model';

export function wanApiRoot(baseUrl?: string): string {
  return (baseUrl || 'https://dashscope.aliyuncs.com').replace(/\/+$/, '');
}

interface WanResponse {
  code?: string;
  message?: string;
  output?: {
    task_id?: string;
    task_status?: string;
    video_url?: string;
    code?: string;
    message?: string;
  };
  usage?: { duration?: number; output_video_duration?: number; SR?: number };
}

async function wanRequest(
  config: VideoGenerationConfig,
  path: string,
  init: RequestInit,
): Promise<WanResponse> {
  const response = await mediaFetchFor(config)(`${wanApiRoot(config.baseUrl)}${path}`, {
    ...init,
    redirect: 'manual',
    headers: { Authorization: `Bearer ${config.apiKey}`, ...init.headers },
  });
  assertNotRedirected(response, 'Wan');
  if (!response.ok)
    throw new Error(`Wan request failed (${response.status}): ${await response.text()}`);
  const data = (await response.json()) as WanResponse;
  if (data.code) throw new Error(`Wan request failed: ${data.code}: ${data.message ?? ''}`);
  return data;
}

export async function generateWithWan(
  config: VideoGenerationConfig,
  options: VideoGenerationOptions,
  control?: PolledTaskControl,
): Promise<VideoGenerationResult> {
  const model = requireModel(config.model, 'Wan');
  const usesMediaProtocol = model === 'wan2.7-i2v-2026-04-25';
  if (model !== 'wan2.6-i2v-flash' && !usesMediaProtocol)
    throw new Error('The Wan adapter supports wan2.6-i2v-flash and wan2.7-i2v-2026-04-25');
  if (!options.startImage) throw new Error('Wan image-to-video requires a first frame');
  if (options.endImage && !usesMediaProtocol)
    throw new Error('Wan 2.6 image-to-video supports a first frame only');
  const duration = options.duration ?? 5;
  if (!Number.isInteger(duration) || duration < 2 || duration > 15) {
    throw new Error('Wan shot duration must be an integer between 2 and 15 seconds');
  }
  const resolution = options.resolution ?? '720p';
  if (!['720p', '1080p'].includes(resolution)) throw new Error('Wan requires 720p or 1080p');
  return runPolledTask<VideoGenerationResult>({
    submit: async () => {
      const data = await wanRequest(
        config,
        '/api/v1/services/aigc/video-generation/video-synthesis',
        {
          method: 'POST',
          signal: options.signal,
          headers: { 'Content-Type': 'application/json', 'X-DashScope-Async': 'enable' },
          body: JSON.stringify({
            model,
            input: usesMediaProtocol
              ? {
                  prompt: options.prompt,
                  media: [
                    { type: 'first_frame', url: options.startImage },
                    ...(options.endImage ? [{ type: 'last_frame', url: options.endImage }] : []),
                  ],
                }
              : { prompt: options.prompt, img_url: options.startImage },
            parameters: {
              resolution: resolution.toUpperCase(),
              duration,
              ...(!usesMediaProtocol ? { audio: options.generateAudio ?? false } : {}),
              prompt_extend: false,
              watermark: false,
            },
          }),
        },
      );
      if (!data.output?.task_id) throw new Error('Wan returned no task ID');
      return { status: 'submitted', taskId: data.output.task_id };
    },
    poll: async (taskId) => {
      const data = await wanRequest(config, `/api/v1/tasks/${encodeURIComponent(taskId)}`, {
        method: 'GET',
        signal: options.signal,
      });
      const output = data.output;
      if (output?.task_status === 'SUCCEEDED') {
        if (!output.video_url) throw new Error('Wan succeeded without a video URL');
        // Wan follows the first frame's ratio; these dimensions estimate it
        // using the caller's expected ratio until the stored clip is probed.
        const shortSide = data.usage?.SR ?? (resolution === '1080p' ? 1080 : 720);
        const [w, h] = (options.aspectRatio ?? '16:9').split(':').map(Number);
        return {
          status: 'done',
          result: {
            url: output.video_url,
            duration: data.usage?.output_video_duration ?? data.usage?.duration ?? duration,
            width: w >= h ? Math.round((shortSide * w) / h) : shortSide,
            height: h >= w ? Math.round((shortSide * h) / w) : shortSide,
          },
        };
      }
      if (['FAILED', 'CANCELED', 'UNKNOWN'].includes(output?.task_status ?? '')) {
        throw new Error(
          `Wan generation failed: ${output?.code ?? output?.task_status}: ${output?.message ?? ''}`,
        );
      }
      if (!['PENDING', 'RUNNING'].includes(output?.task_status ?? '')) {
        throw new Error('Wan returned an invalid task status');
      }
      return { status: 'pending' };
    },
    intervalMs: 15_000,
    // Keep following the paid task until the provider finishes or the run is cancelled.
    maxAttempts: Number.POSITIVE_INFINITY,
    label: 'Wan video generation',
    signal: options.signal,
    control,
  });
}

export async function testWanConnectivity(config: VideoGenerationConfig) {
  return probeAuth({
    providerName: 'Wan',
    request: () =>
      mediaFetchFor(config)(
        `${wanApiRoot(config.baseUrl)}/api/v1/tasks/connectivity-test-nonexistent`,
        {
          method: 'GET',
          redirect: 'manual',
          headers: { Authorization: `Bearer ${config.apiKey}` },
        },
      ),
  });
}
