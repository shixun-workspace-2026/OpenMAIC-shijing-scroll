import { Output } from 'ai';
import { streamLLM } from '@/lib/ai/llm';
import { readPoetryPreview } from '@/lib/poetry/preview';
import { poemCourseTitle, poemVerses, type Poem } from '@/lib/poetry/catalog';
import { validatePoetryPlan, type PoetryPlan } from '@/lib/poetry/plan';
import { poetryMediaOutlines } from '@/lib/poetry/media-plan';
import type { SceneOutline } from '@/lib/types/generation';

import type { StepContext, StepLanguageModel } from './context';
import type { OutlineEvent, OutlineResult } from './outline';

const system = `你为诗境策划古诗导读和古风短片。根据输入的原文与注释，返回一个中文 JSON 对象。
按以下结构输出。ID 用小写英文字母开头，只含小写字母、数字和连字符。时间单位是毫秒。
{
  "interpretation": "全诗或所给节选的解读",
  "artDirection": "共享的16:9淡彩墨线风格、时空、光线和色板",
  "recitationDirection": "整首的朗读节奏、语气",
  "storyArc": {"opening":"开场建立的处境和问题","development":"人物或环境如何变化","turn":"情绪或行动转折","resolution":"结尾留下的结果或余韵"},
  "lessons": [{"id":"lesson-a","title":"课件标题","verseIds":["line-1"],"objective":"本页教学目标","talkingPoints":["讲解要点"]}],
  "subjects": [{"id":"subject-a","kind":"character | location | prop","description":"后续绘图必须延续的外形、位置或朝向"}],
  "frames": [{"id":"frame-a","subjectIds":["subject-a"],"imagePrompt":"具体的静态画面描述，画面无文字","referenceFrameId":"可选，已列出的早先画面"}],
  "shots": [{"id":"shot-a","startFrameId":"frame-a","endFrameId":"可选的尾帧ID","method":"still | pan-zoom | image-to-video","durationMs":5000,"narrativeRole":"establish | trigger | develop | turn | resolve","storyBeat":"本镜头发生的可见事件","stateBefore":"镜头开始时人物和环境状态","stateAfter":"动作完成后的新状态","causalLink":"为什么这个变化会引出下一镜头","previousShotId":"可选的前一镜头ID","motion":"摄影机、人物、环境各怎么动","continuity":"哪些东西以及方向保持一致"}],
  "cues": [{"verseId":"line-1","shotId":"shot-a","inMs":0,"outMs":2500,"transition":"continue | cut | dissolve","recitation":"本句重音、停顿及语气"}]
}
枚举字段选择一个值，缺少可选字段时直接省略。禁止返回代码围栏。
课堂页按意思或叙事段落组织，诗句ID按原顺序各出现一次。较长的节选每页可讲多句。讲清诗文和影片演绎的区别。
先写故事推进，再拆镜头。镜头不是逐句插图：同一场景中连续的诗句必须共用一个镜头或共享前后状态。每个镜头必须发生一个可见事件，并填写 stateBefore、stateAfter 和 causalLink。第一镜头只能是 establish，最后一个镜头在有多个镜头时必须是 resolve。整首最多 8 个镜头，优先 3–6 个；still 只用于建立气氛或收束，人物动作和情绪转折使用 image-to-video。避免连续的“展示一个新画面—镜头推近—展示下一个新画面”。
同一人物、地点、道具跨镜使用同一个主体ID。画面需要换景别时可引用前面同一场景的帧。分清静帧和动作，并保持光线、方位与外形连贯。
静态气氛选 still，只有简单推进或拉远选 pan-zoom，明确人物动作或复杂场景运动才选 image-to-video。pan-zoom 额外给出 cameraMotion，值为 push-in、pull-out、pan-left 或 pan-right。单个镜头 1–15 秒。尾帧只用于 image-to-video。
cues 按原诗顺序，每句一个。inMs/outMs 是相对于所引用镜头的本地时间，从 0 开始，不能填写整部影片的累计时间。时间范围必须落在被引用的镜头内。第一句用 cut。相邻两句连续播放同一镜头时用 continue，下一句 inMs 等于上一句 outMs。上述时间用于策划与剪辑预览，后续会按实际朗读时长调整。`;

function poetryLessonOutlines(plan: PoetryPlan, poem: Poem): SceneOutline[] {
  const verses = new Map(plan.verses.map((verse) => [verse.id, verse.text]));
  return plan.lessons.map((lesson, index) => {
    const source = lesson.verseIds.map((verseId) => verses.get(verseId)).join('');
    return {
      id: lesson.id,
      type: 'slide',
      order: index + 1,
      title: lesson.title,
      description: [
        `本页原文：${source}`,
        `教学目标：${lesson.objective}`,
        `全篇解读：${plan.interpretation}`,
        `原诗注释（选用与本页相关的条目）：${poem.notes.join(' ')}`,
      ].join('\n'),
      design: '在课件上完整呈现本页原文。可用排版和注释标明重点意象。',
      keyPoints: [`原诗：${source}`, ...lesson.talkingPoints],
      teachingObjective: lesson.objective,
    };
  });
}

export async function generatePoetryOutline(
  poem: Poem,
  model: StepLanguageModel,
  ctx: StepContext<OutlineEvent>,
  videoCapabilities?: { supportsEndFrame: boolean },
): Promise<OutlineResult> {
  const result = streamLLM(
    {
      model: model.model,
      system,
      prompt: JSON.stringify({
        title: poemCourseTitle(poem),
        author: poem.author,
        verses: poemVerses(poem),
        notes: poem.notes,
        teachingFocus: poem.teachingFocus,
        ...(videoCapabilities?.supportsEndFrame === false
          ? {
              videoConstraint:
                '当前视频模型只支持首帧图生视频。所有镜头省略 endFrameId，以首帧参考和动作提示词维持连续性。',
            }
          : {}),
      }),
      abortSignal: ctx.signal,
      output: Output.json(),
      maxOutputTokens: Math.min(model.modelInfo?.outputWindow ?? 16384, 16384),
      maxRetries: 0,
    },
    'scene-outlines-stream',
    model.thinkingConfig,
  );
  let text = '';
  let lastPublishedAt = 0;
  let lastPreview = '';
  const publish = async () => {
    const preview = await readPoetryPreview(text);
    const serialized = JSON.stringify(preview);
    if (serialized !== lastPreview) {
      ctx.emit?.({ type: 'poetryPreview', data: preview });
      lastPreview = serialized;
    }
    lastPublishedAt = Date.now();
  };
  // Consume errors and aborts explicitly: a failed stream must never look like a valid plan.
  for await (const part of result.fullStream) {
    if (ctx.signal?.aborted) throw ctx.signal.reason ?? new Error('Poetry planning aborted');
    if (part.type === 'error') throw part.error;
    if (part.type === 'abort') throw new Error('Poetry planning aborted');
    if (part.type !== 'text-delta') continue;
    text += part.text;
    if (text.length > 256 * 1024) throw new Error('Poetry planner output exceeded its size limit');
    if (Date.now() - lastPublishedAt >= 300) await publish();
  }
  await publish();
  const finishReason = await result.finishReason;
  if (finishReason === 'length') {
    throw new Error('The poetry planner ran out of output tokens');
  }
  if (finishReason !== 'stop') throw new Error(`Poetry planning did not complete: ${finishReason}`);
  let poetryPlan: PoetryPlan;
  try {
    poetryPlan = validatePoetryPlan(await result.output, poem);
    if (
      videoCapabilities?.supportsEndFrame === false &&
      poetryPlan.shots.some((shot) => shot.endFrameId)
    ) {
      throw new Error('The selected video model supports first frames only; revise the storyboard');
    }
  } catch (error) {
    ctx.log.warn(
      `Poetry outline validation failed for ${poem.id} (finish=${finishReason}, text chars=${text.length})`,
    );
    throw error;
  }
  const languageDirective = '使用简体中文，逐字保留给定的诗句。';
  const courseTitle = poemCourseTitle(poem);
  const outlines = poetryMediaOutlines(poetryLessonOutlines(poetryPlan, poem), poetryPlan);
  ctx.emit?.({ type: 'languageDirective', data: languageDirective });
  ctx.emit?.({ type: 'courseTitle', data: courseTitle });
  outlines.forEach((data, index) => ctx.emit?.({ type: 'outline', data, index }));
  return { outlines, languageDirective, courseTitle, taskEngineMode: false, poetryPlan };
}
