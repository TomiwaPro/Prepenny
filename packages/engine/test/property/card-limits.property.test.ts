// Property tests (fast-check) for card limits (step 4m, D669 to D672):
// rules that must hold for thousands of made-up cards, budgets on them,
// spends and bills.
//
// - Used now is Left now plus what's been spent on the card, and the
//   spending is never more than every spend dated by today (D671).
// - "Over now" is used minus the limit exactly when that's above zero, and
//   nothing with no limit (D669).
// - Each run over the limit is days in a row, in date order, never
//   overlapping or touching the next, from today on, over by more than
//   nothing, with its most at least its first day's (D672, as D82).
// - The answer is the same whatever order the records are given in.
// - Raising the limit never makes a run start earlier or adds a day over.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  type Budget,
  type CardUse,
  type Debt,
  type DebtsInput,
  formatDate,
  parseDate,
  type Series,
  type Spend,
  type Tick,
  workOutDebts,
} from '../../src/index.ts';
import { noBankHolidays } from '../fixtures/holidays.ts';

const TODAY = '2026-11-08';
const at = (days: number) => formatDate(addDays(parseDate(TODAY), days));

interface Made {
  readonly kind: 'credit-card' | 'pay-later';
  readonly balance: number;
  readonly limit: number | null;
  readonly rate: string | null;
  readonly budget: number;
  readonly billDay: number;
  readonly spends: readonly { readonly amount: number; readonly daysAgo: number }[];
  readonly payment: number;
  readonly ticked: boolean;
}

const made: fc.Arbitrary<Made> = fc.record({
  kind: fc.constantFrom('credit-card' as const, 'pay-later' as const),
  balance: fc.integer({ min: 0, max: 300_000 }),
  limit: fc.option(fc.integer({ min: 1, max: 400_000 }), { nil: null }),
  rate: fc.option(fc.constantFrom('0', '9.9', '24.9', '39.9'), { nil: null }),
  budget: fc.integer({ min: 100, max: 80_000 }),
  billDay: fc.integer({ min: 1, max: 31 }),
  spends: fc.array(
    fc.record({
      amount: fc.integer({ min: 1, max: 20_000 }),
      daysAgo: fc.integer({ min: -3, max: 60 }),
    }),
    { maxLength: 6 },
  ),
  payment: fc.integer({ min: 0, max: 50_000 }),
  ticked: fc.boolean(),
});

function inputOf(one: Made, limit = one.limit): DebtsInput {
  const card: Debt = {
    id: 'card',
    name: 'Card',
    kind: one.kind,
    currency: 'GBP',
    balance: one.balance,
    balanceOn: at(-40),
    balanceAt: `${at(-40)}T08:00:00Z`,
    startingBalance: one.balance,
    ...(one.kind === 'credit-card' && one.rate !== null
      ? { interestRate: one.rate, statementDay: 10 }
      : {}),
    ...(limit === null ? {} : { limit }),
  };
  const budget: Budget = {
    id: 'food',
    accountId: 'current',
    name: 'Food',
    amount: one.budget,
    every: 'month',
    leaves: 'pay-later',
    rollOver: false,
    startsOn: at(-70),
    billDay: one.billDay,
    cardId: 'card',
    createdAt: `${at(-70)}T08:00:00Z`,
  };
  const spends: Spend[] = one.spends.map((spend, i) => ({
    id: `spend-${i}`,
    budgetId: 'food',
    amount: spend.amount,
    spentOn: at(-spend.daysAgo),
    recordedAt: `${at(-spend.daysAgo)}T12:00:00Z`,
  }));
  const payments: Series[] =
    one.payment === 0
      ? []
      : [
          {
            id: 'pay-card',
            accountId: 'current',
            name: 'Card',
            direction: 'out',
            amount: one.payment,
            start: at(-20),
            schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 20 } },
            end: { kind: 'never' },
            holidayRule: 'keep',
            type: 'debt',
            isEstimate: false,
            familyId: 'pay-card',
            familyCreatedAt: `${at(-70)}T08:00:00Z`,
            debtId: 'card',
          },
        ];
  const ticks: Tick[] = one.ticked
    ? [
        {
          seriesId: 'pay-card',
          originalDate: at(-20),
          tickedAt: `${at(-20)}T09:00:00Z`,
          paidOn: at(-20),
        },
      ]
    : [];
  return {
    debts: [card],
    series: payments,
    ticks: one.payment === 0 ? [] : ticks,
    budgets: [budget],
    spends,
    holidays: noBankHolidays,
    today: TODAY,
    to: at(400),
  };
}

function worked(input: DebtsInput): { use: CardUse; leftNow: number } {
  const plan = workOutDebts(input).debts[0];
  if (plan?.card === null || plan?.card === undefined) throw new Error('Not a card');
  return { use: plan.card, leftNow: plan.leftNow };
}

describe('Card limits, for any card (step 4m)', () => {
  it('Used now is Left now plus what is spent on it, and over now follows from the limit', () => {
    fc.assert(
      fc.property(made, (one) => {
        const { use, leftNow } = worked(inputOf(one));
        expect(use.used).toBe(leftNow + use.spent);
        const spentByToday = one.spends
          .filter((spend) => spend.daysAgo >= 0)
          .reduce((sum, spend) => sum + spend.amount, 0);
        expect(use.spent).toBeGreaterThanOrEqual(0);
        expect(use.spent).toBeLessThanOrEqual(spentByToday);
        expect(use.limit).toBe(one.limit);
        expect(use.overNow).toBe(
          one.limit !== null && use.used > one.limit ? use.used - one.limit : null,
        );
        if (one.limit === null) expect(use.overLimit).toEqual([]);
      }),
      { numRuns: 500 },
    );
  });

  it('Runs over the limit are in order, apart, from today on, and over by more than nothing', () => {
    fc.assert(
      fc.property(made, (one) => {
        const { use } = worked(inputOf(one));
        let after = TODAY;
        for (const run of use.overLimit) {
          expect(run.over).toBeGreaterThan(0);
          expect(run.most).toBeGreaterThanOrEqual(run.over);
          expect(run.date >= after).toBe(true);
          expect(run.lastDate >= run.date).toBe(true);
          expect(run.mostOn >= run.date && run.mostOn <= run.lastDate).toBe(true);
          // The next run starts at least a day after this one ends, with a day under between.
          after = formatDate(addDays(parseDate(run.lastDate), 2));
        }
      }),
      { numRuns: 500 },
    );
  });

  it('The same whatever order the spends are given in', () => {
    fc.assert(
      fc.property(made, (one) => {
        const input = inputOf(one);
        const reversed = { ...input, spends: [...(input.spends ?? [])].reverse() };
        expect(worked(reversed).use).toEqual(worked(input).use);
      }),
      { numRuns: 300 },
    );
  });

  it('A higher limit never adds a day over it', () => {
    fc.assert(
      fc.property(made, fc.integer({ min: 1, max: 100_000 }), (one, more) => {
        if (one.limit === null) return;
        const daysOver = (use: CardUse) =>
          use.overLimit.reduce(
            (sum, run) => sum + (parseDate(run.lastDate) - parseDate(run.date) + 1),
            0,
          );
        const lower = worked(inputOf(one)).use;
        const higher = worked(inputOf(one, one.limit + more)).use;
        expect(daysOver(higher)).toBeLessThanOrEqual(daysOver(lower));
        const firstLower = lower.overLimit[0]?.date ?? '9999-12-31';
        const firstHigher = higher.overLimit[0]?.date ?? '9999-12-31';
        expect(firstHigher >= firstLower).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});
