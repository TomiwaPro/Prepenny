// The sums that place PrePenny's charts on the screen (step 4n-2, D626): round
// steps for the lines across a chart, where a day or an amount sits, and the
// line a balance draws. Amounts stay whole pence; only positions on the
// screen are fractions. No chart library: these few sums are all the charts
// need, so nothing heavy is downloaded on a cheap phone (brief Part 3, principle 9).

import { parseDate } from '@prepenny/engine';

/** The width and height the charts draw in. The picture is stretched to fit its box. */
export const VIEW = 1000;

/** Round steps between the lines across a chart, in pence: £1, £2, £2.50 and £5 times 10, 100 and so on. */
const STEPS = [1, 2, 2.5, 5] as const;

export interface AmountScale {
  /** The amounts the lines across the chart are drawn at, lowest first, in pence. */
  readonly ticks: readonly number[];
  readonly low: number;
  readonly high: number;
}

/**
 * Round amounts for the lines across a chart, from below `low` to above
 * `high`, about `count` steps apart, always including £0. Steps are whole
 * pounds.
 */
export function amountScale(values: readonly number[], count = 3): AmountScale {
  let low = Math.min(0, ...values);
  let high = Math.max(0, ...values);
  if (low === high) high = low + 100;
  const rough = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  let step = power * 10;
  for (const one of STEPS) {
    if (one * power >= rough) {
      step = one * power;
      break;
    }
  }
  step = Math.max(100, Math.ceil(step / 100) * 100);
  low = Math.floor(low / step) * step;
  high = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let tick = low; tick <= high; tick += step) ticks.push(tick);
  return { ticks, low, high };
}

/** How far down the chart an amount sits: 0 at the top, VIEW at the bottom. */
export function yOf(scale: AmountScale, amount: number): number {
  return ((scale.high - amount) / (scale.high - scale.low)) * VIEW;
}

/** Whole days from one date to another. */
export function daysBetween(from: string, to: string): number {
  return parseDate(to) - parseDate(from);
}

/** Where a day starts across a chart from `from` to `to`, both included: 0 at the left, VIEW at the right. */
export function xOfDay(from: string, to: string, date: string): number {
  return (daysBetween(from, date) / (daysBetween(from, to) + 1)) * VIEW;
}

/**
 * The line a balance draws: flat through each day, then straight up or down
 * to the next day's figure, since money moves on a day, not between days.
 * `points` are each day's end figure, or each day something changes, in
 * date order; the first holds from `from`.
 */
export function stepLine(
  points: readonly { readonly date: string; readonly value: number }[],
  from: string,
  to: string,
  scale: AmountScale,
): string {
  const first = points[0];
  if (first === undefined) return '';
  const y = (value: number) => yOf(scale, value).toFixed(1);
  const parts = [`M0 ${y(first.value)}`];
  let last = first.value;
  for (const point of points.slice(1)) {
    if (point.value === last) continue;
    parts.push(`H${xOfDay(from, to, point.date).toFixed(1)}`, `V${y(point.value)}`);
    last = point.value;
  }
  parts.push(`H${VIEW}`);
  return parts.join('');
}

/** The same line closed along the bottom of the chart, for the soft wash under it. */
export function stepArea(line: string): string {
  return line === '' ? '' : `${line}V${VIEW}H0Z`;
}

/** As a CSS percentage, for words and dots placed over a chart. */
export function percent(value: number): string {
  return `${((value / VIEW) * 100).toFixed(2)}%`;
}
