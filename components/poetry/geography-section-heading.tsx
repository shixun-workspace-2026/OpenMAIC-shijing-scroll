import { GEOGRAPHY_SECTION_ICONS } from '@/lib/poetry/notebook-excerpt-presentation';
import styles from './geography-section-heading.module.css';

export function GeographySectionHeading({ heading }: { heading: string }) {
  const paths = GEOGRAPHY_SECTION_ICONS[heading];
  return <span className={styles.heading} data-fact={Boolean(paths)}>
    {paths && <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map(d => <path key={d} d={d} />)}
    </svg>}
    {heading}
  </span>;
}

/** Same heading style and icon for ProseMirror's DOM node views. */
export function createGeographySectionHeading(heading: string) {
  const span = document.createElement('span');
  const paths = GEOGRAPHY_SECTION_ICONS[heading];
  span.className = styles.heading;
  span.dataset.fact = String(Boolean(paths));
  span.dataset.geographyHeading = heading;
  if (paths) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    for (const [key, value] of Object.entries({ width: '13', height: '13', viewBox: '0 0 24 24', fill: 'none',
      stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value);
    for (const d of paths) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    span.append(svg);
  }
  span.append(document.createTextNode(heading));
  return span;
}
