import type { NotebookSource } from './notebook-types';

// Lucide Wind/Mountain paths (ISC), shared by the map and notebook headings.
export const GEOGRAPHY_SECTION_ICONS: Record<string, readonly string[]> = {
  气候物候: [
    'M12.8 19.6A2 2 0 1 0 14 16H2',
    'M17.5 8a2.5 2.5 0 1 1 2 4H2',
    'M9.8 4.4A2 2 0 1 1 11 8H2',
  ],
  地貌水系: ['m8 3 4 8 5-5 5 15H2L8 3z'],
};
const sectionNames = new Set([
  '气候物候', '地貌水系', '位置考据', '史地按语', '历史沿革',
  '全诗地理赏析', '诗句地理赏析', '地名笺释',
]);

/** Render existing snapshots without changing their stored text or document. */
export function notebookExcerptPresentation(source: NotebookSource) {
  const heading = source.label.startsWith('舆图 · ') ? source.label.slice(5).trim() : '';
  if (!source.pageHref?.match(/^\/map(?:[?#]|$)/u) ||
      source.kind === 'verse' || source.kind === 'poem' ||
      !(sectionNames.has(heading) || heading.startsWith('词语释义 · '))) return null;
  const lines = source.text.split(/\r?\n/u);
  // New excerpts carry the title in text; older ones already carry it in label.
  const body = lines[0].trim() === heading ? lines.slice(1).join('\n') : source.text;
  return { heading, body };
}
