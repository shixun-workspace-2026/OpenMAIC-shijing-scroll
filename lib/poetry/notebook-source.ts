import type { NotebookSource } from './notebook-types';

export function isNotebookPageHref(href: string): boolean {
  return href.length <= 2000 && !/[\\\s\u0000-\u001f]/u.test(href) &&
    /^\/(?:map|poets\/[^/?#]+|poems\/cp-[a-f0-9]{24})(?:[?#].*)?$/u.test(href);
}

export function notebookSourceHref(source: NotebookSource): string | null {
  if (source.stageId) return `/classroom/${encodeURIComponent(source.stageId)}`;
  return source.pageHref && isNotebookPageHref(source.pageHref) ? source.pageHref : null;
}
