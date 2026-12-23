import styles from '../poets.module.css';

export default function PoetDetailLoading() {
  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <div className={styles.container} style={{ paddingTop: 48 }}>
        <div className={styles.stateBox} role="status" aria-live="polite">
          <p className={styles.subtitle} style={{ margin: 0 }}>
            正在展阅诗人小传与馆藏诗卷…
          </p>
        </div>
      </div>
    </main>
  );
}
