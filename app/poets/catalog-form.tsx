'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useTransition, type ReactNode } from 'react';

export function CatalogForm({ children, className }: { children: ReactNode; className: string }) {
  const router = useRouter();
  const [searching, start] = useTransition();
  useEffect(() => {
    if (location.hash === '#matches') {
      const results = document.getElementById('matches');
      results?.focus({ preventScroll: true });
      results?.scrollIntoView({ block: 'start' });
    }
  }, [searching]);
  return (
    <form
      className={className}
      action="/poets#matches"
      aria-busy={searching}
      onSubmit={(event) => {
        event.preventDefault();
        const params = new URLSearchParams();
        for (const [name, value] of new FormData(event.currentTarget)) {
          if (typeof value === 'string' && value.trim() && !(name === 'field' && value === 'all'))
            params.set(name, value.trim());
        }
        start(() => router.push('/poets?' + params + '#matches'));
      }}
    >
      {children}
      {searching && <span role="status">正在检索…</span>}
    </form>
  );
}
