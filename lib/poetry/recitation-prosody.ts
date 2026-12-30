/**
 * Poetry recitation prosody & director instruction builder.
 *
 * Bridges the LLM-authored `PoetryPlan` (`recitationDirection`, `storyArc`,
 * `shots[].narrativeRole`, `cues[].recitation`) into TTS synthesis while
 * enforcing a strict separation between:
 *   1. `spokenText` — strictly the canonical poem characters (with optional
 *      classical caesura pause punctuation so TTS breathes naturally), NEVER
 *      containing any director guidance words.
 *   2. `instructions` — natural-language prosody/emotion direction passed ONLY
 *      through the dedicated TTS `instructions` channel (e.g. Qwen3-TTS),
 *      ignored cleanly by providers that do not support instruction control.
 */

import type { PoetryPlan } from './plan';

export type PoetryNarrativeRole = PoetryPlan['shots'][number]['narrativeRole'];

export interface RecitationDirectionInput {
  readonly verseText: string;
  readonly poemRecitationDirection?: string;
  readonly shotRecitationCue?: string;
  readonly narrativeRole?: PoetryNarrativeRole;
  readonly storyArcBeat?: string;
  readonly shotIndex: number;
  readonly shotCount: number;
  readonly targetDurationMs?: number;
}

export interface RecitationSynthesisPlan {
  /** Pure poem text with optional classical caesura pauses (never contains guidance words). */
  readonly spokenText: string;
  /** Natural-language TTS performance instructions (sent via `instructions` channel only). */
  readonly instructions: string;
  /** Gentle speech speed multiplier in [0.80, 0.96]. */
  readonly speed: number;
}

const HAN_CHAR_RE = /\p{Script=Han}/gu;
const PAUSE_STRIP_RE = /[\s\p{P}]/gu;
const BRISK_MOOD_RE = /轻快|明快|欢快|畅快|欣喜|惊喜|活泼|昂扬|豪迈|爽朗|飞驰/;
const SLOW_MOOD_RE = /清冷|孤寂|寂静|克制|沉郁|苍凉|悠远|舒缓|低沉|凄清|苍茫|静谧/;

function countHanChars(text: string): number {
  return text.match(HAN_CHAR_RE)?.length ?? 0;
}

function stripToCanonicalChars(text: string): string {
  return text.replace(PAUSE_STRIP_RE, '');
}

function cleanSnippet(value: string | undefined, maxLength: number): string {
  if (!value) return '';
  const collapsed = value
    .replace(/([\p{Script=Han}])[\/／|｜]+(?=[\p{Script=Han}])/gu, '$1')
    .replace(/\s+/g, ' ')
    .replace(/[“”"]/g, '')
    .trim();
  if (!collapsed) return '';
  return collapsed.length > maxLength ? `${collapsed.slice(0, maxLength - 1)}…` : collapsed;
}

/**
 * Build the TTS input text from the canonical verse.
 *
 * Preserves the exact classical poem wording and natural punctuation without
 * injecting mechanical enumeration pauses (`、` / `……`) that break poetic flow
 * into staccato word-by-word beats (e.g. unnatural 2/1/2 chops in 5-char lines).
 */
export function buildRecitationSpokenText(input: {
  readonly verseText: string;
  readonly shotRecitationCue?: string;
  readonly targetDurationMs?: number;
}): string {
  const canonical = input.verseText.trim();
  if (!canonical) return '';

  const hanCount = countHanChars(canonical);
  if (hanCount === 0) return canonical;

  // Collapse extra spacing around CJK punctuation so adjacent couplets flow smoothly.
  const result = canonical
    .replace(/\s*([，。！？；：、])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  // Hard safety guard: never allow any character mutation beyond whitespace normalization.
  if (stripToCanonicalChars(result) !== stripToCanonicalChars(canonical)) {
    return canonical;
  }
  return result;
}

function resolveArcDirection(
  narrativeRole: PoetryNarrativeRole | undefined,
  shotIndex: number,
  shotCount: number,
): string {
  const effectiveRole: PoetryNarrativeRole =
    narrativeRole ??
    (shotIndex === 0
      ? 'establish'
      : shotCount > 1 && shotIndex === shotCount - 1
        ? 'resolve'
        : shotCount >= 4 && shotIndex === shotCount - 2
          ? 'turn'
          : 'develop');

  switch (effectiveRole) {
    case 'establish':
      return '开篇起兴，先稳住整诗氛围，语气沉静引入';
    case 'trigger':
      return '情绪初起，语气略有提气与画面展开感';
    case 'develop':
      return '承接铺展，气息舒展自然，句内轻重层次分明';
    case 'turn':
      return '情绪转折推进，语调与重音明显拉开变化，不与前句同调';
    case 'resolve':
      return '尾句收束留白，末字韵脚自然拖音放缓，留下悠长余韵';
  }
}

/**
 * Compute a natural speech rate multiplier in [0.88, 1.00] — preserving natural
 * vocal inflection and warmth instead of robotic slow-motion flattening.
 */
export function computeRecitationSpeed(input: {
  readonly verseText: string;
  readonly poemRecitationDirection?: string;
  readonly shotRecitationCue?: string;
  readonly targetDurationMs?: number;
}): number {
  const moodSource = `${input.poemRecitationDirection ?? ''} ${input.shotRecitationCue ?? ''}`;
  const isBrisk = BRISK_MOOD_RE.test(moodSource);
  const isSlow = SLOW_MOOD_RE.test(moodSource);

  const hanCount = Math.max(1, countHanChars(input.verseText));
  const targetMs = input.targetDurationMs && input.targetDurationMs > 0 ? input.targetDurationMs : 5000;
  const msPerChar = targetMs / hanCount;

  let speed = 0.94;
  if (msPerChar >= 520) speed = 0.91;
  else if (msPerChar >= 380) speed = 0.93;
  else if (msPerChar <= 260) speed = 0.97;

  if (isBrisk && !isSlow) speed += 0.04;
  else if (isSlow && !isBrisk) speed -= 0.03;

  return Math.round(Math.min(1.0, Math.max(0.88, speed)) * 100) / 100;
}

/**
 * Build concise, non-contradictory natural-language instructions for TTS models
 * that support instruction-driven prosody (e.g. Qwen3-TTS `input.instructions`).
 */
export function buildRecitationInstructions(input: RecitationDirectionInput): string {
  const parts: string[] = ['古诗抒情朗诵，声断气连、语流自然连贯，切忌按字数机械断拍或平淡播报'];

  const wholeTone = cleanSnippet(input.poemRecitationDirection, 48);
  if (wholeTone) {
    parts.push(`整诗语气：${wholeTone}`);
  }

  parts.push(resolveArcDirection(input.narrativeRole, input.shotIndex, input.shotCount));

  const cue = cleanSnippet(input.shotRecitationCue, 64);
  if (cue) {
    parts.push(`本句处理：${cue}`);
  } else {
    const arcBeat = cleanSnippet(input.storyArcBeat, 32);
    if (arcBeat) {
      parts.push(`画面情致：${arcBeat}`);
    }
  }

  const hanCount = Math.max(1, countHanChars(input.verseText));
  const targetMs = input.targetDurationMs && input.targetDurationMs > 0 ? input.targetDurationMs : 5000;
  const msPerChar = targetMs / hanCount;
  const moodSource = `${input.poemRecitationDirection ?? ''} ${input.shotRecitationCue ?? ''}`;

  if (BRISK_MOOD_RE.test(moodSource) && !SLOW_MOOD_RE.test(moodSource)) {
    parts.push('音色明亮饱满，轻重起伏灵动，句尾自然扬起留韵');
  } else if (msPerChar >= 420) {
    parts.push('从容深情、气息连贯，按诗意语义自然停连，韵脚字温润轻拖');
  } else {
    parts.push('句内抑扬轻重层次分明，真挚入画，尾字柔和收束');
  }

  return `${parts.join('；')}。`;
}

/**
 * Build the complete recitation synthesis plan for one film shot.
 */
export function buildRecitationSynthesisPlan(
  input: RecitationDirectionInput,
): RecitationSynthesisPlan {
  return {
    spokenText: buildRecitationSpokenText({
      verseText: input.verseText,
      shotRecitationCue: input.shotRecitationCue,
      targetDurationMs: input.targetDurationMs,
    }),
    instructions: buildRecitationInstructions(input),
    speed: computeRecitationSpeed({
      verseText: input.verseText,
      poemRecitationDirection: input.poemRecitationDirection,
      shotRecitationCue: input.shotRecitationCue,
      targetDurationMs: input.targetDurationMs,
    }),
  };
}

/**
 * Compute cinematic lead-in silence (ms) before starting recitation audio inside
 * a video shot so the scenery opens first and audio sits naturally across the
 * middle of the clip rather than ending abruptly with long trailing silence.
 */
export function computeRecitationLeadInMs(
  clipDurationMs: number,
  audioDurationMs: number,
): number {
  if (clipDurationMs <= 0 || audioDurationMs <= 0) return 0;
  const gap = clipDurationMs - audioDurationMs;
  if (gap <= 280) return 0;
  return Math.min(750, Math.max(220, Math.round(gap * 0.36)));
}

export const TITLE_RECITATION_LEAD_IN_MS = 380;
export const TITLE_RECITATION_TAIL_MS = 750;

const PLACEHOLDER_SUBTITLE_RE = /^(?:诗境声画成片|诗境微电影|诗境成片|全诗终|完整朗诵)$/;

export interface TitleRecitationInput {
  readonly title: string;
  readonly subtitle?: string;
  readonly poemRecitationDirection?: string;
}

/**
 * Normalize a poem title & author subtitle into a dignified spoken title-card
 * recitation plan (e.g. `山行。唐，杜牧。`). Placeholder labels such as
 * `诗境声画成片` are never spoken.
 */
export function buildTitleRecitationPlan(
  input: TitleRecitationInput,
): RecitationSynthesisPlan | null {
  const cleanTitle = input.title
    .replace(/[《》]/g, '')
    .replace(/[（(]\s*节选\s*[)）]/g, '')
    .replace(/\s+/g, '，')
    .replace(/^，+|，+$/g, '')
    .trim();

  if (!cleanTitle || PLACEHOLDER_SUBTITLE_RE.test(cleanTitle)) {
    return null;
  }

  const rawSub = (input.subtitle ?? '').trim();
  let spokenAuthor = '';
  if (rawSub && !PLACEHOLDER_SUBTITLE_RE.test(rawSub) && !rawSub.startsWith('诗境')) {
    spokenAuthor = rawSub
      .replace(/^作者[：:]\s*/, '')
      .replace(/[[\[【〔(]([^\]】〕)]+)[\]】〕)]/g, '$1，')
      .replace(/\s*[·•・\-—/／]+\s*/g, '，')
      .replace(/\s+/g, '，')
      .replace(/，{2,}/g, '，')
      .replace(/^，+|，+$/g, '')
      .trim();
  }

  const spokenText = spokenAuthor ? `${cleanTitle}。${spokenAuthor}。` : `${cleanTitle}。`;

  const wholeTone = cleanSnippet(input.poemRecitationDirection, 48);
  const parts: string[] = [
    '古诗词片头报题朗诵，语气庄重沉静、起调柔和从容',
    spokenAuthor
      ? '先清晰报出诗题，略作气口停顿后再轻缓念出朝代与作者，尾音自然收束'
      : '清晰从容地报出诗题，尾音自然舒展留白',
  ];
  if (wholeTone) {
    parts.push(`整诗基调参考：${wholeTone}`);
  }
  parts.push('只朗读原文文字，不要念出任何指导语');

  return {
    spokenText,
    instructions: `${parts.join('；')}。`,
    speed: 0.92,
  };
}

/**
 * Compute title-card duration so the spoken title & author never get clipped,
 * keeping a gentle lead-in and tail breath before cross-fading into shot 1.
 */
export function computeTitleCardDurationMs(
  audioDurationMs: number | undefined,
  baseMs = 2400,
): number {
  if (!audioDurationMs || audioDurationMs <= 0) return baseMs;
  return Math.min(
    8000,
    Math.max(baseMs, Math.round(audioDurationMs + TITLE_RECITATION_LEAD_IN_MS + TITLE_RECITATION_TAIL_MS)),
  );
}
