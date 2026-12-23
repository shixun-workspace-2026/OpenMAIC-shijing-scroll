import { normalizePoetryQuery } from './normalize-query';

const aliases = new Map([
  ['东坡', '苏轼'], ['东坡居士', '苏轼'], ['苏东坡', '苏轼'],
  ['青莲居士', '李白'], ['易安居士', '李清照'], ['稼轩', '辛弃疾'],
]);

export function featuredAuthorFor(query: string) {
  return aliases.get(normalizePoetryQuery(query));
}
