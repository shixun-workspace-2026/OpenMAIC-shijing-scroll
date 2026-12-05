export interface PoetryNoteItem {
  readonly term: string;
  readonly explanation: string;
}

export interface PoetryCompanionPoet {
  readonly name: string;
  readonly dynasty: string;
  readonly shortBio: string;
  readonly bio: string;
  readonly poemCount: number;
}

export interface PoetryCompanionData {
  readonly foundAnnotation: boolean;
  readonly title: string;
  readonly author: string;
  readonly dynasty: string;
  readonly notes: readonly PoetryNoteItem[];
  readonly translation: readonly string[];
  readonly appreciation: readonly string[];
  readonly tags: readonly string[];
  readonly source: string;
  readonly poet: PoetryCompanionPoet | null;
}
