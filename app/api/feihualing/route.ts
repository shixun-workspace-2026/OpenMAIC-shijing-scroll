import { applyTurnAsync } from '@/lib/poetry/feihualing';
import {
  answerLimit,
  parseCommand,
  roundLimit,
  type TurnRequest,
} from '@/lib/poetry/feihualing-shared';
import { dbFeihualingResolver } from '@/lib/server/feihualing-db';

export const runtime = 'nodejs';

function isTurnRequest(value: unknown): value is TurnRequest {
  if (typeof value !== 'object' || value === null) return false;
  const { action, command, round, used, input, level } = value as Partial<TurnRequest>;
  if (!parseCommand(command)) return false;
  if (typeof round !== 'number' || !Number.isInteger(round) || round < 0 || round >= roundLimit)
    return false;
  if (!Array.isArray(used) || used.length > roundLimit * 2) return false;
  if (!used.every((line) => typeof line === 'string' && line.length <= answerLimit)) return false;
  switch (action) {
    case 'start':
    case 'pass':
      return true;
    case 'answer':
      return typeof input === 'string' && input.length <= answerLimit;
    case 'hint':
      return level === 1 || level === 2;
    default:
      return false;
  }
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ status: 'error', message: '请求有误，请重试。' }, { status: 400 });
  }
  if (!isTurnRequest(payload)) {
    return Response.json(
      { status: 'error', message: '本局状态无效，请重新开局。' },
      { status: 400 },
    );
  }
  return Response.json(await applyTurnAsync(payload, dbFeihualingResolver));
}
