'use client';
import { useRef, useState, type ReactElement } from 'react';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import styles from './sentence-actions.module.css';

export function SentenceActions({
  children,
  label,
  onExcerpt,
  jump,
  count = 0,
}: {
  children: ReactElement;
  label: string;
  onExcerpt: () => void;
  jump?: { label: string; onSelect: () => void };
  count?: number;
}) {
  const [open, setOpen] = useState(false);
  const restoreFocus = useRef(true);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        asChild
        onClick={(event) => {
          const selection = window.getSelection();
          if (
            selection &&
            !selection.isCollapsed &&
            selection.anchorNode &&
            selection.focusNode &&
            (event.currentTarget.contains(selection.anchorNode) ||
              event.currentTarget.contains(selection.focusNode))
          ) {
            event.preventDefault();
            return;
          }
          restoreFocus.current = true;
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            restoreFocus.current = true;
            setOpen(true);
          }
        }}
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        className={styles.menu}
        align="start"
        sideOffset={5}
        aria-label={label}
        style={{ width: 'max-content', maxWidth: 'calc(100vw - 24px)', padding: 6 }}
        onCloseAutoFocus={(event) => {
          if (!restoreFocus.current) event.preventDefault();
        }}
      >
        <button
          type="button"
          onClick={() => {
            restoreFocus.current = false;
            setOpen(false);
            onExcerpt();
          }}
        >
          摘录到札记
        </button>
        {jump && (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              jump.onSelect();
            }}
          >
            {jump.label}
          </button>
        )}
        {count > 0 && <small>已收入札记 {count} 处</small>}
      </PopoverContent>
    </Popover>
  );
}
