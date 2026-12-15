import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizePoetryQuery } from '@/lib/poetry/normalize-query';

function dictionary(name: string) {
  const rows = new Map<string, string>();
  try {
    for (const row of readFileSync(join(process.cwd(), 'poetry-library', name), 'utf8').split(
      /\r?\n/,
    )) {
      const [from, to] = row.split('\t');
      if (from && to && !from.startsWith('#')) rows.set(from, to.split(' ')[0]);
    }
  } catch {
    /* Optional data files in standalone deployments. Keep literal search. */
  }
  return rows;
}
let convert: ((input: string) => string) | undefined;
export function simplifyLookup(input: string) {
  if (!convert) {
    const chars = dictionary('TSCharacters.txt'),
      phrases = dictionary('TSPhrases.txt');
    const pattern = phrases.size
      ? new RegExp(
          [...phrases.keys()]
            .sort((a, b) => b.length - a.length)
            .map((key) => key.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'))
            .join('|'),
          'gu',
        )
      : null;
    convert = (text) =>
      Array.from(
        pattern ? text.replace(pattern, (m) => phrases.get(m) ?? m) : text,
        (c) => chars.get(c) ?? c,
      ).join('');
  }
  return convert(input.normalize('NFKC'));
}

export function parseLookup(query: string) {
  const text = simplifyLookup(query)
    .replace(/[《》〈〉「」『』·•：:、]/gu, ' ')
    .trim();
  const terms = [...new Set(text.split(/\s+/).map(normalizePoetryQuery).filter(Boolean))];
  return { terms, normalized: normalizePoetryQuery(text) };
}
