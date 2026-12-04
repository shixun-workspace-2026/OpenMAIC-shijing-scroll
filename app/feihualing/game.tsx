'use client';
import { useState } from 'react';
import {
  availableVerses,
  commands,
  judgeVerse,
  type Command,
  type VerseRecord,
} from '@/lib/poetry/feihualing';
import styles from '@/components/poetry/shijing-pages.module.css';

type Turn = { speaker: '诗境' | '你'; verse: VerseRecord };
const rounds = 5;

export function Feihualing() {
  const [command, setCommand] = useState<Command>('月');
  const [turns, setTurns] = useState<Turn[]>([
    { speaker: '诗境', verse: availableVerses('月', [])[0] },
  ]);
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  const [hasHint, setHasHint] = useState(false);
  const number = turns.filter((turn) => turn.speaker === '你').length;
  const done = number >= rounds;
  const used = turns.map((turn) => turn.verse);
  const hint = availableVerses(command, used).at(-1);

  function choose(next: Command) {
    setCommand(next);
    setTurns([{ speaker: '诗境', verse: availableVerses(next, [])[0] }]);
    setNotice('');
    setInput('');
    setHasHint(false);
  }
  return (
    <main className={styles.page} lang="zh-CN">
      <div className={styles.wrap}>
        <h1 className={styles.title}>飞花令</h1>
        <p className={styles.intro}>选一个令字，和诗境轮流接句。每句须含令字，每局接五轮。</p>
        <div className={styles.actions} aria-label="令字">
          {commands.map((key) => (
            <button
              type="button"
              key={key}
              className={styles.chip}
              aria-pressed={key === command}
              onClick={() => choose(key)}
            >
              {key}
            </button>
          ))}
        </div>
        <section className={styles.panel}>
          <h2>
            「{command}」字令 · {number} / {rounds}
          </h2>
          <ol className={styles.log} aria-label="接句记录">
            {turns.map(({ speaker, verse: [text, author, title] }, i) => (
              <li key={i}>
                <p className={styles.verse}>{text}</p>
                <p className={styles.note}>
                  {speaker} · {author}《{title}》
                </p>
              </li>
            ))}
          </ol>
          {done ? (
            <button className={styles.button} type="button" onClick={() => choose(command)}>
              再来一轮
            </button>
          ) : (
            <form
              className={styles.actions}
              onSubmit={(event) => {
                event.preventDefault();
                const verdict = judgeVerse(command, input, used);
                if (!verdict.verse) {
                  setNotice(verdict.error ?? '请再试一次');
                  return;
                }
                const reply = availableVerses(command, [...used, verdict.verse])[0];
                setTurns([
                  ...turns,
                  { speaker: '你', verse: verdict.verse },
                  ...(reply && number < rounds - 1
                    ? [{ speaker: '诗境' as const, verse: reply }]
                    : []),
                ]);
                setInput('');
                setNotice(number === rounds - 1 ? '接完五轮，本局完成。' : '接对了。');
                setHasHint(false);
              }}
            >
              <input
                maxLength={48}
                className={styles.input}
                aria-label="输入诗句"
                placeholder={`输入一句含「${command}」字的原诗`}
                value={input}
                onChange={(event) => setInput(event.target.value)}
              />
              <button type="submit" className={styles.button} disabled={!input.trim()}>
                接一句
              </button>
              <button
                type="button"
                className={styles.chip}
                onClick={() => setHasHint(true)}
                disabled={hasHint || !hint}
              >
                提示
              </button>
            </form>
          )}
          {hasHint && hint && (
            <p className={styles.note}>
              试想一想{hint[1]}《{hint[2]}》里「{hint[0].slice(0, 2)}……」那一句。
            </p>
          )}
          <p role="status" className={styles.note}>
            {notice}
          </p>
        </section>
      </div>
    </main>
  );
}
