import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import {
  computeMotuanStrollTarget,
  constrainMotuanPosition,
  detectMotuanDockSide,
  isMotuanCalmForIdleBehavior,
  MOTUAN_ANIMATIONS,
  MOTUAN_ATLAS,
  MOTUAN_SPRITESHEET,
  resolveMotuanState,
} from '@/lib/poetry/motuan';

vi.mock('@/lib/server/resolve-model', () => ({
  resolveModelFromRequest: vi.fn(),
}));
vi.mock('@/lib/ai/llm', () => ({
  callLLM: vi.fn(),
}));

import { callLLM } from '@/lib/ai/llm';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';
import { answerMotuanChat, buildMotuanSystemPrompt } from '@/lib/server/motuan-chat';

describe('Motuan hatch-pet state machine, bounds, and atlas assets', () => {
  it('clamps drag positions cleanly inside viewport boundaries', () => {
    const viewport = { width: 1280, height: 720 };
    expect(constrainMotuanPosition({ x: -100, y: -50 }, viewport)).toEqual({ x: 12, y: 12 });
    expect(constrainMotuanPosition({ x: 5000, y: 5000 }, viewport)).toEqual({
      x: 1280 - MOTUAN_ATLAS.displayWidth - 12,
      y: 720 - (MOTUAN_ATLAS.displayHeight + 24) - 12,
    });
  });

  it('detects left and right edge docking only when pushed past threshold', () => {
    expect(detectMotuanDockSide(8, -20, 1280)).toBe('left');
    expect(detectMotuanDockSide(8, -4, 1280)).toBeUndefined();
    expect(detectMotuanDockSide(1200, 20, 1280)).toBe('right');
    expect(detectMotuanDockSide(600, 40, 1280)).toBeUndefined();
  });

  it('enforces state priority and keeps assets-ready distinct from course completion', () => {
    expect(
      resolveMotuanState({
        dragDirection: 'right',
        waving: true,
        chatPending: true,
        chatError: true,
        justReplied: false,
        hostSignal: { generationStatus: 'error' },
      }).animation,
    ).toBe('running-right');

    expect(
      resolveMotuanState({
        dragDirection: null,
        waving: true,
        chatPending: true,
        chatError: false,
        justReplied: false,
        hostSignal: { generationStatus: 'error' },
      }),
    ).toMatchObject({ animation: 'failed', tone: 'error' });

    expect(
      resolveMotuanState({
        dragDirection: null,
        waving: false,
        chatPending: true,
        chatError: false,
        justReplied: false,
        hostSignal: { generationStatus: 'review' },
      }),
    ).toMatchObject({ animation: 'waiting', tone: 'review' });

    expect(
      resolveMotuanState({
        dragDirection: null,
        waving: false,
        chatPending: false,
        chatError: false,
        justReplied: false,
        hostSignal: { generationStatus: 'preparing' },
      }),
    ).toMatchObject({ animation: 'thinking', tone: 'working' });

    const assetsReady = resolveMotuanState({
      dragDirection: null,
      waving: false,
      chatPending: false,
      chatError: false,
      justReplied: false,
      hostSignal: { scopeKey: 'stage-1', classroomMediaStatus: 'assets-ready' },
    });
    expect(assetsReady.animation).toBe('waving');
    expect(assetsReady.notice).toContain('素材已就绪');
    expect(assetsReady.notice).not.toContain('课程已完成');

    // Autonomous idle behaviors animate cleanly during assets-ready & default idle
    expect(
      resolveMotuanState({
        dragDirection: null,
        waving: false,
        chatPending: false,
        chatError: false,
        justReplied: false,
        idleAction: 'stroll-right',
        hostSignal: { scopeKey: 'stage-1', classroomMediaStatus: 'assets-ready' },
      }),
    ).toMatchObject({ animation: 'running-right', badgeText: '素材就绪', tone: 'success' });

    expect(
      resolveMotuanState({
        dragDirection: null,
        waving: false,
        chatPending: false,
        chatError: false,
        justReplied: false,
        idleAction: 'doze',
        hostSignal: { scopeKey: 'stage-1', classroomMediaStatus: 'assets-ready' },
      }),
    ).toMatchObject({ animation: 'waiting', badgeText: '小憩中' });

    // Stroll radius stays strictly bounded around anchor and viewport edges
    expect(computeMotuanStrollTarget(120, 120, 'right', 200, 1280, 68)).toBe(188);
    expect(computeMotuanStrollTarget(20, 20, 'left', 80, 1280, 68)).toBe(12);
    expect(isMotuanCalmForIdleBehavior({ classroomMediaStatus: 'assets-ready' })).toBe(true);
    expect(isMotuanCalmForIdleBehavior({ generationStatus: 'generating-content' })).toBe(false);
  });

  it('ships the hatch-pet spritesheet and pet.json manifest matching MOTUAN_ATLAS', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const sheetPath = path.join(publicDir, MOTUAN_SPRITESHEET.replace(/^\//, ''));
    const manifestPath = path.join(publicDir, 'poetry/characters/motuan/pet.json');
    expect(fs.existsSync(sheetPath)).toBe(true);
    expect(fs.existsSync(manifestPath)).toBe(true);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest.columns).toBe(MOTUAN_ATLAS.columns);
    expect(manifest.rows).toBe(MOTUAN_ATLAS.rows);
    expect(manifest.cellWidth).toBe(192);
    expect(manifest.cellHeight).toBe(208);
    for (const [key, def] of Object.entries(MOTUAN_ANIMATIONS)) {
      expect(manifest.animations[key]?.row).toBe(def.row);
      expect(manifest.animations[key]?.frames).toBe(def.frames);
    }
  });
});

describe('answerMotuanChat isolation', () => {
  it('rejects requests attempting to attach classroom context', async () => {
    const req = { signal: new AbortController().signal } as unknown as NextRequest;
    const res = await answerMotuanChat(req, {
      context: '春晓课堂课件内容',
      messages: [{ role: 'user', content: '你好' }],
    });
    expect(res.status).toBe(400);
  });

  it('answers light chat without classroom context when model succeeds', async () => {
    vi.mocked(resolveModelFromRequest).mockResolvedValueOnce({
      model: {} as never,
      modelInfo: {} as never,
      modelString: 'deepseek/deepseek-chat',
      providerId: 'deepseek',
      modelId: 'deepseek-chat',
      apiKey: 'test-key',
      serverManaged: true,
    });
    vi.mocked(callLLM).mockResolvedValueOnce({
      text: '  秋夜思乡可以看看《静夜思》或《月夜忆舍弟》呀。 ',
    } as never);

    const req = { signal: new AbortController().signal } as unknown as NextRequest;
    const res = await answerMotuanChat(req, {
      messages: [{ role: 'user', content: '写秋夜思乡的诗有哪些？' }],
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.text).toBe('秋夜思乡可以看看《静夜思》或《月夜忆舍弟》呀。');
  });

  it('routes Motuan prompt guidance according to pageRole and Yunjian handoff availability', () => {
    const homePrompt = buildMotuanSystemPrompt({ pageRole: 'home', hasYunjianHandoff: false });
    expect(homePrompt).toContain('绝对不要提「请先生讲解」');
    expect(homePrompt).toContain('长卷首页');

    const pickerPrompt = buildMotuanSystemPrompt({ pageRole: 'picker', hasYunjianHandoff: false });
    expect(pickerPrompt).toContain('绝对不要提「请先生讲解」');
    expect(pickerPrompt).toContain('诗词课堂');

    const generationPrompt = buildMotuanSystemPrompt({
      pageRole: 'generation',
      hasYunjianHandoff: false,
    });
    expect(generationPrompt).toContain('绝对不要提「请先生讲解」');
    expect(generationPrompt).toContain('生成完进入课堂后');

    const classroomPrompt = buildMotuanSystemPrompt({
      pageRole: 'classroom',
      hasYunjianHandoff: true,
    });
    expect(classroomPrompt).toContain('点击「请先生讲解」交给云间先生');
    expect(classroomPrompt).not.toContain('绝对不要提「请先生讲解」');
  });
});
