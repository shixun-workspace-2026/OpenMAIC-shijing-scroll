import { describe, it, expect } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import { history, undo } from 'prosemirror-history';
import {
  notebookImageUploadPlugin,
  notebookImageUploads,
  finishNotebookImageUpload,
} from '@/components/poetry/study-notes/notebook-image-upload';
import { notebookSchema, notebookSources, notebookPlainText } from '@/lib/poetry/notebook-document';
import {
  insertNotebookExcerpt,
  updateNotebookExcerptText,
} from '@/components/poetry/study-notes/notebook-editor';
import type { NotebookSource, NotebookDocument } from '@/lib/poetry/notebook-types';
const s = (id: string, title: string): NotebookSource => ({
  id,
  kind: 'verse',
  stageId: 'lesson',
  sceneId: null,
  poemKey: title,
  poemTitle: title,
  poemAuthor: '诗人',
  verseKey: null,
  text: '引文快照',
  label: '原诗',
});
describe('notebook document editing', () => {
  it('maps an uploading image through continued typing and undoes insertion without losing that writing', () => {
    const doc = notebookSchema.nodeFromJSON({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '前文后文' }] }],
    });
    let state = EditorState.create({
      schema: notebookSchema,
      doc,
      selection: TextSelection.create(doc, 3),
      plugins: [history(), notebookImageUploadPlugin],
    });
    state = state.apply(
      state.tr
        .setMeta(notebookImageUploads, { add: { id: 'pending', pos: 3 } })
        .setMeta('addToHistory', false),
    );
    state = state.apply(state.tr.insertText('继续书写'));
    const tr = finishNotebookImageUpload(state, 'pending', {
      id: '00000000-0000-4000-8000-000000000099',
      alt: '截图',
    });
    expect(tr).not.toBeNull();
    state = state.apply(tr!);
    expect(state.doc.child(0).textContent).toBe('前文');
    expect(state.doc.child(1).type.name).toBe('image');
    expect(state.doc.child(2).textContent).toBe('继续书写后文');
    expect(
      undo(state, (tr) => {
        state = state.apply(tr);
      }),
    ).toBe(true);
    expect(state.doc.textContent).toBe('前文继续书写后文');
  });
  it('inserts sources at the cursor, retains surrounding writing and supports undo', () => {
    const doc = notebookSchema.nodeFromJSON({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '前文后文' }] }],
    });
    let state = EditorState.create({
      schema: notebookSchema,
      doc,
      selection: TextSelection.create(doc, 3),
      plugins: [history()],
    });
    state = state.apply(
      insertNotebookExcerpt(state, s('00000000-0000-4000-8000-000000000001', '静夜思')),
    );
    expect(state.doc.child(0).textContent).toBe('前文');
    expect(state.doc.child(1).type.name).toBe('excerpt');
    expect(state.doc.child(2).textContent).toBe('后文');
    expect(state.selection.$from.parent.type.name).toBe('paragraph');
    expect(
      undo(state, (tr) => {
        state = state.apply(tr);
      }),
    ).toBe(true);
    expect(state.doc.eq(doc)).toBe(true);
  });
  it('can collect two poems and continue writing below atomic source snapshots', () => {
    let state = EditorState.create({
      schema: notebookSchema,
      doc: notebookSchema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph' }] }),
    });
    state = state.apply(
      insertNotebookExcerpt(state, s('00000000-0000-4000-8000-000000000001', '静夜思')),
    );
    state = state.apply(state.tr.insertText('我的理解'));
    state = state.apply(
      insertNotebookExcerpt(state, s('00000000-0000-4000-8000-000000000002', '登高')),
    );
    state = state.apply(state.tr.insertText('两首诗的比较'));
    const json = state.doc.toJSON() as NotebookDocument;
    expect(notebookSources(json).map((q) => q.poemTitle)).toEqual(['静夜思', '登高']);
    expect(notebookPlainText(json)).toContain('我的理解');
    expect(notebookPlainText(json)).toContain('两首诗的比较');
  });
  it('updates excerpt text in place while preserving metadata and undo history', () => {
    let state = EditorState.create({
      schema: notebookSchema,
      doc: notebookSchema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph' }] }),
      plugins: [history()],
    });
    const src = s('00000000-0000-4000-8000-000000000003', '春晓');
    state = state.apply(insertNotebookExcerpt(state, src));
    let excerptPos = -1;
    state.doc.descendants((node, pos) => {
      if (node.type.name === 'excerpt') excerptPos = pos;
    });
    expect(excerptPos).toBeGreaterThanOrEqual(0);
    const tr = updateNotebookExcerptText(state, excerptPos, '春眠不觉晓（精简摘录）');
    expect(tr).not.toBeNull();
    state = state.apply(tr!);
    const updated = state.doc.nodeAt(excerptPos)?.attrs.source as NotebookSource;
    expect(updated.text).toBe('春眠不觉晓（精简摘录）');
    expect(updated.kind).toBe('verse');
    expect(updated.poemTitle).toBe('春晓');
    expect(updateNotebookExcerptText(state, excerptPos, '   ')).toBeNull();
    expect(
      undo(state, (undoTr) => {
        state = state.apply(undoTr);
      }),
    ).toBe(true);
    const reverted = state.doc.nodeAt(excerptPos)?.attrs.source as NotebookSource;
    expect(reverted.text).toBe('引文快照');
  });
});
