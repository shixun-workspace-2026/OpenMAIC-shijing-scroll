'use client';

import { ShijingLink as Link } from './shijing-link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlideCanvas } from '@openmaic/renderer';
import type { PPTVideoElement, Slide } from '@openmaic/dsl';
import { BookOpen, ChevronLeft, ChevronRight, Film, Headphones, LoaderCircle } from 'lucide-react';
import { poems as catalogPoems } from '@/lib/poetry/catalog';
import {
  FILM_DEFAULT_SHOT_MS,
  type PoetryFilmManifest,
  type PoetryFilmShot,
} from '@/lib/poetry/film';
import { useModelCapabilities } from '@/lib/model-settings/use-model-settings';
import type { PublicPublication, PublicScene } from '@/lib/poetry/publication-types';
import {
  publicationDate,
  publicationRequest,
  publicMediaUrl,
} from '@/lib/poetry/publication-client';
import { PoetryRecitationStage } from './poetry-recitation-stage';
import styles from './publication-styles.module.css';

const NON_VERSE_LINE_RE = /^(?:朗读|镜头|影片|想一想|核心|对仗|赏析|注释|译文|作者|诗题|第\s*\d)/;

function extractVerseLinesFromPublishedScene(scene: PublicScene): string[] {
  const candidates: string[] = [];
  for (const raw of scene.texts) {
    const pieces = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    for (const line of pieces) {
      if (line === scene.title) continue;
      if (line.length < 4 || line.length > 42) continue;
      if (NON_VERSE_LINE_RE.test(line)) continue;
      if (/[：:→｜|《》]/.test(line)) continue;
      if (!/[，。！？；]/.test(line)) continue;
      const hanCount = line.match(/\p{Script=Han}/gu)?.length ?? 0;
      if (hanCount >= 4 && !candidates.includes(line)) {
        candidates.push(line);
      }
    }
  }
  return candidates;
}

function buildPublishedFilmManifest(work: PublicPublication): PoetryFilmManifest | null {
  const cleanTitle = work.title.trim();
  const bareTitle = cleanTitle.replace(/[《》]/g, '').trim();
  const matchedCurated = catalogPoems.find(
    (poem) => poem.title === bareTitle || cleanTitle.includes(poem.title),
  );
  const title = cleanTitle.includes('《') ? cleanTitle : `《${cleanTitle}》`;
  const desc = (work.description ?? '').trim();
  const subtitle =
    matchedCurated?.author || (desc && desc.length <= 24 ? desc : '') || '诗境声画成片';

  const shots: PoetryFilmShot[] = [];
  for (const scene of work.scenes) {
    const sceneVideos = scene.media.filter((media) => media.kind === 'video');
    if (sceneVideos.length === 0) continue;
    const verses = extractVerseLinesFromPublishedScene(scene);
    const narrationText = scene.narration.map((item) => item.text).join('\n');

    sceneVideos.forEach((video, vIdx) => {
      let verseText = '';
      if (verses.length > 0) {
        if (sceneVideos.length === 1) {
          verseText = verses.join('');
        } else {
          const perShot = Math.max(1, Math.ceil(verses.length / sceneVideos.length));
          verseText = verses.slice(vIdx * perShot, (vIdx + 1) * perShot).join('');
        }
      }
      shots.push({
        id: `pub:${work.id}:${scene.id}:${vIdx}`,
        index: shots.length + 1,
        sceneId: scene.id,
        sceneTitle: scene.title,
        videoRef: publicMediaUrl(work.id, video.ref, work.revision),
        verseText,
        caption: scene.title,
        narrationText,
        audioIds: [],
        defaultDurationMs: FILM_DEFAULT_SHOT_MS,
      });
    });
  }

  if (shots.length === 0) return null;

  // Fill any empty shot verses from curated poem verses when available
  if (matchedCurated && shots.every((s) => !s.verseText)) {
    const perShot = Math.max(1, Math.ceil(matchedCurated.verses.length / shots.length));
    return {
      stageId: work.id,
      title,
      subtitle,
      shots: shots.map((shot, idx) => ({
        ...shot,
        verseText: matchedCurated.verses.slice(idx * perShot, (idx + 1) * perShot).join(''),
      })),
    };
  }

  return {
    stageId: work.id,
    title,
    subtitle,
    shots,
  };
}

function PublishedScene({ work, scene }: { work: PublicPublication; scene: PublicScene }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [voiceIndex, setVoiceIndex] = useState(0);
  const voices = scene.narration.filter((item) => item.audioRef);
  const [mediaError, setMediaError] = useState('');
  const slide = useMemo(() => {
    if (!scene.slide) return null;
    const refs = new Set(scene.media.map((media) => media.ref));
    const replace = (value: unknown): unknown => {
      if (typeof value === 'string')
        return refs.has(value) ? publicMediaUrl(work.id, value, work.revision) : value;
      if (Array.isArray(value)) return value.map(replace);
      if (value && typeof value === 'object')
        return Object.fromEntries(
          Object.entries(value).map(([key, child]) => [key, replace(child)]),
        );
      return value;
    };
    return replace(scene.slide) as Slide;
  }, [scene, work.id, work.revision]);
  useEffect(() => {
    if (voiceIndex > 0) void audio.current?.play().catch(() => {});
  }, [voiceIndex]);
  const renderStaticVideo = useCallback((element: PPTVideoElement) => {
    if (element.poster) {
      return (
        <img
          src={element.poster}
          alt="诗境分镜画面"
          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 4 }}
          draggable={false}
        />
      );
    }
    return (
      <video
        src={element.src || undefined}
        preload="metadata"
        muted
        playsInline
        disablePictureInPicture
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          borderRadius: 4,
          pointerEvents: 'none',
        }}
      />
    );
  }, []);
  return (
    <>
      {slide ? (
        <div className={styles.slideFrame} style={{ aspectRatio: `1 / ${slide.viewportRatio}` }}>
          <SlideCanvas slide={slide} renderVideo={renderStaticVideo} chrome={false} />
        </div>
      ) : (
        <div className={styles.textScene}>
          {scene.texts.map((text, index) => (
            <p key={index}>{text}</p>
          ))}
          {!scene.texts.length && <p>本幕暂未提供可播放内容。</p>}
        </div>
      )}
      <div className={styles.sceneHeading}>
        <span>第 {String(work.scenes.indexOf(scene) + 1).padStart(2, '0')} 幕</span>
        <h2>{scene.title}</h2>
      </div>
      {!!scene.narration.length && (
        <section className={styles.narration} aria-label="课件讲解">
          <h3>
            <Headphones size={18} />
            听诗与讲解
          </h3>
          {!!voices.length && (
            <>
              <audio
                ref={audio}
                controls
                preload="none"
                src={publicMediaUrl(work.id, voices[voiceIndex].audioRef!, work.revision)}
                onEnded={() => {
                  if (voiceIndex < voices.length - 1) setVoiceIndex(voiceIndex + 1);
                }}
                onError={() => setMediaError('这段朗诵暂时无法播放，你仍可阅读下方讲稿。')}
              />
              {voices.length > 1 && (
                <div className={styles.voiceNav}>
                  <button disabled={voiceIndex === 0} onClick={() => setVoiceIndex(voiceIndex - 1)}>
                    上一段
                  </button>
                  <span>
                    朗诵 {voiceIndex + 1} / {voices.length}
                  </span>
                  <button
                    disabled={voiceIndex === voices.length - 1}
                    onClick={() => setVoiceIndex(voiceIndex + 1)}
                  >
                    下一段
                  </button>
                </div>
              )}
            </>
          )}
          {mediaError && (
            <p className={styles.muted} role="status">
              {mediaError}
            </p>
          )}
          {scene.narration.map((item, index) => (
            <p key={index}>{item.text}</p>
          ))}
        </section>
      )}
    </>
  );
}

export function PublicationViewer({ id, back = '/plaza' }: { id: string; back?: string }) {
  const [result, setResult] = useState<{ id: string; work: PublicPublication } | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [index, setIndex] = useState(0);
  const [tab, setTab] = useState<'lesson' | 'film'>('film');
  const capabilities = useModelCapabilities();
  const ttsCapability = capabilities?.tts;
  const work = result?.id === id ? result.work : null;
  useEffect(() => {
    const controller = new AbortController();
    publicationRequest<PublicPublication>(`/api/poetry/plaza/${encodeURIComponent(id)}`, {
      signal: controller.signal,
    })
      .then((work) => {
        if (!controller.signal.aborted) {
          setResult({ id, work });
          const hasVideo = work.scenes.some((s) => s.media.some((m) => m.kind === 'video'));
          setTab(hasVideo ? 'film' : 'lesson');
          setError('');
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setError(error instanceof Error ? error.message : '作品暂不可用。');
      });
    return () => controller.abort();
  }, [id, revision]);
  const scene = work?.scenes[Math.min(index, (work?.scenes.length ?? 1) - 1)];
  const filmManifest = useMemo(() => (work ? buildPublishedFilmManifest(work) : null), [work]);
  const videoCount = filmManifest?.shots.length ?? 0;
  const noop = useCallback(() => {}, []);
  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      {!work ? (
        error ? (
          <section className={styles.empty}>
            <BookOpen size={36} />
            <h1>这份诗境暂不可见</h1>
            <p>{error}</p>
            <button className={styles.secondary} onClick={() => setRevision(revision + 1)}>
              重新加载
            </button>
            <Link href={back}>返回作品广场</Link>
          </section>
        ) : (
          <section className={styles.empty}>
            <LoaderCircle className={styles.spin} />
            正在展开诗卷…
          </section>
        )
      ) : (
        <>
          <section className={styles.readerIntro}>
            <p className={styles.eyebrow}>
              <Link href={back}>← 返回作品广场</Link>　·　
              <Link href={'/plaza/chat?work=' + encodeURIComponent(work.id)}>
                与诗友聊这份作品 →
              </Link>
            </p>
            <h1>{work.title}</h1>
            <div className={styles.readerByline}>
              <span>{work.authorName}</span>
              <span>发布于 {publicationDate(work.publishedAt)}</span>
              <span>
                {work.sceneCount} 幕 · 第 {work.revision} 版
              </span>
            </div>
            {work.description && <p className={styles.description}>{work.description}</p>}
          </section>
          <div className={styles.tabs} role="tablist" aria-label="作品观看方式">
            <button role="tab" aria-selected={tab === 'film'} onClick={() => setTab('film')}>
              <Film size={17} />
              完整朗诵 {videoCount > 0 && <small>{videoCount} 镜</small>}
            </button>
            <button role="tab" aria-selected={tab === 'lesson'} onClick={() => setTab('lesson')}>
              <BookOpen size={17} />
              课件精讲
            </button>
          </div>
          <section
            className={styles.recitationSection}
            aria-label="全诗完整朗诵"
            style={tab === 'film' ? undefined : { display: 'none' }}
          >
            {filmManifest ? (
              <PoetryRecitationStage
                key={`plaza-recite-${work.id}-${work.revision}`}
                manifest={filmManifest}
                active={tab === 'film'}
                ttsEnabled={capabilities?.known ? !!ttsCapability : true}
                ttsProviderId={ttsCapability?.providerId ?? 'qwen-tts'}
                pauseRequest={0}
                onPlayingChange={noop}
                onContextChange={noop}
                onSwitchToLecture={() => setTab('lesson')}
              />
            ) : (
              <div className={styles.empty}>
                <Film size={32} />
                <p>这份作品暂无动态分镜影像，可前往「课件精讲」欣赏。</p>
                <button className={styles.secondary} onClick={() => setTab('lesson')}>
                  阅读课件
                </button>
              </div>
            )}
          </section>
          {tab === 'lesson' && (
            <section className={styles.readerLayout}>
              <aside className={styles.chapters} aria-label="课件目录">
                <p>诗卷目录</p>
                {work.scenes.map((item, position) => (
                  <button
                    key={item.id}
                    aria-current={position === index ? 'step' : undefined}
                    onClick={() => setIndex(position)}
                  >
                    <span>{String(position + 1).padStart(2, '0')}</span>
                    {item.title}
                  </button>
                ))}
              </aside>
              <div className={styles.readerContent}>
                {scene && (
                  <PublishedScene
                    key={`${work.id}:${work.revision}:${scene.id}`}
                    work={work}
                    scene={scene}
                  />
                )}
                <div className={styles.readerPager}>
                  <button disabled={index <= 0} onClick={() => setIndex(index - 1)}>
                    <ChevronLeft size={17} />
                    上一幕
                  </button>
                  <span>
                    {index + 1} / {work.scenes.length}
                  </span>
                  <button
                    disabled={index >= work.scenes.length - 1}
                    onClick={() => setIndex(index + 1)}
                  >
                    下一幕
                    <ChevronRight size={17} />
                  </button>
                </div>
              </div>
            </section>
          )}
        </>
      )}
      <footer className={styles.footer}>一诗一境 · 与你共赏</footer>
    </main>
  );
}
