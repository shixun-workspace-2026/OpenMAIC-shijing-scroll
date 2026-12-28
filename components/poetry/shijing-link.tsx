'use client';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { usePoetryTurnPage } from './scroll-transition';
export function ShijingLink({
  href,
  verse,
  prefetch,
  ...rest
}: Omit<ComponentProps<typeof Link>, 'href' | 'onClick'> & { href: string; verse?: string }) {
  const turn = usePoetryTurnPage();
  return (
    <Link
      {...rest}
      data-poetry-turn=""
      href={href}
      prefetch={prefetch ?? true}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          (event.currentTarget.target && event.currentTarget.target !== '_self') ||
          event.currentTarget.hasAttribute('download') ||
          !href.startsWith('/') ||
          href.startsWith('//') ||
          event.button ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey ||
          href.startsWith('#')
        )
          return;
        event.preventDefault();
        turn(href, verse);
      }}
    />
  );
}
