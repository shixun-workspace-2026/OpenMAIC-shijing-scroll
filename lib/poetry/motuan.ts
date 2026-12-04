export type MotuanAnimationKey =
  | 'idle'
  | 'running-right'
  | 'running-left'
  | 'waving'
  | 'jumping'
  | 'failed'
  | 'waiting'
  | 'thinking';

export type MotuanIdleBehavior =
  | 'idle'
  | 'stroll-left'
  | 'stroll-right'
  | 'wave'
  | 'hop'
  | 'ponder'
  | 'doze';

export const MOTUAN_IDLE_BEHAVIOR_ANIMATION: Record<MotuanIdleBehavior, MotuanAnimationKey> = {
  idle: 'idle',
  'stroll-left': 'running-left',
  'stroll-right': 'running-right',
  wave: 'waving',
  hop: 'jumping',
  ponder: 'thinking',
  doze: 'waiting',
};

export type MotuanGenerationStatus =
  | 'preparing'
  | 'outline-ready'
  | 'review'
  | 'generating-content'
  | 'error'
  | 'completed';

export type MotuanClassroomMediaStatus =
  | 'idle'
  | 'queued'
  | 'generating'
  | 'partial-error'
  | 'assets-ready';

export interface MotuanHostSignal {
  readonly scopeKey?: string;
  readonly generationStatus?: MotuanGenerationStatus;
  readonly classroomMediaStatus?: MotuanClassroomMediaStatus;
  readonly detail?: string;
}

export interface MotuanStateInput {
  readonly dragDirection: 'left' | 'right' | null;
  readonly waving: boolean;
  readonly chatPending: boolean;
  readonly chatError: boolean;
  readonly justReplied: boolean;
  readonly idleAction?: MotuanIdleBehavior;
  readonly hostSignal?: MotuanHostSignal;
}

export interface MotuanResolvedState {
  readonly animation: MotuanAnimationKey;
  readonly badgeText: string;
  readonly tone: 'neutral' | 'working' | 'review' | 'success' | 'error';
  readonly notice?: string;
}

export const MOTUAN_NAME = '墨团';
export const MOTUAN_SPRITESHEET = '/poetry/characters/motuan/motuan-spritesheet.png';
export const MOTUAN_IDLE_FALLBACK = '/poetry/characters/motuan/idle.png';

/** Hatch-pet standard 8x8 atlas geometry (192x208 native -> 96x104 crisp 2x display). */
export const MOTUAN_ATLAS = {
  columns: 8,
  rows: 8,
  displayWidth: 96,
  displayHeight: 104,
} as const;

export const MOTUAN_SIZE = MOTUAN_ATLAS.displayWidth;
export const MOTUAN_LABEL_HEIGHT = 24;
export const MOTUAN_MARGIN = 12;

export const MOTUAN_ANIMATIONS: Record<
  MotuanAnimationKey,
  { row: number; frames: number; durationMs: number; loop: boolean; alt: string }
> = {
  idle: {
    row: 0,
    frames: 6,
    durationMs: 1200,
    loop: true,
    alt: '墨团安静待机呼吸眨眼',
  },
  'running-right': {
    row: 1,
    frames: 6,
    durationMs: 680,
    loop: true,
    alt: '墨团向右迈步小跑',
  },
  'running-left': {
    row: 2,
    frames: 6,
    durationMs: 680,
    loop: true,
    alt: '墨团向左迈步小跑',
  },
  waving: {
    row: 3,
    frames: 4,
    durationMs: 680,
    loop: false,
    alt: '墨团举起肉垫小爪挥手打招呼',
  },
  jumping: {
    row: 4,
    frames: 6,
    durationMs: 780,
    loop: false,
    alt: '墨团开心原地轻跳庆祝',
  },
  failed: {
    row: 5,
    frames: 4,
    durationMs: 1100,
    loop: true,
    alt: '墨团略显困惑提醒页面上有步骤出错',
  },
  waiting: {
    row: 6,
    frames: 4,
    durationMs: 1100,
    loop: true,
    alt: '墨团抱着展卷提醒你查看审核',
  },
  thinking: {
    row: 7,
    frames: 6,
    durationMs: 1080,
    loop: true,
    alt: '墨团托腮望天思考等待中',
  },
};

export const MOTUAN_QUICK_CHIPS = [
  '按心情帮我挑一首诗',
  '写秋夜思乡的诗有哪些？',
  '你是谁呀？',
] as const;

export type MotuanPoint = { x: number; y: number };
export type MotuanViewport = { width: number; height: number };
export type MotuanDockSide = 'left' | 'right';
export type MotuanPlacement = MotuanPoint & { dockSide?: MotuanDockSide };

export function clampAxis(value: number, available: number): number {
  const upper = Math.max(MOTUAN_MARGIN, available - MOTUAN_MARGIN);
  return Math.max(MOTUAN_MARGIN, Math.min(value, upper));
}

export function constrainMotuanPosition(
  point: MotuanPoint,
  viewport: MotuanViewport,
): MotuanPoint {
  return {
    x: clampAxis(point.x, viewport.width - MOTUAN_ATLAS.displayWidth),
    y: clampAxis(point.y, viewport.height - (MOTUAN_ATLAS.displayHeight + MOTUAN_LABEL_HEIGHT)),
  };
}

export function detectMotuanDockSide(
  intendedX: number,
  dx: number,
  viewportWidth: number,
): MotuanDockSide | undefined {
  if (dx <= -12 && intendedX <= MOTUAN_MARGIN) return 'left';
  if (dx >= 12 && intendedX + MOTUAN_ATLAS.displayWidth >= viewportWidth - MOTUAN_MARGIN) {
    return 'right';
  }
  return undefined;
}

/**
 * Pick a safe horizontal stroll destination strictly within a small radius
 * around Motuan's resting anchor so it never wanders across the center stage.
 */
export function computeMotuanStrollTarget(
  currentX: number,
  anchorX: number,
  direction: 'left' | 'right',
  stepPx: number,
  viewportWidth: number,
  maxRadiusPx = 68,
): number {
  const maxX = Math.max(MOTUAN_MARGIN, viewportWidth - MOTUAN_ATLAS.displayWidth - MOTUAN_MARGIN);
  const corridorMin = Math.max(MOTUAN_MARGIN, anchorX - maxRadiusPx);
  const corridorMax = Math.min(maxX, anchorX + maxRadiusPx);
  const delta = direction === 'right' ? Math.abs(stepPx) : -Math.abs(stepPx);
  return Math.max(corridorMin, Math.min(corridorMax, Math.round(currentX + delta)));
}

/** Whether Motuan's host status is calm enough to run spontaneous desktop-pet idle behaviors. */
export function isMotuanCalmForIdleBehavior(hostSignal?: MotuanHostSignal): boolean {
  const gen = hostSignal?.generationStatus;
  const media = hostSignal?.classroomMediaStatus;
  if (gen && gen !== 'completed') return false;
  if (media && media !== 'idle' && media !== 'assets-ready') return false;
  return true;
}

/**
 * Pure priority resolver mapping real page/interaction signals onto the
 * hatch-pet animation rows.
 * Priority: drag locomotion > error > review/waiting > thinking/working > celebratory/wave > idle.
 * Never claims a course is complete when only media assets are ready.
 */
export function resolveMotuanState(input: MotuanStateInput): MotuanResolvedState {
  const signal = input.hostSignal;
  const gen = signal?.generationStatus;
  const media = signal?.classroomMediaStatus;

  if (input.dragDirection === 'right') {
    return { animation: 'running-right', badgeText: MOTUAN_NAME, tone: 'neutral' };
  }
  if (input.dragDirection === 'left') {
    return { animation: 'running-left', badgeText: MOTUAN_NAME, tone: 'neutral' };
  }

  if (gen === 'error') {
    return {
      animation: 'failed',
      badgeText: '需查看',
      tone: 'error',
      notice: signal?.detail || '生成过程中有步骤出错，请在页面里查看原因后决定是否重试。',
    };
  }
  if (media === 'partial-error') {
    return {
      animation: 'failed',
      badgeText: '部分失败',
      tone: 'error',
      notice: signal?.detail || '本节有部分素材未能生成，可在页面里查看并手动处理。',
    };
  }
  if (input.chatError) {
    return {
      animation: 'failed',
      badgeText: '未连通',
      tone: 'error',
      notice: '墨团刚才没连上，再试一次就好。',
    };
  }

  if (gen === 'review') {
    return {
      animation: 'waiting',
      badgeText: '待确认',
      tone: 'review',
      notice: signal?.detail || '诗词策划已整理好，请在页面里核对后手动确认。',
    };
  }

  if (input.chatPending) {
    return {
      animation: 'thinking',
      badgeText: '思考中',
      tone: 'working',
      notice: '墨团正在想怎么回你…',
    };
  }
  if (gen === 'preparing') {
    return {
      animation: 'thinking',
      badgeText: '策划中',
      tone: 'working',
      notice: signal?.detail || '正在整理诗词解读与分镜策划，稍等片刻。',
    };
  }
  if (gen === 'generating-content') {
    return {
      animation: 'thinking',
      badgeText: '制作中',
      tone: 'working',
      notice: signal?.detail || '正在陆续生成课件与意境素材，留在本页即可实时预览。',
    };
  }
  if (media === 'queued') {
    return {
      animation: 'thinking',
      badgeText: '排队中',
      tone: 'working',
      notice: signal?.detail || '后续课节正在排队制作中。',
    };
  }
  if (media === 'generating') {
    return {
      animation: 'thinking',
      badgeText: '生成中',
      tone: 'working',
      notice: signal?.detail || '后续课节素材正在后台生成。',
    };
  }

  if (input.justReplied) {
    return {
      animation: 'jumping',
      badgeText: MOTUAN_NAME,
      tone: 'success',
    };
  }
  if (input.waving) {
    return {
      animation: 'waving',
      badgeText: MOTUAN_NAME,
      tone: 'neutral',
    };
  }
  if (gen === 'outline-ready') {
    return {
      animation: 'waving',
      badgeText: '大纲就绪',
      tone: 'success',
      notice: signal?.detail || '大纲已就绪，可以继续查看生成进展。',
    };
  }
  if (gen === 'completed') {
    return {
      animation: 'jumping',
      badgeText: '已就绪',
      tone: 'success',
      notice: signal?.detail || '这一轮制作已完成，可以随时进入课堂或回看成果。',
    };
  }
  if (media === 'assets-ready') {
    const animation = input.idleAction
      ? MOTUAN_IDLE_BEHAVIOR_ANIMATION[input.idleAction]
      : 'waving';
    return {
      animation,
      badgeText: input.idleAction === 'doze' ? '小憩中' : '素材就绪',
      tone: input.idleAction === 'doze' ? 'neutral' : 'success',
      notice: signal?.detail || '当前展示的素材已就绪，可继续学习本节内容。',
    };
  }

  const idleAnimation = input.idleAction
    ? MOTUAN_IDLE_BEHAVIOR_ANIMATION[input.idleAction]
    : 'idle';
  return {
    animation: idleAnimation,
    badgeText: input.idleAction === 'doze' ? '小憩中' : MOTUAN_NAME,
    tone: 'neutral',
  };
}
