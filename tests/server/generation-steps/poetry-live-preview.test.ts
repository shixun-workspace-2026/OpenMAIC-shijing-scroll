import { afterEach, describe, expect, it, vi } from 'vitest';
import { readPoetryPreview } from '@/lib/poetry/preview';
import { findPoem } from '@/lib/poetry/catalog';
import { generatePoetryOutline } from '@/lib/server/generation/steps/poetry-outline';
import type { OutlineEvent } from '@/lib/server/generation/steps/outline';
import { fakeModel, testLogger } from './helpers';

const mocks = vi.hoisted(() => ({ streamLLM: vi.fn() }));
vi.mock('@/lib/ai/llm', () => ({ streamLLM: mocks.streamLLM }));

const poem = findPoem('fengqiao-yebo')!;
const plan = () => ({
  interpretation: '旅人夜泊，闻钟起愁。',
  artDirection: '灰青淡彩',
  recitationDirection: '低缓',
  storyArc: {
    opening: '夜泊江边',
    development: '愁绪蔓延',
    turn: '钟声入梦',
    resolution: '余韵归于客船',
  },
  lessons: [
    {
      id: 'night',
      title: '夜泊',
      verseIds: ['line-1', 'line-2', 'line-3', 'line-4'],
      objective: '理解意象',
      talkingPoints: ['钟声'],
    },
  ],
  subjects: [],
  frames: [{ id: 'river', subjectIds: [], imagePrompt: '江面客船' }],
  shots: [
    {
      id: 'drift',
      startFrameId: 'river',
      method: 'still',
      durationMs: 12000,
      narrativeRole: 'establish',
      storyBeat: '江面夜泊建立愁绪',
      stateBefore: '旅人刚停船',
      stateAfter: '旅人被夜色包围',
      causalLink: '夜色让远处钟声成为下一步的触发',
      motion: '固定画面',
      continuity: '船头朝左',
    },
  ],
  cues: poem.verses.map((_, index) => ({
    verseId: `line-${index + 1}`,
    shotId: 'drift',
    inMs: index * 3000,
    outMs: (index + 1) * 3000,
    transition: index === 0 ? 'cut' : 'continue',
    recitation: '放轻语气',
  })),
});
afterEach(() => vi.restoreAllMocks());

describe('display-only poetry streaming', () => {
  it('shows partial text while withholding unclosed or invalid cards', async () => {
    const lesson = JSON.stringify(plan().lessons[0]);
    const partial = await readPoetryPreview('{"interpretation":"江面上\\n客船停泊');
    expect(partial.interpretation).toBe('江面上\n客船停泊');
    expect(partial.lessons).toEqual([]);
    expect((await readPoetryPreview(`{"lessons":[${lesson.slice(0, -1)}`)).lessons).toEqual([]);
    expect((await readPoetryPreview(`{"lessons":[${lesson},{"id":"bad"}]`)).lessons).toEqual([
      plan().lessons[0],
    ]);
    const escaped = { ...plan().frames[0], imagePrompt: '书中写着 "}"，水面有[倒影]' };
    expect((await readPoetryPreview(JSON.stringify({ frames: [escaped] }))).frames).toEqual([
      escaped,
    ]);
  });

  it('emits useful drafts before the model finishes, then validates the whole plan', async () => {
    const value = plan();
    const text = JSON.stringify(value);
    const cut = text.indexOf(',"subjects"');
    const events: OutlineEvent[] = [];
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => (now += 350));
    mocks.streamLLM.mockReturnValue({
      fullStream: (async function* () {
        yield { type: 'text-delta', text: text.slice(0, cut) };
        expect(
          events.some((event) => event.type === 'poetryPreview' && event.data.lessons.length === 1),
        ).toBe(true);
        expect(events.some((event) => event.type === 'outline')).toBe(false);
        yield { type: 'text-delta', text: text.slice(cut) };
      })(),
      output: Promise.resolve(value),
      finishReason: Promise.resolve('stop'),
    });
    const signal = new AbortController().signal;
    const result = await generatePoetryOutline(poem, fakeModel(), {
      log: testLogger(),
      signal,
      emit: (event) => events.push(event),
    });
    expect(result.poetryPlan?.verses).toHaveLength(4);
    expect(events.some((event) => event.type === 'outline')).toBe(true);
    expect(mocks.streamLLM.mock.calls.at(-1)?.[0].abortSignal).toBe(signal);
  });

  it('never promotes drafts with broken references into a course', async () => {
    const value = plan();
    value.shots[0].startFrameId = 'missing';
    mocks.streamLLM.mockReturnValue({
      fullStream: (async function* () {
        yield { type: 'text-delta', text: JSON.stringify(value) };
      })(),
      output: Promise.resolve(value),
      finishReason: Promise.resolve('stop'),
    });
    const events: OutlineEvent[] = [];
    await expect(
      generatePoetryOutline(poem, fakeModel(), {
        log: testLogger(),
        emit: (event) => events.push(event),
      }),
    ).rejects.toThrow('Unknown frame');
    expect(events.some((event) => event.type === 'poetryPreview')).toBe(true);
    expect(events.some((event) => event.type === 'outline')).toBe(false);
  });

  it('surfaces upstream stream errors and truncated output without confirming a draft', async () => {
    const events: OutlineEvent[] = [];
    mocks.streamLLM.mockReturnValue({
      fullStream: (async function* () {
        yield { type: 'error', error: new Error('upstream unavailable') };
      })(),
    });
    await expect(
      generatePoetryOutline(poem, fakeModel(), {
        log: testLogger(),
        emit: (event) => events.push(event),
      }),
    ).rejects.toThrow('upstream unavailable');
    mocks.streamLLM.mockReturnValue({
      fullStream: (async function* () {
        yield { type: 'text-delta', text: '{"interpretation":"夜泊' };
      })(),
      finishReason: Promise.resolve('length'),
    });
    await expect(
      generatePoetryOutline(poem, fakeModel(), {
        log: testLogger(),
        emit: (event) => events.push(event),
      }),
    ).rejects.toThrow('output tokens');
    expect(events.some((event) => event.type === 'outline')).toBe(false);
  });
});
