export type YunjianVideoState = 'idle' | 'lecturing' | 'annotating';
export type YunjianPersona = 'female' | 'male';

export interface YunjianStateInput {
  readonly panelOpen: boolean;
  readonly pending: boolean;
  readonly isLecturing: boolean;
}

export interface YunjianVideoAsset {
  readonly src: string;
  readonly poster: string;
  readonly alt: string;
  readonly caption: string;
}

export interface YunjianPersonaProfile {
  readonly id: YunjianPersona;
  readonly label: string;
  readonly switchTitle: string;
  readonly avatar: string;
  readonly idleLoopStartSec: number;
  /** Alibaba DashScope qwen3-tts-flash built-in Mandarin voice ID matching this persona. */
  readonly qwenVoice: string;
  /** Fallback browser Web Speech voice name matcher when server TTS is unavailable. */
  readonly browserVoicePattern: RegExp;
  readonly videos: Readonly<Record<YunjianVideoState, YunjianVideoAsset>>;
}

export const YUNJIAN_PERSONA_STORAGE_KEY = 'openmaic.yunjian.persona';
export const YUNJIAN_PERSONA_EVENT = 'openmaic:yunjian-persona';

export const YUNJIAN_NAME = '云间先生';
export const YUNJIAN_AVATAR = '/poetry/characters/yunjian/female-avatar.png';
export const YUNJIAN_MALE_AVATAR = '/poetry/characters/yunjian/male-avatar.png';
export const SCHOLAR_USER_AVATAR = '/poetry/poet-gallery/portraits/placeholder-poet.webp';

const LEGACY_LEARNER_AVATARS = new Set([
  '/poetry/characters/learner/scholar-avatar.png',
  '/poetry/characters/learner/scholar-avatar-left.png',
]);

export function normalizeLearnerAvatar(avatar?: string | null): string {
  const trimmed = avatar?.trim();
  if (!trimmed || LEGACY_LEARNER_AVATARS.has(trimmed)) {
    return SCHOLAR_USER_AVATAR;
  }
  return trimmed;
}
/** Exact I-frame timestamp (frame 149 @ 30fps) where female idle-kf2v.mp4 transitions from its one-shot head-lift intro into the native first/last-frame closed loop. */
export const YUNJIAN_IDLE_LOOP_START_SEC = 149 / 30;

export const YUNJIAN_VIDEOS: Record<YunjianVideoState, YunjianVideoAsset> = {
  idle: {
    src: '/poetry/characters/yunjian/video/idle-kf2v.mp4',
    poster: '/poetry/characters/yunjian/video/idle-poster.webp',
    alt: '云间先生静持团扇、轻眨眼、微风拂动发带',
    caption: '执扇静候',
  },
  lecturing: {
    src: '/poetry/characters/yunjian/video/lecturing.mp4',
    poster: '/poetry/characters/yunjian/video/lecturing-poster.webp',
    alt: '云间先生执扇轻启唇娓娓讲诗',
    caption: '执扇讲诗',
  },
  annotating: {
    src: '/poetry/characters/yunjian/video/annotating.mp4',
    poster: '/poetry/characters/yunjian/video/annotating-poster.webp',
    alt: '云间先生低眉执笔在宣纸卷上批注',
    caption: '执笔批注',
  },
};

export const YUNJIAN_MALE_VIDEOS: Record<YunjianVideoState, YunjianVideoAsset> = {
  idle: {
    src: '/poetry/characters/yunjian/male/video/idle-kf2v.mp4',
    poster: '/poetry/characters/yunjian/male/video/idle-poster.webp',
    alt: '男版云间先生轻握合拢素竹折扇、清朗浅笑静候',
    caption: '执扇静候',
  },
  lecturing: {
    src: '/poetry/characters/yunjian/male/video/lecturing.mp4',
    poster: '/poetry/characters/yunjian/male/video/lecturing-poster.webp',
    alt: '男版云间先生持合拢竹扇、抬手娓娓讲诗',
    caption: '执扇讲诗',
  },
  annotating: {
    src: '/poetry/characters/yunjian/male/video/annotating.mp4',
    poster: '/poetry/characters/yunjian/male/video/annotating-poster.webp',
    alt: '男版云间先生低眉展卷执笔批注',
    caption: '执笔批注',
  },
};

export const YUNJIAN_PERSONAS: Readonly<Record<YunjianPersona, YunjianPersonaProfile>> = {
  female: {
    id: 'female',
    label: '女版',
    switchTitle: '切换为男版云间先生',
    avatar: YUNJIAN_AVATAR,
    idleLoopStartSec: YUNJIAN_IDLE_LOOP_START_SEC,
    qwenVoice: 'Serena',
    browserVoicePattern: /Xiaoxiao|Xiaoyi|Huihui|Yaoyao/i,
    videos: YUNJIAN_VIDEOS,
  },
  male: {
    id: 'male',
    label: '男版',
    switchTitle: '切换为女版云间先生',
    avatar: YUNJIAN_MALE_AVATAR,
    idleLoopStartSec: 0,
    qwenVoice: 'Moon',
    browserVoicePattern: /Yunxi|Yunjian|Yunyang|Kangkang/i,
    videos: YUNJIAN_MALE_VIDEOS,
  },
};

export function getYunjianPersona(persona: YunjianPersona): YunjianPersonaProfile {
  return YUNJIAN_PERSONAS[persona] ?? YUNJIAN_PERSONAS.female;
}

export function readYunjianPersona(): YunjianPersona {
  if (typeof window === 'undefined') return 'female';
  try {
    return window.localStorage.getItem(YUNJIAN_PERSONA_STORAGE_KEY) === 'male' ? 'male' : 'female';
  } catch {
    return 'female';
  }
}

export function writeYunjianPersona(persona: YunjianPersona): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(YUNJIAN_PERSONA_STORAGE_KEY, persona);
  } catch {
    // Preference remains active for this session if storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent<YunjianPersona>(YUNJIAN_PERSONA_EVENT, { detail: persona }));
}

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
