import { parsePartialJson } from 'ai';
import { poetryPlanSchema, type PoetryPlan } from './plan';

/** Display-only draft. It is never accepted as an executable or confirmed plan. */
type PoetryPreviewBase = Pick<
  PoetryPlan,
  | 'interpretation'
  | 'artDirection'
  | 'recitationDirection'
  | 'lessons'
  | 'frames'
  | 'shots'
  | 'cues'
>;
export type PoetryPreview = Omit<PoetryPreviewBase, never> & { storyArc?: PoetryPlan['storyArc'] };

/** Read closed objects only; a repaired partial JSON object must not become a finished card. */
function closedArrayItems(text: string, key: string): unknown[] {
  const match = new RegExp(`"${key}"\\s*:\\s*\\[`).exec(text);
  if (!match) return [];
  const items: unknown[] = [];
  let depth = 0;
  let start = -1;
  let quoted = false;
  let escaped = false;
  for (let i = match.index + match[0].length; i < text.length; i++) {
    const char = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quoted && char === '\\') {
      escaped = true;
      continue;
    }
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (quoted) continue;
    if (char === ']' && depth === 0) break;
    if (char === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (char === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          items.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          /* Invalid drafts stay hidden. */
        }
        start = -1;
      }
    }
  }
  return items;
}

export async function readPoetryPreview(text: string): Promise<PoetryPreview> {
  const parsed = (await parsePartialJson(text)).value;
  const root = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  const field = (key: string) => (typeof root[key] === 'string' ? root[key].slice(0, 1200) : '');
  const items = <K extends 'lessons' | 'frames' | 'shots' | 'cues'>(key: K): PoetryPreview[K] =>
    closedArrayItems(text, key)
      .slice(0, key === 'cues' ? 32 : 16)
      .flatMap((value) => {
        const item = poetryPlanSchema.shape[key].element.safeParse(value);
        return item.success ? [item.data] : [];
      }) as PoetryPreview[K];
  return {
    interpretation: field('interpretation'),
    artDirection: field('artDirection'),
    recitationDirection: field('recitationDirection'),
    storyArc: (root.storyArc && typeof root.storyArc === 'object'
      ? root.storyArc
      : { opening: '', development: '', turn: '', resolution: '' }) as PoetryPreview['storyArc'],
    lessons: items('lessons'),
    frames: items('frames'),
    shots: items('shots'),
    cues: items('cues'),
  };
}
