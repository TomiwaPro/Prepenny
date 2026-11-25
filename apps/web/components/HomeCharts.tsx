'use client';

// Home's three charts, under Next due (step 4n-2, D626): the balance over the
// coming weeks with the lowest point and the "warn me" amount marked, where
// this pay goes, and the next 6 months, money in against money out. Every
// figure comes from the same worked-out plan as the rest of Home
// (lib/home-charts.ts), so a chart never disagrees with the numbers above
// it. Each picture is hidden from screen readers; the words beside it say
// the same in figures, and "Show the figures" opens them as a table.

import { addDays, formatDate, parseDate } from '@prepenny/engine';
import { amountScale, stepArea, stepLine, VIEW, xOfDay, yOf } from '../lib/chart-scale.ts';
import { monthsSummary } from '../lib/chart-words.ts';
import { dateTile, formatDay, formatMonth } from '../lib/dates.ts';
import type { HomeView } from '../lib/home.ts';
import type { BalanceChart, MonthBar, PayChart } from '../lib/home-charts.ts';
import { BALANCE_CHART_DAYS } from '../lib/home-charts.ts';
import { formatMoney } from '../lib/money.ts';
import { strings } from '../strings/en-GB.ts';
import { ChartDot, ChartFrame, FiguresTable, chartStyles as styles } from './ChartParts.tsx';
import { TypeIcon } from './icons.tsx';
import { StatusPill } from './StatusPill.tsx';

const t = strings.charts;

/** "25 Oct": the day over the month, as on a payment's date tile. */
function shortDate(date: string): string {
  const tile = dateTile(date);
  return `${tile.day} ${tile.month}`;
}

/** "Oct", or "Apr 2027" when it isn't this year: for a chart over more than about 4 months. */
export function monthWords(date: string, today: string): string {
  const month = strings.dates.months[Number(date.slice(5, 7)) - 1] ?? '';
  return date.slice(0, 4) === today.slice(0, 4) ? month : `${month}\u00a0${date.slice(0, 4)}`;
}

/** The words for a date under the balance chart: the day for 8 weeks, the month for longer. */
function dateWords(date: string, from: string, to: string): string {
  return parseDate(to) - parseDate(from) > 120 ? monthWords(date, from) : shortDate(date);
}

function middleOf(from: string, to: string): string {
  const days = parseDate(to) - parseDate(from);
  return formatDate(addDays(parseDate(from), Math.round(days / 2)));
}

/** The middle of a day across a chart, for a dot on it. */
function dayCentre(from: string, to: string, date: string): number {
  const width = VIEW / (parseDate(to) - parseDate(from) + 1);
  return xOfDay(from, to, date) + width / 2;
}

function BalanceCard({ chart, today }: { readonly chart: BalanceChart; readonly today: string }) {
  const b = t.balance;
  const day = (date: string) => formatDay(date, today);
  const extended = parseDate(chart.to) - parseDate(chart.from) + 1 > BALANCE_CHART_DAYS;
  const values = [
    ...chart.points.map((point) => point.balance),
    chart.warningLevel,
    ...(chart.floor === 0 ? [] : [chart.floor]),
  ];
  const scale = amountScale(values);
  const line = stepLine(
    chart.points.map((point) => ({ date: point.date, value: point.balance })),
    chart.from,
    chart.to,
    scale,
  );
  const first = chart.points[0];
  const last = chart.points.at(-1);
  const tone = chart.lowest.status === 'ok' ? null : chart.lowest.status;
  const warnY = yOf(scale, chart.warningLevel);
  const floorY = yOf(scale, chart.floor);
  const warning = formatMoney(chart.warningLevel, { wholePounds: true });
  // Each week from today: its lowest end-of-day figure, and what's left at its end.
  const weeks: string[][] = [];
  for (let start = 0; start < chart.points.length; start += 7) {
    const week = chart.points.slice(start, start + 7);
    const end = week.at(-1);
    const head = week[0];
    if (end === undefined || head === undefined) continue;
    weeks.push([
      day(head.date),
      formatMoney(Math.min(...week.map((point) => point.balance))),
      formatMoney(end.balance),
    ]);
  }
  const heading = extended ? b.headingTo(day(chart.to)) : b.heading;
  return (
    <section className={styles.card} aria-labelledby="chart-balance" data-testid="chart-balance">
      <div className={styles.head}>
        <h2 id="chart-balance" className={styles.heading}>
          {heading}
        </h2>
      </div>
      <ChartFrame
        scale={scale}
        svg={
          <>
            {chart.floor === 0 ? null : (
              <line
                className={styles.floor}
                x1={0}
                x2={VIEW}
                y1={floorY}
                y2={floorY}
                vectorEffect="non-scaling-stroke"
              />
            )}
            <path className={styles.wash} d={stepArea(line)} />
            <line
              className={styles.warn}
              x1={0}
              x2={VIEW}
              y1={warnY}
              y2={warnY}
              vectorEffect="non-scaling-stroke"
            />
            <path className={styles.line} d={line} vectorEffect="non-scaling-stroke" />
          </>
        }
        over={
          <ChartDot
            x={dayCentre(chart.from, chart.to, chart.lowest.date)}
            y={yOf(scale, chart.lowest.balance)}
            tone={tone}
          />
        }
        dates={[
          { x: 0, words: dateWords(chart.from, chart.from, chart.to) },
          {
            x: dayCentre(chart.from, chart.to, middleOf(chart.from, chart.to)),
            words: dateWords(middleOf(chart.from, chart.to), chart.from, chart.to),
          },
          { x: VIEW, words: dateWords(chart.to, chart.from, chart.to) },
        ]}
      />
      <div className={styles.keys}>
        <span className={styles.key}>
          <span className={styles.keyDash} aria-hidden="true" />
          {b.warnUnder(warning)}
        </span>
        {chart.floor === 0 ? null : (
          <span className={styles.key}>
            <span className={styles.keyFloor} aria-hidden="true" />
            {b.shortUnder(formatMoney(chart.floor, { wholePounds: true }))}
          </span>
        )}
      </div>
      <dl className={styles.figures}>
        {first === undefined ? null : (
          <div className={styles.figure}>
            <dt>{b.now}</dt>
            <dd>{formatMoney(first.balance)}</dd>
          </div>
        )}
        <div className={styles.figure}>
          <dt>
            <span
              className={`${styles.keyDot} ${tone === null ? '' : styles[tone]}`}
              aria-hidden="true"
            />
            {b.lowest}
          </dt>
          <dd>
            {formatMoney(chart.lowest.balance)}
            <span className={styles.when}>
              {day(chart.lowest.date)}
              {tone === null ? null : <StatusPill status={tone} />}
            </span>
          </dd>
        </div>
        {last === undefined ? null : (
          <div className={styles.figure}>
            <dt>{day(last.date)}</dt>
            <dd>{formatMoney(last.balance)}</dd>
          </div>
        )}
      </dl>
      <FiguresTable
        caption={heading}
        chart="chart-balance"
        head={[b.weekFrom, b.lowest, b.atEnd]}
        rows={weeks}
      />
    </section>
  );
}

function PayCard({ chart, today }: { readonly chart: PayChart; readonly today: string }) {
  const p = t.pay;
  const left = Math.max(0, chart.leftAtEnd);
  const total = chart.goingOut + left;
  const width = (amount: number) =>
    total === 0 ? '0%' : `${((amount / total) * 100).toFixed(2)}%`;
  return (
    <section className={styles.card} aria-labelledby="chart-pay" data-testid="chart-pay">
      <div className={styles.head}>
        <h2 id="chart-pay" className={styles.heading}>
          {chart.by === 'pay' ? p.heading : p.headingMonth}
        </h2>
        <p className={`${styles.lead} num`}>
          {p.goingOutBy(formatMoney(chart.goingOut), formatDay(chart.to, today))}
        </p>
      </div>
      {chart.parts.length === 0 ? <p className={styles.lead}>{p.nothing}</p> : null}
      <ul className={styles.parts}>
        {chart.parts.map((part) => (
          <li key={part.type} className={styles.part}>
            <span className={styles.partName}>
              <TypeIcon type={part.type} />
              {strings.types[part.type]}
            </span>
            <span className={styles.partAmount}>{formatMoney(part.amount)}</span>
            <span className={styles.partBar} aria-hidden="true">
              <span className={styles.partFill} style={{ width: width(part.amount) }} />
            </span>
          </li>
        ))}
        <li className={`${styles.part} ${styles.left}`}>
          {/* Short is under the floor, minus any overdraft limit, as everywhere else (brief 5.5). */}
          <span className={styles.partName}>
            {chart.leftAtEnd < chart.floor ? p.shortAtEnd : p.leftAtEnd}
            {chart.leftAtEnd < chart.floor ? <StatusPill status="short" /> : null}
          </span>
          <span className={styles.partAmount}>{formatMoney(chart.leftAtEnd)}</span>
          {chart.leftAtEnd > 0 ? (
            <span className={styles.partBar} aria-hidden="true">
              <span className={styles.partFill} style={{ width: width(left) }} />
            </span>
          ) : null}
        </li>
      </ul>
    </section>
  );
}

function monthShort(date: string): string {
  const month = Number(date.slice(5, 7));
  return strings.dates.months[month - 1] ?? '';
}

function MonthsCard({
  months,
  today,
}: {
  readonly months: readonly MonthBar[];
  readonly today: string;
}) {
  const m = t.months;
  const scale = amountScale(months.flatMap((one) => [one.in, one.out]));
  const height = (amount: number) => `${((amount / scale.high) * 100).toFixed(2)}%`;
  const summary = monthsSummary(months);
  return (
    <section className={styles.card} aria-labelledby="chart-months" data-testid="chart-months">
      <div className={styles.head}>
        <h2 id="chart-months" className={styles.heading}>
          {m.heading}
        </h2>
        <p className={styles.lead}>{summary}</p>
      </div>
      <div className={styles.keys} aria-hidden="true">
        <span className={styles.key}>
          <span className={styles.keyIn} />
          {m.comingIn}
        </span>
        <span className={styles.key}>
          <span className={styles.keyOut} />
          {m.goingOut}
        </span>
      </div>
      <ChartFrame
        scale={scale}
        over={
          <div className={styles.columns}>
            {months.map((one) => (
              <div key={one.month} className={styles.month}>
                <span
                  className={`${styles.column} ${styles.columnIn}`}
                  style={{ height: height(one.in) }}
                />
                <span
                  className={`${styles.column} ${styles.columnOut}`}
                  style={{ height: height(one.out) }}
                />
              </div>
            ))}
          </div>
        }
        under={
          <div className={styles.monthNames}>
            {months.map((one, index) => (
              <span
                key={one.month}
                className={`${styles.monthName} ${index % 2 === 1 ? styles.every2 : ''}`}
              >
                {monthShort(one.month)}
              </span>
            ))}
          </div>
        }
      />
      <FiguresTable
        caption={m.heading}
        chart="chart-months"
        head={[m.month, m.comingIn, m.goingOut]}
        rows={months.map((one) => [
          one.from === one.month
            ? formatMonth(one.month, today)
            : m.fromToday(formatMonth(one.month, today), formatDay(one.from, today)),
          formatMoney(one.in),
          formatMoney(one.out),
        ])}
      />
    </section>
  );
}

export function HomeCharts({ home }: { readonly home: HomeView }) {
  const { charts } = home;
  return (
    <>
      <BalanceCard chart={charts.balance} today={home.today} />
      {charts.pay === null ? null : <PayCard chart={charts.pay} today={home.today} />}
      {charts.months.length === 0 ? null : <MonthsCard months={charts.months} today={home.today} />}
    </>
  );
}
