export type YunjianVideoState = 'idle' | 'lecturing' | 'annotating';

export interface YunjianStateInput {
  readonly panelOpen: boolean;
  readonly pending: boolean;
  readonly isLecturing: boolean;
}

export const YUNJIAN_NAME = '云间先生';
export const YUNJIAN_AVATAR = '/poetry/characters/yunjian/female-avatar.png';
export const SCHOLAR_USER_AVATAR = '/poetry/characters/learner/scholar-avatar-left.png';
/** Exact I-frame timestamp (frame 149 @ 30fps) where idle-kf2v.mp4 transitions from its one-shot head-lift intro into the native first/last-frame closed loop. */
export const YUNJIAN_IDLE_LOOP_START_SEC = 149 / 30;

export const YUNJIAN_VIDEOS: Record<
  YunjianVideoState,
  { src: string; poster: string; alt: string; caption: string }
> = {
  idle: {
    src: '/poetry/characters/yunjian/video/idle-kf2v.mp4',
    poster: '/poetry/characters/yunjian/video/idle-poster.png',
    alt: '云间先生静持团扇、轻眨眼、微风拂动发带',
    caption: '执扇静候',
  },
  lecturing: {
    src: '/poetry/characters/yunjian/video/lecturing.mp4',
    poster: '/poetry/characters/yunjian/video/lecturing-poster.png',
    alt: '云间先生执扇轻启唇娓娓讲诗',
    caption: '执扇讲诗',
  },
  annotating: {
    src: '/poetry/characters/yunjian/video/annotating.mp4',
    poster: '/poetry/characters/yunjian/video/annotating-poster.png',
    alt: '云间先生低眉执笔在宣纸卷上批注',
    caption: '执笔批注',
  },
};

export const YUNJIAN_QUICK_PROMPTS = [
  '这句有什么意象？',
  '讲讲这里的背景或典故',
  '这句该怎么停顿朗读？',
] as const;

/**
 * Pure priority state machine mapping live classroom & Q&A state onto one of
 * Yunjian's 3 smooth 24fps living-painting video loops.
 */
export function resolveYunjianVideoState(input: YunjianStateInput): YunjianVideoState {
  if (input.pending) return 'annotating';
  if (input.isLecturing && !input.panelOpen) return 'lecturing';
  return 'idle';
}
