import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { AiEvidenceDrawer } from '@/components/poetry/ai-evidence-drawer';
import { AiLogAnswer, AiLogOwnerFolders } from '@/app/admin/ai-logs/ai-logs-management';

it('shows reading evidence without exposing internal trace identifiers', () => {
  const html = renderToStaticMarkup(
    createElement(AiEvidenceDrawer, {
      traceId: '5bcb612fd9c5',
      evidence: [{ source: '诗库', title: '静夜思', snippet: '床前明月光' }],
    }),
  );
  expect(html).toContain('床前明月光');
  expect(html).not.toContain('5bcb612fd9c5');
  expect(renderToStaticMarkup(createElement(AiEvidenceDrawer, { traceId: 'internal-only' }))).toBe(
    '',
  );
});

it('renders logged Markdown formatting and keeps executable HTML and images out', () => {
  const html = renderToStaticMarkup(
    createElement(AiLogAnswer, {
      text: '**香炉峰**\n\n- 意象\n\n<script>alert(1)</script>\n\n![图](https://example.com/image.png)',
    }),
  );
  expect(html).toContain('data-streamdown="strong">香炉峰</span>');
  expect(html).not.toContain('**香炉峰**');
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('<img');
});

it('opens user folders by owner identity and keeps unassigned records in a separate directory', () => {
  const html = renderToStaticMarkup(
    createElement(AiLogOwnerFolders, {
      items: [
        {
          ownerId: 'user:one',
          ownerName: '学子 (@student)',
          logCount: 3,
          agents: ['yunjian', 'motuan', 'poet'],
          lastInput: '请解释诗句',
          lastActiveAt: '2026-12-07T03:00:00Z',
        },
        {
          ownerId: '',
          ownerName: '未关联身份',
          logCount: 1,
          agents: ['yunjian'],
          lastInput: '早期记录',
          lastActiveAt: '2026-12-07T02:00:00Z',
        },
      ],
    }),
  );
  expect(html).toContain('ownerId=user%3Aone');
  expect(html).toContain('3 条对话');
  expect(html).toContain('云间先生 · 墨团 · 诗人对话');
  expect(html).toContain('unassigned=true');
  expect(html).toContain('打开用户目录');
});
