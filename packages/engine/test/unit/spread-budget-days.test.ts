// Step 4q-2, question 41 (D749): a budget spread across the days comes down
// day by day when "your bank shows less" is taken off, so this week's days
// come off first, then next week's, as weekly spending money does, in the
// order the money leaves the account. The owner's example, a month ending in
// the middle of a week, and a spread budget that runs out. All in whole pence.

import { describe, expect, it } from 'vitest';
import {
  type Budget,
  balanceDifference,
  type EditCommand,
  type EditInput,
  EngineInputError,
  editPlan,
  type Plan,
  type PlanInput,
  type Spend,
  spendingMoneyOffer,
  type TickInUpdate,
  workOutPlan,
} from '../../src/index.ts';
import { canonical, edited } from '../fixtures/edit.ts';
import { accountOf, pounds } from '../fixtures/plan.ts';
import { samPlan, samSpend, samTravel } from '../fixtures/sam.ts';

const FRI_6_NOV = '2026-11-06';
const AT_9_14 = '2026-11-06T09:14:00Z';

/**
 * Question 41's Food: £120.00 a month from the current account, spread
 * across the days, made before Sam's Spending money (which was made on Sun 25
 * Oct). Sam is paid weekly, so a monthly budget runs from the 1st (D29).
 */
function samFood(fields: Partial<Budget> = {}): Budget {
  return samTravel({
    id: 'food',
    name: 'Food',
    amount: pounds('120.00'),
    every: 'month',
    leaves: 'spread',
    startsOn: '2026-10-25',
    createdAt: '2026-10-24T09:00:00Z',
    ...fields,
  });
}

const foodSpend = (id: string, amount: string, spentOn: string, recordedAt: string): Spend =>
  samSpend(id, amount, spentOn, recordedAt, 'food');

/** Each day a budget leaves from the current account, to `until`. */
function budgetDays(plan: Plan, budgetId: string, until: string): [string, number][] {
  return accountOf(plan)
    .rows.filter((row) => row.kind === 'budget' && row.budgetId === budgetId && row.date <= until)
    .map((row) => [row.date, -row.change]);
}

const foodOf = (plan: Plan) => plan.budgets.find((one) => one.budget.id === 'food');

/**
 * Update balance on Fri 6 Nov with the bank showing `less` less than
 * PrePenny expected: every payment up to today ticked, except today's
 * Spending money, which is still to spend, as in bank-shows-less.test.ts.
 */
function bankShowsLess(input: PlanInput, less: string): PlanInput {
  const account = accountOf(workOutPlan(input));
  const stillToday = account.rows
    .filter((row) => row.date === input.today && (row.kind === 'budget' || isSpendingToday(row)))
    .reduce((sum, row) => sum - row.change, 0);
  const ticks: TickInUpdate[] = account.rows
    .filter((row) => !row.ticked && row.date <= input.today && row.kind === 'payment')
    .filter((row) => !isSpendingToday(row))
    .map((row) => ({
      seriesId: row.payment.seriesId,
      originalDate: row.payment.originalDate,
      tickedAt: AT_9_14,
    }));
  const command: EditCommand = {
    kind: 'update-balance',
    update: {
      id: 'update-6-nov',
      accountId: 'current',
      balance: account.expected + stillToday - pounds(less),
      checkedOn: input.today,
      checkedAt: AT_9_14,
    },
    ticks,
  };
  return edited(input, command).after;
}

function isSpendingToday(row: { payment: { seriesId: string; originalDate: string } }): boolean {
  return row.payment.seriesId === 'spending-money' && row.payment.originalDate === FRI_6_NOV;
}

function refusedWith(code: string, input: EditInput, command: EditCommand): void {
  let error: unknown = null;
  try {
    editPlan(input, command);
  } catch (caught) {
    error = caught;
  }
  expect(error, `expected a refusal: ${code}`).toBeInstanceOf(EngineInputError);
  expect((error as EngineInputError).code).toBe(code);
  // Never amounts or names (CLAUDE.md: privacy).
  expect((error as Error).message).not.toMatch(/Spending money|Food|£|\d+\.\d\d/);
}

describe("question 41's example: Sam, Food £120.00 a month spread, his bank £40.00 less on Fri 6 Nov", () => {
  const plain = samPlan({ today: FRI_6_NOV, budgets: [samFood()] });
  const less = bankShowsLess(plain, '40.00');

  it('before: Food leaves £4.80 a day, so this week has £87.60 of spending money', () => {
    expect(balanceDifference(less, 'update-6-nov')?.difference).toBe(-pounds('40.00'));
    const plan = workOutPlan(less);
    expect(foodOf(plan)?.current).toMatchObject({
      start: '2026-11-01',
      end: '2026-11-30',
      base: 12_000,
      left: 12_000,
      perDay: 480,
    });
    // Fri 6 Nov to Thu 12 Nov: seven days of Food and Fri 6 Nov's Spending money.
    expect(accountOf(plan).leftToSpend?.amount).toBe(pounds('87.60'));
  });

  it("takes Friday's Food first, then the Spending money: this week comes down by the whole £40.00", () => {
    const offer = spendingMoneyOffer(less, 'current', pounds('40.00'));
    expect(offer).toMatchObject({ wanted: 4000, amount: 4000, unit: 'week' });
    // In the order the money leaves (D684, D690): on Fri 6 Nov, Food (added
    // first) then the Spending money. £4.80 and £35.20 make £40.00.
    expect(offer.command?.cuts).toEqual([
      { kind: 'budget-day', budgetId: 'food', day: FRI_6_NOV, amount: 0, from: 480 },
      {
        kind: 'payment',
        seriesId: 'spending-money',
        originalDate: FRI_6_NOV,
        amount: 1880,
        from: 5400,
      },
    ]);
    // The one line shown before anything is saved:
    // "This week: £47.60 instead of £87.60."
    expect(offer.weeks).toEqual([
      { start: FRI_6_NOV, end: '2026-11-12', number: 0, current: true, before: 8760, after: 4760 },
    ]);
  });

  it('saved, every other day of Food still leaves £4.80, and the lowest point is back where it was', () => {
    const offer = spendingMoneyOffer(less, 'current', pounds('40.00'));
    const { edit, after } = edited(less, offer.command as EditCommand);
    // Kept as one change on the budget for Fri 6 Nov: £4.80 less that day.
    expect(after.changes?.filter((one) => one.seriesId === 'food')).toEqual([
      { seriesId: 'food', originalDate: FRI_6_NOV, takenOff: 480 },
    ]);
    const plan = workOutPlan(after);
    expect(foodOf(plan)?.current).toMatchObject({ base: 11_520, left: 11_520, perDay: 480 });
    const days = budgetDays(plan, 'food', '2026-11-30');
    expect(days[0]).toEqual(['2026-11-07', 480]);
    expect(days).toHaveLength(24);
    expect(days.every(([, amount]) => amount === 480)).toBe(true);
    expect(accountOf(plan).leftToSpend?.amount).toBe(pounds('47.60'));
    expect(accountOf(plan).lowestPoint.balance).toBe(
      accountOf(workOutPlan(plain)).lowestPoint.balance,
    );
    // One Undo puts it all back.
    expect(canonical(edited(after, { kind: 'undo', edit }).after)).toEqual(canonical(less));
  });

  it("the next day, Food's days are as they were shown: £4.80 each to the end of November", () => {
    const offer = spendingMoneyOffer(less, 'current', pounds('40.00'));
    const after = edited(less, offer.command as EditCommand).after;
    const saturday = workOutPlan({ ...after, today: '2026-11-07' });
    expect(foodOf(saturday)?.current).toMatchObject({ base: 11_520, left: 11_520, perDay: 480 });
    expect(budgetDays(saturday, 'food', '2026-11-30').every(([, amount]) => amount === 480)).toBe(
      true,
    );
  });

  it('Food alone: the whole week of Food goes first, then next Friday and Saturday', () => {
    // Without the Spending money (as for someone who can't change it, D686).
    const offer = spendingMoneyOffer(less, 'current', pounds('40.00'), new Set(['spending-money']));
    // Seven days of £4.80 is £33.60; then Fri 13 Nov's £4.80, and £1.60 of Sat 14 Nov.
    expect(
      offer.command?.cuts.map((cut) => [cut.kind, 'day' in cut ? cut.day : '', cut.amount]),
    ).toEqual([
      ['budget-day', '2026-11-06', 0],
      ['budget-day', '2026-11-07', 0],
      ['budget-day', '2026-11-08', 0],
      ['budget-day', '2026-11-09', 0],
      ['budget-day', '2026-11-10', 0],
      ['budget-day', '2026-11-11', 0],
      ['budget-day', '2026-11-12', 0],
      ['budget-day', '2026-11-13', 0],
      ['budget-day', '2026-11-14', 320],
    ]);
    expect(offer.weeks.map((week) => [week.start, week.before, week.after])).toEqual([
      [FRI_6_NOV, 8760, 5400],
      ['2026-11-13', 8760, 8120],
    ]);
    const after = workOutPlan(edited(less, offer.command as EditCommand).after);
    expect(foodOf(after)?.current).toMatchObject({ base: 8000, left: 8000, perDay: 480 });
    expect(budgetDays(after, 'food', '2026-11-16')).toEqual([
      ['2026-11-14', 320],
      ['2026-11-15', 480],
      ['2026-11-16', 480],
    ]);
  });

  it('for any amount, what comes off adds up to it, no week goes below £0.00 and none goes up', () => {
    for (const amount of [1, 479, 480, 481, 5879, 5880, 5881, 10_000, 50_000]) {
      const offer = spendingMoneyOffer(less, 'current', amount);
      const taken = offer.weeks.reduce((sum, week) => sum + week.before - week.after, 0);
      expect(offer.amount).toBe(amount);
      expect(taken).toBe(amount);
      for (const week of offer.weeks) {
        expect(week.after).toBeGreaterThanOrEqual(0);
        expect(week.after).toBeLessThan(week.before);
      }
      const after = edited(less, offer.command as EditCommand).after;
      // Every balance from the end of today is exactly `amount` higher by the end of the year ahead.
      const end = (input: PlanInput) => accountOf(workOutPlan(input)).days.at(-1)?.balance ?? 0;
      expect(end(after) - end(less)).toBe(amount);
    }
  });
});

describe('a month ending in the middle of a week (D749)', () => {
  // Fri 27 Nov to Thu 3 Dec is one of Sam's weeks. £100.00 of Food was
  // spent in November, so its last four days leave £5.00 each; December's
  // £120.00 is £3.87 a day, with £3.90 on Thu 31 Dec.
  const input = samPlan({
    today: '2026-11-27',
    budgets: [samFood()],
    spends: [foodSpend('shop-26-nov', '100.00', '2026-11-26', '2026-11-26T18:00:00Z')],
  });

  it("this week's days come first in both months, in the order they leave, then next week's", () => {
    const offer = spendingMoneyOffer(input, 'current', pounds('80.00'));
    expect(offer.command?.cuts).toEqual([
      { kind: 'budget-day', budgetId: 'food', day: '2026-11-27', amount: 0, from: 500 },
      {
        kind: 'payment',
        seriesId: 'spending-money',
        originalDate: '2026-11-27',
        amount: 0,
        from: 5400,
      },
      { kind: 'budget-day', budgetId: 'food', day: '2026-11-28', amount: 0, from: 500 },
      { kind: 'budget-day', budgetId: 'food', day: '2026-11-29', amount: 0, from: 500 },
      { kind: 'budget-day', budgetId: 'food', day: '2026-11-30', amount: 0, from: 500 },
      { kind: 'budget-day', budgetId: 'food', day: '2026-12-01', amount: 0, from: 387 },
      { kind: 'budget-day', budgetId: 'food', day: '2026-12-02', amount: 174, from: 387 },
    ]);
    // Before: £20.00 of November's Food, £54.00, and three days of December's at £3.87.
    expect(offer.weeks).toEqual([
      {
        start: '2026-11-27',
        end: '2026-12-03',
        number: 0,
        current: true,
        before: 8561,
        after: 561,
      },
    ]);
  });

  it('each month comes down by its own days, and the rest of December leaves what it did', () => {
    const offer = spendingMoneyOffer(input, 'current', pounds('80.00'));
    const after = workOutPlan(edited(input, offer.command as EditCommand).after);
    const food = foodOf(after);
    expect(food?.periods[0]).toMatchObject({ start: '2026-11-01', base: 10_000, left: 0 });
    expect(food?.periods[1]).toMatchObject({
      start: '2026-12-01',
      base: 11_400,
      left: 11_400,
      perDay: 387,
    });
    const december = budgetDays(after, 'food', '2026-12-31');
    expect(december.slice(0, 3)).toEqual([
      ['2026-12-02', 174],
      ['2026-12-03', 387],
      ['2026-12-04', 387],
    ]);
    expect(december.at(-1)).toEqual(['2026-12-31', 390]);
    expect(december.reduce((sum, [, amount]) => sum + amount, 0)).toBe(11_400);
  });
});

describe('a spread budget that runs out (D749)', () => {
  it("takes every day of it when that's all the spending money there is, and says how much", () => {
    // Food ends with November, and the Spending money can't change (D686).
    const input = bankShowsLess(
      samPlan({ today: FRI_6_NOV, budgets: [samFood({ endsOn: '2026-11-30' })] }),
      '150.00',
    );
    const offer = spendingMoneyOffer(
      input,
      'current',
      pounds('150.00'),
      new Set(['spending-money']),
    );
    // 25 days of £4.80 from today: only £120.00 can come off.
    expect(offer).toMatchObject({ wanted: 15_000, amount: 12_000 });
    expect(offer.command?.cuts).toHaveLength(25);
    expect(offer.weeks.map((week) => [week.start, week.before - week.after])).toEqual([
      [FRI_6_NOV, 3360],
      ['2026-11-13', 3360],
      ['2026-11-20', 3360],
      ['2026-11-27', 1920],
    ]);
    const after = workOutPlan(edited(input, offer.command as EditCommand).after);
    expect(foodOf(after)?.current).toMatchObject({ base: 0, left: 0 });
    expect(budgetDays(after, 'food', '2026-11-30')).toEqual([]);
  });

  it('spent past what was taken off: the days taken lower stay at £0.00 and the month still adds up', () => {
    const input = samPlan({ today: FRI_6_NOV, budgets: [samFood()] });
    const offer = spendingMoneyOffer(
      input,
      'current',
      pounds('40.00'),
      new Set(['spending-money']),
    );
    const after = edited(input, offer.command as EditCommand).after;
    // Then £75.00 of Food is spent on Sun 8 Nov, leaving £5.00 for the month.
    const spent = edited(
      { ...after, today: '2026-11-08' },
      {
        kind: 'spend',
        spend: foodSpend('big-shop', '75.00', '2026-11-08', '2026-11-08T11:00:00Z'),
      },
    ).after;
    const plan = workOutPlan(spent);
    expect(foodOf(plan)?.current).toMatchObject({ base: 8000, spent: 7500, left: 500 });
    const days = budgetDays(plan, 'food', '2026-11-30');
    // Never below £0.00, every day taken lower leaves nothing, and the days
    // add up to exactly what's left, so the plan and the bank still agree (D2).
    expect(days.every(([, amount]) => amount > 0)).toBe(true);
    expect(days.some(([day]) => day <= '2026-11-14')).toBe(false);
    expect(days.reduce((sum, [, amount]) => sum + amount, 0)).toBe(500);
  });

  it('spent past the whole month: nothing more leaves, whatever was taken off', () => {
    const input = samPlan({ today: FRI_6_NOV, budgets: [samFood()] });
    const offer = spendingMoneyOffer(
      input,
      'current',
      pounds('40.00'),
      new Set(['spending-money']),
    );
    const after = edited(input, offer.command as EditCommand).after;
    const spent = edited(after, {
      kind: 'spend',
      spend: foodSpend('bigger-shop', '130.00', FRI_6_NOV, '2026-11-06T11:00:00Z'),
    }).after;
    const plan = workOutPlan(spent);
    expect(foodOf(plan)?.current).toMatchObject({ left: 0 });
    expect(budgetDays(plan, 'food', '2026-11-30')).toEqual([]);
  });
});

describe("with roll-over, only the week's own amount comes down (D682, D749)", () => {
  // From the outside review of step 4q-2: Travel, £25.00 a week spread, with
  // roll-over on and nothing spent, so this week has £25.00 of its own and
  // £50.00 rolled over from the two weeks before: £10.71 a day, £10.74 on Thu.
  const input = samPlan({
    today: FRI_6_NOV,
    budgets: [samTravel({ leaves: 'spread', rollOver: true })],
  });

  it("takes this week's Travel days only as far as its own £25.00, then goes on to next week", () => {
    const offer = spendingMoneyOffer(input, 'current', pounds('100.00'));
    const travel = workOutPlan(input).budgets[0]?.current;
    expect(travel).toMatchObject({ base: 2500, rolledOver: 5000, amount: 7500, perDay: 1071 });
    expect(offer.amount).toBe(pounds('100.00'));
    expect(offer.command?.cuts).toEqual([
      { kind: 'budget-day', budgetId: 'travel', day: FRI_6_NOV, amount: 0, from: 1071 },
      {
        kind: 'payment',
        seriesId: 'spending-money',
        originalDate: FRI_6_NOV,
        amount: 0,
        from: 5400,
      },
      { kind: 'budget-day', budgetId: 'travel', day: '2026-11-07', amount: 0, from: 1071 },
      // £3.58 more is all that's left of the week's own £25.00.
      { kind: 'budget-day', budgetId: 'travel', day: '2026-11-08', amount: 713, from: 1071 },
      { kind: 'budget-day', budgetId: 'travel', day: '2026-11-13', amount: 0, from: 357 },
      {
        kind: 'payment',
        seriesId: 'spending-money',
        originalDate: '2026-11-13',
        amount: 3657,
        from: 5400,
      },
    ]);
    expect(offer.weeks.map((week) => [week.start, week.before, week.after])).toEqual([
      [FRI_6_NOV, 12_900, 5000],
      ['2026-11-13', 7900, 5800],
    ]);
  });

  it('saved, the plan moves by exactly what was asked, and what rolled over is still there', () => {
    const offer = spendingMoneyOffer(input, 'current', pounds('100.00'));
    const after = edited(input, offer.command as EditCommand).after;
    const end = (one: PlanInput) => accountOf(workOutPlan(one)).days.at(-1)?.balance ?? 0;
    expect(end(after) - end(input)).toBe(pounds('100.00'));
    expect(workOutPlan(after).budgets[0]?.current).toMatchObject({
      base: 0,
      rolledOver: 5000,
      left: 5000,
    });
  });

  it("refuses a day cut that would take more than the week's own amount", () => {
    refusedWith('not-lower', input, {
      kind: 'take-off-spending-money',
      cuts: ['2026-11-06', '2026-11-07', '2026-11-08'].map((one) => ({
        kind: 'budget-day' as const,
        budgetId: 'travel',
        day: one,
        amount: 0,
      })),
    });
  });
});

describe('the change for a day refuses what it must never do (D749)', () => {
  const input = samPlan({ today: FRI_6_NOV, budgets: [samFood()] });
  const day = (fields: object): EditCommand =>
    ({
      kind: 'take-off-spending-money',
      cuts: [{ kind: 'budget-day', budgetId: 'food', day: FRI_6_NOV, amount: 0, ...fields }],
    }) as EditCommand;

  it('refuses a day that has gone, a day the budget has no month for, or taking it up', () => {
    refusedWith('day-gone', input, day({ day: '2026-11-05' }));
    const ending = samPlan({ today: FRI_6_NOV, budgets: [samFood({ endsOn: '2026-11-30' })] });
    refusedWith('not-a-week', ending, day({ day: '2026-12-01' }));
    refusedWith('not-lower', input, day({ amount: 481 }));
  });

  it('refuses it when the day changed since it was worked out, as when a spend was recorded', () => {
    const offer = spendingMoneyOffer(input, 'current', pounds('4.80'), new Set(['spending-money']));
    const spent = edited(input, {
      kind: 'spend',
      spend: foodSpend('lunch', '12.00', FRI_6_NOV, '2026-11-06T12:00:00Z'),
    }).after;
    refusedWith('not-lower', spent, offer.command as EditCommand);
  });

  it("refuses a spread budget's whole month, and a day of one that leaves all at the start", () => {
    refusedWith('not-a-week', input, {
      kind: 'take-off-spending-money',
      cuts: [{ kind: 'budget', budgetId: 'food', periodStart: '2026-11-01', amount: 8000 }],
    });
    const atStart = samPlan({ today: FRI_6_NOV, budgets: [samFood({ leaves: 'at-start' })] });
    refusedWith('not-a-week', atStart, day({}));
  });

  it('refuses the same day twice in one change', () => {
    refusedWith('bad-command', input, {
      kind: 'take-off-spending-money',
      cuts: [
        { kind: 'budget-day', budgetId: 'food', day: FRI_6_NOV, amount: 0 },
        { kind: 'budget-day', budgetId: 'food', day: FRI_6_NOV, amount: 100 },
      ],
    });
  });

  it('taken lower again, the same day keeps one change with both amounts added up', () => {
    const once = edited(input, day({ amount: 300 })).after;
    const twice = edited(once, day({ amount: 100, from: 300 })).after;
    expect(twice.changes?.filter((one) => one.seriesId === 'food')).toEqual([
      { seriesId: 'food', originalDate: FRI_6_NOV, takenOff: 380 },
    ]);
    expect(budgetDays(workOutPlan(twice), 'food', FRI_6_NOV)).toEqual([[FRI_6_NOV, 100]]);
  });

  it("typing the budget's own amount back puts back the days taken lower this month (D755)", () => {
    const lowered = edited(input, day({})).after;
    expect(foodOf(workOutPlan(lowered))?.current).toMatchObject({ base: 11_520 });
    const back = edited(lowered, {
      kind: 'change-budget',
      budgetId: 'food',
      edits: { amount: pounds('120.00') },
    }).after;
    expect(back.changes?.filter((one) => one.seriesId === 'food')).toEqual([]);
    expect(foodOf(workOutPlan(back))?.current).toMatchObject({ base: 12_000, perDay: 480 });
  });

  it('with every day taken off, the month says nothing a day, not £4.80', () => {
    const offer = spendingMoneyOffer(
      input,
      'current',
      pounds('300.00'),
      new Set(['spending-money']),
    );
    const after = workOutPlan(edited(input, offer.command as EditCommand).after);
    expect(foodOf(after)?.current).toMatchObject({ base: 0, left: 0, perDay: 0 });
  });

  it('a new amount for the budget replaces the days taken lower from this month on (D687)', () => {
    const lowered = edited(input, day({})).after;
    const changed = edited(lowered, {
      kind: 'change-budget',
      budgetId: 'food',
      edits: { amount: pounds('150.00') },
    }).after;
    expect(changed.changes?.filter((one) => one.seriesId === 'food')).toEqual([]);
    expect(foodOf(workOutPlan(changed))?.current).toMatchObject({ base: 15_000, perDay: 600 });
  });
});
