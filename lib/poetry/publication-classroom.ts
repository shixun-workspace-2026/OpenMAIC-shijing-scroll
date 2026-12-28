import type { Slide } from '@openmaic/dsl';
import { poems } from './catalog';
import type { PoetryFilmManifest } from './film';
import {
  buildPublishedFilmManifest,
  matchPublishedPoem,
  publicationPoemTitle,
} from './publication-film';
import { publicMediaUrl } from './publication-client';
import type { PublicPublication, PublicScene } from './publication-types';
import type { StudyPoemContext } from './study-note-types';
import type { Action, LegacySpeechAction } from '@/lib/types/action';
import type { ChatSession } from '@/lib/types/chat';
import type { Scene, Stage } from '@/lib/types/stage';

const PLAZA_STAGE_PREFIX = 'plaza:';
const PLAZA_CHAT_STORAGE_PREFIX = 'shijing.plaza.chats.v1:';
const MAX_STORED_SESSIONS = 20;

export function plazaStageId(publicationId: string): string {
  return `${PLAZA_STAGE_PREFIX}${publicationId}`;
}

export function isPlazaStageId(stageId: string | null | undefined): boolean {
  return typeof stageId === 'string' && stageId.startsWith(PLAZA_STAGE_PREFIX);
}

function rewriteSlideMediaRefs(
  slide: Slide,
  mediaRefs: ReadonlySet<string>,
  publicationId: string,
  revision: number,
): Slide {
  const replace = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return mediaRefs.has(value) ? publicMediaUrl(publicationId, value, revision) : value;
    }
    if (Array.isArray(value)) return value.map(replace);
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, replace(child)]),
      );
    }
    return value;
  };
  return replace(slide) as Slide;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildFallbackSlide(scene: PublicScene): Slide {
  const bodyLines = scene.texts.length ? scene.texts : ['本幕暂未提供画布内容，可浏览下方讲稿。'];
  return {
    id: `fallback-${scene.id}`,
    viewportSize: 1000,
    viewportRatio: 0.5625,
    theme: {
      backgroundColor: '#f7f3e9',
      themeColors: ['#203f39', '#8b4236', '#745e44', '#5c635b'],
      fontColor: '#252e29',
      fontName: 'serif',
    },
    background: { type: 'solid', color: '#f7f3e9' },
    elements: [
      {
        id: `fallback-title-${scene.id}`,
        type: 'text',
        left: 72,
        top: 64,
        width: 856,
        height: 68,
        rotate: 0,
        content: `<p style="font-size:32px;font-weight:700;color:#252e29;margin:0;">${escapeHtml(scene.title)}</p>`,
        defaultFontName: 'serif',
        defaultColor: '#252e29',
      },
      {
        id: `fallback-body-${scene.id}`,
        type: 'text',
        left: 72,
        top: 152,
        width: 856,
        height: 340,
        rotate: 0,
        content: bodyLines
          .slice(0, 8)
          .map(
            (line) =>
              `<p style="font-size:20px;line-height:1.75;color:#3d4640;margin:0 0 12px 0;">${escapeHtml(line)}</p>`,
          )
          .join(''),
        defaultFontName: 'serif',
        defaultColor: '#3d4640',
      },
    ],
  };
}

function buildSceneActions(work: PublicPublication, scene: PublicScene): Action[] {
  const actions: Action[] = [];
  scene.narration.forEach((item, index) => {
    const text = item.text?.trim();
    if (!text) return;
    const speech: LegacySpeechAction = {
      id: `pub-speech-${work.id}-${scene.id}-${index}`,
      type: 'speech',
      text,
      ...(item.audioRef
        ? { audioUrl: publicMediaUrl(work.id, item.audioRef, work.revision) }
        : {}),
    };
    actions.push(speech);
  });
  return actions;
}

export function buildPublishedStage(work: PublicPublication): Stage {
  const createdAt = Date.parse(work.publishedAt);
  const updatedAt = Date.parse(work.updatedAt);
  return {
    id: plazaStageId(work.id),
    name: work.title,
    description: work.description || '',
    style: 'classical-poetry',
    createdAt: Number.isFinite(createdAt) ? createdAt : Date.now(),
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now(),
  };
}

export function buildPublishedScenes(work: PublicPublication): Scene[] {
  const stageId = plazaStageId(work.id);
  return work.scenes.map((scene, order) => {
    const mediaRefs = new Set(scene.media.map((item) => item.ref));
    const canvas = scene.slide
      ? rewriteSlideMediaRefs(scene.slide, mediaRefs, work.id, work.revision)
      : buildFallbackSlide(scene);
    return {
      id: scene.id,
      stageId,
      type: 'slide',
      title: scene.title,
      order,
      content: {
        type: 'slide',
        canvas,
      },
      actions: buildSceneActions(work, scene),
    } as Scene;
  });
}

function buildPublishedStudyContext(
  work: PublicPublication,
  filmManifest: PoetryFilmManifest | null,
): StudyPoemContext {
  const stageId = plazaStageId(work.id);
  const cleanTitle = publicationPoemTitle(work.title);
  const titleMatches = poems.filter((item) => item.title === cleanTitle);
  const matched =
    (titleMatches.length > 1 ? matchPublishedPoem(work.scenes, titleMatches) : titleMatches[0]) ??
    matchPublishedPoem(work.scenes, poems);

  const rawVerses = matched?.verses?.length
    ? [...matched.verses]
    : (filmManifest?.shots
        .map((shot) => shot.verseText?.trim())
        .filter((value): value is string => Boolean(value)) ?? []);

  const title = matched?.title || cleanTitle || work.title;
  const author = matched?.author || '';
  const poemKey = matched
    ? `plaza-poem:v1:${matched.title}:${matched.author}`
    : `plaza-work:v1:${work.id}`;

  return {
    stageId,
    poemKey,
    title,
    author,
    sourceKind: 'plan',
    contextHash: `plaza:${work.id}:v${work.revision}`,
    verses: rawVerses.map((text, index) => ({
      index,
      text,
      key: `plaza-verse:v1:${work.id}:${index}`,
    })),
  };
}

export interface PublishedClassroomBundle {
  readonly stage: Stage;
  readonly scenes: Scene[];
  readonly filmManifest: PoetryFilmManifest | null;
  readonly studyContext: StudyPoemContext;
}

export function buildPublishedClassroomBundle(work: PublicPublication): PublishedClassroomBundle {
  const stage = buildPublishedStage(work);
  const scenes = buildPublishedScenes(work);
  const filmManifest = buildPublishedFilmManifest(work);
  const studyContext = buildPublishedStudyContext(work, filmManifest);
  return {
    stage,
    scenes,
    filmManifest,
    studyContext,
  };
}

function plazaChatsKey(viewerIdentity: string, publicationId: string): string {
  const scope = viewerIdentity.trim() || 'guest';
  return `${PLAZA_CHAT_STORAGE_PREFIX}${scope}:${publicationId}`;
}

/**
 * Load only the current viewer's private AI conversation history for a shared plaza work.
 * Creator chat logs are never included in published snapshots and never read here.
 */
export function readPlazaViewerChats(
  viewerIdentity: string,
  publicationId: string,
): ChatSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(plazaChatsKey(viewerIdentity, publicationId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatSession[]) : [];
  } catch {
    return [];
  }
}

/**
 * Persist the current viewer's own AI dialogue for a shared plaza work locally under
 * their identity scope. Never written back to the creator's classroom or database.
 */
export function writePlazaViewerChats(
  viewerIdentity: string,
  publicationId: string,
  chats: readonly ChatSession[],
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = plazaChatsKey(viewerIdentity, publicationId);
    const trimmed = chats.slice(-MAX_STORED_SESSIONS);
    if (trimmed.length === 0) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}
