export const EXCERPT_KINDS = {
  verse: '原诗',
  poem: '全诗',
  annotation: '注释',
  translation: '译文',
  appreciation: '赏析',
  poet: '诗人资料',
  lecture: '课堂讲解 · AI',
  answer: '先生回答 · AI',
  legacy: '旧札记引文',
  classroom: '关联本课',
} as const;
export type ExcerptKind = keyof typeof EXCERPT_KINDS;
export interface NotebookSource {
  pageHref?: string;
  id: string;
  kind: ExcerptKind;
  stageId: string | null;
  sceneId: string | null;
  poemKey: string;
  poemTitle: string;
  poemAuthor: string;
  verseKey: string | null;
  text: string;
  label: string;
}
export interface NotebookNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type: string }>;
  content?: NotebookNode[];
}
export interface NotebookDocument extends NotebookNode {
  type: 'doc';
  content: NotebookNode[];
}
export interface NotebookSummary {
  id: string;
  title: string;
  preview: string;
  revision: number;
  updatedAt: string;
  createdAt: string;
  poemCount: number;
}
export interface Notebook extends NotebookSummary {
  document: NotebookDocument;
  availableSourceIds?: string[];
}
export interface NotebookPage {
  notebooks: NotebookSummary[];
  total: number;
  page: number;
  pageSize: number;
}
export interface NotebookExcerptRequest {
  source: NotebookSource;
  stageId: string;
  identity: string;
  requestId: string;
}
