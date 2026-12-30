import type { NotebookSource } from './notebook-types';

export function isNotebookPageHref(href: string): boolean {
  return href.length <= 2000 && !/[\\\s\u0000-\u001f]/u.test(href) &&
    /^\/(?:map|poets\/[^/?#]+|poems\/cp-[a-f0-9]{24})(?:[?#].*)?$/u.test(href);
}

export function notebookSourceHref(source: NotebookSource): string | null {
  if (source.stageId) return `/classroom/${encodeURIComponent(source.stageId)}`;
  if (!source.pageHref || !isNotebookPageHref(source.pageHref)) return null;

  // Legacy map excerpts captured before dynamic URL syncing stored bare "/map".
  // Recover the exact poem or place deep link from stored metadata so clicking
  // "来源" jumps straight back to the excerpted poem/landmark instead of blank /map.
  if (source.pageHref === '/map' && source.poemTitle?.trim()) {
    const title = source.poemTitle.trim();
    const author = source.poemAuthor?.trim() ?? '';
    if (source.poemKey.startsWith('map:poem:') || source.poemKey.startsWith('poem:v1:')) {
      const params = new URLSearchParams({ q: title, title });
      if (author) params.set('author', author);
      return `/map?${params.toString()}`;
    }
    if (source.poemKey.startsWith('map:')) {
      const placeKey = source.poemKey.slice(4).trim();
      const params = new URLSearchParams({ place: placeKey || title });
      return `/map?${params.toString()}`;
    }
  }

  return source.pageHref;
}
