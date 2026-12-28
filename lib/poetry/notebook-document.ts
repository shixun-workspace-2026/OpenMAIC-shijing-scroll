import { Schema, type Node as PMNode } from 'prosemirror-model';
import { z } from 'zod';
import type { NotebookDocument, NotebookSource, NotebookNode } from './notebook-types';
import { EXCERPT_KINDS } from './notebook-types';
import { isNotebookPageHref } from './notebook-source';

const safe = (max: number) =>
  z
    .string()
    .max(max)
    .refine((v) => !v.includes('\0') && !/[\uD800-\uDFFF]/u.test(v));
const pathId = safe(256).regex(/^[a-zA-Z0-9_-]+$/);
export const notebookImageSchema = z
  .object({
    id: z.string().uuid(),
    alt: safe(200).default('札记图片'),
  })
  .strict();
export const notebookImageUrl = (id: string) =>
  `/api/poetry/notebooks/images/${encodeURIComponent(id)}`;
export const notebookSourceSchema = z
  .object({
    id: z.string().uuid(),
    kind: z.enum([
      'verse',
      'poem',
      'annotation',
      'translation',
      'appreciation',
      'poet',
      'lecture',
      'answer',
      'legacy',
      'classroom',
    ]),
    stageId: pathId.nullable(),
    sceneId: pathId.nullable(),
    poemKey: safe(300),
    poemTitle: safe(200),
    poemAuthor: safe(200),
    verseKey: safe(200).nullable(),
    text: safe(20000).min(1),
    label: safe(300),
    pageHref: safe(2000).refine(isNotebookPageHref).optional(),
  })
  .strict()
  .refine(source => !source.pageHref || source.stageId === null);
export const notebookSchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      content: 'inline*',
      group: 'block',
      toDOM: () => ['p', 0],
      parseDOM: [{ tag: 'p' }],
    },
    heading: {
      attrs: { level: { default: 2 } },
      content: 'inline*',
      group: 'block',
      defining: true,
      toDOM: (n) => [n.attrs.level === 1 ? 'h1' : 'h2', 0],
      parseDOM: [
        { tag: 'h1', attrs: { level: 1 } },
        { tag: 'h2', attrs: { level: 2 } },
      ],
    },
    bullet_list: {
      content: 'list_item+',
      group: 'block',
      toDOM: () => ['ul', 0],
      parseDOM: [{ tag: 'ul' }],
    },
    ordered_list: {
      content: 'list_item+',
      group: 'block',
      toDOM: () => ['ol', 0],
      parseDOM: [{ tag: 'ol' }],
    },
    list_item: {
      content: 'paragraph block*',
      defining: true,
      toDOM: () => ['li', 0],
      parseDOM: [{ tag: 'li' }],
    },
    excerpt: {
      group: 'block',
      atom: true,
      selectable: true,
      attrs: { source: {} },
      leafText: (n) => n.attrs.source.text,
      toDOM: (n) => {
        const s = n.attrs.source as NotebookSource;
        return [
          'figure',
          { 'data-notebook-excerpt': s.id, contenteditable: 'false' },
          ['figcaption', `${EXCERPT_KINDS[s.kind]} · 《${s.poemTitle}》${s.poemAuthor}`],
          ['blockquote', s.text],
        ];
      },
    },
    image: {
      group: 'block',
      atom: true,
      selectable: true,
      draggable: true,
      attrs: { id: {}, alt: { default: '札记图片' } },
      leafText: (node) => `[图片：${node.attrs.alt}]`,
      toDOM: (node) => [
        'figure',
        { 'data-notebook-image': node.attrs.id },
        ['img', { src: notebookImageUrl(node.attrs.id), alt: node.attrs.alt, loading: 'lazy' }],
      ],
    },
    text: { group: 'inline' },
    hard_break: {
      inline: true,
      group: 'inline',
      selectable: false,
      toDOM: () => ['br'],
      parseDOM: [{ tag: 'br' }],
    },
  },
  marks: {
    strong: { toDOM: () => ['strong', 0], parseDOM: [{ tag: 'strong' }, { tag: 'b' }] },
    em: { toDOM: () => ['em', 0], parseDOM: [{ tag: 'em' }, { tag: 'i' }] },
  },
});
export const emptyNotebook = (): NotebookDocument => ({
  type: 'doc',
  content: [{ type: 'paragraph' }],
});
export function validateNotebookDocument(value: unknown): NotebookDocument {
  if (JSON.stringify(value)?.length > 250000) throw new Error('札记内容过长，请拆分为多份笔记。');
  const ids = new Set<string>();
  let count = 0;
  function visit(v: unknown, depth: number): void {
    if (depth > 12 || ++count > 8000 || !v || typeof v !== 'object' || Array.isArray(v))
      throw new Error('笔记结构无效。');
    const n = v as NotebookNode;
    if (!Object.keys(notebookSchema.nodes).includes(n.type)) throw new Error('不支持的笔记内容。');
    if (Object.keys(n).some((k) => !['type', 'attrs', 'content', 'text', 'marks'].includes(k)))
      throw new Error('笔记包含无效字段。');
    if (n.type === 'text' && (!n.text || !safe(100000).safeParse(n.text).success))
      throw new Error('笔记文字无效。');
    if (n.marks?.some((m) => !['strong', 'em'].includes(m.type) || Object.keys(m).length !== 1))
      throw new Error('不支持的文字样式。');
    if (n.type === 'heading' && ![1, 2].includes(Number(n.attrs?.level)))
      throw new Error('标题格式无效。');
    if (n.type === 'excerpt') {
      const s = notebookSourceSchema.parse(n.attrs?.source);
      if (ids.has(s.id)) throw new Error('重复的引用标识。');
      ids.add(s.id);
      if (Object.keys(n.attrs ?? {}).some((k) => k !== 'source')) throw new Error('引用格式无效。');
    } else if (n.type === 'image') {
      notebookImageSchema.parse(n.attrs);
      if (n.content?.length || n.text || n.marks?.length) throw new Error('图片格式无效。');
    } else if (n.attrs && Object.keys(n.attrs).some((k) => n.type !== 'heading' || k !== 'level'))
      throw new Error('格式字段无效。');
    n.content?.forEach((c) => visit(c, depth + 1));
  }
  visit(value, 0);
  const doc = notebookSchema.nodeFromJSON(value);
  doc.check();
  if (doc.type !== notebookSchema.topNodeType) throw new Error('笔记结构无效。');
  return doc.toJSON() as NotebookDocument;
}
export function notebookSources(doc: NotebookDocument): NotebookSource[] {
  const out: NotebookSource[] = [];
  notebookSchema.nodeFromJSON(doc).descendants((n) => {
    if (n.type.name === 'excerpt') out.push(n.attrs.source as NotebookSource);
  });
  return out;
}
export function notebookImageIds(doc: NotebookDocument): string[] {
  const ids = new Set<string>();
  notebookSchema.nodeFromJSON(doc).descendants((node) => {
    if (node.type.name === 'image') ids.add(node.attrs.id);
  });
  return [...ids];
}
export const notebookPlainText = (doc: NotebookDocument) =>
  notebookSchema
    .nodeFromJSON(doc)
    .textBetween(0, notebookSchema.nodeFromJSON(doc).content.size, '\n');
const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_[\]{}()#!|])/g, '\\$1');
export function notebookMarkdown(doc: NotebookDocument): string {
  const render = (n: PMNode): string => {
    if (n.isText) {
      let t = esc(n.text ?? '');
      for (const m of n.marks) t = m.type.name === 'strong' ? `**${t}**` : `*${t}*`;
      return t;
    }
    if (n.type.name === 'hard_break') return '  \n';
    if (n.type.name === 'image')
      return `![${esc(n.attrs.alt)}](${notebookImageUrl(n.attrs.id)})\n\n`;
    if (n.type.name === 'excerpt') {
      const s = n.attrs.source as NotebookSource;
      return `**${EXCERPT_KINDS[s.kind]} · ${esc(s.poemTitle)} · ${esc(s.poemAuthor)}**\n\n${s.text
        .split(/\r?\n/)
        .map((l) => `> ${esc(l)}`)
        .join('\n')}\n\n${s.label ? `来源：${esc(s.label)}\n\n` : ''}`;
    }
    const parts: string[] = [];
    n.forEach((c) => parts.push(render(c)));
    if (n.type.name === 'heading') return `${'#'.repeat(n.attrs.level)} ${parts.join('')}\n\n`;
    if (n.type.name === 'paragraph') return parts.join('') + '\n\n';
    if (n.type.name === 'bullet_list' || n.type.name === 'ordered_list')
      return (
        parts
          .map(
            (p, i) =>
              `${n.type.name === 'ordered_list' ? `${i + 1}.` : '-'} ${p.trim().replace(/\n/g, '\n  ')}`,
          )
          .join('\n') + '\n\n'
      );
    return parts.join('');
  };
  return render(notebookSchema.nodeFromJSON(doc));
}
