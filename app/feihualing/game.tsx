'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  answerLimit,
  type Command,
  type Turn,
  type VerseResult,
} from '@/lib/poetry/feihualing-shared';
import { Drawer, History, Picker, PoemDetail, VerseLines } from './panels';
import { PreferencesPanel, usePreferences } from './preferences';
import { useRound, type Scene } from './use-round';
import styles from './game.module.css';

type Panel =
  | { kind: 'history' | 'settings' }
  | { kind: 'source'; result: VerseResult; fromHistory: boolean };

function SceneMotion({ scene }: { scene: Scene }) {
  return (
    <div className={styles.scene} data-easter-egg={scene} aria-hidden="true">
      {scene === 'moon' && (
        <>
          <i className={styles.moonWash} />
          <i className={styles.moon} />
          <i className={styles.cloud} />
          <i className={styles.moonReflection} />
        </>
      )}
      {scene === 'flower' && (
        <>
          <i className={styles.branch} />
          {Array.from({ length: 5 }, (_, index) => (
            <i className={styles.petal} key={index} />
          ))}
        </>
      )}
      {scene === 'boat' && (
        <i className={styles.boat}>
          <i className={styles.hull} />
          <i className={styles.canopy} />
          <i className={styles.wake} />
        </i>
      )}
    </div>
  );
}

function Slip({
  role,
  move,
  command,
  combo,
  followingPlayer,
  open,
}: {
  role: Turn['role'];
  command?: Command;
  move?: Turn;
  combo?: number;
  followingPlayer?: boolean;
  open: (result: VerseResult) => void;
}) {
  return (
    <section
      className={styles.seat}
      data-seat={role}
      data-reply={followingPlayer}
      aria-label={role === 'player' ? '玩家诗笺' : '诗境诗笺'}
    >
      <span className={styles.seatLabel}>
        <i aria-hidden="true" />
        {role === 'player' ? '你' : '诗境'}
      </span>
      {move ? (
        <article className={styles.slip}>
          {combo !== undefined && (
            <span className={styles.combo} key={combo} aria-hidden="true">
              ×{combo}
            </span>
          )}
          <p className={styles.verse}>
            <VerseLines text={move.result.verse[0]} command={command} />
          </p>
          <button className={styles.attribution} type="button" onClick={() => open(move.result)}>
            {move.result.verse[1]}《{move.result.verse[2]}》
          </button>
        </article>
      ) : (
        <div className={styles.emptySlip}>{role === 'player' ? '等你递来第一笺' : '等候回笺'}</div>
      )}
    </section>
  );
}

export function Feihualing() {
  const preferences = usePreferences();
  const { value } = preferences;
  const round = useRound(value.motion);
  const { command, moves, correct, id, input, busy, hint, hintLevel, notice, scene, stamp } = round;
  const [panel, setPanel] = useState<Panel>();
  const historyPosition = useRef<number>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLElement>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    function fitKeyboard() {
      if (!viewport || !page.current) return;
      if (viewport.scale === 1 && viewport.height < window.innerHeight - 40) {
        page.current.style.setProperty('--fly-viewport', Math.floor(viewport.height) + 'px');
      } else {
        page.current.style.removeProperty('--fly-viewport');
      }
    }
    fitKeyboard();
    viewport.addEventListener('resize', fitKeyboard);
    return () => viewport.removeEventListener('resize', fitKeyboard);
  }, []);

  useEffect(() => {
    historyPosition.current = undefined;
    if (id) heading.current?.focus({ preventScroll: true });
  }, [id]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    round.answer();
  }

  const seats = (['opponent', 'player'] as const)
    .map((role) => {
      const index = moves.findLastIndex((move) => move.role === role);
      const move = moves[index];
      return {
        role,
        index,
        order: index < 0 ? moves.length : index,
        move: move?.role === role ? move : undefined,
      };
    })
    .sort((a, b) => a.order - b.order);
  const showHistory = panel?.kind === 'history' || (panel?.kind === 'source' && panel.fromHistory);

  return (
    <main
      className={styles.page}
      lang="zh-CN"
      ref={page}
      data-motion={value.motion ? 'on' : 'off'}
      data-verse-size={value.verseSize}
    >
      {!command ? (
        <section className={styles.scroll} data-opening aria-labelledby="fly-title">
          <div className={styles.landscape} aria-hidden="true" />
          <button
            type="button"
            className={styles.openSettings}
            onClick={() => setPanel({ kind: 'settings' })}
          >
            设置
          </button>
          <div className={styles.opening}>
            <h1 id="fly-title" tabIndex={-1} ref={heading}>
              飞花令
            </h1>
            <p className={styles.instructions}>
              选一个字，与诗境轮流接诗。同一句诗在本局只用一次。
            </p>
            <Picker choose={round.start} busy={busy === 'start'} error={round.openError} />
          </div>
        </section>
      ) : (
        <section className={styles.scroll} aria-labelledby="game-title">
          <header className={styles.gameHeader}>
            <div className={styles.heading}>
              <span className={styles.seal} aria-hidden="true">
                {command}
              </span>
              <div>
                <h1 id="game-title" tabIndex={-1} ref={heading}>
                  {command}字令
                </h1>
                <p role="status">
                  已接对 <b>{correct}</b> 句
                </p>
              </div>
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.quiet} onClick={round.leave}>
                换令
              </button>
              <button
                type="button"
                className={styles.quiet}
                onClick={() => round.start(command)}
                disabled={busy === 'start'}
              >
                重开
              </button>
              <button
                type="button"
                className={styles.historyButton}
                onClick={() => setPanel({ kind: 'history' })}
              >
                诗录
              </button>
            </div>
          </header>

          <div className={styles.tabletop}>
            <div className={styles.landscape} aria-hidden="true" />
            {value.motion && scene && <SceneMotion scene={scene} key={id} />}
            <div className={styles.seats}>
              {seats.map(({ role, move, index }) => (
                <Slip
                  key={role + '-' + index}
                  role={role}
                  command={value.highlight ? command : undefined}
                  move={move}
                  combo={role === 'player' && correct > 0 ? correct : undefined}
                  followingPlayer={
                    role === 'opponent' && stamp !== undefined && index === moves.length - 1
                  }
                  open={(result) => setPanel({ kind: 'source', result, fromHistory: false })}
                />
              ))}
            </div>
          </div>

          <form className={styles.composer} onSubmit={submit}>
            {hint && (
              <p className={styles.hint} role="status">
                <span>
                  {hint.author}《{hint.title}》
                </span>
                {hint.masked && <strong>{hint.masked}</strong>}
              </p>
            )}
            <p id="fly-notice" role="status" className={styles.notice} data-error={notice?.error}>
              {notice?.message ?? (busy === 'start' ? '正在重开本令…' : '')}
            </p>
            <div className={styles.inputRow}>
              <label className={styles.srOnly} htmlFor="fly-verse">
                输入诗句
              </label>
              <input
                id="fly-verse"
                type="text"
                maxLength={answerLimit}
                placeholder={'写一句含「' + command + '」的诗词'}
                value={input}
                onChange={(event) => round.setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && event.nativeEvent.isComposing)
                    event.preventDefault();
                }}
                aria-describedby="fly-notice"
                autoComplete="off"
                enterKeyHint="send"
                readOnly={busy === 'answer' || busy === 'start'}
              />
              <button
                type="submit"
                className={styles.primary}
                disabled={Boolean(busy) || !input.trim()}
              >
                {busy === 'answer' ? '核验中…' : '递诗'}
              </button>
            </div>
            <div className={styles.options}>
              <button
                type="button"
                className={styles.quiet}
                onClick={round.reveal}
                disabled={Boolean(busy) || hintLevel === 2}
              >
                {hintLevel === 0 ? '提示出处' : '再提示字句'}
              </button>
              <button
                type="button"
                className={styles.quiet}
                onClick={round.pass}
                disabled={Boolean(busy)}
              >
                跳过
              </button>
              <button
                type="button"
                className={styles.optionsSettings}
                onClick={() => setPanel({ kind: 'settings' })}
              >
                设置
              </button>
            </div>
          </form>
        </section>
      )}

      {panel && (
        <Drawer
          name={
            panel.kind === 'settings'
              ? '飞花令设置'
              : panel.kind === 'history'
                ? '本局诗录'
                : '诗句出处'
          }
          close={() => setPanel(undefined)}
          back={
            panel.kind === 'source' && panel.fromHistory
              ? () => setPanel({ kind: 'history' })
              : undefined
          }
        >
          {panel.kind === 'settings' && <PreferencesPanel {...preferences} />}
          {showHistory && (
            <History
              moves={moves}
              shown={panel.kind === 'history'}
              position={historyPosition}
              showSource={(result) => setPanel({ kind: 'source', result, fromHistory: true })}
            />
          )}
          {panel.kind === 'source' && (
            <PoemDetail key={panel.result.verse.join('\n')} result={panel.result} />
          )}
        </Drawer>
      )}
    </main>
  );
}
