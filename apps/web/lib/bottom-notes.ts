// The room the undo bar and the update note take above the navigation (step
// 4o, D708). The page keeps exactly that much clear under its last line, and
// a control the keyboard moves to is scrolled clear of it, however long the
// bar's words and however large the text, so nothing is ever hidden under
// it (WCAG 2.4.11). Before step 4o the room was a guess, 8rem.

import { useCallback, useRef } from 'react';

/** The CSS variable on the page that holds the height, in pixels. */
export const BOTTOM_NOTES_VARIABLE = '--bottom-notes';

/** The element whose height is kept, while it's on the page. */
let measured: HTMLElement | null = null;

/**
 * Writes the height now. Called as soon as the undo bar or the update note
 * is drawn, before the browser does anything else, so a key pressed straight
 * after a change never finds the old room (step 4o, D708); the watcher below
 * catches every later change of size, such as larger text.
 */
export function measureBottomNotes(): void {
  if (measured === null) return;
  document.documentElement.style.setProperty(
    BOTTOM_NOTES_VARIABLE,
    `${measured.getBoundingClientRect().height}px`,
  );
}

/** Keeps the variable equal to the element's height while it's on the page. */
export function useBottomNotesHeight(): (element: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((element: HTMLElement | null) => {
    stop.current?.();
    stop.current = null;
    if (element === null || typeof ResizeObserver === 'undefined') return;
    measured = element;
    const observer = new ResizeObserver(measureBottomNotes);
    observer.observe(element);
    measureBottomNotes();
    stop.current = () => {
      observer.disconnect();
      if (measured === element) measured = null;
      document.documentElement.style.removeProperty(BOTTOM_NOTES_VARIABLE);
    };
  }, []);
}
