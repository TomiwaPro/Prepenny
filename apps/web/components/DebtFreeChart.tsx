'use client';

// The debt-free chart on Debts (step 4n-2, D626): what's owed across every
// open debt, going down by each planned payment to the day the last one is
// paid off, with a dot as each one is paid off. Read off the same rows as
// each debt's "Paid off on" (lib/debts-view.ts), so the two never disagree.
// The picture is hidden from screen readers: "Debt-free on Wed 15 Mar 2028"
// and the table say the same.

import { addDays, formatDate, parseDate } from '@prepenny/engine';
import { amountScale, stepArea, stepLine, VIEW, xOfDay, yOf } from '../lib/chart-scale.ts';
import { formatDay } from '../lib/dates.ts';
import type { DebtFreeChart as Chart } from '../lib/debts-view.ts';
import { formatMoney } from '../lib/money.ts';
import { strings } from '../strings/en-GB.ts';
import { ChartDot, ChartFrame, FiguresTable, chartStyles as styles } from './ChartParts.tsx';
import { EstimateTag } from './ScreenParts.tsx';

const t = strings.charts.debts;

/** "Oct", or "Mar 2028" when it isn't this year, for the dates under a long chart. */
function monthWords(date: string, today: string): string {
  const month = strings.dates.months[Number(date.slice(5, 7)) - 1] ?? '';
  return date.slice(0, 4) === today.slice(0, 4) ? month : `${month} ${date.slice(0, 4)}`;
}

export function DebtFreeChart({ chart }: { readonly chart: Chart }) {
  const today = chart.from;
  const day = (date: string) => formatDay(date, today);
  const scale = amountScale(chart.points.map((point) => point.owed));
  const line = stepLine(
    chart.points.map((point) => ({ date: point.date, value: point.owed })),
    chart.from,
    chart.to,
    scale,
  );
  const end = chart.debtFreeOn ?? chart.to;
  // The middle date under the chart, halfway in time.
  const middle = formatDate(
    addDays(parseDate(chart.from), Math.round((parseDate(end) - parseDate(chart.from)) / 2)),
  );
  const headline =
    chart.debtFreeOn === null
      ? t.stillOwed(formatMoney(chart.stillOwed ?? 0), day(chart.to))
      : t.free(day(chart.debtFreeOn));
  return (
    <div className={styles.inCard} data-testid="debt-free-chart">
      <p className={`${styles.headline} num`}>
        <strong>{headline}</strong>
        {chart.isEstimate ? <EstimateTag /> : null}
      </p>
      <ChartFrame
        scale={scale}
        svg={
          <>
            <path className={styles.wash} d={stepArea(line)} />
            <path className={styles.line} d={line} vectorEffect="non-scaling-stroke" />
          </>
        }
        over={chart.paidOff.map((one) => (
          <ChartDot
            key={`${one.date}-${one.name}`}
            x={xOfDay(chart.from, chart.to, one.date)}
            y={yOf(scale, one.owedAfter)}
            small
          />
        ))}
        dates={[
          { x: 0, words: monthWords(chart.from, today) },
          { x: xOfDay(chart.from, chart.to, middle), words: monthWords(middle, today) },
          { x: Math.min(VIEW, xOfDay(chart.from, chart.to, end)), words: monthWords(end, today) },
        ]}
      />
      <FiguresTable
        caption={headline}
        head={[t.date, t.paidOff, t.stillOwedHead]}
        rows={[
          [t.today, '', formatMoney(chart.points[0]?.owed ?? 0)],
          ...chart.paidOff.map((one) => [day(one.date), one.name, formatMoney(one.owedAfter)]),
        ]}
      />
    </div>
  );
}
