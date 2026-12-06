// Which example a pull request's preview shows (step 5b-2): Sam's, as
// always, or the payday example, so the owner can try the "It's payday"
// card on a phone. Kept on this phone only, and never in the live app.

import { isPreview } from './preview.ts';

const KEY = 'prepenny-preview-example';

/** True when this phone's preview shows the payday example in place of Sam's. */
export function showsPaydayExample(): boolean {
  if (!isPreview() || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(KEY) === 'payday';
  } catch {
    return false;
  }
}

/** Chooses the payday example (true) or Sam's (false), in a preview only. */
export function choosePaydayExample(payday: boolean): void {
  if (!isPreview() || typeof window === 'undefined') return;
  try {
    if (payday) window.localStorage.setItem(KEY, 'payday');
    else window.localStorage.removeItem(KEY);
  } catch {
    // No storage, for example in some private windows: Sam's example shows.
  }
}
