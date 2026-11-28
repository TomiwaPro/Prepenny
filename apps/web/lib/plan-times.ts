// The times inside a plan made before this phone had heard the server's time
// (PLAN.md item 105, step 4q). Since step 3e every time PrePenny writes inside
// the plan is the phone's clock corrected against the server's (D378, D387),
// but a plan made before signing in was written with the phone's own clock,
// as it hadn't heard the server's yet. On a phone an hour fast, its first
// balance looked an hour newer than a balance updated just after signing in,
// so Home kept showing the old one. When such a plan first goes up to the
// account, its times are corrected by the difference then, as the time a
// change was made already is (D366).
//
// The whole plan moves by one amount, so its times keep their order and never
// meet (two balance updates of an account at the same moment are refused,
// D33), and by no more than leaves its latest time at the server's time now,
// as the server never keeps a time later than its own (D366): a backup
// imported from another phone, whose times were right, isn't pushed into the
// future by this phone's slow clock.

import type { RecordKind } from '../data/db.ts';

/** Every time written inside the plan, by kind of record (D33, D62, D387). */
const TIMES: Partial<Record<RecordKind, readonly string[]>> = {
  'balance-update': ['checkedAt'],
  tick: ['tickedAt'],
  series: ['familyCreatedAt'],
  debt: ['balanceAt'],
  spend: ['recordedAt'],
  budget: ['createdAt'],
};

/** A difference smaller than this is within what the phone can tell, so nothing is rewritten. */
export const CORRECT_FROM_MS = 1000;

/** One record of the plan, as the phone keeps it. */
export interface TimedRecord {
  readonly kind: RecordKind;
  readonly value: unknown;
}

function timesOf(record: TimedRecord): { field: string; at: number }[] {
  const fields = TIMES[record.kind];
  if (fields === undefined || typeof record.value !== 'object' || record.value === null) return [];
  const found: { field: string; at: number }[] = [];
  for (const field of fields) {
    const time = (record.value as Record<string, unknown>)[field];
    const at = typeof time === 'string' ? Date.parse(time) : Number.NaN;
    if (Number.isFinite(at)) found.push({ field, at });
  }
  return found;
}

/**
 * How far to move every time in the plan: the server's time minus this
 * phone's (`offsetMs`), but never so far that the latest time passes the
 * server's time now. 0 when it's smaller than the phone can tell.
 */
export function planTimeShift(
  records: readonly TimedRecord[],
  offsetMs: number,
  serverNowMs: number,
): number {
  const latest = Math.max(...records.flatMap((one) => timesOf(one).map((time) => time.at)));
  const shift = Number.isFinite(latest) ? Math.min(offsetMs, serverNowMs - latest) : 0;
  return Math.abs(shift) < CORRECT_FROM_MS ? 0 : Math.round(shift);
}

/** The record with each of its times moved by `shiftMs`, or null when it has none. */
export function shiftedTimes(record: TimedRecord, shiftMs: number): unknown | null {
  const times = timesOf(record);
  if (times.length === 0 || shiftMs === 0) return null;
  const moved: Record<string, unknown> = { ...(record.value as Record<string, unknown>) };
  for (const { field, at } of times) moved[field] = new Date(at + shiftMs).toISOString();
  return moved;
}
