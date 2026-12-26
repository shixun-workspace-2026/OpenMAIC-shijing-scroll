import { Plugin, PluginKey, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { closeHistory } from 'prosemirror-history';
import { notebookSchema } from '@/lib/poetry/notebook-document';

export const notebookImageUploads = new PluginKey<DecorationSet>('notebook-image-uploads');
export const notebookImageUploadPlugin = new Plugin<DecorationSet>({
  key: notebookImageUploads,
  state: {
    init: () => DecorationSet.empty,
    apply(tr, old) {
      let next = old.map(tr.mapping, tr.doc);
      const action = tr.getMeta(notebookImageUploads) as
        | { add?: { id: string; pos: number }; remove?: string }
        | undefined;
      if (action?.add) {
        const { id, pos } = action.add;
        const widget = Decoration.widget(
          pos,
          () => {
            const span = document.createElement('span');
            span.setAttribute('role', 'status');
            span.className = 'notebook-image-upload';
            span.textContent = '图片上传中…';
            return span;
          },
          { id, side: -1 },
        );
        next = next.add(tr.doc, [widget]);
      }
      if (action?.remove)
        next = next.remove(next.find(undefined, undefined, (spec) => spec.id === action.remove));
      return next;
    },
  },
  props: { decorations: (state) => notebookImageUploads.getState(state) },
});

/** The placeholder maps through typing/undo, so an upload never uses a stale cursor position. */
export function finishNotebookImageUpload(
  state: EditorState,
  token: string,
  image: { id: string; alt: string },
) {
  const placeholder = notebookImageUploads
    .getState(state)
    ?.find(undefined, undefined, (spec) => spec.id === token)[0];
  if (!placeholder) return null;
  const tr = state.tr.replaceRangeWith(
    placeholder.from,
    placeholder.from,
    notebookSchema.nodes.image.create(image),
  );
  // Leave a text paragraph below a final image so the reader can continue writing.
  if (tr.doc.lastChild?.type === notebookSchema.nodes.image)
    tr.insert(tr.doc.content.size, notebookSchema.nodes.paragraph.create());
  return closeHistory(tr.setMeta(notebookImageUploads, { remove: token }));
}
