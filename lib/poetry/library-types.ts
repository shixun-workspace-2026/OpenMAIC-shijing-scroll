export interface LibraryPoemSummary {
  id: string;
  title: string;
  author: string;
  dynasty: string;
  genre: string;
  collection: string;
  preview: string;
  sourcePath?: string;
  matchedLine?: string;
  semanticReason?: string;
}

export interface LibraryPoem extends LibraryPoemSummary {
  paragraphs: string[];
  original: { title: string; author: string; paragraphs: string[] };
  sourceUrl: string;
}

export type PoetrySemanticIntent = 'specific' | 'theme' | 'poet' | 'question';

export interface PoetrySemanticMeta {
  mode: 'denoised' | 'semantic';
  intent: PoetrySemanticIntent;
  summary: string;
  extractedQuery?: string;
  answer?: string;
  dynasty?: string;
  genre?: string;
  suggestedFollowups: string[];
  poetName?: string;
}

export interface PoetrySearchResult {
  poems: LibraryPoemSummary[];
  total: number;
  libraryTotal: number;
  page: number;
  pageSize: number;
  collections: Array<{ name: string; count: number }>;
  semantic?: PoetrySemanticMeta;
}
