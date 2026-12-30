'use client';

import { useEffect, useMemo } from 'react';
import { saveAs } from 'file-saver';
import {
  Clapperboard,
  Download,
  ExternalLink,
  Film,
  ImageIcon,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { isConcreteMediaAddress } from '@openmaic/dsl';
import { sanitizeFilmFilename, type PoetryFilmManifest } from '@/lib/poetry/film';
import type { PoetryPlan } from '@/lib/poetry/plan';
import styles from './poetry-storyboard-modal.module.css';

export interface StoryboardResolvedShot {
  readonly shotIndex: number;
  readonly mediaKind: 'video' | 'image';
  readonly clipBlob: Blob;
  readonly clipUrl: string;
  readonly clipDurationMs: number;
}

export interface PoetryStoryboardModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly manifest: PoetryFilmManifest;
  readonly poetryPlan?: PoetryPlan | null;
  readonly resolvedShots: readonly StoryboardResolvedShot[];
  readonly onJumpToShot?: (shotIndex: number) => void;
}

const ROLE_LABEL: Record<string, string> = {
  establish: '起势 · 境入',
  trigger: '触发 · 动意',
  develop: '铺展 · 递进',
  turn: '转折 · 升华',
  resolve: '收束 · 余韵',
};

const SUBJECT_KIND_LABEL: Record<'character' | 'location' | 'prop', string> = {
  character: '人物',
  location: '景地',
  prop: '器物',
};

function resolveDirectMediaUrl(ref: string | undefined): string | null {
  if (!ref) return null;
  const trimmed = ref.trim();
  if (!trimmed) return null;
  if (/^ast_[A-Za-z0-9_-]+$/u.test(trimmed)) {
    return `/api/persistence/assets/${encodeURIComponent(trimmed)}/content`;
  }
  if (isConcreteMediaAddress(trimmed)) {
    return trimmed;
  }
  return null;
}

function resolveCachedImageUrl(ref: string | undefined): string | null {
  if (!ref) return null;
  const trimmed = ref.trim();
  if (!trimmed) return null;
  if (/^ast_[A-Za-z0-9_-]+$/u.test(trimmed)) {
    return `/api/poetry/cover/${encodeURIComponent(trimmed)}`;
  }
  if (isConcreteMediaAddress(trimmed)) {
    return trimmed;
  }
  return null;
}

function formatDurationSec(ms: number | undefined): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '';
  return `${Math.max(1, Math.round(ms / 1000))} 秒`;
}

export function PoetryStoryboardModal({
  open,
  onOpenChange,
  manifest,
  poetryPlan,
  resolvedShots,
  onJumpToShot,
}: PoetryStoryboardModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const resolvedByShotIndex = useMemo(() => {
    const map = new Map<number, StoryboardResolvedShot>();
    for (const item of resolvedShots) {
      map.set(item.shotIndex, item);
    }
    return map;
  }, [resolvedShots]);

  const planFrameById = useMemo(() => {
    const map = new Map<string, PoetryPlan['frames'][number]>();
    if (!poetryPlan) return map;
    for (const frame of poetryPlan.frames) {
      map.set(frame.id, frame);
    }
    return map;
  }, [poetryPlan]);

  if (!open) return null;

  const recitationDirection =
    poetryPlan?.recitationDirection?.trim() || manifest.recitationDirection?.trim() || '';
  const hasOverview = Boolean(
    poetryPlan?.interpretation ||
      poetryPlan?.artDirection ||
      recitationDirection ||
      poetryPlan?.storyArc ||
      (poetryPlan?.subjects && poetryPlan.subjects.length > 0),
  );
  const safeBaseTitle = sanitizeFilmFilename(manifest.title || '诗境分镜');

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onOpenChange(false);
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="poetry-storyboard-modal-title"
      >
        <header className={styles.header}>
          <div className={styles.headerCopy}>
            <div className={styles.eyebrow}>
              <Clapperboard size={14} aria-hidden="true" />
              <span>完整视频策划方案与逐句分镜</span>
            </div>
            <h2 id="poetry-storyboard-modal-title" className={styles.title}>
              《{manifest.title}》
              {manifest.subtitle ? <span className={styles.subtitle}>{manifest.subtitle}</span> : null}
            </h2>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="关闭分镜方案"
            onClick={() => onOpenChange(false)}
          >
            <X size={18} />
          </button>
        </header>

        <div className={styles.body}>
          {hasOverview && (
            <section className={styles.overviewCard} aria-label="整诗视听策划方案">
              <div className={styles.sectionHeader}>
                <Sparkles size={15} aria-hidden="true" />
                <h3>整诗视听策划</h3>
              </div>

              {poetryPlan?.interpretation && (
                <div className={styles.overviewBlock}>
                  <span className={styles.fieldLabel}>诗意解读</span>
                  <p>{poetryPlan.interpretation}</p>
                </div>
              )}

              <div className={styles.overviewGrid}>
                {poetryPlan?.artDirection && (
                  <div className={styles.overviewBlock}>
                    <span className={styles.fieldLabel}>美术与光影基调</span>
                    <p>{poetryPlan.artDirection}</p>
                  </div>
                )}
                {recitationDirection && (
                  <div className={styles.overviewBlock}>
                    <span className={styles.fieldLabel}>朗诵节奏与情韵</span>
                    <p>{recitationDirection}</p>
                  </div>
                )}
              </div>

              {poetryPlan?.storyArc && (
                <div className={styles.arcGrid} aria-label="起承转合叙事弧线">
                  {(
                    [
                      ['起 · 开篇', poetryPlan.storyArc.opening],
                      ['承 · 铺陈', poetryPlan.storyArc.development],
                      ['转 · 折笔', poetryPlan.storyArc.turn],
                      ['合 · 余韵', poetryPlan.storyArc.resolution],
                    ] as const
                  ).map(([label, desc]) => (
                    <div key={label} className={styles.arcItem}>
                      <strong>{label}</strong>
                      <p>{desc}</p>
                    </div>
                  ))}
                </div>
              )}

              {poetryPlan?.subjects && poetryPlan.subjects.length > 0 && (
                <div className={styles.subjectsBlock}>
                  <span className={styles.fieldLabel}>画面核心元素</span>
                  <div className={styles.subjectList}>
                    {poetryPlan.subjects.map((subject) => (
                      <div key={subject.id} className={styles.subjectTag}>
                        <em>{SUBJECT_KIND_LABEL[subject.kind]}</em>
                        <span>{subject.description}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          <section className={styles.shotsSection} aria-label="逐句分镜与独立视频">
            <div className={styles.shotsHeader}>
              <div className={styles.sectionHeader}>
                <Film size={15} aria-hidden="true" />
                <h3>逐句分镜与独立片段</h3>
              </div>
              <span className={styles.shotCount}>共 {manifest.shots.length} 镜</span>
            </div>

            <div className={styles.shotList}>
              {manifest.shots.map((shot, i) => {
                const resolved = resolvedByShotIndex.get(i) ?? null;
                const planShot =
                  poetryPlan?.shots.find((s) => s.id === shot.id) ?? poetryPlan?.shots[i] ?? null;
                const planFrame = planShot ? planFrameById.get(planShot.startFrameId) ?? null : null;

                const directVideoUrl = resolveDirectMediaUrl(shot.videoRef);
                const posterOriginalUrl = resolveDirectMediaUrl(shot.posterRef);
                const posterPreviewUrl = resolveCachedImageUrl(shot.posterRef);
                const isImageOnly =
                  resolved?.mediaKind === 'image' ||
                  shot.mediaKind === 'image' ||
                  (!resolved && !directVideoUrl && Boolean(posterPreviewUrl));
                const playbackUrl = resolved?.clipUrl ?? directVideoUrl;
                const stillPreviewUrl =
                  resolved?.mediaKind === 'image'
                    ? resolved.clipUrl
                    : (resolveCachedImageUrl(shot.videoRef) ?? posterPreviewUrl);
                const durationText = formatDurationSec(
                  resolved?.clipDurationMs ?? planShot?.durationMs ?? shot.defaultDurationMs,
                );
                const roleKey = planShot?.narrativeRole ?? shot.narrativeRole;
                const roleText = roleKey ? ROLE_LABEL[roleKey] ?? roleKey : '';
                const storyBeat = planShot?.storyBeat?.trim() || shot.storyArcBeat?.trim() || '';
                const motionText = planShot?.motion?.trim() || '';
                const recitationCue = shot.recitationCue?.trim() || '';
                const shotNumber = String(i + 1).padStart(2, '0');
                const downloadExt = isImageOnly ? 'png' : 'mp4';
                const downloadName = `${safeBaseTitle}-第${shotNumber}镜.${downloadExt}`;

                return (
                  <article key={`${shot.id}-${i}`} className={styles.shotCard}>
                    <header className={styles.shotCardHeader}>
                      <div className={styles.shotTitleRow}>
                        <span className={styles.shotNum}>{shotNumber}</span>
                        <h4 className={styles.shotVerse}>
                          {shot.verseText || shot.caption || `第 ${i + 1} 镜`}
                        </h4>
                      </div>
                      <div className={styles.shotBadges}>
                        {roleText && <span className={styles.roleBadge}>{roleText}</span>}
                        <span className={styles.kindBadge}>
                          {isImageOnly ? '静态分镜' : 'AI 动态镜头'}
                          {durationText ? ` · ${durationText}` : ''}
                        </span>
                      </div>
                    </header>

                    {(storyBeat || motionText || recitationCue || planFrame?.imagePrompt) && (
                      <div className={styles.shotNotes}>
                        {storyBeat && (
                          <p>
                            <strong>画面情节：</strong>
                            {storyBeat}
                          </p>
                        )}
                        {motionText && (
                          <p>
                            <strong>运镜动态：</strong>
                            {motionText}
                          </p>
                        )}
                        {recitationCue && (
                          <p>
                            <strong>朗诵提示：</strong>
                            {recitationCue}
                          </p>
                        )}
                        {planFrame?.imagePrompt && (
                          <details className={styles.promptDetails}>
                            <summary>查看本镜首帧绘画提示词</summary>
                            <p>{planFrame.imagePrompt}</p>
                          </details>
                        )}
                      </div>
                    )}

                    <div
                      className={styles.mediaGrid}
                      data-single={Boolean(isImageOnly || !posterPreviewUrl || !playbackUrl)}
                    >
                      {posterPreviewUrl && !isImageOnly && (
                        <div className={styles.mediaBox}>
                          <div className={styles.mediaBoxHead}>
                            <span>
                              <ImageIcon size={13} aria-hidden="true" />
                              分镜首帧图
                            </span>
                            <a
                              href={posterOriginalUrl ?? posterPreviewUrl}
                              target="_blank"
                              rel="noreferrer"
                              className={styles.mediaExtLink}
                            >
                              原图
                              <ExternalLink size={12} aria-hidden="true" />
                            </a>
                          </div>
                          <img
                            src={posterPreviewUrl}
                            alt={`第 ${shotNumber} 镜分镜首帧`}
                            className={styles.mediaFrame}
                            loading="lazy"
                          />
                        </div>
                      )}

                      <div className={styles.mediaBox}>
                        <div className={styles.mediaBoxHead}>
                          <span>
                            {isImageOnly ? (
                              <ImageIcon size={13} aria-hidden="true" />
                            ) : (
                              <Film size={13} aria-hidden="true" />
                            )}
                            {isImageOnly ? '分镜画面' : '本句独立视频'}
                          </span>
                        </div>
                        {isImageOnly ? (
                          stillPreviewUrl ? (
                            <img
                              src={stillPreviewUrl}
                              alt={`第 ${shotNumber} 镜画面`}
                              className={styles.mediaFrame}
                              loading="lazy"
                            />
                          ) : (
                            <div className={styles.mediaEmpty}>该分镜画面暂未就绪</div>
                          )
                        ) : playbackUrl ? (
                          <video
                            className={styles.mediaFrame}
                            src={playbackUrl}
                            poster={posterPreviewUrl ?? undefined}
                            controls
                            playsInline
                            preload="none"
                            aria-label={`第 ${shotNumber} 镜视频片段`}
                          />
                        ) : (
                          <div className={styles.mediaEmpty}>该分镜视频正在加载或尚未生成</div>
                        )}
                      </div>
                    </div>

                    <footer className={styles.shotActions}>
                      {onJumpToShot && resolved && (
                        <button
                          type="button"
                          className={styles.jumpBtn}
                          onClick={() => {
                            onOpenChange(false);
                            onJumpToShot(i);
                          }}
                        >
                          <Play size={13} aria-hidden="true" />
                          跳至成片此镜
                        </button>
                      )}

                      {resolved?.clipBlob ? (
                        <button
                          type="button"
                          className={styles.downloadBtn}
                          onClick={() => saveAs(resolved.clipBlob, downloadName)}
                        >
                          <Download size={13} aria-hidden="true" />
                          {isImageOnly ? '下载本镜图片' : '下载本段 MP4'}
                        </button>
                      ) : playbackUrl ? (
                        <a
                          href={playbackUrl}
                          download={downloadName}
                          className={styles.downloadBtn}
                        >
                          <Download size={13} aria-hidden="true" />
                          {isImageOnly ? '下载本镜图片' : '下载本段 MP4'}
                        </a>
                      ) : null}
                    </footer>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
