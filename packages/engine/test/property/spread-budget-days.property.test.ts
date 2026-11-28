// Property tests (fast-check) for a budget spread across the days with days
// taken lower on their own (step 4q-2, question 41, D749), on Sam's plan:
//
// - Whatever was taken off which days, and whatever was spent, each month's
//   days from today add up to exactly what's left of it, and no day is below
//   £0.00, so the plan and the bank still agree (D2, D31).
// - What's taken off a day comes off the month's own amount, never more than it.
// - "Take it off your spending money" takes exactly the amount asked, or all
//   there is when that's less, and no week goes up or below £0.00.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  type EditCommand,
  formatDate,
  type PaymentChange,
  type PlanInput,
  parseDate,
  type Spend,
  spendingMoneyOffer,
  workOutPlan,
} from '../../src/index.ts';
import { edited } from '../fixtures/edit.ts';
import { accountOf, pounds } from '../fixtures/plan.ts';
import { samPlan, samTravel } from '../fixtures/sam.ts';

const at = (date: string, days: number) => formatDate(addDays(parseDate(date), days));

const wish = fc.record({
  today: fc.integer({ min: 0, max: 60 }),
  amount: fc.integer({ min: 0, max: 40_000 }),
  weekly: fc.boolean(),
  // What's left of an ended week or month rolls into the next (D30): that
  // part stays, only the period's own amount comes down (D682, D749).
  rollOver: fc.boolean(),
  taken: fc.array(
    fc.record({ day: fc.integer({ min: -10, max: 70 }), off: fc.integer({ min: 1, max: 5_000 }) }),
    {
      maxLength: 8,
    },
  ),
  spends: fc.array(
    fc.record({
      day: fc.integer({ min: -10, max: 70 }),
      amount: fc.integer({ min: 1, max: 9_000 }),
    }),
    { maxLength: 6 },
  ),
  wanted: fc.integer({ min: 1, max: 60_000 }),
});

type Wish = typeof wish extends fc.Arbitrary<infer T> ? T : never;

function planOf(w: Wish): PlanInput {
  const today = at('2026-10-30', w.today);
  const food = samTravel({
    id: 'food',
    name: 'Food',
    amount: w.amount,
    every: w.weekly ? 'week' : 'month',
    leaves: 'spread',
    rollOver: w.rollOver,
    startsOn: '2026-10-01',
    createdAt: '2026-10-24T09:00:00Z',
  });
  const byDay = new Map<string, number>();
  for (const one of w.taken) {
    const day = at(today, one.day);
    byDay.set(day, (byDay.get(day) ?? 0) + one.off);
  }
  const changes: PaymentChange[] = [...byDay].map(([day, off]) => ({
    seriesId: 'food',
    originalDate: day,
    takenOff: off,
  }));
  const spends: Spend[] = w.spends.map((one, i) => ({
    id: `spend-${i}`,
    budgetId: 'food',
    amount: one.amount,
    spentOn: at(today, Math.min(0, one.day)),
    recordedAt: `${at(today, Math.min(0, one.day))}T12:00:00Z`,
  }));
  const sam = samPlan();
  return {
    ...sam,
    today,
    to: '2027-02-28',
    budgets: [food],
    spends,
    changes: [...(sam.changes ?? []), ...changes],
  };
}

describe('a spread budget with days taken lower (D749)', () => {
  it("every period's days from today add up to what's left of it, none below £0.00", () => {
    fc.assert(
      fc.property(wish, (w) => {
        const input = planOf(w);
        const plan = workOutPlan(input);
        const food = plan.budgets.find((one) => one.budget.id === 'food');
        const rows = accountOf(plan).rows.filter(
          (row) => row.kind === 'budget' && row.budgetId === 'food',
        );
        for (const row of rows) expect(-row.change).toBeGreaterThan(0);
        for (const period of food?.periods ?? []) {
          if (period.end > input.to) continue;
          const inIt = rows
            .filter((row) => row.date >= period.start && row.date <= period.end)
            .reduce((sum, row) => sum - row.change, 0);
          expect(inIt).toBe(period.left);
          expect(period.base).toBeGreaterThanOrEqual(0);
          expect(period.base).toBeLessThanOrEqual(w.amount);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('taking it off takes exactly what was asked, or all there is, and no week goes up', () => {
    fc.assert(
      fc.property(wish, (w) => {
        const input = planOf(w);
        const offer = spendingMoneyOffer(input, 'current', w.wanted);
        const taken = offer.weeks.reduce((sum, week) => sum + week.before - week.after, 0);
        expect(taken).toBe(offer.amount);
        expect(offer.amount).toBeLessThanOrEqual(w.wanted);
        for (const week of offer.weeks) {
          expect(week.after).toBeGreaterThanOrEqual(0);
          expect(week.after).toBeLessThan(week.before);
        }
        if (offer.command === null) return;
        const after = edited(input, offer.command as EditCommand).after;
        const end = (one: PlanInput) => accountOf(workOutPlan(one)).days.at(-1)?.balance ?? 0;
        expect(end(after) - end(input)).toBe(offer.amount);
        // Less than asked only when nothing more could come off.
        if (offer.amount < w.wanted) {
          expect(spendingMoneyOffer(after, 'current', 1).command).toBeNull();
        }
      }),
      { numRuns: 200 },
    );
  });
});

it('the example in the header holds: £120.00 a month is £4.80 a day from Fri 6 Nov', () => {
  const plan = workOutPlan(
    planOf({
      today: 7,
      amount: pounds('120.00'),
      weekly: false,
      rollOver: false,
      taken: [],
      spends: [],
      wanted: 1,
    }),
  );
  expect(plan.budgets[0]?.current?.perDay).toBe(480);
});
