// The room the undo bar and the update note take above the navigation (step
// 4o, D708). The page keeps exactly that much clear under its last line, and
// a control the keyboard moves to is scrolled clear of it, however long the
// bar's words and however large the text, so nothing is ever hidden under
// it (WCAG 2.4.11). Before step 4o the room was a guess, 8rem.

import { useCallback, useRef } from 'react';

/** The CSS variable on the page that holds the height, in pixels. */
export const BOTTOM_NOTES_VARIABLE = '--bottom-notes';

/** Keeps the variable equal to the element's height while it's on the page. */
export function useBottomNotesHeight(): (element: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((element: HTMLElement | null) => {
    stop.current?.();
    stop.current = null;
    if (element === null || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const write = () =>
      root.style.setProperty(BOTTOM_NOTES_VARIABLE, `${element.getBoundingClientRect().height}px`);
    const observer = new ResizeObserver(write);
    observer.observe(element);
    write();
    stop.current = () => {
      observer.disconnect();
      root.style.removeProperty(BOTTOM_NOTES_VARIABLE);
    };
  }, []);
}
