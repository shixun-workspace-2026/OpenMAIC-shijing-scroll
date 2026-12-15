'use client';

import { useEffect, useState } from 'react';
import styles from './game.module.css';

const storageKey = 'shijing.feihualing.display';

interface Preferences {
  motion: boolean;
  verseSize: 'regular' | 'large';
  highlight: boolean;
}

const defaults: Preferences = { motion: true, verseSize: 'regular', highlight: true };

function readPreferences(): Preferences {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(storageKey) ?? '{}',
    ) as Partial<Preferences> | null;
    return {
      motion: stored?.motion !== false,
      verseSize: stored?.verseSize === 'large' ? 'large' : 'regular',
      highlight: stored?.highlight !== false,
    };
  } catch {
    return defaults;
  }
}

export function usePreferences() {
  const [value, setValue] = useState(defaults);
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    setValue(readPreferences());
  }, []);

  function update(next: Preferences) {
    setValue(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }

  return { value, update, saved };
}

export function PreferencesPanel({ value, update, saved }: ReturnType<typeof usePreferences>) {
  return (
    <div className={styles.drawerBody}>
      <fieldset className={styles.preferenceSize}>
        <legend>诗句字号</legend>
        <div className={styles.preferenceChoices}>
          <label>
            <input
              type="radio"
              name="fly-verse-size"
              value="regular"
              checked={value.verseSize === 'regular'}
              onChange={() => update({ ...value, verseSize: 'regular' })}
            />{' '}
            标准
          </label>
          <label>
            <input
              type="radio"
              name="fly-verse-size"
              value="large"
              checked={value.verseSize === 'large'}
              onChange={() => update({ ...value, verseSize: 'large' })}
            />{' '}
            大字
          </label>
        </div>
      </fieldset>
      <label className={styles.preferenceRow}>
        <span>
          <b>令字点朱</b>
          <small>在诗笺上用朱砂色标出令字。</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={value.highlight}
          aria-label="令字点朱"
          onChange={(event) => update({ ...value, highlight: event.target.checked })}
        />
      </label>
      <label className={styles.preferenceRow}>
        <span>
          <b>画境动效</b>
          <small>控制入画和落笺动效。系统减少动态设置优先。</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={value.motion}
          aria-label="画境动效"
          onChange={(event) => update({ ...value, motion: event.target.checked })}
        />
      </label>
      <div className={styles.preferenceFooter}>
        <button type="button" className={styles.quiet} onClick={() => update(defaults)}>
          恢复默认
        </button>
        <small role="status">{saved ? '设置保存在当前浏览器' : '设置暂时只在本页生效'}</small>
      </div>
    </div>
  );
}
