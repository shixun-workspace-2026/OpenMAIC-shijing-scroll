import { POETRY_GEO_LANDMARKS } from './geo-gazetteer';
import { normalizePoetryQuery } from './normalize-query';

/** Coordinate aliases can share poems; nearby places remain separate searches. */
export function relatedPoemPlaceTerms(placeName: string): string[] {
  const key = normalizePoetryQuery(placeName);
  const landmark = POETRY_GEO_LANDMARKS.find((entry) =>
    [entry.name, ...entry.ancientNames].some((name) => normalizePoetryQuery(name) === key),
  );
  const names = landmark ? [landmark.name, ...landmark.ancientNames] : [placeName];
  return [...new Set(names.map((name) => normalizePoetryQuery(
    name.replace(/(?:省|市|区|县|遗址|景区|山脉|自治区|特别行政区)$/u, ''),
  )).filter((name) => name.length >= 2))];
}
