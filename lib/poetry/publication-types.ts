import type { Slide } from '@openmaic/dsl';
import type { PoetryFilmManifest } from './film';

export type PublicationState = 'published' | 'withdrawn' | 'removed';
export interface PublicScene {
  id: string;
  title: string;
  slide: Slide | null;
  narration: { text: string; audioRef: string | null }[];
  texts: string[];
  media: { kind: 'image' | 'video' | 'audio'; ref: string }[];
}
export interface PublicationSummary {
  id: string;
  title: string;
  description: string;
  authorName: string;
  coverRef: string | null;
  revision: number;
  sceneCount: number;
  publishedAt: string;
  updatedAt: string;
}
export interface PublicPublication extends PublicationSummary {
  scenes: PublicScene[];
  filmManifest?: PoetryFilmManifest | null;
}
export interface OwnedPublication extends PublicationSummary {
  stageId: string;
  status: PublicationState;
  ownerId: string;
  coverSource: string | null;
}
export interface PublicationAuthorFacet {
  name: string;
  count: number;
}
export interface PublicationPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  authors?: PublicationAuthorFacet[];
}
export interface PublicationDraft {
  publication: OwnedPublication | null;
  name: string;
  description: string;
  generationComplete: boolean;
  images: { ref: string; label: string }[];
}
