export const commonCommands = ['春', '风', '山', '水', '月', '雨', '花', '雪', '江', '梅'] as const;
export const extraCommands = ['秋', '夜', '柳', '舟', '雁', '船', '酒', '灯', '梦', '云'] as const;
export const commands = [...commonCommands, ...extraCommands] as const;
export type Command = string;

export const answerLimit = 96;

export function parseCommand(input: unknown): Command | undefined {
  if (typeof input !== 'string' || input.length > 16) return;
  const command = input.trim().normalize('NFKC');
  return /^(?:\p{Unified_Ideograph}|〇)$/u.test(command) ? command : undefined;
}

export type VerseRecord = readonly [text: string, author: string, title: string];
export interface VerseResult {
  verse: VerseRecord;
  source?: string;
}
export interface Turn {
  role: 'player' | 'opponent';
  result: VerseResult;
}
export type HintLevel = 1 | 2;
export interface Hint {
  author: string;
  title: string;
  masked?: string;
}
export interface TurnRequest {
  command: Command;
  action: 'start' | 'answer' | 'hint' | 'pass';
  used: string[];
  round: number;
  input?: string;
  level?: HintLevel;
}
type OpponentResponse = { reply?: VerseResult; replyUnavailable?: boolean };

export type TurnResponse =
  | ({ status: 'start'; command: Command } & OpponentResponse)
  | ({ status: 'answer'; result: VerseResult } & OpponentResponse)
  | ({ status: 'pass' } & OpponentResponse)
  | { status: 'hint'; hint: Hint }
  | { status: 'error'; message: string };
