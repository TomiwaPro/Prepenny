// The owner's answer on D755 (D757): typing a budget's usual amount again
// puts back what was taken off a week or month from this one on, and Change
// this budget says so before saving, naming each week or month, with the
// total when there's more than one. Nothing taken off, nothing said.

import {
  applyWrites,
  type Budget,
  editPlan,
  type PaymentChange,
  type PlanRecords,
} from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { examplePlan } from '../../data/example-plan.ts';
import { putsBackLine, whatSavingPutsBack } from '../../lib/budget-puts-back.ts';
import { editInputOf, workOutPlanTo } from '../../lib/plan-input.ts';

const FRI_6_NOV = '2026-11-06';

/** Food, £120.00 a week, all of it leaving at the start of each week: Fri to Thu, as Sam's weeks go from his Friday pay. */
const weekly: Budget = {
  id: 'food',
  accountId: 'current',
  name: 'Food',
  amount: 12_000,
  every: 'week',
  leaves: 'at-start',
  rollOver: false,
  startsOn: '2026-10-30',
  createdAt: '2026-10-24T09:00:00Z',
};

/** Question 41's Food: £120.00 a month, spread across the days. */
const monthly: Budget = {
  ...weekly,
  every: 'month',
  leaves: 'spread',
  startsOn: '2026-10-25',
};

const planWith = (budget: Budget, changes: readonly PaymentChange[]): PlanRecords => ({
  ...examplePlan,
  budgets: [budget],
  changes: [...(examplePlan.changes ?? []), ...changes],
});

/** A week or month taken lower on its own, as "your bank shows less" keeps it (D682). */
const lower = (start: string, amount: number): PaymentChange => ({
  seriesId: 'food',
  originalDate: start,
  amount,
});

/** The words, with the spaces inside a date as plain spaces. */
const lineOf = (records: PlanRecords, today: string) => {
  const back = whatSavingPutsBack(records, today, 'food');
  return back === null ? null : putsBackLine(back, 'Food', today).replace(/ /g, ' ');
};

describe('the line before saving names each week or month taken lower (D757)', () => {
  it("the owner's example: this week only", () => {
    const records = planWith(weekly, [lower(FRI_6_NOV, 8000)]);
    expect(whatSavingPutsBack(records, FRI_6_NOV, 'food')).toEqual({
      every: 'week',
      weeks: [{ when: 'this', start: FRI_6_NOV, amount: 4000 }],
      total: 4000,
    });
    expect(lineOf(records, FRI_6_NOV)).toBe(
      "£40.00 was taken off this week's Food. Saving puts it back.",
    );
  });

  it('next week only, as when it leaves at the start of each week', () => {
    const records = planWith(weekly, [lower('2026-11-13', 10_000)]);
    expect(lineOf(records, '2026-11-08')).toBe(
      "£20.00 was taken off next week's Food. Saving puts it back.",
    );
  });

  it('a later week only', () => {
    const records = planWith(weekly, [lower('2026-11-20', 11_000)]);
    expect(lineOf(records, FRI_6_NOV)).toBe(
      '£10.00 was taken off Food for the week from Fri 20 Nov. Saving puts it back.',
    );
  });

  it('more than one: each, and the total', () => {
    expect(
      lineOf(planWith(weekly, [lower(FRI_6_NOV, 8000), lower('2026-11-13', 10_000)]), FRI_6_NOV),
    ).toBe(
      '£60.00 was taken off Food: £40.00 this week and £20.00 next week. Saving puts it all back.',
    );
    expect(
      lineOf(
        planWith(weekly, [
          lower(FRI_6_NOV, 8000),
          lower('2026-11-13', 10_000),
          lower('2026-11-20', 11_000),
        ]),
        FRI_6_NOV,
      ),
    ).toBe(
      '£70.00 was taken off Food: £40.00 this week, £20.00 next week and £10.00 the week from Fri 20 Nov. Saving puts it all back.',
    );
  });

  it("a day of question 41's Food: this month's", () => {
    const records = planWith(monthly, [
      { seriesId: 'food', originalDate: FRI_6_NOV, takenOff: 480 },
    ]);
    expect(lineOf(records, FRI_6_NOV)).toBe(
      "£4.80 was taken off this month's Food. Saving puts it back.",
    );
  });

  // Sam has no monthly payday, so a month is a calendar month (D107).
  it('months: next month, and a later one in another year', () => {
    const atStart: Budget = { ...monthly, leaves: 'at-start' };
    expect(lineOf(planWith(atStart, [lower('2026-12-01', 10_000)]), FRI_6_NOV)).toBe(
      "£20.00 was taken off next month's Food. Saving puts it back.",
    );
    expect(lineOf(planWith(atStart, [lower('2027-01-01', 10_000)]), FRI_6_NOV)).toBe(
      '£20.00 was taken off Food for the month from Fri 1 Jan 2027. Saving puts it back.',
    );
    expect(
      lineOf(
        planWith(atStart, [lower('2026-11-01', 9000), lower('2026-12-01', 10_000)]),
        FRI_6_NOV,
      ),
    ).toBe(
      '£50.00 was taken off Food: £30.00 this month and £20.00 next month. Saving puts it all back.',
    );
  });

  it('says exactly what saving the usual amount does', () => {
    const records = planWith(weekly, [lower(FRI_6_NOV, 8000), lower('2026-11-13', 10_000)]);
    const edit = editPlan(editInputOf(records, FRI_6_NOV), {
      kind: 'change-budget',
      budgetId: 'food',
      edits: { amount: 12_000 },
    });
    const own = (one: PlanRecords) =>
      workOutPlanTo(one, FRI_6_NOV, '2026-11-30')
        .budgets[0]?.periods.filter((period) => period.start <= '2026-11-20')
        .map((period) => [period.start, period.base]);
    // From the week with today in it.
    expect(own(records)).toEqual([
      [FRI_6_NOV, 8000],
      ['2026-11-13', 10_000],
      ['2026-11-20', 12_000],
    ]);
    const after = applyWrites(records, edit.writes);
    expect(own(after)).toEqual([
      [FRI_6_NOV, 12_000],
      ['2026-11-13', 12_000],
      ['2026-11-20', 12_000],
    ]);
    // Once it's back, there's nothing more to say.
    expect(whatSavingPutsBack(after, FRI_6_NOV, 'food')).toBeNull();
  });
});

describe('nothing extra is said when nothing was taken off (D757)', () => {
  it('a budget never taken lower', () => {
    expect(whatSavingPutsBack(planWith(weekly, []), FRI_6_NOV, 'food')).toBeNull();
  });

  it('a week taken lower that has ended stays as it was, so nothing comes back', () => {
    expect(
      whatSavingPutsBack(planWith(weekly, [lower('2026-10-30', 8000)]), FRI_6_NOV, 'food'),
    ).toBeNull();
  });

  it('a pay-later budget, which is never taken lower', () => {
    const payLater: Budget = { ...monthly, leaves: 'pay-later', billDay: 28 };
    expect(whatSavingPutsBack(planWith(payLater, []), FRI_6_NOV, 'food')).toBeNull();
  });

  it('a budget that is not in the plan', () => {
    expect(whatSavingPutsBack(planWith(weekly, []), FRI_6_NOV, 'gone')).toBeNull();
  });
});
