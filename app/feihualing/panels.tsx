'use client';

import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  commonCommands,
  extraCommands,
  parseCommand,
  type Command,
  type VerseResult,
} from '@/lib/poetry/feihualing-shared';
import type { LibraryPoem, PoetrySearchResult } from '@/lib/poetry/library-types';
import type { Move } from './use-round';
import styles from './game.module.css';

export function Picker({
  choose,
  busy,
  error,
}: {
  choose: (word: Command) => void;
  busy: boolean;
  error?: string;
}) {
  const [custom, setCustom] = useState('');
  const [invalid, setInvalid] = useState('');
  const message = invalid || error;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const word = parseCommand(custom);
    if (word) choose(word);
    else setInvalid('请输入一个汉字作为令字。');
  }

  function words(list: readonly string[]) {
    return list.map((word) => (
      <button
        key={word}
        type="button"
        className={styles.word}
        disabled={busy}
        aria-label={'开「' + word + '」字令'}
        onClick={() => {
          setInvalid('');
          choose(word);
        }}
      >
        {word}
      </button>
    ));
  }

  return (
    <div className={styles.picker}>
      <div className={styles.words} aria-label="常用令字">
        {words(commonCommands)}
      </div>
      <details className={styles.more}>
        <summary>更多令字</summary>
        <div className={styles.words} aria-label="更多令字">
          {words(extraCommands)}
        </div>
      </details>
      <form onSubmit={submit} className={styles.inputRow}>
        <label className={styles.srOnly} htmlFor="custom-command">
          自选令字
        </label>
        <input
          id="custom-command"
          type="text"
          maxLength={16}
          enterKeyHint="go"
          autoComplete="off"
          value={custom}
          placeholder="自选一个汉字"
          aria-describedby="pick-notice"
          aria-invalid={Boolean(invalid)}
          onChange={(event) => {
            setCustom(event.target.value);
            setInvalid('');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault();
          }}
        />
        <button type="submit" className={styles.primary} disabled={busy}>
          开令
        </button>
      </form>
      <p id="pick-notice" className={styles.notice} role="status" data-error={Boolean(message)}>
        {busy ? '正在开令…' : message}
      </p>
    </div>
  );
}

export function Drawer({
  name,
  close,
  back,
  children,
}: {
  name: string;
  close: () => void;
  back?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [name]);

  function dismiss() {
    ref.current?.close();
    close();
  }

  return (
    <dialog
      className={styles.drawer}
      ref={ref}
      aria-labelledby="fly-drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div className={styles.drawerShell}>
        <header className={styles.drawerHeading}>
          <h2 id="fly-drawer-title" ref={heading} tabIndex={-1}>
            {name}
          </h2>
          <div className={styles.drawerActions}>
            {back && (
              <button type="button" className={styles.quiet} onClick={back}>
                返回诗录
              </button>
            )}
            <button type="button" className={styles.quiet} onClick={dismiss}>
              关闭
            </button>
          </div>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function VerseLines({ text, command }: { text: string; command?: Command }) {
  const lines = text.match(/[^，。！？；,.!?;]+[，。！？；,.!?;]*/gu) ?? [text];
  return (
    <>
      {lines.map((line, index) => (
        <span key={index}>
          {command
            ? line.split(command).map((part, partIndex) => (
                <Fragment key={partIndex}>
                  {partIndex > 0 && <mark className={styles.inkCharacter}>{command}</mark>}
                  {part}
                </Fragment>
              ))
            : line}
        </span>
      ))}
    </>
  );
}

export function PoemDetail({ result }: { result: VerseResult }) {
  const [excerpt, author, title] = result.verse;
  const [state, setState] = useState<{ poem?: LibraryPoem; loaded: boolean }>({ loaded: false });

  useEffect(() => {
    const controller = new AbortController();
    const compact = (value: string) => value.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '');
    const query = new URLSearchParams({ q: author + ' ' + title });

    async function load() {
      try {
        const search = await fetch('/api/poetry?' + query, { signal: controller.signal });
        if (!search.ok) return;
        const { poems } = (await search.json()) as PoetrySearchResult;
        const candidates = poems
          .filter(
            (item) =>
              compact(item.title) === compact(title) && compact(item.author) === compact(author),
          )
          .sort(
            (a, b) =>
              Number(compact(b.preview).includes(compact(excerpt))) -
              Number(compact(a.preview).includes(compact(excerpt))),
          );
        for (const item of candidates.slice(0, 4)) {
          const response = await fetch('/api/poetry?id=' + encodeURIComponent(item.id), {
            signal: controller.signal,
          });
          if (!response.ok) continue;
          const { poem } = (await response.json()) as { poem: LibraryPoem };
          if (compact(poem.paragraphs.join('')).includes(compact(excerpt))) {
            if (!controller.signal.aborted) setState({ poem, loaded: true });
            return;
          }
        }
      } catch {
        // Keep the verified excerpt and its original attribution if the full text is unavailable.
      } finally {
        if (!controller.signal.aborted) setState((current) => ({ ...current, loaded: true }));
      }
    }

    void load();
    return () => controller.abort();
  }, [author, excerpt, title]);

  const source = result.source?.startsWith('https://') ? result.source : state.poem?.sourceUrl;

  return (
    <div className={styles.drawerBody}>
      <h3 className={styles.poemTitle}>{title}</h3>
      <p className={styles.credit}>{author}</p>
      <p className={styles.detailVerse}>
        {state.poem ? (
          state.poem.paragraphs.map((line, index) => <span key={index}>{line}</span>)
        ) : (
          <VerseLines text={excerpt} />
        )}
      </p>
      {!state.poem && (
        <p role="status" className={styles.credit}>
          {state.loaded ? '显示本局核验的诗句片段。' : '正在查找同一版本的原文…'}
        </p>
      )}
      {source?.startsWith('https://') && (
        <a className={styles.sourceLink} href={source} target="_blank" rel="noreferrer">
          打开来源
        </a>
      )}
    </div>
  );
}

export function History({
  moves,
  shown,
  showSource,
  position,
}: {
  moves: readonly Move[];
  shown: boolean;
  showSource: (result: VerseResult) => void;
  position: { current: number | undefined };
}) {
  const element = useRef<HTMLDivElement>(null);
  const previousHeight = useRef<number>(null);
  const [count, setCount] = useState(48);
  const first = Math.max(0, moves.length - count);

  useLayoutEffect(() => {
    const list = element.current;
    if (!list || !shown) return;
    if (previousHeight.current !== null) {
      list.scrollTop = (position.current ?? 0) + list.scrollHeight - previousHeight.current;
      position.current = list.scrollTop;
      previousHeight.current = null;
    } else {
      list.scrollTop = position.current ?? list.scrollHeight;
    }
  }, [shown, count, position]);

  return (
    <div
      className={styles.drawerBody}
      hidden={!shown}
      ref={element}
      onScroll={(event) => {
        if (shown) position.current = event.currentTarget.scrollTop;
      }}
    >
      {first > 0 && (
        <button
          type="button"
          className={styles.quiet}
          onClick={() => {
            const list = element.current;
            if (list) {
              previousHeight.current = list.scrollHeight;
              position.current = list.scrollTop;
            }
            setCount((value) => value + 48);
          }}
        >
          查看更早的诗笺
        </button>
      )}
      {!moves.length && <p className={styles.credit}>本局还没有诗笺。</p>}
      <ol className={styles.history} start={first + 1} aria-label="本局诗录">
        {moves.slice(first).map((move, index) =>
          move.role === 'pass' ? (
            <li key={first + index} className={styles.historyPass}>
              你跳过了一句
            </li>
          ) : (
            <li key={first + index} className={styles.historyRow} data-role={move.role}>
              <span className={styles.historyWho}>{move.role === 'player' ? '你' : '诗境'}</span>
              <div>
                <p className={styles.historyVerse}>
                  <VerseLines text={move.result.verse[0]} />
                </p>
                <button
                  className={styles.attribution}
                  type="button"
                  onClick={() => showSource(move.result)}
                >
                  {move.result.verse[1]}《{move.result.verse[2]}》
                </button>
              </div>
            </li>
          ),
        )}
      </ol>
    </div>
  );
}
