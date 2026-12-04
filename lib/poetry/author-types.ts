import type { LibraryPoemSummary } from './library-types';

export interface PoetAuthorSummary {
  readonly id: string;
  readonly name: string;
  readonly dynasty: string;
  readonly shortBio: string;
  readonly poemCount: number;
  readonly sources: readonly string[];
}

export interface PoetAuthorDetail extends PoetAuthorSummary {
  readonly nameOriginal: string;
  readonly bio: string;
  readonly bioOriginal: string;
  readonly hasBio: boolean;
}

export interface PoetAuthorSearchResult {
  readonly authors: readonly PoetAuthorSummary[];
  readonly total: number;
  readonly authorTotal: number;
  readonly dynasties: ReadonlyArray<{ readonly name: string; readonly count: number }>;
  readonly page: number;
  readonly pageSize: number;
}

export interface PoetAuthorDetailResult {
  readonly author: PoetAuthorDetail;
  readonly alternates: readonly PoetAuthorSummary[];
  readonly poems: readonly LibraryPoemSummary[];
  readonly totalPoems: number;
  readonly page: number;
  readonly pageSize: number;
  readonly query: string;
}

export function poetBioHref(author: string, dynasty?: string): string | null {
  const clean = author.trim();
  if (!clean || clean === '佚名' || clean === '无名氏') return null;
  const base = `/poets/${encodeURIComponent(clean)}`;
  const cleanDynasty = dynasty?.trim();
  return cleanDynasty ? `${base}?dynasty=${encodeURIComponent(cleanDynasty)}` : base;
}
