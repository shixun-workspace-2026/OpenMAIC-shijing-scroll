import type { PPTElement, SlideTheme } from '@openmaic/dsl';
import type { AppDocumentOutline } from '@/lib/document-store/persistence-types';
import type { Scene, Stage } from '@/lib/types/stage';
import { findPoem } from './catalog';
import { poetryShotElementId } from './media-plan';
import { validatePoetryPlan } from './plan';

export const SAMPLE_STAGE_PREFIX = 'stage-shijing-fengqiao-v1-';

const poster = '/poetry/fengqiao-night.webp';
const video = '/poetry/fengqiao-preview.mp4';
const paper = '#f8efdc';
const ink = '#28372f';
const seal = '#823e31';
const font = 'SimSun';
const theme: SlideTheme = {
  backgroundColor: paper,
  themeColors: [ink, seal, '#666c57', '#b59c6d', '#e1cfaf', paper],
  fontColor: ink,
  fontName: font,
};

const chapters = [
  {
    id: 'night-river',
    title: '江枫渔火，为什么说「愁眠」？',
    verseIds: ['line-1', 'line-2'],
    objective: '从眼前的景和耳边的声，找到前两句藏着的旅愁。',
    talkingPoints: [
      '月落、乌啼把时间带到深夜。一个是视觉，一个是听觉。',
      '远处的渔火和眼前的江枫，都是旅人在客船上辨认出的景。',
      '「愁眠」把写景转向人的处境。画面只有几处微光，愁意却有了落脚处。',
    ],
    narration:
      '月落乌啼霜满天，江枫渔火对愁眠。先听见乌啼，再看到渔火。张继写了深夜里仍然能被旅人看见、听见的东西。「愁眠」两字把目光从江边拉回客船，也把景物与旅人的心情连在一起。',
    shotId: 'river-at-night',
    frameId: 'river-frame',
    caption: '一江薄霜，几点渔火',
  },
  {
    id: 'midnight-bell',
    title: '夜半钟声，为什么写「到客船」？',
    verseIds: ['line-3', 'line-4'],
    objective: '体会钟声怎样把寒山寺与客船连起来，并将旅愁留在结尾。',
    talkingPoints: [
      '「姑苏城外寒山寺」把视线移向远处，也交代了钟声从哪里来。',
      '「到」写出了声音的来路。钟声越过夜色，最后落回旅人所在的客船。',
      '钟声在寂静中格外清楚。对照「愁眠」，想一想谁在深夜听着它。',
    ],
    narration:
      '姑苏城外寒山寺，夜半钟声到客船。读到「到」，可以把那道钟声想成从远处渐渐传来。全诗最后又回到那艘船。回看第二句「愁眠」，你就会发现，诗里写钟声，也是写在夜里听见钟声的旅人。试着用自己的话把这层关系写进札记。',
    shotId: 'bell-across-water',
    frameId: 'bell-frame',
    caption: '寺钟穿过夜色，传到客船',
  },
] as const;

function text(
  id: string,
  content: string,
  left: number,
  top: number,
  width: number,
  height: number,
  size: number,
  color = ink,
  bold = false,
): PPTElement {
  return {
    id, type: 'text', left, top, width, height, rotate: 0,
    defaultColor: color,
    defaultFontName: font,
    content: `<p style="margin:0;line-height:1.45"><span style="font-size:${size}px;color:${color};font-weight:${bold ? 700 : 400}">${content}</span></p>`,
  };
}

export function buildSampleClassroom(stageId: string, now = Date.now()): {
  stage: Stage;
  scenes: Scene[];
  outline: AppDocumentOutline;
} {
  const poem = findPoem('fengqiao-yebo');
  if (!poem) throw new Error('Missing curated poem for the sample classroom');

  const poetryPlan = validatePoetryPlan(
    {
      interpretation: '全诗从江上所见所闻落到客船中人的愁绪，最后让钟声把远近两处连在一起。',
      artDirection: '以夜江水墨为底色，用稀疏渔火和深远的岸线表现旅夜。',
      recitationDirection: '开篇放轻，读「愁眠」稍停。尾句让「到客船」缓缓收住。',
      storyArc: {
        opening: '月落，客船泊于夜江。',
        development: '旅人看见江枫与渔火，愁意难遣。',
        turn: '夜半传来远处寺钟。',
        resolution: '钟声到达客船，留下未眠的旅人。',
      },
      lessons: chapters.map(({ id, title, verseIds, objective, talkingPoints }) => ({
        id, title, verseIds, objective, talkingPoints,
      })),
      subjects: [],
      frames: chapters.map(({ frameId, caption }) => ({
        id: frameId, subjectIds: [], imagePrompt: caption,
      })),
      shots: chapters.map((chapter, index) => ({
        id: chapter.shotId,
        startFrameId: chapter.frameId,
        method: index === 0 ? 'image-to-video' : 'still',
        durationMs: 5000,
        narrativeRole: index === 0 ? 'establish' : 'resolve',
        storyBeat: chapter.caption,
        stateBefore: index === 0 ? '客船泊于夜江' : '旅人望向岸边',
        stateAfter: index === 0 ? '旅人看见江枫与渔火' : '钟声抵达客船',
        causalLink: index === 0 ? '由旅人眼前的景引出深夜所听见的声音' : '把全诗收回旅人所在的客船',
        motion: index === 0 ? '江面与渔火的微动' : '停驻在夜江余韵',
        continuity: '连贯的江岸、夜色与客船视角',
      })),
      cues: chapters.flatMap((chapter) =>
        chapter.verseIds.map((verseId, index) => ({
          verseId, shotId: chapter.shotId,
          inMs: index * 2500, outMs: (index + 1) * 2500,
          transition: index === 0 ? 'cut' : 'continue',
          recitation: index === 0 ? '语气平稳，给景物留出停顿。' : '后半句放缓，尾音轻收。',
        })),
      ),
    },
    poem,
  );

  const stage: Stage = {
    id: stageId,
    name: '《枫桥夜泊》',
    description: '唐 · 张继',
    createdAt: now,
    updatedAt: now,
    languageDirective: '用简洁、易懂的简体中文解释诗句，优先依据原诗和当前课件。',
  };

  const scenes: Scene[] = chapters.map((chapter, index) => {
    const id = `${stageId}-${chapter.id}`;
    const verses = poem.verses.slice(index * 2, (index + 1) * 2);
    const art = {
      id: poetryShotElementId(poetryPlan, chapter.shotId),
      rotate: 0, left: 505, top: 156, width: 445, height: 250.3125,
    };
    const visual: PPTElement = index === 0
      ? { ...art, type: 'video', src: video, autoplay: false, poster }
      : { ...art, type: 'image', src: poster, fixedRatio: true };

    return {
      id, stageId, type: 'slide', title: chapter.title, order: index + 1,
      content: {
        type: 'slide',
        canvas: {
          id: `${id}-slide`, viewportSize: 1000, viewportRatio: 0.5625,
          theme, background: { type: 'solid', color: paper },
          elements: [
            text('byline', `0${index + 1} / 唐 · 张继 / 枫桥夜泊`, 50, 41, 900, 36, 20, seal, true),
            text('heading', chapter.title, 50, 88, 900, 56, 32, ink, true),
            visual,
            ...verses.map((verse, verseIndex) => text(`verse-${verseIndex}`, verse, 50, 167 + verseIndex * 47, 420, 46, 29, ink, true)),
            ...chapter.talkingPoints.map((point, pointIndex) =>
              text(`point-${pointIndex}`, point, 50, 276 + pointIndex * 65, 417, 63, 19),
            ),
            text('caption', chapter.caption, 505, 422, 445, 35, 19, seal),
            text('prompt', index === 0 ? '想一想 · 诗人写了哪些看得见、听得见的景？' : '写一笔 · 用自己的话说说，钟声到了哪里？', 50, 492, 900, 42, 21, seal, true),
          ],
        },
      },
      actions: [{ id: `${id}-lecture`, type: 'speech', text: chapter.narration }],
    };
  });

  return {
    stage,
    scenes,
    outline: {
      outlines: chapters.map((chapter, index) => ({
        id: chapter.id, order: index + 1, type: 'slide', title: chapter.title,
        description: chapter.narration,
        keyPoints: [...chapter.talkingPoints],
        teachingObjective: chapter.objective,
      })),
      poetryPlan,
      generationComplete: true,
      createdAt: now,
      updatedAt: now,
    },
  };
}
