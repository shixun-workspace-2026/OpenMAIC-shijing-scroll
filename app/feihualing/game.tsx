'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import {
  answerLimit,
  commonCommands,
  extraCommands,
  parseCommand,
  roundLimit,
  type Command,
  type Hint,
  type HintLevel,
  type Turn,
  type TurnRequest,
  type TurnResponse,
  type VerseResult,
} from '@/lib/poetry/feihualing-shared';
import theme from '@/components/poetry/shijing-pages.module.css';
import styles from './game.module.css';

type Move = Turn | { role: 'pass'; round: number };
type Notice = { message: string; error?: boolean };

const subscribeReadiness = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

function TurnCard({ move }: { move: Move }) {
  if (move.role === 'pass') return <li className={styles.pass}>你跳过了这一轮</li>;
  const { role, result } = move;
  const [text, author, title] = result.verse;
  const source = result.source?.startsWith('https://') ? result.source : undefined;
  return (
    <li className={styles.turn} data-player={role === 'player'}>
      <span className={styles.speaker}>{role === 'player' ? '你' : '诗境'}</span>
      <div className={styles.turnText}>
        <p className={styles.verse}>{text}</p>
        <p className={styles.attribution}>
          {source ? (
            <a href={source} target="_blank" rel="noreferrer" title="查看出处">
              {author}《{title}》
            </a>
          ) : (
            <>
              {author}《{title}》
            </>
          )}
        </p>
      </div>
    </li>
  );
}

export function Feihualing({ opening }: { opening: VerseResult }) {
  const ready = useSyncExternalStore(subscribeReadiness, clientReady, serverReady);
  const [command, setCommand] = useState<Command>('月');
  const [customCommand, setCustomCommand] = useState('');
  const [commandError, setCommandError] = useState('');
  const [totalRounds, setTotalRounds] = useState(roundLimit);
  const [moves, setMoves] = useState<Move[]>([{ role: 'opponent', result: opening }]);
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const [hint, setHint] = useState<Hint>();
  const [hintLevel, setHintLevel] = useState<HintLevel | 0>(0);
  const [busy, setBusy] = useState<TurnRequest['action']>();
  const activeRequest = useRef<AbortController>(null);

  const log = useRef<HTMLOListElement>(null);
  const rounds = moves.filter((move) => move.role !== 'opponent').length;
  const correct = moves.filter((move) => move.role === 'player').length;
  const done = moves.at(-1)?.role !== 'opponent';
  const locked = !ready || Boolean(busy);
  const used = moves.flatMap((move) => (move.role === 'pass' ? [] : [move.result.verse[0]]));

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    const list = log.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [moves]);

  async function send(
    request: Partial<Pick<TurnRequest, 'command' | 'input' | 'level'>> &
      Pick<TurnRequest, 'action'>,
    apply: (result: Exclude<TurnResponse, { status: 'error' }>) => void,
    reportError = (message: string) => setNotice({ message, error: true }),
  ) {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setNotice(undefined);
    setBusy(request.action);
    try {
      const payload: TurnRequest = {
        command,
        used: request.action === 'start' ? [] : used,
        round: request.action === 'start' ? 0 : rounds,
        ...request,
      };
      const response = await fetch('/api/feihualing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const responseBody = (await response.json()) as TurnResponse;
      if (controller.signal.aborted) return;
      if (responseBody.status === 'error') {
        reportError(responseBody.message);
      } else if (!response.ok) {
        reportError('暂时无法接句，请重试。');
      } else {
        apply(responseBody);
      }
    } catch {
      if (!controller.signal.aborted) reportError('连接未完成，请重试。');
    } finally {
      if (controller === activeRequest.current) {
        activeRequest.current = null;
        if (!controller.signal.aborted) setBusy(undefined);
      }
    }
  }

  function clearComposer() {
    setInput('');
    setHint(undefined);
    setHintLevel(0);
  }

  function choose(next: Command, reportError?: (message: string) => void) {
    setCommandError('');
    void send(
      { action: 'start', command: next },
      (result) => {
        if (result.status !== 'start') return;
        setCommand(result.command);
        setTotalRounds(result.totalRounds);
        setMoves([{ role: 'opponent', result: result.reply }]);
        clearComposer();
        const message = `已开启「${result.command}」字令。`;
        setNotice({
          message:
            result.totalRounds < roundLimit
              ? `${message}该令字的收录诗句较少，本局共 ${result.totalRounds} 轮。`
              : message,
        });
      },
      reportError,
    );
  }

  function chooseCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = parseCommand(customCommand);
    if (!next) {
      setCommandError('请输入一个汉字作为令字。');
      return;
    }
    choose(next, setCommandError);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!input.trim() || done) return;
    void send({ action: 'answer', input }, (result) => {
      if (result.status !== 'answer') return;
      setMoves((previous) => [
        ...previous,
        { role: 'player', result: result.result },
        ...(result.reply ? [{ role: 'opponent' as const, result: result.reply }] : []),
      ]);
      clearComposer();
      setNotice({ message: result.reply ? '接对了。' : '接对了，本局完成。' });
    });
  }

  function pass() {
    void send({ action: 'pass' }, (result) => {
      if (result.status !== 'pass') return;
      setMoves((previous) => [
        ...previous,
        { role: 'pass', round: rounds + 1 },
        ...(result.reply ? [{ role: 'opponent' as const, result: result.reply }] : []),
      ]);
      clearComposer();
      setNotice({
        message: result.reply ? '已跳过，请接下一句。' : '已跳过，本局完成。',
      });
    });
  }

  function reveal() {
    const level = hintLevel === 0 ? 1 : 2;
    void send({ action: 'hint', level }, (result) => {
      if (result.status !== 'hint') return;
      setHint(result.hint);
      setHintLevel(level);
    });
  }

  function commandButton(key: Command) {
    return (
      <button
        type="button"
        key={key}
        className={styles.command}
        aria-pressed={key === command}
        disabled={locked}
        onClick={() => {
          if (key !== command || done) choose(key);
        }}
      >
        {key}
      </button>
    );
  }

  return (
    <main className={theme.page} lang="zh-CN">
      <div className={theme.wrap}>
        <header className={theme.heading}>
          <h1 className={theme.title}>飞花令</h1>
          <p className={theme.intro}>
            选一个字，和诗境轮流说出含这个字的诗句。同一句在一局里只能用一次。
          </p>
        </header>
        <div className={styles.board}>
          <section className={styles.selector} aria-labelledby="choose-character">
            <h2 id="choose-character">选令字</h2>
            <form className={styles.custom} onSubmit={chooseCustom}>
              <label htmlFor="custom-command">自选令字</label>
              <div className={styles.customRow}>
                <input
                  id="custom-command"
                  className={theme.input}
                  type="text"
                  placeholder="如「梅」"
                  autoComplete="off"
                  enterKeyHint="go"
                  maxLength={16}
                  value={customCommand}
                  disabled={locked}
                  aria-invalid={!!commandError}
                  aria-describedby={commandError ? 'custom-command-error' : undefined}
                  onChange={(event) => {
                    setCustomCommand(event.target.value);
                    setCommandError('');
                  }}
                />
                <button type="submit" className={theme.button} disabled={locked}>
                  {busy === 'start' ? '开局中…' : '开局'}
                </button>
              </div>
              {commandError && (
                <p id="custom-command-error" role="status" className={styles.commandError}>
                  {commandError}
                </p>
              )}
            </form>
            <div className={styles.keys} aria-label="常用令字">
              {commonCommands.map(commandButton)}
            </div>
            <details className={styles.more}>
              <summary>更多令字</summary>
              <div className={styles.keys} aria-label="进阶令字">
                {extraCommands.map(commandButton)}
              </div>
            </details>
          </section>
          <section className={styles.arena} aria-labelledby="active-command" aria-busy={locked}>
            <header className={styles.gameHeader}>
              <div className={styles.gameTitle}>
                <span className={styles.seal} aria-hidden="true">
                  {command}
                </span>
                <div>
                  <h2 id="active-command">「{command}」字令</h2>
                  <p>
                    {done ? '本局结束' : `第 ${rounds + 1} / ${totalRounds} 轮`} · 已接对 {correct}{' '}
                    句
                  </p>
                </div>
              </div>
              <button
                type="button"
                className={theme.chip}
                disabled={locked}
                onClick={() => choose(command)}
              >
                重开
              </button>
            </header>
            <ol ref={log} className={styles.log} aria-label="接句记录" tabIndex={0}>
              {moves.map((move, index) => (
                <TurnCard key={index} move={move} />
              ))}
            </ol>
            {done ? (
              <div className={styles.end}>
                <p>
                  {correct === roundLimit
                    ? '五轮全接对。'
                    : `本局接对 ${correct} 句，跳过 ${rounds - correct} 轮。`}
                  {rounds < totalRounds && ' 当前令字的可接诗句已用完。'}
                </p>
                <button
                  type="button"
                  className={theme.button}
                  disabled={locked}
                  onClick={() => choose(command)}
                >
                  再来一局
                </button>
              </div>
            ) : (
              <form className={styles.composer} onSubmit={submit}>
                <label htmlFor="fly-verse">轮到你了</label>
                <div className={styles.answerRow}>
                  <input
                    id="fly-verse"
                    className={theme.input}
                    type="text"
                    maxLength={answerLimit}
                    placeholder={`输入含「${command}」的诗句`}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && event.nativeEvent.isComposing)
                        event.preventDefault();
                    }}
                    aria-describedby="fly-notice"
                    autoComplete="off"
                    enterKeyHint="send"
                    readOnly={!ready || busy === 'answer'}
                  />
                  <button type="submit" className={theme.button} disabled={locked || !input.trim()}>
                    {busy === 'answer' ? '校验中…' : '接一句'}
                  </button>
                </div>
                <div className={styles.options}>
                  <button
                    type="button"
                    className={theme.chip}
                    onClick={reveal}
                    disabled={locked || hintLevel === 2}
                  >
                    {hintLevel === 0 ? '提示出处' : '再提示字句'}
                  </button>
                  <button type="button" className={theme.chip} onClick={pass} disabled={locked}>
                    跳过本轮
                  </button>
                </div>
                {hint && (
                  <p className={styles.hint} role="status">
                    想一想{' '}
                    <strong>
                      {hint.author}《{hint.title}》
                    </strong>
                    {hint.masked && <span className={styles.masked}>{hint.masked}</span>}
                  </p>
                )}
              </form>
            )}
            <p
              id="fly-notice"
              role="status"
              aria-live="polite"
              className={styles.notice}
              data-error={notice?.error}
            >
              {notice?.message ??
                (!ready
                  ? '正在准备飞花令…'
                  : !done && '可接一句或连续的上下句，支持简繁体与标点。')}
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
