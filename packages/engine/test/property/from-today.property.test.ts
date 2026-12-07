// Property tests for D840 (Way B): for any new payment typed today or later,
// under any weekend and bank holiday rule and schedule, planning it from
// today never lands a payment before today, and never changes the day or
// amount of any payment from today on: it only leaves out the ones that
// have gone.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayFromParts,
  formatDate,
  type HolidayRule,
  type MonthlyDay,
  type Payment,
  parseDate,
  type Schedule,
  type Series,
  startFromToday,
  type WeekdayPosition,
  workOutPayments,
} from '../../src/index.ts';
import { englandAndWales } from '../fixtures/holidays.ts';
import { series } from '../fixtures/series.ts';

const holidays = englandAndWales;
const firstToday = dayFromParts(2026, 10, 1);
const lastToday = dayFromParts(2028, 10, 1);

const monthlyDayArb: fc.Arbitrary<MonthlyDay> = fc.oneof(
  fc.integer({ min: 1, max: 31 }).map((day) => ({ kind: 'day' as const, day })),
  fc.constant({ kind: 'last-day' as const }),
  fc.constant({ kind: 'last-working-day' as const }),
  fc.record({
    kind: fc.constant('weekday' as const),
    weekday: fc.integer({ min: 1, max: 7 }) as fc.Arbitrary<1 | 2 | 3 | 4 | 5 | 6 | 7>,
    position: fc.constantFrom<WeekdayPosition>(1, 2, 3, 4, 'last'),
  }),
);

const scheduleArb = (start: number): fc.Arbitrary<Schedule> =>
  fc.oneof(
    fc.integer({ min: 1, max: 4 }).map((every) => ({ kind: 'weekly' as const, every })),
    fc.constant({ kind: 'irregular' as const }),
    fc.constant({ kind: 'once' as const }),
    fc
      .record({
        every: fc.integer({ min: 1, max: 3 }),
        on: monthlyDayArb,
        leaveOut: fc.uniqueArray(fc.integer({ min: 1, max: 12 }), { maxLength: 3 }),
      })
      .map(({ every, on, leaveOut }) => ({ kind: 'monthly' as const, every, on, leaveOut })),
    fc
      .uniqueArray(fc.integer({ min: 0, max: 120 }), { minLength: 1, maxLength: 6 })
      .map((offsets) => ({
        kind: 'dates' as const,
        dates: offsets.map((offset) => formatDate(addDays(start, offset))).sort(),
      })),
  );

const caseArb = fc
  .record({
    today: fc.integer({ min: firstToday, max: lastToday }),
    ahead: fc.integer({ min: 0, max: 40 }),
  })
  .chain(({ today, ahead }) =>
    fc.record({
      today: fc.constant(today),
      start: fc.constant(today + ahead),
      schedule: scheduleArb(today + ahead),
      holidayRule: fc.constantFrom<HolidayRule>('keep', 'working-day-before', 'working-day-after'),
      cycle: fc.option(
        fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 2, maxLength: 8 }),
      ),
      cycleOffset: fc.integer({ min: 0, max: 7 }),
      end: fc.oneof(
        fc.constant({ kind: 'never' as const }),
        fc.integer({ min: 1, max: 6 }).map((payments) => ({ kind: 'after' as const, payments })),
        fc
          .integer({ min: 0, max: 200 })
          .map((days) => ({ kind: 'on' as const, date: formatDate(addDays(today + ahead, days)) })),
      ),
      lastAmount: fc.option(fc.integer({ min: 0, max: 100_000 })),
    }),
  )
  .map((one) => ({
    today: formatDate(one.today),
    series: series({
      id: 'pay',
      direction: 'in',
      amount: 52_000,
      start: formatDate(one.start),
      schedule: one.schedule,
      holidayRule: one.holidayRule,
      end: one.end,
      ...(one.cycle === null ? {} : { amountCycle: one.cycle, cycleOffset: one.cycleOffset }),
      ...(one.lastAmount === null ? {} : { lastAmount: one.lastAmount }),
    }),
  }))
  // A monthly schedule that leaves out every month it falls in has no payments.
  .filter(({ series: one }) => {
    try {
      workOutPayments({ series: [one], holidays, from: one.start, to: one.start });
      return true;
    } catch {
      return false;
    }
  });

/** Each payment as its days and amount, and whether it's the last. */
const text = (payment: Payment) =>
  `${payment.originalDate} ${payment.date} ${payment.amount}${payment.isLast ? ' last' : ''}`;

function between(one: Series, from: string, to: string): Payment[] {
  return workOutPayments({ series: [one], holidays, from, to });
}

describe('planning a new payment from today (D840)', () => {
  it('never lands a payment before today, and keeps the day and amount of every payment from today', () => {
    fc.assert(
      fc.property(caseArb, ({ today, series: typed }) => {
        const result = startFromToday({ series: typed, today, holidays });
        const day = parseDate(today);
        const before = formatDate(addDays(day, -20));
        const yesterday = formatDate(addDays(day, -1));
        const far = formatDate(addDays(day, 800));

        // Nothing planned lands before today, unless nothing is left at all:
        // then it's as given, which adding refuses (D150).
        if (result.first !== null) expect(between(result.series, before, yesterday)).toEqual([]);
        else expect(result.series).toBe(typed);
        // Every payment from today is the same, day and amount, last or not.
        expect(between(result.series, today, far).map(text)).toEqual(
          between(typed, today, far).map(text),
        );
        // The first payment is the first from today, as planned.
        const first = between(typed, today, far)[0];
        expect(result.first).toEqual(
          first === undefined ? null : { originalDate: first.originalDate, date: first.date },
        );
        // What was passed over is the last payment that landed before today.
        const gone = between(typed, before, yesterday).at(-1);
        expect(result.gone).toEqual(
          gone === undefined ? null : { originalDate: gone.originalDate, date: gone.date },
        );
        // Nothing passed over: the series is saved exactly as given.
        if (result.gone === null) expect(result.series).toBe(typed);
      }),
      { numRuns: 600 },
    );
  });

  it('only ever passes over payments the weekend and bank holiday rule brought before today', () => {
    fc.assert(
      fc.property(caseArb, ({ today, series: typed }) => {
        const result = startFromToday({ series: typed, today, holidays });
        if (result.gone !== null) {
          expect(result.gone.originalDate >= today).toBe(true);
          expect(result.gone.date < today).toBe(true);
          // Moving to the working day before, or the last working day, which always does (D145).
          const lastWorkingDay =
            typed.schedule.kind === 'monthly' && typed.schedule.on.kind === 'last-working-day';
          expect(typed.holidayRule === 'working-day-before' || lastWorkingDay).toBe(true);
        }
      }),
      { numRuns: 300 },
    );
  });
});
