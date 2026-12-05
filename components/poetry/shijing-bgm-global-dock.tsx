'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ShijingBgmControl } from './shijing-bgm-control';
import styles from './shijing-bgm-control.module.css';

/**
 * Global fallback dock for Shijing BGM.
 *
 * Pages that already render an inline `<ShijingBgmControl />` in their top
 * header mark it with `data-shijing-bgm-control="inline"`. Whenever the active
 * route does not contain an inline control (e.g. plaza, poet biography pages,
 * admin panels, or any standalone route), this dock automatically reveals a
 * compact bottom-right pill so the user can always toggle or adjust BGM from
 * anywhere in the app.
 */
export function ShijingBgmGlobalDock() {
  const pathname = usePathname();
  const [hasInlineControl, setHasInlineControl] = useState(true);

  useEffect(() => {
    const sync = () => {
      const found = Boolean(document.querySelector('[data-shijing-bgm-control="inline"]'));
      setHasInlineControl(found);
    };

    const raf = window.requestAnimationFrame(sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-shijing-bgm-control'],
    });

    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [pathname]);

  if (hasInlineControl) return null;

  return (
    <div className={styles.globalDock}>
      <ShijingBgmControl compact popDirection="up" dockMode="floating" />
    </div>
  );
}
