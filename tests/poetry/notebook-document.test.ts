import { describe, expect, it } from 'vitest';
import {
  notebookSchema,
  validateNotebookDocument,
  notebookMarkdown,
  notebookSources,
} from '@/lib/poetry/notebook-document';

const source = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'verse',
  stageId: 'stage-a',
  sceneId: null,
  poemKey: 'poem-a',
  poemTitle: '登高',
  poemAuthor: '杜甫',
  verseKey: 'v1',
  text: '无边落木萧萧下，',
  label: '原诗',
};
describe('notebook rich document', () => {
  it('keeps multiple poems, formatting and source snapshots in Markdown', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '秋日读诗' }] },
        { type: 'excerpt', attrs: { source } },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '我的理解', marks: [{ type: 'strong' }] }],
        },
        {
          type: 'excerpt',
          attrs: {
            source: {
              ...source,
              id: '22222222-2222-4222-8222-222222222222',
              poemTitle: '山行',
              poemAuthor: '杜牧',
              poemKey: 'poem-b',
              text: '霜叶红于二月花。',
            },
          },
        },
      ],
    };
    const valid = validateNotebookDocument(doc);
    expect(notebookSources(valid)).toHaveLength(2);
    expect(notebookMarkdown(valid)).toContain('**我的理解**');
    expect(notebookMarkdown(valid)).toContain('> 无边落木萧萧下，');
    expect(notebookMarkdown(valid)).toContain('山行');
  });
  it('rejects unsupported nodes, malicious source URLs and duplicate quote IDs', () => {
    expect(() =>
      validateNotebookDocument({
        type: 'doc',
        content: [{ type: 'image', attrs: { src: 'https://evil' } }],
      }),
    ).toThrow();
    expect(() =>
      validateNotebookDocument({
        type: 'doc',
        content: [{ type: 'excerpt', attrs: { source: { ...source, stageId: '../private' } } }],
      }),
    ).toThrow();
    expect(() =>
      validateNotebookDocument({
        type: 'doc',
        content: [
          { type: 'excerpt', attrs: { source } },
          { type: 'excerpt', attrs: { source } },
        ],
      }),
    ).toThrow();
  });
  it('accepts empty notebooks and escapes HTML without executing source text', () => {
    expect(validateNotebookDocument({ type: 'doc', content: [{ type: 'paragraph' }] }).type).toBe(
      'doc',
    );
    const doc = validateNotebookDocument({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: '<script>alert(1)</script>' }] },
      ],
    });
    expect(notebookMarkdown(doc)).not.toContain('<script>');
    expect(notebookSchema.nodeFromJSON(doc).textContent).toContain('<script>');
  });
});
