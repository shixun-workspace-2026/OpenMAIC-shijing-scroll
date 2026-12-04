import type { MediaGenerationRequest } from '@/lib/media/types';
import type { SceneOutline } from '@/lib/types/generation';
import type { PoetryPlan } from './plan';

export function poetryFrameElementId(id: string): string {
  return `gen_img_poetry_frame_${id}`;
}

function subjectElementId(id: string): string {
  return `gen_img_poetry_subject_${id}`;
}

export function poetryShotElementId(plan: PoetryPlan, shotId: string): string {
  const shot = plan.shots.find((item) => item.id === shotId);
  if (!shot) throw new Error(`Unknown poetry shot ${shotId}`);
  return shot.method === 'still'
    ? poetryFrameElementId(shot.startFrameId)
    : `gen_vid_poetry_shot_${shot.id}`;
}

/** Compile shared subjects and frames into ordered, reusable media tool requests. */
export function poetryMediaOutlines(outlines: SceneOutline[], plan: PoetryPlan): SceneOutline[] {
  const requests = new Map<string, MediaGenerationRequest>();
  const addFrame = (frameId: string): void => {
    const elementId = poetryFrameElementId(frameId);
    if (requests.has(elementId)) return;
    const frame = plan.frames.find((item) => item.id === frameId);
    if (!frame) throw new Error(`Missing poetry frame ${frameId}`);
    const references: string[] = [];
    for (const subject of plan.subjects.filter(
      (item) => item.kind === 'character' && frame.subjectIds.includes(item.id),
    )) {
      const ref = subjectElementId(subject.id);
      requests.set(ref, {
        type: 'image',
        elementId: ref,
        aspectRatio: '16:9',
        prompt: `${plan.artDirection}\n角色设定图：${subject.description}。单个角色，正面与侧面保持外形一致，纯净背景，无文字。`,
        referenceOnly: true,
      });
      references.push(ref);
    }
    if (frame.referenceFrameId) {
      addFrame(frame.referenceFrameId);
      references.push(poetryFrameElementId(frame.referenceFrameId));
    }
    requests.set(elementId, {
      type: 'image',
      elementId,
      aspectRatio: '16:9',
      prompt: [
        plan.artDirection,
        ...plan.subjects
          .filter((item) => frame.subjectIds.includes(item.id))
          .map((item) => item.description),
        frame.imagePrompt,
        '沿用参考图的角色外形、道具与画风。画面无文字。',
      ].join('\n'),
      referenceElementIds: references,
      referenceOnly: true,
    });
  };
  const addShot = (shotId: string): void => {
    const shot = plan.shots.find((item) => item.id === shotId);
    if (!shot) throw new Error(`Missing poetry shot ${shotId}`);
    const elementId = poetryShotElementId(plan, shotId);
    if (requests.has(elementId)) return;
    addFrame(shot.startFrameId);
    if (shot.method === 'still') return;
    if (shot.endFrameId) addFrame(shot.endFrameId);
    requests.set(elementId, {
      type: 'video',
      elementId,
      aspectRatio: '16:9',
      prompt: [
        plan.artDirection,
        `叙事角色：${shot.narrativeRole}。可见事件：${shot.storyBeat}。`,
        `开始状态：${shot.stateBefore}。结束状态：${shot.stateAfter}。变化原因：${shot.causalLink}。`,
        shot.motion,
        shot.continuity,
        '先保持首帧人物、画风与构图，再明确表现事件和状态变化；不要只做无意义的镜头推拉。无文字，无音轨。',
      ].join('\n'),
      duration: shot.durationMs / 1000,
      videoMethod: shot.method,
      cameraMotion: shot.cameraMotion ?? 'push-in',
      startFrameElementId: poetryFrameElementId(shot.startFrameId),
      ...(shot.endFrameId ? { endFrameElementId: poetryFrameElementId(shot.endFrameId) } : {}),
    });
  };
  for (const cue of plan.cues) addShot(cue.shotId);

  const earlier = new Set<string>();
  return outlines.map((outline) => {
    const lesson = plan.lessons.find((item) => item.id === outline.id);
    if (!lesson) return outline;
    const cues = plan.cues.filter((cue) => lesson.verseIds.includes(cue.verseId));
    const visible = new Set(cues.map((cue) => poetryShotElementId(plan, cue.shotId)));
    const required = new Set<string>();
    const visit = (elementId: string): void => {
      if (required.has(elementId)) return;
      const request = requests.get(elementId)!;
      for (const dependency of poetryMediaDependencies(request)) visit(dependency);
      required.add(elementId);
    };
    visible.forEach(visit);
    const mediaGenerations = [...required].flatMap((elementId) => {
      const request = requests.get(elementId)!;
      if (earlier.has(elementId) && !visible.has(elementId)) return [];
      earlier.add(elementId);
      return [{ ...request, referenceOnly: !visible.has(elementId) }];
    });
    const storyboard = cues.map((cue) => {
      const verse = plan.verses.find((item) => item.id === cue.verseId)!;
      const shot = plan.shots.find((item) => item.id === cue.shotId)!;
      return `${verse.text} → ${poetryShotElementId(plan, cue.shotId)}（${shot.narrativeRole}：${shot.storyBeat}；镜头内区间 ${cue.inMs / 1000}–${cue.outMs / 1000} 秒）`;
    });
    return {
      ...outline,
      design: `${outline.design ?? ''}\n${plan.artDirection}\n使用本页指定的分镜媒体。角色设定图和辅助参考图用于制作。\n${storyboard.join('\n')}`,
      mediaGenerations,
    };
  });
}

export function poetryMediaDependencies(request: MediaGenerationRequest): string[] {
  return [
    ...(request.referenceElementIds ?? []),
    ...(request.startFrameElementId ? [request.startFrameElementId] : []),
    ...(request.endFrameElementId ? [request.endFrameElementId] : []),
  ];
}
