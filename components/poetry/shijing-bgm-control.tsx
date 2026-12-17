'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Music2, Volume2, VolumeX } from 'lucide-react';
import { SHIJING_BGM_TITLE, useShijingBgm } from './shijing-bgm-provider';
import styles from './shijing-bgm-control.module.css';

const HINT_SEEN_KEY = 'shijing_bgm_hint_seen_v1';

export interface ShijingBgmControlProps {
  readonly compact?: boolean;
  /** Show a one-time gentle whisper bubble on entry pages (e.g. home / mine). */
  readonly showInitialHint?: boolean;
  /** Direction the volume popover opens (use 'up' for bottom-docked floating pills). */
  readonly popDirection?: 'down' | 'up';
  /** Marker so the global floating fallback hides whenever an inline header control is present. */
  readonly dockMode?: 'inline' | 'floating';
}

export function ShijingBgmControl({
  compact = false,
  showInitialHint = false,
  popDirection = 'down',
  dockMode = 'inline',
}: ShijingBgmControlProps) {
  const { enabled, playing, ducked, awaitingGesture, volume, toggle, setEnabled, setVolume } =
    useShijingBgm();
  const [panelOpen, setPanelOpen] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLButtonElement>(null);

  // Close popover on outside click or Escape
  useEffect(() => {
    if (!panelOpen) return;
    const onMouseDown = (event: Event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setPanelOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPanelOpen(false);
        if (!settingsRef.current?.getClientRects().length) return;
        event.preventDefault();
        settingsRef.current?.focus({ preventScroll: true });
      }
    };
    const wide = window.matchMedia('(min-width: 1121px)');
    const closeOnBreakpoint = () => setPanelOpen(false);
    wide.addEventListener('change', closeOnBreakpoint);
    window.addEventListener('pointerdown', onMouseDown);
    window.addEventListener('focusin', onMouseDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      wide.removeEventListener('change', closeOnBreakpoint);
      window.removeEventListener('pointerdown', onMouseDown);
      window.removeEventListener('focusin', onMouseDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [panelOpen]);

  // One-time gentle whisper on first visit when muted
  useEffect(() => {
    if (!showInitialHint || enabled) return;
    try {
      if (window.localStorage.getItem(HINT_SEEN_KEY) === '1') return;
      window.localStorage.setItem(HINT_SEEN_KEY, '1');
    } catch {
      return;
    }
    const showTimer = window.setTimeout(() => setHintVisible(true), 600);
    const hideTimer = window.setTimeout(() => setHintVisible(false), 5400);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [showInitialHint, enabled]);

  const statusText = !enabled
    ? '已静音'
    : ducked
      ? '课堂播放中 · 已避让'
      : awaitingGesture
        ? '轻点开启'
        : '伴读中';

  const pillClassName = [
    styles.pillGroup,
    playing && !ducked ? styles.pillGroupActive : '',
    enabled && ducked ? styles.pillGroupDucked : '',
  ]
    .filter(Boolean)
    .join(' ');

  const buttonTitle = playing
    ? '点击暂停书斋雅乐'
    : enabled && ducked
      ? '课堂朗诵/讲解播放中，背景雅乐已自动淡出（点击可关闭）'
      : `开启书斋雅乐（${SHIJING_BGM_TITLE}）`;

  const volumePercent = Math.round((volume / 0.65) * 100);

  return (
    <div
      ref={wrapRef}
      data-shijing-bgm-control={dockMode}
      className={`${styles.wrap} ${compact ? styles.compact : ''} ${
        popDirection === 'up' ? styles.popUp : ''
      }`}
    >
      <div className={pillClassName}>
        <button
          type="button"
          className={styles.toggleBtn}
          onClick={() => {
            setHintVisible(false);
            toggle();
          }}
          aria-pressed={playing}
          title={buttonTitle}
        >
          {playing && !ducked ? (
            <span className={`${styles.wave} ${styles.wavePlaying}`} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          ) : (
            <Music2 size={compact ? 13 : 14} strokeWidth={1.85} aria-hidden="true" />
          )}
          <span className={styles.label}>雅乐</span>
        </button>

        <button
          type="button"
          ref={settingsRef}
          className={styles.settingsBtn}
          onClick={() => {
            setHintVisible(false);
            setPanelOpen((prev) => !prev);
          }}
          aria-expanded={panelOpen}
          aria-label="雅乐音量与状态"
          title="调节雅乐音量"
        >
          <ChevronDown size={12} aria-hidden="true" />
        </button>
      </div>

      {((hintVisible && !enabled) || awaitingGesture) && !panelOpen && (
        <button
          type="button"
          className={styles.hintBubble}
          onClick={() => {
            setHintVisible(false);
            setEnabled(true);
          }}
        >
          <Music2 size={12} aria-hidden="true" />
          {awaitingGesture ? '轻点页面任意处，雅乐即启' : '轻启一曲纯乐，入诗境'}
        </button>
      )}

      {panelOpen && (
        <div className={styles.popover} role="dialog" aria-label="书斋雅乐设置">
          <div className={styles.popHeader}>
            <span className={styles.popTitle}>{SHIJING_BGM_TITLE}</span>
            <span
              className={`${styles.popBadge} ${
                !enabled ? styles.popBadgeOff : ducked ? styles.popBadgeDucked : ''
              }`}
            >
              {statusText}
            </span>
          </div>
          <p className={styles.popNote}>
            切页不断流；进入课堂播放朗诵或讲解时将自动平滑淡出，不与人声冲突。
          </p>
          <div className={styles.sliderRow}>
            {enabled ? (
              <Volume2 size={14} aria-hidden="true" />
            ) : (
              <VolumeX size={14} aria-hidden="true" />
            )}
            <input
              type="range"
              min={0.04}
              max={0.65}
              step={0.01}
              value={volume}
              onChange={(e) => setVolume(Number.parseFloat(e.target.value))}
              className={styles.slider}
              aria-label="雅乐音量"
            />
            <span className={styles.volumePct}>{volumePercent}%</span>
          </div>
          <button
            type="button"
            className={styles.popAction}
            onClick={() => {
              toggle();
            }}
          >
            {playing ? '暂停雅乐' : enabled && ducked ? '关闭雅乐' : '开启纯乐伴读'}
          </button>
        </div>
      )}
    </div>
  );
}
