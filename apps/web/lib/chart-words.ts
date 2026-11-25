// The words for Home's charts that depend on their figures (step 4n-2), kept
// out of lib/home-charts.ts so the background worker never carries the
// strings file.

import { strings } from '../strings/en-GB.ts';
import type { MonthBar } from './home-charts.ts';

/**
 * The months chart in words: how many of the months have more coming in
 * than going out. Never "more going out" for a month where they're the same,
 * and nothing said about either when nothing comes in or goes out (D702).
 */
export function monthsSummary(months: readonly MonthBar[]): string {
  const m = strings.charts.months;
  const moreIn = months.filter((one) => one.in > one.out).length;
  const moreOut = months.filter((one) => one.out > one.in).length;
  if (months.every((one) => one.in === 0 && one.out === 0)) return m.nothing;
  if (moreIn === months.length) return m.moreInEvery;
  if (moreOut === months.length) return m.moreOutEvery;
  if (moreIn === 0 && moreOut === 0) return m.sameEvery;
  if (moreIn > 0) return m.moreInSome(moreIn, months.length);
  return m.moreOutSome(moreOut, months.length);
}
