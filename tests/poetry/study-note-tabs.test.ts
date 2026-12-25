import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PoetryCompanionPanel } from '@/components/poetry/poetry-companion-panel';
import { ClassroomPoemDrawer } from '@/components/poetry/classroom-poem-drawer';
import { ClassroomNotesDock } from '@/components/poetry/study-notes/classroom-tools';
import type { ClassroomStudyNotes } from '@/components/poetry/study-notes/classroom-panel';
import { useShijingAuth } from '@/lib/store/shijing-auth';

const controller: ClassroomStudyNotes = {
  context: {
    stageId: 'lesson',
    poemKey: 'poem',
    title: '静夜思',
    author: '李白',
    contextHash: 'context',
    sourceKind: 'generation',
    verses: [{ index: 0, key: 'line-1', text: '床前明月光，' }],
  },
  summary: { total: 0, wholePoemCount: 0, verseCounts: {} },
  summaryError: '',
  identity: '1:user:test',
  signedIn: true,
  loading: false,
  error: '',
  reload: () => {},
  annotate: () => {},
  request: undefined,
};

describe('independent classroom study notes', () => {
  it('leaves existing companion empty output untouched when no extension is provided', () => {
    expect(
      renderToStaticMarkup(
        createElement(PoetryCompanionPanel, { title: '诗', data: null, loading: false }),
      ),
    ).toBe('');
  });
  it('keeps writing out of the poem drawer while preserving its verse annotation shortcut', () => {
    const html = renderToStaticMarkup(
      createElement(ClassroomPoemDrawer, {
        stageId: 'lesson',
        stageTitle: '静夜思',
        scenes: [],
        currentScene: null,
        poetryFilmManifest: null,
        mode: 'lecture',
        studyNotes: controller,
      }),
    );
    expect(html).toContain('诗句操作：床前明月光');
    expect(html).not.toMatch(/>批注<\/button>/);
    expect(html).not.toContain('札记正文');
    expect(html).not.toContain('本诗读书札记');
  });
  it('has its own visible entry and preserves a mounted editor when collapsed', () => {
    useShijingAuth.setState({ loaded: true, ownerId: 'user:test', authVersion: 1, mode: 'user' });
    const html = renderToStaticMarkup(
      createElement(ClassroomNotesDock, { controller, stageId: 'lesson' }),
    );
    expect(html).toContain('aria-label="打开札记"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="课堂札记"');
    expect(html).toContain('inert=""');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('新建札记');
  });
  it('leaves the left companion tabs free of an embedded notes editor', () => {
    const html = renderToStaticMarkup(
      createElement(PoetryCompanionPanel, {
        title: '静夜思',
        data: null,
        loading: false,
        fallbackNotes: ['床：井栏。'],
        onExcerpt: () => {},
      }),
    );
    expect(html).toContain('注释');
    expect(html).toContain('本栏收入札记');
    expect(html).not.toContain('role="textbox"');
  });
});
