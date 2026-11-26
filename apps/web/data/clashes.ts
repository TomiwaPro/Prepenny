'use client';

// The clashes and refused changes the person is told about (step 3d): kept
// on the phone until they've seen each one, oldest first, one at a time
// (VOICE.md). The words are made on the screen from the facts kept here,
// which come only from records this person can read (lib/clash.ts).

import { useSyncExternalStore } from 'react';
import { openDb, ownPlanOnPhone, type StoredClash } from './db.ts';

/** A clash to show, with whose change it was, as the screen says it. */
export interface ClashToShow extends StoredClash {
  /** The person's own other phone, or someone else in the plan with their nickname ('' when they have none). */
  readonly who:
    | { readonly kind: 'other-phone' }
    | {
        readonly kind: 'partner';
        readonly nickname: string;
        /**
         * Still in the plan, so they can still undo their change from
         * Activity (step 4l, question 15). True when this phone doesn't know.
         */
        readonly stillIn: boolean;
      };
}

/**
 * Nothing to show, always the same list, so a look that finds nothing is no
 * change for the screens (step 4p, D728).
 */
const NONE: readonly ClashToShow[] = [];

let showing: readonly ClashToShow[] = NONE;
const listeners = new Set<() => void>();
let looking: Promise<void> | null = null;
let lookAgain = false;

/** Reads the clashes not seen yet for the person's own plan, oldest first. */
async function look(): Promise<void> {
  const db = openDb();
  try {
    const own = await ownPlanOnPhone(db);
    const link = own === undefined ? undefined : await db.links.get(own.id);
    if (own === undefined || link === undefined) {
      showing = NONE;
      return;
    }
    const kept = await db.clashes.where('planId').equals(own.id).toArray();
    const waiting = kept.filter((one) => one.dismissed !== true);
    if (waiting.length === 0) {
      showing = NONE;
      return;
    }
    showing = waiting
      .sort((a, b) => a.at - b.at)
      .map((one) => ({
        ...one,
        who:
          one.facts.by === null || one.facts.by === link.personId
            ? { kind: 'other-phone' as const }
            : {
                kind: 'partner' as const,
                nickname: link.nicknames?.[one.facts.by] ?? '',
                stillIn: link.roles === undefined || one.facts.by in link.roles,
              },
      }));
  } catch {
    // No database: nothing to tell.
    showing = NONE;
  } finally {
    db.close();
  }
}

/** Looks again, and tells the screens. Called whenever a clash is kept or seen. */
export function clashesChanged(): void {
  if (looking !== null) {
    lookAgain = true;
    return;
  }
  looking = (async () => {
    do {
      lookAgain = false;
      await look();
    } while (lookAgain);
    looking = null;
    for (const listener of listeners) listener();
  })();
}

/**
 * The first screen to listen starts a look. One function for every screen,
 * always the same, so React listens once for as long as the screen is open:
 * a new one on each drawing made React listen afresh each time, each a first
 * listener starting a look, whose answer drew the screen again, so every app
 * screen read the phone's database about 600 times a second, all the time
 * (step 4p, D728).
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) clashesChanged();
  return () => listeners.delete(listener);
}

const now = () => showing;

/** The clashes not seen yet, oldest first, kept up to date. */
export function useClashes(): readonly ClashToShow[] {
  return useSyncExternalStore(subscribe, now, now);
}

/** The person has seen it: it isn't shown again, even if the server tells this phone again. */
export async function dismissClash(id: string): Promise<void> {
  const db = openDb();
  try {
    const clash = await db.clashes.get(id);
    if (clash !== undefined) await db.clashes.put({ ...clash, dismissed: true });
  } finally {
    db.close();
  }
  clashesChanged();
}
