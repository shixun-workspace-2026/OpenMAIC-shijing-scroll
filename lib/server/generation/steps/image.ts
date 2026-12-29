/**
 * Image: generate one image from a prompt through the image slot's provider.
 * Moved from POST /api/generate/image, which keeps resolving the slot (with
 * the request's deprecated provider headers) and mapping failures to its
 * responses.
 */
import { authorizeMediaModel } from '@/lib/server/model-config/media';
import { generateImage, IMAGE_PROVIDERS } from '@/lib/media/image-providers';
import type {
  ImageGenerationOptions,
  ImageGenerationResult,
  ImageProviderId,
} from '@/lib/media/types';
import { resolveImageModel } from '@/lib/server/provider-config';
import type { MediaConnection } from '@/lib/server/model-config/media';
import { withMediaProviderFetch } from '@/lib/server/media-provider-fetch';
import { resolveImageSize } from '@/lib/server/image-sizing';
import { recordGenerationUsage } from '@/lib/server/usage-storage';

import { StepRefusal, type StepContext } from './context';

export interface ImageInput {
  options: ImageGenerationOptions;
  /** The image slot's connection. */
  connection: MediaConnection;
  /**
   * The model a deprecated request names; it still applies, through the
   * provider's allowlist, on the legacy default provider.
   */
  requestedModel?: string;
}

export type ImageRefusal = 'missing-api-key' | 'missing-model';

const CONTENT_SAFETY_RE =
  /SensitiveContent|sensitive information|content_policy_violation|content safety|safety system|moderation|InputTextSensitive|OutputImageSensitive|InputImageSensitive/i;

/** Whether an upstream image provider error is a content-safety policy rejection. */
export function isContentSafetyRejection(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return CONTENT_SAFETY_RE.test(message);
}

const SAFETY_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/手腕轻压|手腕|割|刺|斩|砍|杀|血|尸|骨|断肠/g, '轻拂'],
  [/独钓|垂钓|钓钩|鱼钩|钓线|鱼竿|钓竿/g, '江边轻舟静坐'],
  [/灭绝|人踪灭|鸟飞绝|绝迹|死亡|病逝|衰亡/g, '空山雪霁、万籁俱寂'],
  [/老翁|老人|老迈|病态|佝偻|白发苍苍/g, '蓑衣隐士远景背影'],
  [/浣女|少女|女子|美人|红颜|裸|衣衫不整|挽袖/g, '素衣远景行旅背影'],
  [/孤寂|凄凉|悲痛|哀伤|哭泣|流泪|惨淡|断魂/g, '清雅静谧'],
  [/饮酒|豪饮|醉酒|醉|浊酒|美酒|千金散尽/g, '清茶雅聚'],
  [/猿啸哀|悲鸣|哀鸣/g, '远山回响'],
];

const SCENIC_MOTIFS: ReadonlyArray<readonly [RegExp, string]> = [
  [/雪|寒|冰|霜/, '冬日飞雪与素白山峦'],
  [/江|河|水|溪|泉|湖|潭/, '清澄江水与细微涟漪'],
  [/舟|船|帆|渡/, '一叶轻舟泊于水面'],
  [/山|峰|岭|岳|崖|谷/, '层叠青绿远山'],
  [/松|柏|竹|柳|梅|桃|花|莲|荷|枫|木|树/, '松竹花木点缀岸边'],
  [/月|夜|星|灯|暮|晚|秋/, '静谧暮色与淡雅月光'],
  [/雨|雾|云|烟|岚/, '薄雾轻岚缭绕山谷'],
  [/寺|楼|亭|桥|窗|门|屋|居|城/, '古朴亭台屋檐掩映林间'],
];

/**
 * Soften a classical-poetry image prompt after an upstream content-safety false positive.
 * - Level 1: replace common false-positive trigger terms while keeping the full scene.
 * - Level 2: pure Song-dynasty ink-wash landscape preserving only scenic motifs.
 */
export function softenImagePromptForSafety(prompt: string, level: 1 | 2 = 1): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  if (level === 2) {
    const matched = SCENIC_MOTIFS.filter(([re]) => re.test(clean)).map(([, desc]) => desc);
    const scenery =
      matched.length > 0
        ? matched.slice(0, 4).join('、')
        : '远山薄雾、清江孤舟、松竹掩映';
    return `中国传统宋代淡彩水墨山水长卷，浅米色宣纸底，细墨线与石青淡赭设色，画面描绘宁静清雅的古风风景意境（${scenery}），构图开阔留白舒展，无人物特写，无任何文字与现代元素。`;
  }

  let softened = clean;
  for (const [pattern, replacement] of SAFETY_REPLACEMENTS) {
    softened = softened.replace(pattern, replacement);
  }
  // Remove explicit close-up body/face phrasing that often trips moderation filters.
  softened = softened.replace(/五官|特写|近景面部|表情痛苦/g, '远景写意');
  return `中国传统宋代淡彩水墨山水插画，平和清雅的古风意境风景，远景写意无人物特写，画面无文字。${softened}`;
}

export async function generateImageStep(
  input: ImageInput,
  ctx: StepContext,
): Promise<ImageGenerationResult> {
  const { connection } = input;
  const { providerId, apiKey, baseUrl, managed } = connection as MediaConnection & {
    providerId: ImageProviderId;
  };
  const provider = IMAGE_PROVIDERS[providerId];
  if (provider?.requiresApiKey && !apiKey) {
    throw new StepRefusal<ImageRefusal>(
      'missing-api-key',
      `No API key configured for image provider: ${providerId}`,
    );
  }
  // A configured slot without a model uses the provider's first catalogue
  // model. On the legacy default provider the request's model still applies
  // through its allowlist, as before slots.
  const model =
    connection.origin === 'configuration'
      ? (connection.modelId ?? provider?.models?.[0]?.id)
      : connection.origin === 'default'
        ? resolveImageModel(providerId, input.requestedModel)
        : connection.modelId;
  // Workflow-based providers (e.g. comfyui-image) have no model catalog and
  // need no model; everyone else must resolve one.
  if (!model && provider?.models && provider.models.length > 0) {
    throw new StepRefusal<ImageRefusal>(
      'missing-model',
      `No model configured for image provider: ${providerId}`,
    );
  }

  authorizeMediaModel(connection, 'image', model);
  if (
    input.options.referenceImages?.length &&
    providerId !== 'openai-image' &&
    providerId !== 'seedream'
  ) {
    throw new Error(
      'The configured image provider does not support the poetry reference-image tool',
    );
  }
  const sizedOptions = resolveImageSize(input.options, { providerId, modelId: model });
  const providerConfig = withMediaProviderFetch(
    { providerId, apiKey: apiKey ?? '', baseUrl, model },
    managed,
  );

  ctx.log.info(
    `Generating image: provider=${providerId}, model=${model || 'default'}, ` +
      `prompt="${sizedOptions.prompt.slice(0, 80)}...", size=${sizedOptions.width ?? 'auto'}x${sizedOptions.height ?? 'auto'}`,
  );

  const startedAt = Date.now();
  let result: ImageGenerationResult;
  try {
    try {
      result = await generateImage(providerConfig, sizedOptions);
    } catch (firstError) {
      if (!isContentSafetyRejection(firstError)) {
        throw firstError;
      }
      // Upstream moderation false positive on classical poetry: automatically soften
      // trigger wording (and omit reference images in case they tripped moderation)
      // and retry, falling back to a pure ink-wash landscape prompt if needed.
      const level1Prompt = softenImagePromptForSafety(sizedOptions.prompt, 1);
      ctx.log.warn(
        `Image prompt rejected by content safety policy; retrying with softened artistic prompt (level 1)`,
      );
      try {
        result = await generateImage(providerConfig, {
          ...sizedOptions,
          prompt: level1Prompt,
          referenceImages: undefined,
        });
      } catch (secondError) {
        if (!isContentSafetyRejection(secondError)) {
          throw secondError;
        }
        const level2Prompt = softenImagePromptForSafety(sizedOptions.prompt, 2);
        ctx.log.warn(
          `Softened image prompt (level 1) still rejected by content safety policy; retrying with pure landscape fallback (level 2)`,
        );
        result = await generateImage(providerConfig, {
          ...sizedOptions,
          prompt: level2Prompt,
          referenceImages: undefined,
        });
      }
    }
  } catch (error) {
    void import('@/lib/server/observability')
      .then(({ recordObservabilitySpan }) =>
        recordObservabilitySpan({
          kind: 'image',
          source: 'image-step',
          name: `image:${model || providerId}`,
          provider: providerId,
          model: model || providerId,
          status: 'error',
          latencyMs: Date.now() - startedAt,
          errorCode: error instanceof Error ? error.name : 'ImageError',
          errorMessage: error instanceof Error ? error.message : String(error),
        }),
      )
      .catch(() => {});
    throw error;
  }

  void recordGenerationUsage({
    kind: 'image',
    unit: 'image',
    providerId,
    modelId: model,
    quantity: 1,
    latencyMs: Date.now() - startedAt,
    source: 'image-step',
  });

  return result;
}
