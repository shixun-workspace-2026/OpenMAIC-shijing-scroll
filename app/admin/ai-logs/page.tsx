import type { Metadata } from 'next';
import '../../../tokens.css';
import { AiLogsManagement } from './ai-logs-management';

export const metadata: Metadata = { title: 'AI 对话日志 · 诗境管理' };

export default async function AdminAiLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ ownerId?: string; ownerName?: string; unassigned?: string }>;
}) {
  const params = await searchParams;
  const ownerId = typeof params.ownerId === 'string' ? params.ownerId.trim().slice(0, 160) : '';
  const ownerName = typeof params.ownerName === 'string' ? params.ownerName.slice(0, 120) : '';
  const unassigned = params.unassigned === 'true';
  return (
    <AiLogsManagement
      key={`${ownerId}:${unassigned}`}
      ownerId={ownerId}
      ownerName={ownerName}
      unassigned={unassigned}
    />
  );
}
