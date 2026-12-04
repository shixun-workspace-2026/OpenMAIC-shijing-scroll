'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SlideCanvas } from '@openmaic/renderer';
import type { Slide } from '@openmaic/dsl';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Film,
  Headphones,
  LoaderCircle,
} from 'lucide-react';
import type { PublicPublication, PublicScene } from '@/lib/poetry/publication-types';
import {
  publicationDate,
  publicationRequest,
  publicMediaUrl,
} from '@/lib/poetry/publication-client';
import styles from './publication-styles.module.css';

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
  return (
    <>
      {slide ? (
        <div className={styles.slideFrame} style={{ aspectRatio: `1 / ${slide.viewportRatio}` }}>
          <SlideCanvas slide={slide} videoInteractive chrome={false} />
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

export function PublicationViewer({ id }: { id: string }) {
  const [result, setResult] = useState<{ id: string; work: PublicPublication } | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [index, setIndex] = useState(0);
  const [tab, setTab] = useState<'lesson' | 'film'>('lesson');
  const work = result?.id === id ? result.work : null;
  useEffect(() => {
    const controller = new AbortController();
    publicationRequest<PublicPublication>(`/api/poetry/plaza/${encodeURIComponent(id)}`, {
      signal: controller.signal,
    })
      .then((work) => {
        if (!controller.signal.aborted) {
          setResult({ id, work });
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
  const videos =
    work?.scenes.flatMap((scene) =>
      scene.media
        .filter((media) => media.kind === 'video')
        .map((media) => ({ ...media, title: scene.title })),
    ) ?? [];
  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <header className={styles.header}>
        <Link href="/plaza" className={styles.brand}>
          <span>诗</span>诗境
        </Link>
        <nav>
          <Link href="/plaza">
            <ArrowLeft size={15} />
            作品广场
          </Link>
          <Link href="/mine">我的书斋</Link>
        </nav>
      </header>
      {!work ? (
        error ? (
          <section className={styles.empty}>
            <BookOpen size={36} />
            <h1>这份诗境暂不可见</h1>
            <p>{error}</p>
            <button className={styles.secondary} onClick={() => setRevision(revision + 1)}>
              重新加载
            </button>
            <Link href="/plaza">逛逛作品广场</Link>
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
            <p className={styles.eyebrow}>诗境作品 · 公开珍藏</p>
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
            <button role="tab" aria-selected={tab === 'lesson'} onClick={() => setTab('lesson')}>
              <BookOpen size={17} />
              课件精讲
            </button>
            <button role="tab" aria-selected={tab === 'film'} onClick={() => setTab('film')}>
              <Film size={17} />
              诗境影像 {videos.length > 0 && <small>{videos.length}</small>}
            </button>
          </div>
          {tab === 'lesson' ? (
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
          ) : (
            <section className={styles.films}>
              {videos.length ? (
                videos.map((video, index) => (
                  <article key={`${video.ref}:${index}`}>
                    <h2>{video.title}</h2>
                    <video
                      controls
                      playsInline
                      preload="none"
                      src={publicMediaUrl(work.id, video.ref, work.revision)}
                    />
                  </article>
                ))
              ) : (
                <div className={styles.empty}>
                  <Film size={32} />
                  <p>这份作品以课件和朗诵呈现，前往「课件精讲」欣赏。</p>
                  <button className={styles.secondary} onClick={() => setTab('lesson')}>
                    阅读课件
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}
      <footer className={styles.footer}>一诗一境 · 与你共赏</footer>
    </main>
  );
}
