'use client';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { usePoetryTurnPage } from './scroll-transition';
export function ShijingLink({
  href,
  verse,
  ...rest
}: Omit<ComponentProps<typeof Link>, 'href' | 'onClick'> & { href: string; verse?: string }) {
  const turn = usePoetryTurnPage();
  return (
    <Link
      {...rest}
      href={href}
      prefetch={false}
      onClick={(event) => {
        if (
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
