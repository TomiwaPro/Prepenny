'use client';

// The parts every chart shares (step 4n-2, D626): the frame with round
// amounts down the left and dates under the plot, and "Show the figures",
// which opens the chart's figures as a table. The frame is only a picture,
// hidden from screen readers; the words beside each chart and its table say
// every figure.

import { type ReactNode, useId, useState } from 'react';
import { type AmountScale, percent, VIEW, yOf } from '../lib/chart-scale.ts';
import { formatMoney } from '../lib/money.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './Charts.module.css';

export interface DateLabel {
  /** Across the chart, 0 to VIEW. */
  readonly x: number;
  readonly words: string;
}

/** Where a date's words sit under the chart: the first from its left, the last to its right. */
function placeOf(index: number, count: number): string {
  if (index === 0) return '';
  return (index === count - 1 ? styles.end : styles.middle) ?? '';
}

/** The dates under a chart, each said once, and only one where they'd be in the same place. */
function distinct(dates: readonly DateLabel[]): DateLabel[] {
  const shown: DateLabel[] = [];
  for (const date of dates) {
    if (shown.some((one) => one.words === date.words || one.x === date.x)) continue;
    shown.push(date);
  }
  return shown;
}

export function ChartFrame({
  scale,
  dates,
  svg,
  over,
  under,
}: {
  readonly scale: AmountScale;
  /** Words under the plot, at their places across it. */
  readonly dates?: readonly DateLabel[];
  /** Lines drawn in the plot, in VIEW by VIEW. */
  readonly svg?: ReactNode;
  /** Parts placed over the plot as page parts: dots and columns. */
  readonly over?: ReactNode;
  /** Something under the plot in place of dates, such as month names. */
  readonly under?: ReactNode;
}) {
  return (
    <div className={styles.chart} aria-hidden="true">
      <div className={styles.amounts}>
        {scale.ticks.map((tick) => (
          <span key={tick} className="num" style={{ top: percent(yOf(scale, tick)) }}>
            {formatMoney(tick, { wholePounds: true })}
          </span>
        ))}
      </div>
      <div className={styles.plot}>
        <svg
          className={styles.svg}
          viewBox={`0 0 ${VIEW} ${VIEW}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          {scale.ticks.map((tick) => {
            const y = yOf(scale, tick);
            return (
              <line
                key={tick}
                className={tick === 0 ? styles.zero : styles.grid}
                x1={0}
                x2={VIEW}
                y1={y}
                y2={y}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
          {svg}
        </svg>
        {over}
      </div>
      {under ??
        (dates === undefined ? null : (
          <div className={styles.dates}>
            {distinct(dates).map((date, index, shown) => (
              <span
                key={`${date.x}-${date.words}`}
                className={placeOf(index, shown.length)}
                style={{ left: percent(date.x) }}
              >
                {date.words}
              </span>
            ))}
          </div>
        ))}
    </div>
  );
}

/** A dot over the plot, at a place across and an amount. */
export function ChartDot({
  x,
  y,
  tone = null,
  small = false,
}: {
  readonly x: number;
  readonly y: number;
  readonly tone?: 'tight' | 'short' | null;
  readonly small?: boolean;
}) {
  const classes = [styles.dot, small ? styles.dotSmall : '', tone === null ? '' : styles[tone]];
  return (
    <span
      className={classes.filter(Boolean).join(' ')}
      style={{ left: percent(x), top: percent(y) }}
    />
  );
}

/**
 * "Show the figures": a button that says whether it's open (DESIGN.md), and
 * the chart's figures as a table under it.
 */
export function FiguresTable({
  caption,
  head,
  rows,
  chart,
}: {
  /** What the table is, for screen readers. */
  readonly caption: string;
  /** The id of the chart's heading, so screen readers hear which chart's figures a button opens. */
  readonly chart?: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={id}
        aria-describedby={chart}
        onClick={() => setOpen((now) => !now)}
      >
        {open ? strings.charts.hideFigures : strings.charts.showFigures}
      </button>
      <div id={id} hidden={!open}>
        <table className={styles.table}>
          <caption className="visually-hidden">{caption}</caption>
          <thead>
            <tr>
              {head.map((words) => (
                <th key={words} scope="col">
                  {words}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.join('|')}>
                <th scope="row">{row[0]}</th>
                {head.slice(1).map((column, index) => (
                  <td key={column} className="num" data-head={column}>
                    {row[index + 1]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export { styles as chartStyles };
