'use client';

// An account that never has a plan, signed in on PrePenny's app: support's
// own (step 4j, D640), or an organisation's sign-in (step 5d, D877). While
// it's signed in on a phone the app shows only a line saying so
// (components/NoPlanAccountScreen.tsx), with no setup and no plan. This
// phone remembers which it is, so the line shows at once each time PrePenny
// opens; the database says so when the account signs in, and in every hello
// after (supabase/migrations, steps 4j and 5d). Signing out forgets it.

import { useSyncExternalStore } from 'react';

export type NoPlanAccount = 'support' | 'organisation';

const KEY = 'prepenny-support-account';
/** What's kept for each: support's was "yes" before there were organisations. */
const KEPT: Record<NoPlanAccount, string> = { support: 'yes', organisation: 'organisation' };
const listeners = new Set<() => void>();

function read(): NoPlanAccount | null {
  try {
    const kept = localStorage.getItem(KEY);
    if (kept === null) return null;
    return kept === KEPT.organisation ? 'organisation' : 'support';
  } catch {
    return null;
  }
}

/** Which account with no plan this phone is signed in to, or null for a person's own. */
export function noPlanAccountHere(): NoPlanAccount | null {
  return read();
}

export function setNoPlanAccountHere(here: NoPlanAccount | null): void {
  if (read() === here) return;
  try {
    if (here !== null) localStorage.setItem(KEY, KEPT[here]);
    else localStorage.removeItem(KEY);
  } catch {
    // A browser that keeps nothing: the database says so again next time.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab signing in or out.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Which account with no plan this phone is signed in to, kept up to date. */
export function useNoPlanAccountHere(): NoPlanAccount | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
