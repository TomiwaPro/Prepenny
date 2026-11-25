'use client';

// The undo bar after every change (brief Part 3, principle 4; ARCHITECTURE.md
// 4.5): "Rent changed for this and all later ones. Undo". Screen readers
// hear it when it appears: the bar is its own live region, or sits in one
// that's always there (`announce={false}`), which screen readers hear more
// reliably. Without `onUndo` it's a message only, such as "Change undone.".
//
// With very large text the bar shows shorter words, such as "Rent changed.",
// so the bar and the navigation never cover half the screen (D284). When
// even those would, as with a long name at 200% text on a small phone, it
// says "Change made." instead (step 4o, D708).

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { strings } from '../strings/en-GB.ts';
import styles from './UndoBar.module.css';

/**
 * The screen is short for its text size: fewer than 30 lines of text tall.
 * That's 200% text on any phone, and 150% on a small one; it also catches a
 * page zoomed in, which makes the screen fewer CSS pixels tall.
 */
export function isShortForItsText(): boolean {
  if (typeof window === 'undefined') return false;
  const line = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(line) && line > 0 && window.innerHeight < 30 * line;
}

function onResize(callback: () => void) {
  window.addEventListener('resize', callback);
  return () => window.removeEventListener('resize', callback);
}

export interface UndoBarProps {
  readonly message: string;
  /** Shorter words for very large text (D284). The same as `message` when that's short already. */
  readonly short?: string;
  readonly onUndo?: () => void;
  /** Floating above the navigation (the default), or in the page's flow. */
  readonly placement?: 'floating' | 'inline';
  /** False when it sits inside a live region that's always on the page. */
  readonly announce?: boolean;
}

export function UndoBar({
  message,
  short = message,
  onUndo,
  placement = 'floating',
  announce = true,
}: UndoBarProps) {
  const shortWords = useSyncExternalStore(onResize, isShortForItsText, () => false);
  const bar = useRef<HTMLDivElement>(null);
  // Whether the shorter words still cover half the screen with what's under
  // the bar: worked out after each drawing, and again whenever the screen or
  // its text size changes, starting from the shorter words each time.
  const [tooTall, setTooTall] = useState(false);
  const [size, setSize] = useState(0);
  useLayoutEffect(() => {
    const again = () => {
      setTooTall(false);
      setSize((one) => one + 1);
    };
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again on each resize.
  useLayoutEffect(() => {
    const element = bar.current;
    if (element === null || !shortWords || tooTall || onUndo === undefined) return;
    // The top of whatever sits above the navigation with the bar, such as
    // the update note, or the bar's own.
    const together = element.closest('[data-bottom-notes]');
    const tops = [
      element.getBoundingClientRect().top,
      ...[...(together?.querySelectorAll('[data-update-note]') ?? [])].map(
        (one) => one.getBoundingClientRect().top,
      ),
    ];
    if ((window.innerHeight - Math.min(...tops)) * 2 >= window.innerHeight) {
      setTooTall(true);
    }
  }, [shortWords, tooTall, onUndo, size, short]);
  const words = !shortWords ? message : tooTall ? strings.undo.short.made : short;
  return (
    <div
      ref={bar}
      className={`${styles.bar} ${placement === 'floating' ? styles.floating : ''}`}
      role={announce ? 'status' : undefined}
      data-testid="undo-bar"
      data-undo-bar={placement}
      data-words={message}
    >
      <p className={styles.message} tabIndex={-1} data-undo-message>
        {words}
      </p>
      {onUndo === undefined ? null : (
        <button type="button" className={styles.undo} onClick={onUndo}>
          {strings.undo.undo}
        </button>
      )}
    </div>
  );
}
