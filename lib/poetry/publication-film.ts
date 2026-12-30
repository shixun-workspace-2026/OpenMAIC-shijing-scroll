import { poems, type Poem } from './catalog';
import {
  extractPoetryFilmFromScenes,
  isPlaceholderAuthorSubtitle,
  type PoetryFilmManifest,
} from './film';
import type { PublicPublication, PublicScene } from './publication-types';
import { publicMediaUrl } from './publication-client';
import type { PoetryPlan } from './plan';
import type { Scene, Stage } from '@/lib/types/stage';
import type { SceneOutline } from '@/lib/types/generation';
import { normalizePoetryQuery } from './normalize-query';

export type PublicationPoem = Pick<Poem, 'title' | 'author' | 'verses'>;

export function publicationPoemTitle(title: string): string {
  return title.match(/《([^》]+)》/)?.[1]?.trim() ?? title.trim();
}

/** Disambiguate same-title poems and editions using text already present in the public snapshot. */
export function matchPublishedPoem(
  scenes: readonly PublicScene[],
  candidates: readonly PublicationPoem[],
): PublicationPoem | undefined {
  const texts = scenes.flatMap((scene) => scene.texts).map(normalizePoetryQuery);
  const unique = new Map<string, { poem: PublicationPoem; score: number }>();
  for (const candidate of candidates) {
    const verses = candidate.verses
      .flatMap((line) => line.match(/[^，。！？；]+[，。！？；]?/gu) ?? [])
      .map((line) => line.trim());
    const score = verses.reduce((sum, verse) => {
      const words = normalizePoetryQuery(verse);
      return (
        sum + (words.length >= 4 && texts.some((text) => text.includes(words)) ? words.length : 0)
      );
    }, 0);
    const key = candidate.author + ':' + normalizePoetryQuery(verses.join(''));
    unique.set(key, { poem: { ...candidate, verses }, score });
  }
  const ranked = [...unique.values()]
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
  return ranked[0] && ranked[0].score !== ranked[1]?.score ? ranked[0].poem : undefined;
}

/** Reuse the owner's verse/cue extractor; lesson narration never becomes recitation audio. */
export function extractPublicationFilm(
  stage: Pick<Stage, 'id' | 'name'> & { description?: string },
  scenes: readonly PublicScene[],
  plan?: PoetryPlan | null,
  outlines: readonly SceneOutline[] = [],
  poem?: PublicationPoem,
): PoetryFilmManifest | null {
  const filmScenes = scenes.map((scene, order) => ({
    id: scene.id,
    stageId: stage.id,
    title: scene.title,
    order,
    type: 'slide',
    content: {
      type: 'slide',
      canvas: scene.slide ?? {
        elements: [
          ...scene.texts.map((text, index) => ({
            id: 'text-' + index,
            type: 'text',
            content: text,
          })),
          ...scene.media
            .filter((media) => media.kind === 'video')
            .map((media, index) => ({
              id: 'video-' + index,
              type: 'video',
              src: media.ref,
            })),
        ],
      },
    },
    actions: [],
  })) as unknown as Scene[];
  const manifest = extractPoetryFilmFromScenes(stage, filmScenes, {}, plan, outlines, poem);
  const media = new Set(scenes.flatMap((scene) => scene.media.map((item) => item.ref)));
  const shots = manifest.shots
    .filter((shot) => media.has(shot.videoRef))
    .map((shot, index) => ({
      id: shot.id,
      index: index + 1,
      sceneId: shot.sceneId,
      sceneTitle: shot.sceneTitle,
      mediaKind: shot.mediaKind,
      videoRef: shot.videoRef,
      ...(shot.posterRef && media.has(shot.posterRef) ? { posterRef: shot.posterRef } : {}),
      verseText: shot.verseText,
      caption: shot.caption,
      narrationText: '',
      audioIds: [],
      defaultDurationMs: shot.defaultDurationMs,
      ...(shot.recitationCue ? { recitationCue: shot.recitationCue } : {}),
      ...(shot.narrativeRole ? { narrativeRole: shot.narrativeRole } : {}),
      ...(shot.storyArcBeat ? { storyArcBeat: shot.storyArcBeat } : {}),
    }));
  return shots.length
    ? {
        stageId: stage.id,
        title: manifest.title,
        subtitle: manifest.subtitle,
        shots,
        ...(manifest.recitationDirection
          ? { recitationDirection: manifest.recitationDirection }
          : {}),
      }
    : null;
}

/** Convert only copied public asset references to revision-scoped media URLs. */
export function buildPublishedFilmManifest(work: PublicPublication): PoetryFilmManifest | null {
  const poem = poems.find((item) => item.title === publicationPoemTitle(work.title));
  const snapshot =
    work.filmManifest === undefined
      ? extractPublicationFilm({ id: work.id, name: work.title }, work.scenes, undefined, [], poem)
      : work.filmManifest;
  if (!snapshot) return null;
  const media = new Set(work.scenes.flatMap((scene) => scene.media.map((item) => item.ref)));
  const shots = snapshot.shots
    .filter((shot) => media.has(shot.videoRef))
    .map((shot, index) => ({
      ...shot,
      id: 'pub:' + work.id + ':' + index,
      index: index + 1,
      videoRef: publicMediaUrl(work.id, shot.videoRef, work.revision),
      ...(shot.posterRef && media.has(shot.posterRef)
        ? { posterRef: publicMediaUrl(work.id, shot.posterRef, work.revision, { thumb: true }) }
        : { posterRef: undefined }),
      audioIds: [],
      narrationText: '',
    }));
  const safeSubtitle = isPlaceholderAuthorSubtitle(snapshot.subtitle, snapshot.title)
    ? (poem?.author || '诗境声画成片')
    : snapshot.subtitle;
  return shots.length ? { ...snapshot, subtitle: safeSubtitle, stageId: work.id, shots } : null;
}
