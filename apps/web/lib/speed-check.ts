// The speed check's aims and words (step 4p, D724, D725): what each time is
// measured against, and how the results read on screen and when copied.
// Every aim says where it comes from in docs/DECISIONS.md, D725.

import { strings } from '../strings/en-GB.ts';
import { PHONE_SCORE } from './benchmark-index.ts';

const t = strings.speedCheck;

/** What the speed page times, each against its aim, in milliseconds. */
export const AIMS = {
  /** Brief 5.8: 24 months of 100 payments in under 50 milliseconds. */
  engine: 50,
  /** Home from cold: RAIL's "under 2 seconds" for a page opened again. */
  homeFirst: 2000,
  /** Home again: the 1 second that keeps someone's train of thought (Nielsen). */
  homeAgain: 1000,
  /** The charts: 50 milliseconds, the longest a task may take before a tap waits (Long Tasks). */
  charts: 50,
  /** A change's new figures: the same 1 second. */
  change: 1000,
} as const;

export type Measure = keyof typeof AIMS;

/** The speed check's results, in milliseconds, and the phone's own speed score. */
export interface SpeedResults {
  readonly score: number;
  readonly engine: number;
  readonly homeFirst: number;
  readonly homeAgain: number;
  readonly charts: number;
  readonly change: number;
}

/** The middle of some times: the middle one, or the average of the two middle ones. */
export function middleOf(times: readonly number[]): number {
  if (times.length === 0) return Number.NaN;
  const sorted = [...times].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[half] as number)
    : ((sorted[half - 1] as number) + (sorted[half] as number)) / 2;
}

/**
 * A time as it's shown: to a tenth of a millisecond under 100, to the
 * millisecond under a second, and to a tenth of a second from one, so
 * "Within the aim" goes by the number on screen.
 */
export function shownTime(ms: number): number {
  if (Math.round(ms * 10) / 10 < 100) return Math.round(ms * 10) / 10;
  if (Math.round(ms) < 1000) return Math.round(ms);
  return Math.round(ms / 100) * 100;
}

/** "6.4 milliseconds", "19 milliseconds", "240 milliseconds", "1 second", "1.2 seconds". */
export function timeWords(ms: number): string {
  const shown = shownTime(ms);
  if (shown >= 1000) return t.seconds(String(shown / 1000));
  return t.milliseconds(Number.isInteger(shown) ? String(shown) : shown.toFixed(1));
}

/** "2,150". */
export function scoreWords(score: number): string {
  return Math.round(score).toLocaleString('en-GB');
}

/** How much faster than a Galaxy A15 the phone is, to one decimal place, never 0. */
export function timesAsFast(score: number): number {
  return Math.max(0.1, Math.round((score / PHONE_SCORE) * 10) / 10);
}

/** Each line of the results, in order, as the page shows them and as they're copied. */
export function resultLines(results: SpeedResults): readonly (readonly string[])[] {
  const times = timesAsFast(results.score);
  // By the number on screen, so "50 milliseconds" is never "Within" an aim of 50.
  const verdict = (measure: Measure) =>
    shownTime(results[measure]) < AIMS[measure] ? t.within : t.slower;
  const line = (measure: Measure, words: (time: string) => string) => [
    words(timeWords(results[measure])),
    `${t.aim(timeWords(AIMS[measure]))} ${verdict(measure)}`,
  ];
  return [
    [
      t.phoneScore(scoreWords(results.score)),
      t.phoneCompared,
      times === 1
        ? t.aboutTheSame
        : times > 1
          ? t.timesFaster(times.toFixed(1))
          : t.timesSlower((1 / times).toFixed(1)),
    ],
    line('engine', t.engine),
    line('homeFirst', t.homeFirst),
    line('homeAgain', t.homeAgain),
    line('charts', t.charts),
    line('change', t.change),
    [t.middle],
  ];
}

/** The results as plain text to copy, with the version and the phone's type. */
export function resultText(results: SpeedResults, version: string, phone: string): string {
  return [
    t.heading,
    t.about(version, phone),
    '',
    ...resultLines(results).map((group) => group.join(' ')),
  ].join('\n');
}
