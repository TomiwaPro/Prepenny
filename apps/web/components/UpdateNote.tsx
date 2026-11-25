'use client';

// "PrePenny has been updated. Tap to reload." (D202): a small note at the
// bottom as soon as PrePenny knows a newer version is live (lib/update.ts).
// PrePenny loads the new version by itself at the first safe moment, once
// it's on the phone; a tap loads it straight away. A tap before it's on the
// phone, which can take minutes on a weak signal, says it's being fetched,
// and it opens by itself once it is (step 4h, D594).

import { useLayoutEffect, useSyncExternalStore } from 'react';
import { measureBottomNotes } from '../lib/bottom-notes.ts';
import { loadNewVersion, useUpdateState } from '../lib/update.ts';
import { strings } from '../strings/en-GB.ts';
import { usePlanActions } from './PlanProvider.tsx';
import { isShortForItsText } from './UndoBar.tsx';
import styles from './UpdateNote.module.css';

function onResize(callback: () => void) {
  window.addEventListener('resize', callback);
  return () => window.removeEventListener('resize', callback);
}

/**
 * The note, inside a live region that's always there, so screen readers hear
 * it appear, and hear it change after a tap.
 */
export function UpdateNote() {
  const state = useUpdateState();
  const { lastChange } = usePlanActions();
  const veryLarge = useSyncExternalStore(onResize, isShortForItsText, () => false);
  // The room under the page follows the note as soon as it's drawn (D708).
  useLayoutEffect(measureBottomNotes);
  // With very large text there's room for one note above the navigation, so
  // this one waits while the undo bar shows, and comes back once it's gone:
  // the bar is about what was just done, and PrePenny loads the new version
  // by itself at the first safe moment anyway (step 4o, D708).
  const waiting = veryLarge && lastChange !== null;
  return (
    <div role="status">
      {waiting ? null : state === 'found' ? (
        <button
          type="button"
          className={styles.note}
          data-testid="update-note"
          data-update-note
          onClick={loadNewVersion}
        >
          {strings.banners.updated}
        </button>
      ) : state === 'getting' ? (
        <p className={styles.note} data-testid="update-note" data-update-note>
          {strings.banners.gettingNewVersion}
        </p>
      ) : null}
    </div>
  );
}
