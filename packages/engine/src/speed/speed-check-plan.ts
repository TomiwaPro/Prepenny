// The plan brief 5.8's speed check works out: 100 payments, each repeating
// every week, over 24 months (ARCHITECTURE.md 2.8, D134). The engine's own
// speed test (test/speed/speed.test.ts) and the app's speed page (step 4p,
// apps/web/app/speed/) both time this same plan, so a phone's figure and the
// building computer's measure the same work.
//
// A busy plan: 100 weekly series over a current account and a savings
// account. Every tenth is money coming in, a few move money to savings, a
// third move to the working day before a weekend or bank holiday, and some
// payments have one-off changes and ticks, as a real plan would. Every name
// is made up ("Weekly payment 7"), and it's never anyone's own plan.

import type { PlanInput, Tick } from '../balance/types.ts';
import { addMonths, formatDate, parseDate } from '../dates/day.ts';
import type { BankHolidayLookup } from '../dates/working-days.ts';
import type { PaymentChange, Series } from '../schedule/types.ts';

/** The day the speed check's plan starts on: Sam's example day, Sun 25 Oct 2026. */
export const SPEED_CHECK_TODAY = '2026-10-25';

/** How many repeating payments the speed check's plan has (brief 5.8). */
export const SPEED_CHECK_SERIES = 100;

/** How far ahead it's worked out: 24 months, the furthest the plan can show (brief 4.8). */
export const SPEED_CHECK_MONTHS = 24;

/** The speed check's plan, with the bank holidays its dates move round. */
export function speedCheckPlan(holidays: BankHolidayLookup): PlanInput {
  const today = SPEED_CHECK_TODAY;
  const series: Series[] = [];
  const changes: PaymentChange[] = [];
  const ticks: Tick[] = [];
  for (let i = 0; i < SPEED_CHECK_SERIES; i += 1) {
    const id = `weekly-${i}`;
    const start = formatDate(parseDate('2026-10-19') + (i % 14));
    const direction = i % 10 === 0 ? 'in' : i % 25 === 7 ? 'transfer' : 'out';
    series.push({
      id,
      accountId: 'current',
      ...(direction === 'transfer' ? { toAccountId: 'savings' } : {}),
      name: `Weekly payment ${i}`,
      direction,
      amount: direction === 'in' ? 40_000 + i : 1_000 + 37 * i,
      start,
      schedule: { kind: 'weekly', every: 1 },
      end: { kind: 'never' },
      holidayRule: i % 3 === 0 ? 'working-day-before' : 'keep',
      type: direction === 'in' ? 'pay' : direction === 'transfer' ? 'savings' : 'bills',
      isEstimate: i % 10 === 0,
      familyId: id,
      familyCreatedAt: `2026-10-${String(1 + (i % 24)).padStart(2, '0')}T08:${String(i % 60).padStart(2, '0')}:00Z`,
    });
    // A few one-off changes: a new amount, a move and a removal.
    if (i % 7 === 0) {
      const later = formatDate(parseDate(start) + 7 * (4 + (i % 30)));
      changes.push({ seriesId: id, originalDate: later, amount: 2_500 + i });
    }
    if (i % 11 === 0) {
      const later = formatDate(parseDate(start) + 7 * (10 + (i % 40)));
      changes.push({
        seriesId: id,
        originalDate: later,
        newDate: formatDate(parseDate(later) + 2),
      });
    }
    if (i % 13 === 0) {
      changes.push({
        seriesId: id,
        originalDate: formatDate(parseDate(start) + 7 * 20),
        skipped: true,
      });
    }
    // Payments from before today, ticked after the balance update.
    if (i % 5 === 0 && parseDate(start) < parseDate(today)) {
      ticks.push({
        seriesId: id,
        originalDate: start,
        tickedAt: '2026-10-25T10:00:00Z',
        paidOn: start,
      });
    }
  }
  return {
    accounts: [
      { id: 'current', kind: 'current', overdraftLimit: 50_000, warningLevel: 2_000 },
      { id: 'savings', kind: 'savings', overdraftLimit: 0, warningLevel: 0 },
    ],
    balanceUpdates: [
      {
        id: 'current-today',
        accountId: 'current',
        balance: 120_000,
        checkedOn: today,
        checkedAt: '2026-10-25T09:00:00Z',
      },
      {
        id: 'savings-today',
        accountId: 'savings',
        balance: 50_000,
        checkedOn: today,
        checkedAt: '2026-10-25T09:00:00Z',
      },
    ],
    series,
    changes,
    ticks,
    mainPayFamilyId: 'weekly-0',
    holidays,
    today,
    to: formatDate(addMonths(parseDate(today), SPEED_CHECK_MONTHS)),
  };
}
