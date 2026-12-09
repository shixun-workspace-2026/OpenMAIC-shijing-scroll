'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ShijingBgmControl } from './shijing-bgm-control';
import { useShijingBgmDuck } from './shijing-bgm-provider';
import styles from './shijing-bgm-control.module.css';

/**
 * Global fallback dock for Shijing BGM.
 *
 * Pages that already render an inline `<ShijingBgmControl />` in their top
 * header mark it with `data-shijing-bgm-control="inline"`. Whenever the active
 * route does not contain an inline control (e.g. plaza, poet biography pages,
 * or standalone routes), this dock automatically reveals a compact bottom-right
 * pill. On `/admin/*` management pages, BGM is silenced and the dock is hidden.
 */
export function ShijingBgmGlobalDock() {
  const pathname = usePathname();
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');
  const [hasInlineControl, setHasInlineControl] = useState(true);

  useShijingBgmDuck('admin-route', isAdminRoute);

  useEffect(() => {
    if (isAdminRoute) return;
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
  }, [pathname, isAdminRoute]);

  if (isAdminRoute || hasInlineControl) return null;

  return (
    <div className={styles.globalDock}>
      <ShijingBgmControl compact popDirection="up" dockMode="floating" />
    </div>
  );
}
