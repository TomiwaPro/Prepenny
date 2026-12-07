// Which example a pull request's preview shows (step 5b-2): Sam's, as
// always, the payday example, so the owner can try the "It's payday" card
// on a phone, or the pay-later example (step 5b-3), with three Klarna
// purchases. Kept on this phone only, and never in the live app.

import { isPreview } from './preview.ts';

const KEY = 'prepenny-preview-example';

/** The examples a preview can show in place of Sam's. */
export type PreviewExample = 'payday' | 'pay-later';

const EXAMPLES: readonly string[] = ['payday', 'pay-later'] satisfies readonly PreviewExample[];

/** The example this phone's preview shows in place of Sam's, or null for Sam's. */
export function previewExample(): PreviewExample | null {
  if (!isPreview() || typeof window === 'undefined') return null;
  try {
    const chosen = window.localStorage.getItem(KEY);
    return chosen !== null && EXAMPLES.includes(chosen) ? (chosen as PreviewExample) : null;
  } catch {
    return null;
  }
}

/** Chooses an example to show in place of Sam's, or Sam's (null), in a preview only. */
export function choosePreviewExample(example: PreviewExample | null): void {
  if (!isPreview() || typeof window === 'undefined') return;
  try {
    if (example === null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, example);
  } catch {
    // No storage, for example in some private windows: Sam's example shows.
  }
}
