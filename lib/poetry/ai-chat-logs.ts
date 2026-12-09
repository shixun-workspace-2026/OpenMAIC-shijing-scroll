export type AiChatAgent = 'yunjian' | 'motuan' | 'poet' | 'classroom';
export type AiChatLogStatus = 'ok' | 'refused' | 'error';

export interface AiChatEvidenceItem {
  readonly source: string;
  readonly title: string;
  readonly snippet: string;
}

export interface AiChatLogRecord {
  readonly id: string;
  readonly traceId: string;
  readonly agent: AiChatAgent;
  readonly agentLabel: string;
  readonly ownerId: string;
  readonly ownerName: string;
  readonly userInput: string;
  readonly assistantOutput: string;
  readonly evidence: readonly AiChatEvidenceItem[];
  readonly model: string;
  readonly status: AiChatLogStatus;
  readonly latencyMs: number;
  readonly createdAt: string;
  readonly stageId?: string;
  readonly stageTitle?: string;
  readonly sessionType?: string;
}

export interface AiChatLogStats {
  readonly total: number;
  readonly okCount: number;
  readonly refusedCount: number;
  readonly errorCount: number;
  readonly avgLatencyMs: number;
}

export interface AiChatLogListResult {
  readonly items: readonly AiChatLogRecord[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly stats: AiChatLogStats;
}

export interface AiChatLogOwner {
  readonly ownerId: string;
  readonly ownerName: string;
  readonly logCount: number;
  readonly agents: readonly AiChatAgent[];
  readonly lastInput: string;
  readonly lastActiveAt: string;
}

export interface AiChatLogOwnerListResult {
  readonly items: readonly AiChatLogOwner[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly stats: AiChatLogStats;
}

export const AI_CHAT_AGENT_LABELS: Record<AiChatAgent, string> = {
  yunjian: '云间先生',
  motuan: '墨团',
  poet: '诗人对话',
  classroom: '课堂问答',
};

export const AI_CHAT_STATUS_LABELS: Record<AiChatLogStatus, string> = {
  ok: '正常回答',
  refused: '边界拒答/引导',
  error: '模型异常',
};
