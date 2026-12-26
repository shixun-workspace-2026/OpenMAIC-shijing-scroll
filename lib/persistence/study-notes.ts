import { applySchemaMigrations, type SchemaMigrationSet } from '@openmaic/storage/pg-migrations';
import type { Queryable } from '@openmaic/storage/document/pg';

export const STUDY_NOTE_MIGRATIONS: SchemaMigrationSet = {
  store: 'poetry-study-notes',
  migrations: [
    {
      version: 1,
      name: 'private-notes-and-poem-contexts',
      transaction: true,
      up: `
CREATE TABLE poetry_study_note_contexts (
 owner_id TEXT NOT NULL, stage_id TEXT NOT NULL, poem_key TEXT NOT NULL,
 poem_title TEXT NOT NULL, poem_author TEXT NOT NULL, verses JSONB NOT NULL,
 context_hash TEXT NOT NULL, source_kind TEXT NOT NULL CHECK(source_kind IN ('generation','plan','legacy')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(owner_id,stage_id)
);
CREATE TABLE poetry_study_notes (
 owner_id TEXT NOT NULL, id UUID NOT NULL, poem_key TEXT NOT NULL, stage_id TEXT,
 poem_title TEXT NOT NULL, poem_author TEXT NOT NULL,
 verse_key TEXT, verse_index INTEGER, verse_text TEXT,
 tag TEXT CHECK(tag IN ('insight','imagery','question','exam')),
 content TEXT NOT NULL CHECK(length(btrim(content)) BETWEEN 1 AND 5000),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0), request_hash TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,id),
 CHECK ((verse_key IS NULL AND verse_index IS NULL AND verse_text IS NULL)
   OR (verse_key IS NOT NULL AND verse_index IS NOT NULL AND verse_index >= 0 AND verse_text IS NOT NULL))
);
CREATE INDEX poetry_study_notes_owner_updated ON poetry_study_notes(owner_id,updated_at DESC,id);
CREATE INDEX poetry_study_notes_poem ON poetry_study_notes(owner_id,poem_key,updated_at DESC,id);
CREATE INDEX poetry_study_notes_tag ON poetry_study_notes(owner_id,tag,updated_at DESC,id);
`,
    },
    {
      version: 2,
      name: 'multi-poem-notebooks',
      transaction: true,
      up: `
CREATE TABLE poetry_notebooks (
 owner_id TEXT NOT NULL, id UUID NOT NULL, title TEXT NOT NULL,
 document JSONB NOT NULL, search_text TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 request_hash TEXT NOT NULL, deleted_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,id)
);
CREATE INDEX poetry_notebooks_owner_updated ON poetry_notebooks(owner_id,updated_at DESC,id) WHERE deleted_at IS NULL;
CREATE TABLE poetry_notebook_imports (
 owner_id TEXT NOT NULL, note_id UUID NOT NULL, notebook_id UUID NOT NULL,
 PRIMARY KEY(owner_id,note_id), FOREIGN KEY(owner_id,notebook_id) REFERENCES poetry_notebooks(owner_id,id)
);
`,
    },
    {
      version: 3,
      name: 'private-notebook-images',
      transaction: true,
      up: `
CREATE TABLE poetry_notebook_images (
 owner_id TEXT NOT NULL, id UUID NOT NULL, notebook_id UUID NOT NULL,
 bytes BYTEA NOT NULL, mime_type TEXT NOT NULL CHECK(mime_type='image/webp'),
 width INTEGER NOT NULL CHECK(width>0), height INTEGER NOT NULL CHECK(height>0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(owner_id,id)
);
CREATE INDEX poetry_notebook_images_book ON poetry_notebook_images(owner_id,notebook_id);
`,
    },
  ],
};

export const ensureStudyNoteSchema = (db: Queryable) =>
  applySchemaMigrations(db, STUDY_NOTE_MIGRATIONS);
