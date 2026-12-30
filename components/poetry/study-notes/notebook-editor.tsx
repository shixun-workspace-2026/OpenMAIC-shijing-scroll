'use client';
import { useEffect, useRef, useState } from 'react';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { closeHistory, history, undo, redo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap, toggleMark, setBlockType } from 'prosemirror-commands';
import { wrapInList, splitListItem, liftListItem, sinkListItem } from 'prosemirror-schema-list';
import { notebookSchema } from '@/lib/poetry/notebook-document';
import {
  EXCERPT_KINDS,
  type NotebookDocument,
  type NotebookSource,
} from '@/lib/poetry/notebook-types';
import { sourceHref, uploadNotebookImage } from '@/lib/poetry/notebook-client';
import {
  notebookImageUploads,
  notebookImageUploadPlugin,
  finishNotebookImageUpload,
} from './notebook-image-upload';
import styles from './study-notes.module.css';
import { notebookExcerptPresentation } from '@/lib/poetry/notebook-excerpt-presentation';
import { createGeographySectionHeading } from '../geography-section-heading';
import { safeRandomUUID } from '@/lib/utils/random-uuid';

/** ProseMirror splits the current paragraph so the source lands at the cursor. */
export function insertNotebookExcerpt(state: EditorState, source: NotebookSource) {
  const quote = notebookSchema.nodes.excerpt.create({ source });
  const tr = state.tr.replaceSelectionWith(quote);
  let end = tr.doc.content.size;
  tr.doc.descendants((node, pos) => {
    if (node.type.name === 'excerpt' && node.attrs.source.id === source.id)
      end = pos + node.nodeSize;
  });
  if (tr.doc.nodeAt(end)?.type !== notebookSchema.nodes.paragraph)
    tr.insert(end, notebookSchema.nodes.paragraph.create());
  return closeHistory(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView());
}

/** Update the quoted text of an existing excerpt node in place (undoable via ProseMirror history). */
export function updateNotebookExcerptText(state: EditorState, pos: number, nextText: string) {
  const node = state.doc.nodeAt(pos);
  if (!node || node.type.name !== 'excerpt') return null;
  const trimmed = nextText.trim().slice(0, 20000);
  if (!trimmed) return null;
  const source = node.attrs.source as NotebookSource;
  if (source.text === trimmed) return null;
  return closeHistory(
    state.tr.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      source: { ...source, text: trimmed },
    }),
  );
}
interface Props {
  notebookId?: string;
  onUploadingChange?: (uploading: boolean) => void;
  document: NotebookDocument;
  availableSourceIds?: string[];
  pending: NotebookSource | null;
  onInserted: (id: string) => void;
  onChange: (doc: NotebookDocument) => void;
  disabled?: boolean;
}
export function NotebookEditor({
  notebookId,
  onUploadingChange,
  document: initial,
  availableSourceIds = [],
  pending,
  onInserted,
  onChange,
  disabled,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const links = useRef(new Set(availableSourceIds));
  links.current = new Set(availableSourceIds);
  const uploadCallback = useRef(onUploadingChange);
  uploadCallback.current = onUploadingChange;
  const fileInput = useRef<HTMLInputElement>(null);
  const addFiles = useRef<(files: File[]) => void>(() => {});
  const [uploadError, setUploadError] = useState('');
  const [uploadCount, setUploadCount] = useState(0);
  useEffect(() => {
    if (!host.current) return;
    let alive = true;
    const uploads = new Set<AbortController>();
    const editor = new EditorView(host.current, {
      state: EditorState.create({
        schema: notebookSchema,
        doc: notebookSchema.nodeFromJSON(initial),
        plugins: [
          notebookImageUploadPlugin,
          history(),
          keymap({
            'Mod-z': undo,
            'Mod-y': redo,
            'Mod-Shift-z': redo,
            'Mod-b': toggleMark(notebookSchema.marks.strong),
            'Mod-i': toggleMark(notebookSchema.marks.em),
            Enter: splitListItem(notebookSchema.nodes.list_item),
            'Mod-[': liftListItem(notebookSchema.nodes.list_item),
            'Mod-]': sinkListItem(notebookSchema.nodes.list_item),
          }),
          keymap(baseKeymap),
        ],
      }),
      attributes: {
        role: 'textbox',
        'aria-label': '札记正文',
        'aria-multiline': 'true',
        class: styles.richDocument,
      },
      dispatchTransaction(tr) {
        const next = editor.state.apply(tr);
        editor.updateState(next);
        if (tr.docChanged) changeRef.current(next.doc.toJSON() as NotebookDocument);
      },
      handlePaste(_v, event) {
        const data = event.clipboardData;
        const files = Array.from(data?.files ?? []).filter((file) =>
          file.type.startsWith('image/'),
        );
        if (!files.length)
          for (const item of Array.from(data?.items ?? [])) {
            if (item.kind === 'file' && item.type.startsWith('image/')) {
              const file = item.getAsFile();
              if (file) files.push(file);
            }
          }
        if (files.length) {
          event.preventDefault();
          addFiles.current(files);
          return true;
        }
        const text = event.clipboardData?.getData('text/plain');
        if (text === undefined) return false;
        event.preventDefault();
        const blocks = text
          .split(/\r?\n/)
          .map((t) =>
            notebookSchema.nodes.paragraph.create(null, t ? notebookSchema.text(t) : undefined),
          );
        const slice = notebookSchema.nodes.doc.create(null, blocks).slice(0);
        editor.dispatch(editor.state.tr.replaceSelection(slice).scrollIntoView());
        return true;
      },
      nodeViews: {
        excerpt(node, _view, getPos) {
          let currentNode = node;
          let editing = false;

          const figure = window.document.createElement('figure');
          figure.contentEditable = 'false';

          const header = window.document.createElement('div');
          const caption = window.document.createElement('figcaption');
          const badge = window.document.createElement('em');
          const meta = window.document.createElement('span');
          caption.append(badge, meta);

          const controls = window.document.createElement('span');
          const sourceLink = window.document.createElement('a');
          sourceLink.textContent = '来源';
          sourceLink.title = '回到来源';
          sourceLink.target = '_blank';
          sourceLink.rel = 'noopener noreferrer';

          const editBtn = window.document.createElement('button');
          editBtn.type = 'button';
          editBtn.textContent = '编辑';
          editBtn.title = '修改引用内容';

          const removeBtn = window.document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.textContent = '移除';
          removeBtn.title = '移除引用';

          const saveBtn = window.document.createElement('button');
          saveBtn.type = 'button';
          saveBtn.textContent = '完成';
          saveBtn.dataset.excerptSave = 'true';
          saveBtn.title = '保存修改 (Ctrl+Enter)';

          const cancelBtn = window.document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.textContent = '取消';
          cancelBtn.title = '取消修改 (Esc)';

          header.append(caption, controls);

          const quote = window.document.createElement('blockquote');
          quote.title = '双击可编辑引用内容';

          const textarea = window.document.createElement('textarea');
          textarea.rows = 2;
          textarea.maxLength = 20000;
          textarea.setAttribute('aria-label', '编辑引用内容');
          const autoResize = () => {
            textarea.style.height = 'auto';
            textarea.style.height = `${Math.min(320, Math.max(52, textarea.scrollHeight))}px`;
          };

          const render = () => {
            const s = currentNode.attrs.source as NotebookSource;
            figure.dataset.notebookExcerpt = s.id;
            figure.dataset.excerptKind = s.kind;
            figure.dataset.excerptEditing = editing ? 'true' : 'false';

            badge.textContent = EXCERPT_KINDS[s.kind];
            const authorPart = s.poemAuthor ? ` ${s.poemAuthor}` : '';
            meta.textContent = `《${s.poemTitle}》${authorPart}`;

            removeBtn.setAttribute('aria-label', `移除引用：${s.text.slice(0, 20)}`);
            editBtn.setAttribute('aria-label', `编辑引用：${s.text.slice(0, 20)}`);
            const presentation = notebookExcerptPresentation(s);
            if (presentation) {
              quote.dataset.geographySection = presentation.heading;
              const body = window.document.createElement('span');
              body.dataset.excerptBody = 'true';
              body.textContent = presentation.body;
              quote.replaceChildren(createGeographySectionHeading(presentation.heading), body);
            } else {
              delete quote.dataset.geographySection;
              quote.textContent = s.text;
            }

            controls.replaceChildren();
            if (editing) {
              controls.append(saveBtn, cancelBtn);
              if (quote.parentElement === figure) figure.removeChild(quote);
              if (textarea.parentElement !== figure) figure.append(textarea);
            } else {
              const href = sourceHref(s);
              if (href && links.current.has(s.id)) {
                sourceLink.href = href;
                controls.append(sourceLink);
              }
              controls.append(editBtn, removeBtn);
              if (textarea.parentElement === figure) figure.removeChild(textarea);
              if (quote.parentElement !== figure) figure.append(quote);
            }
          };

          const enterEdit = () => {
            if (!editor.editable || editing) return;
            const s = currentNode.attrs.source as NotebookSource;
            editing = true;
            textarea.value = s.text;
            render();
            autoResize();
            textarea.focus();
            textarea.setSelectionRange(textarea.value.length, textarea.value.length);
          };

          const commitEdit = () => {
            if (!editing) return;
            const pos = getPos();
            const trimmed = textarea.value.trim();
            if (!trimmed) {
              textarea.focus();
              return;
            }
            if (pos !== undefined && editor.editable) {
              const tr = updateNotebookExcerptText(editor.state, pos, trimmed);
              if (tr) editor.dispatch(tr);
            }
            editing = false;
            render();
          };

          const cancelEdit = () => {
            if (!editing) return;
            editing = false;
            render();
          };

          editBtn.addEventListener('click', enterEdit);
          quote.addEventListener('dblclick', enterEdit);
          saveBtn.addEventListener('click', commitEdit);
          cancelBtn.addEventListener('click', cancelEdit);
          textarea.addEventListener('input', autoResize);
          textarea.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancelEdit();
            } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              commitEdit();
            }
          });
          removeBtn.addEventListener('click', () => {
            const pos = getPos();
            if (pos !== undefined && editor.editable)
              editor.dispatch(editor.state.tr.delete(pos, pos + currentNode.nodeSize));
          });

          figure.append(header, quote);
          render();

          return {
            dom: figure,
            update(nextNode) {
              if (nextNode.type.name !== 'excerpt') return false;
              const prevId = (currentNode.attrs.source as NotebookSource).id;
              const nextId = (nextNode.attrs.source as NotebookSource).id;
              if (prevId !== nextId) return false;
              currentNode = nextNode;
              if (!editing) render();
              return true;
            },
            stopEvent: (event) =>
              event.target instanceof Element &&
              !!event.target.closest('button,a,textarea,blockquote'),
            ignoreMutation: () => true,
          };
        },
      },
    });
    addFiles.current = (files) => {
      if (!editor.editable || !notebookId) return;
      setUploadError('');
      let imageCount = 0;
      editor.state.doc.descendants((node) => {
        if (node.type.name === 'image') imageCount++;
      });
      if (imageCount + uploads.size + files.length > 50) {
        setUploadError('每份札记最多包含 50 张图片。');
        return;
      }
      for (const file of files) {
        if (
          !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) ||
          file.size > 5 * 1024 * 1024
        ) {
          setUploadError('请使用 5MB 以内的 PNG、JPG、WebP 或 GIF 图片。');
          continue;
        }
        const token = safeRandomUUID(),
          controller = new AbortController();
        uploads.add(controller);
        setUploadCount(uploads.size);
        uploadCallback.current?.(true);
        editor.dispatch(
          editor.state.tr
            .setMeta(notebookImageUploads, { add: { id: token, pos: editor.state.selection.from } })
            .setMeta('addToHistory', false),
        );
        const timeout = setTimeout(() => controller.abort(), 30000);
        void uploadNotebookImage(file, notebookId, controller.signal)
          .then((image) => {
            if (!alive || controller.signal.aborted) return;
            const tr = finishNotebookImageUpload(editor.state, token, image);
            if (tr) editor.dispatch(tr);
          })
          .catch((error) => {
            if (alive)
              setUploadError(
                controller.signal.aborted
                  ? '图片上传超时，请重试。'
                  : error instanceof Error
                    ? error.message
                    : '图片上传失败，请重试。',
              );
          })
          .finally(() => {
            clearTimeout(timeout);
            uploads.delete(controller);
            if (!alive) return;
            editor.dispatch(
              editor.state.tr
                .setMeta(notebookImageUploads, { remove: token })
                .setMeta('addToHistory', false),
            );
            setUploadCount(uploads.size);
            uploadCallback.current?.(uploads.size > 0);
          });
      }
    };
    view.current = editor;
    return () => {
      alive = false;
      for (const controller of uploads) controller.abort();
      uploadCallback.current?.(false);
      addFiles.current = () => {};
      editor.destroy();
      view.current = null;
    };
    // The parent remounts only when opening a different notebook or explicitly loading cloud content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    view.current?.setProps({ editable: () => !disabled });
  }, [disabled]);
  useEffect(() => {
    const editor = view.current;
    if (!pending || !editor || disabled) return;
    let exists = false;
    editor.state.doc.descendants((n) => {
      if (n.type.name === 'excerpt' && n.attrs.source.id === pending.id) exists = true;
    });
    if (!exists) {
      editor.dispatch(insertNotebookExcerpt(editor.state, pending));
      editor.focus();
    }
    onInserted(pending.id);
  }, [pending, onInserted, disabled]);
  const run = (command: ReturnType<typeof toggleMark>) => {
    const editor = view.current;
    if (editor && !disabled) {
      command(editor.state, editor.dispatch, editor);
      editor.focus();
    }
  };
  return (
    <div className={styles.richEditor}>
      <div className={styles.richToolbar} role="toolbar" aria-label="札记格式">
        {notebookId && (
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => fileInput.current?.click()}
          >
            插图
          </button>
        )}
        {[
          ['正文', setBlockType(notebookSchema.nodes.paragraph)],
          ['小标题', setBlockType(notebookSchema.nodes.heading, { level: 2 })],
          ['粗体', toggleMark(notebookSchema.marks.strong)],
          ['斜体', toggleMark(notebookSchema.marks.em)],
          ['列表', wrapInList(notebookSchema.nodes.bullet_list)],
          ['撤销', undo],
          ['重做', redo],
        ].map(([label, command]) => (
          <button
            key={String(label)}
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(command as ReturnType<typeof toggleMark>)}
          >
            {String(label)}
          </button>
        ))}
      </div>
      {notebookId && (
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={(event) => {
            addFiles.current(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
        />
      )}
      {uploadError && (
        <p role="alert" className={styles.error}>
          {uploadError}
        </p>
      )}
      {uploadCount > 0 && (
        <p role="status" className={styles.hint}>
          正在上传 {uploadCount} 张图片，可继续书写…
        </p>
      )}
      <div ref={host} />
    </div>
  );
}
