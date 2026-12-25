import type { ChatShareCard } from './chat-share';
import { biographyGeography, biographyPlace } from './biography-geography';
import { CHINA_ADMIN_COORDS, HISTORICAL_CITY_NAMES, POETRY_GEO_LANDMARKS, UNLOCATED_GEO_NAMES } from './geo-gazetteer';
import type { PoetItinerary } from './poet-itineraries';
import { poetBioHref, type PoetAuthorDetail } from './author-types';

export function chatPlaceChoices(query: string): string[] {
  const names = [...new Set([
    ...POETRY_GEO_LANDMARKS.flatMap(place => [place.name, ...place.ancientNames]),
    ...Object.keys(CHINA_ADMIN_COORDS), ...Object.keys(HISTORICAL_CITY_NAMES), ...Object.keys(UNLOCATED_GEO_NAMES),
  ])];
  const q = query.trim();
  const matches = names.filter(name => !q || name.includes(q) || biographyPlace(name)?.modernName.includes(q));
  return q && !matches.includes(q) ? [q, ...matches] : matches;
}

export function chatPlaceCard(name: string): ChatShareCard {
  const place = biographyPlace(name);
  return {
    version: 1, kind: 'map', title: name.slice(0, 100),
    subtitle: (place?.modernName || '位置待核实 · 保留地名供查阅').slice(0, 100),
    excerpt: (place?.locationNote || '').slice(0, 180),
    href: '/map?' + new URLSearchParams({ source: 'share', bioPlace: name, from: '/plaza/chat' }),
  };
}

export function chatJourneyCard(itinerary: PoetItinerary, stopId?: string): ChatShareCard {
  const stop = itinerary.stops.find(item => item.id === stopId);
  const params = new URLSearchParams({ source: 'share', mode: 'poet', poet: itinerary.name,
    dynasty: itinerary.dynasty, from: '/plaza/chat' });
  if (stop) params.set('stop', stop.id);
  else params.set('journey', 'overview');
  return {
    version: 1, kind: 'map', title: `${itinerary.name} · ${stop?.yearLabel || '人生总路线'}`.slice(0, 100),
    subtitle: `${itinerary.dynasty} · ${stop?.placeName || stop?.stageNote || itinerary.lifespan}`.slice(0, 100),
    excerpt: (stop?.event || itinerary.summary).slice(0, 180), href: '/map?' + params,
  };
}

export function chatBiographySentences(author: PoetAuthorDetail) {
  return author.bio ? biographyGeography(author.bio, author.name, author.dynasty)
    .map(({ id, text }) => ({ id, text })).filter(item => item.text.trim()) : [];
}

export function chatBiographyCard(author: PoetAuthorDetail, sentenceId?: string): ChatShareCard {
  const sentence = chatBiographySentences(author).find(item => item.id === sentenceId);
  return {
    version: 1, kind: 'biography', title: `${author.name}小传`,
    subtitle: `${author.dynasty}${sentence ? ' · 传记原句' : ' · 整篇小传'}`,
    excerpt: (sentence?.text || author.shortBio || author.bio || '').slice(0, 180),
    href: (poetBioHref(author.name, author.dynasty) || '/poets/' + encodeURIComponent(author.name)) +
      (sentence ? '#' + sentence.id : ''),
  };
}
