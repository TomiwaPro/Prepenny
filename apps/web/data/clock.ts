// The phone's clock corrected against the server's (step 3d, D59,
// ARCHITECTURE.md 3.5). When the same thing is changed on two phones, the
// change made last wins, by when each was made. A phone's own clock can be
// wrong, by an hour or a day, so every answer from the server carries the
// server's time, and the phone keeps the difference. Each change is stamped
// with the phone's time plus that difference, so a phone with the wrong time
// can't always win or always lose.
//
// The difference is kept in the phone's database with everything else, so
// signing out removes it too (D308). It holds no money data.

import { setClockOffset } from '../lib/clock-offset.ts';
import { planTimeShift, shiftedTimes } from '../lib/plan-times.ts';
import { openDb, type PrePennyDb } from './db.ts';

/** Where the difference is kept, in the phone's own settings (the `device` table). */
export const CLOCK_KEY = 'server-clock';

export interface ServerClock {
  /** The server's time minus this phone's, in milliseconds. */
  readonly offsetMs: number;
  /** How long the answer took to come back: the difference is right to within half of it. */
  readonly roundTripMs: number;
  /** When it was worked out, by this phone's clock. */
  readonly at?: number;
}

/** An answer slower than this says too little about the server's time to use. */
const SLOWEST_USEFUL_MS = 10_000;

/** The difference this phone keeps, or null before it has heard from the server. */
export async function clockOn(db: PrePennyDb): Promise<ServerClock | null> {
  const value = (await db.device.get(CLOCK_KEY))?.value as Partial<ServerClock> | undefined;
  if (typeof value?.offsetMs !== 'number' || typeof value.roundTripMs !== 'number') return null;
  // The times written inside the plan follow it too (D378).
  setClockOffset(value.offsetMs);
  return {
    offsetMs: value.offsetMs,
    roundTripMs: value.roundTripMs,
    ...(typeof value.at === 'number' ? { at: value.at } : {}),
  };
}

/**
 * The difference from one answer: the server's time against the middle of
 * the time the question took. Null when it can't be used.
 */
export function clockFrom(
  serverTime: unknown,
  sentAtMs: number,
  receivedAtMs: number,
): ServerClock | null {
  if (typeof serverTime !== 'string') return null;
  const server = Date.parse(serverTime);
  const roundTripMs = receivedAtMs - sentAtMs;
  if (!Number.isFinite(server) || roundTripMs < 0 || roundTripMs > SLOWEST_USEFUL_MS) return null;
  return {
    offsetMs: Math.round(server - (sentAtMs + receivedAtMs) / 2),
    roundTripMs,
    at: receivedAtMs,
  };
}

/** A difference this old is worked out afresh from the next answer. */
const FRESH_FOR_MS = 60 * 60 * 1000;

/**
 * Whether a new difference should replace the one kept: when it's more
 * precise (a quicker answer), when the kept one is old, or when they
 * disagree by more than either could be out, which means this phone's clock
 * has been changed since.
 */
export function betterClock(kept: ServerClock | null, next: ServerClock): boolean {
  if (kept === null) return true;
  if (next.roundTripMs <= kept.roundTripMs) return true;
  if (kept.at === undefined || next.at === undefined || next.at - kept.at > FRESH_FOR_MS) {
    return true;
  }
  return Math.abs(next.offsetMs - kept.offsetMs) > (next.roundTripMs + kept.roundTripMs) / 2 + 1000;
}

/**
 * The first time this phone hears the server's time, each plan on it that has
 * never gone up to an account was written with the phone's own clock, as it
 * didn't know the difference yet: its times are corrected now (PLAN.md item
 * 105, lib/plan-times.ts). Sam's example is never sent, so it's left as it is.
 */
async function correctPlansNeverSent(db: PrePennyDb, clock: ServerClock): Promise<void> {
  for (const plan of await db.plans.toArray()) {
    if (plan.isExample || (await db.links.get(plan.id)) !== undefined) continue;
    const stored = await db.records.where('planId').equals(plan.id).toArray();
    const shift = planTimeShift(stored, clock.offsetMs, Date.now() + clock.offsetMs);
    if (shift === 0) continue;
    for (const one of stored) {
      const moved = shiftedTimes(one, shift);
      if (moved !== null) await db.records.put({ ...one, value: moved });
    }
  }
}

/**
 * Keeps the most precise difference, following a phone whose clock is put
 * right. The first one corrects the times of the plans never sent, in the
 * same go, so they're corrected once, before any of them is sent (item 105).
 */
export async function rememberClock(db: PrePennyDb, clock: ServerClock): Promise<void> {
  const kept = await db.transaction('rw', [db.device, db.plans, db.links, db.records], async () => {
    const before = await clockOn(db);
    if (!betterClock(before, clock)) return false;
    if (before === null) await correctPlansNeverSent(db, clock);
    await db.device.put({ key: CLOCK_KEY, value: clock });
    return true;
  });
  if (kept) setClockOffset(clock.offsetMs);
}

/** Loads the difference kept on this phone, when PrePenny opens, for the times written inside the plan (D378). */
export async function loadClock(): Promise<void> {
  try {
    const db = openDb();
    try {
      await clockOn(db);
    } finally {
      db.close();
    }
  } catch {
    // No database on this phone: the phone's own clock, as before signing in.
  }
}

/** A time on this phone, corrected against the server's, as the engine writes times. */
export function correctedTime(phoneMs: number, clock: ServerClock | null): string {
  return new Date(phoneMs + (clock?.offsetMs ?? 0)).toISOString();
}
