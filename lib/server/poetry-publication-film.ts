import type { Queryable } from '@openmaic/storage/document/pg';
import type { AppDocumentOutline } from '@/lib/document-store/persistence-types';
import type { PublicScene } from '@/lib/poetry/publication-types';
import { poems } from '@/lib/poetry/catalog';
import { normalizePoetryQuery } from '@/lib/poetry/normalize-query';
import {
  extractPublicationFilm,
  matchPublishedPoem,
  publicationPoemTitle,
  type PublicationPoem,
} from '@/lib/poetry/publication-film';

export async function publicationFilmSnapshot(
  tx: Queryable,
  stage: { id: string; name: string; description?: string },
  scenes: readonly PublicScene[],
  outline?: AppDocumentOutline,
) {
  if (!scenes.some((scene) => scene.media.some((media) => media.kind !== 'audio'))) return null;
  if (outline?.poetryPlan) {
    return extractPublicationFilm(stage, scenes, outline.poetryPlan, outline.outlines);
  }
  // Legacy revisions have no saved plan. Resolve their already-public words
  // against the corpus, never against the author's current private document.
  const title = publicationPoemTitle(stage.name);
  const candidates: PublicationPoem[] = poems.filter((poem) => poem.title === title);
  const table = await tx.query<{ name: string | null }>(
    "SELECT to_regclass('poetry_library') AS name",
  );
  if (table.rows[0]?.name) {
    const result = await tx.query<{ title: string; author: string; paragraphs: string[] | string }>(
      'SELECT title,author,paragraphs FROM poetry_library WHERE normalized_title=$1',
      [normalizePoetryQuery(title)],
    );
    for (const row of result.rows) {
      const verses: unknown =
        typeof row.paragraphs === 'string' ? JSON.parse(row.paragraphs) : row.paragraphs;
      if (Array.isArray(verses) && verses.every((verse) => typeof verse === 'string')) {
        candidates.push({ title: row.title, author: row.author, verses });
      }
    }
  }
  const poem = matchPublishedPoem(scenes, candidates);
  return extractPublicationFilm(stage, scenes, undefined, [], poem);
}
