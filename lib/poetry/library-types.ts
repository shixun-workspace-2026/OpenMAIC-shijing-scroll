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
}

export interface LibraryPoem extends LibraryPoemSummary {
  paragraphs: string[];
  original: { title: string; author: string; paragraphs: string[] };
  sourceUrl: string;
}

export interface PoetrySearchResult {
  poems: LibraryPoemSummary[];
  total: number;
  libraryTotal: number;
  page: number;
  pageSize: number;
  collections: Array<{ name: string; count: number }>;
}
