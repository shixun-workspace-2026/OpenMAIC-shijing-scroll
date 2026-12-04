import type { Metadata } from 'next';
import { WorkspaceEntry } from '@/components/workbench/WorkspaceEntry';
import { isWorkbenchEntryEnabled } from '@/lib/workbench/entry-gate';
import { ClassicHomePage } from './classic-home';
import { PoetryHome } from './poetry-home';

function poetryHomeEnabled(): boolean {
  return ['true', '1'].includes(process.env.OPENMAIC_POETRY_HOME?.trim() ?? '');
}

export function generateMetadata(): Metadata {
  return poetryHomeEnabled()
    ? { title: '诗境', description: '诗境——古诗词视频生成与智能导学平台。看见诗中景，读懂诗中情。' }
    : {};
}

export default function Page() {
  if (poetryHomeEnabled()) return <PoetryHome />;
  return isWorkbenchEntryEnabled() ? <WorkspaceEntry /> : <ClassicHomePage />;
}
