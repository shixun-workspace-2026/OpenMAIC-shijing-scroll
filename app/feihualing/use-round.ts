'use client';

import { useEffect, useMemo, useReducer, useRef } from 'react';
import type {
  Command,
  Hint,
  HintLevel,
  Turn,
  TurnRequest,
  TurnResponse,
  VerseResult,
} from '@/lib/poetry/feihualing-shared';

export type Move = Turn | { role: 'pass' };
export type Scene = 'moon' | 'flower' | 'boat';

const scenes: Readonly<Partial<Record<Command, Scene>>> = { 月: 'moon', 花: 'flower', 船: 'boat' };

type Action = TurnRequest['action'];
type Request = Pick<TurnRequest, 'action' | 'command'> &
  Partial<Pick<TurnRequest, 'input' | 'level'>>;
type Accepted = Exclude<TurnResponse, { status: 'error' }>;

interface RoundState {
  id: number;
  command?: Command;
  moves: Move[];
  input: string;
  openError?: string;
  notice?: { message: string; error?: boolean };
  hint?: Hint;
  hintLevel: HintLevel | 0;
  busy?: Action;
  stamp?: number;
  scene?: Scene;
}

type Update =
  | { type: 'input'; value: string }
  | { type: 'request'; action: Action }
  | { type: 'error'; message: string }
  | { type: 'receive'; response: Accepted; level?: HintLevel; playScene: boolean }
  | { type: 'leave' }
  | { type: 'hide-stamp'; id: number; stamp: number }
  | { type: 'hide-scene'; id: number };

function blankRound(id: number): RoundState {
  return { id, moves: [], input: '', hintLevel: 0 };
}

function replyMove(reply?: VerseResult): Move[] {
  return reply ? [{ role: 'opponent', result: reply }] : [];
}

function missingReply(unavailable?: boolean) {
  return unavailable
    ? '诗库暂时无法回句。你可以继续接，或点「跳过」重试。'
    : '诗境暂时接不上，你还可以继续接。';
}

function countCorrect(moves: readonly Move[]) {
  return moves.filter((move) => move.role === 'player').length;
}

function applyReply(state: RoundState, update: Extract<Update, { type: 'receive' }>): RoundState {
  const response = update.response;
  if (response.status === 'start') {
    return {
      ...blankRound(state.id + 1),
      command: response.command,
      moves: replyMove(response.reply),
      notice: response.reply
        ? undefined
        : {
            message: response.replyUnavailable ? '诗库暂时无法回句，你可以先递诗。' : '你来开句。',
          },
      scene: update.playScene ? scenes[response.command] : undefined,
    };
  }
  if (response.status === 'hint') {
    return { ...state, busy: undefined, hint: response.hint, hintLevel: update.level ?? 1 };
  }

  const step: Move =
    response.status === 'answer' ? { role: 'player', result: response.result } : { role: 'pass' };
  return {
    ...state,
    busy: undefined,
    input: '',
    hint: undefined,
    hintLevel: 0,
    moves: [...state.moves, step, ...replyMove(response.reply)],
    notice: response.reply ? undefined : { message: missingReply(response.replyUnavailable) },
    stamp: response.status === 'answer' ? countCorrect(state.moves) + 1 : state.stamp,
  };
}

function reducer(state: RoundState, update: Update): RoundState {
  switch (update.type) {
    case 'input':
      return { ...state, input: update.value };
    case 'request':
      return { ...state, busy: update.action, openError: undefined, notice: undefined };
    case 'error':
      return state.command
        ? { ...state, busy: undefined, notice: { message: update.message, error: true } }
        : { ...state, busy: undefined, openError: update.message };
    case 'receive':
      return applyReply(state, update);
    case 'leave':
      return blankRound(state.id + 1);
    case 'hide-stamp':
      return state.id === update.id && state.stamp === update.stamp
        ? { ...state, stamp: undefined }
        : state;
    case 'hide-scene':
      return state.id === update.id ? { ...state, scene: undefined } : state;
  }
}

export function useRound(motionEnabled: boolean) {
  const [state, dispatch] = useReducer(reducer, 0, blankRound);
  const active = useRef<AbortController>(null);
  const motion = useRef(motionEnabled);
  const correct = useMemo(() => countCorrect(state.moves), [state.moves]);

  useEffect(() => {
    motion.current = motionEnabled;
  }, [motionEnabled]);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    const { id, stamp } = state;
    if (stamp === undefined) return;
    const timer = setTimeout(() => dispatch({ type: 'hide-stamp', id, stamp }), 2000);
    return () => clearTimeout(timer);
  }, [state.id, state.stamp]);

  useEffect(() => {
    const { id, scene } = state;
    if (!scene) return;
    const timer = setTimeout(() => dispatch({ type: 'hide-scene', id }), 1580);
    return () => clearTimeout(timer);
  }, [state.id, state.scene]);

  async function send(request: Request) {
    if (active.current) {
      if (request.action !== 'start') return;
      active.current.abort();
    }
    const controller = new AbortController();
    active.current = controller;
    dispatch({ type: 'request', action: request.action });
    const opening = request.action === 'start';

    try {
      const payload: TurnRequest = {
        ...request,
        used: opening
          ? []
          : state.moves.flatMap((move) => (move.role === 'pass' ? [] : [move.result.verse[0]])),
        round: opening ? 0 : state.moves.filter((move) => move.role !== 'opponent').length,
      };
      const response = await fetch('/api/feihualing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const body = (await response.json()) as TurnResponse;
      if (controller.signal.aborted) return;
      if (body.status === 'error') {
        dispatch({ type: 'error', message: body.message });
      } else if (response.ok && body.status === request.action) {
        dispatch({
          type: 'receive',
          response: body,
          level: request.level,
          playScene:
            motion.current &&
            opening &&
            !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        });
      } else {
        dispatch({ type: 'error', message: '暂时无法接句，请重试。' });
      }
    } catch {
      if (!controller.signal.aborted) dispatch({ type: 'error', message: '连接未完成，请重试。' });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  function start(command: Command) {
    void send({ action: 'start', command });
  }

  function leave() {
    active.current?.abort();
    active.current = null;
    dispatch({ type: 'leave' });
  }

  function answer() {
    if (state.command && state.input.trim()) {
      void send({ action: 'answer', command: state.command, input: state.input });
    }
  }

  function pass() {
    if (state.command) void send({ action: 'pass', command: state.command });
  }

  function reveal() {
    if (state.command && state.hintLevel < 2) {
      void send({ action: 'hint', command: state.command, level: state.hintLevel === 0 ? 1 : 2 });
    }
  }

  return {
    ...state,
    correct,
    start,
    leave,
    answer,
    pass,
    reveal,
    setInput: (value: string) => dispatch({ type: 'input', value }),
  };
}
