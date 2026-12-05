export const STUDY_NOTE_TAGS = {
  insight: '心得',
  imagery: '意象',
  question: '疑问',
  exam: '考点',
} as const;

export type StudyNoteTag = keyof typeof STUDY_NOTE_TAGS;

export interface StudyPoemContext {
  stageId: string;
  poemKey: string;
  title: string;
  author: string;
  verses: Array<{ index: number; key: string; text: string }>;
  contextHash: string;
  sourceKind: 'generation' | 'plan' | 'legacy';
}

export interface StudyNote {
  id: string;
  poemKey: string;
  stageId: string | null;
  poemTitle: string;
  poemAuthor: string;
  verseKey: string | null;
  verseIndex: number | null;
  verseText: string | null;
  tag: StudyNoteTag | null;
  content: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudyNoteSummary {
  total: number;
  wholePoemCount: number;
  verseCounts: Record<string, number>;
  verseTextCounts?: Record<string, number>;
}

export interface StudyNoteGroup {
  poemKey: string;
  poemTitle: string;
  poemAuthor: string;
  firstVerse: string;
  stageId: string | null;
  total: number;
  matchedCount: number;
  updatedAt: string;
}

export interface StudyNotesPage {
  notes: StudyNote[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StudyNoteGroupsPage {
  groups: StudyNoteGroup[];
  total: number;
  page: number;
  pageSize: number;
}
