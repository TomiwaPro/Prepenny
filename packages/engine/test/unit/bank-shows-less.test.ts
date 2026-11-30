// Step 4n (Ideas 2, question 19, D681 to D687): "Your bank shows £40.00 less
// than PrePenny expected since Sun 25 Oct.", and "Take £40.00 off your
// spending money?". Every case the owner listed: less, more, exactly as
// expected, less than all the spending money left, payments not ticked yet,
// and a balance checked twice the same day. All in whole pence.

import { describe, expect, it } from 'vitest';
import {
  balanceDifference,
  type EditCommand,
  type EditInput,
  EngineInputError,
  editPlan,
  type Plan,
  type PlanInput,
  type PlanRow,
  type Spend,
  spendingMoneyOffer,
  type TickInUpdate,
  workOutPlan,
} from '../../src/index.ts';
import { canonical, edited } from '../fixtures/edit.ts';
import { kofiPlan, priyaPlan } from '../fixtures/people.ts';
import { accountOf, pounds } from '../fixtures/plan.ts';
import { samPlan, samSeries, samSpend, samTravel } from '../fixtures/sam.ts';

const FRI_6_NOV = '2026-11-06';
const AT_9_14 = '2026-11-06T09:14:00Z';

/** Sam's plan on Fri 6 Nov, nothing ticked since his balance on Sun 25 Oct (brief 8). */
const sam: PlanInput = samPlan({ today: FRI_6_NOV });

/** Every payment from today or earlier, as Update balance's third step lists them (D197). */
function toTick(input: PlanInput): PlanRow[] {
  return accountOf(workOutPlan(input)).rows.filter(
    (row) => !row.ticked && row.date <= input.today && row.kind === 'payment',
  );
}

/** Today's spending money: Sam leaves it unticked, as it's still to spend this week. */
const spendingToday = (row: PlanRow) =>
  row.payment.seriesId === 'spending-money' && row.payment.originalDate === FRI_6_NOV;

/** Update balance on the current account, ticking every listed payment except those `leave` names. */
function update(
  input: PlanInput,
  balance: string,
  options: {
    leave?: (row: PlanRow) => boolean;
    at?: string;
    id?: string;
  } = {},
): PlanInput {
  const at = options.at ?? AT_9_14;
  const leave = options.leave ?? spendingToday;
  const ticks: TickInUpdate[] = toTick(input)
    .filter((row) => !leave(row))
    .map((row) => ({
      seriesId: row.payment.seriesId,
      originalDate: row.payment.originalDate,
      tickedAt: at,
    }));
  const command: EditCommand = {
    kind: 'update-balance',
    update: {
      id: options.id ?? `update-${at}`,
      accountId: 'current',
      balance: pounds(balance),
      checkedOn: input.today,
      checkedAt: at,
    },
    ticks,
  };
  return edited(input, command).after;
}

const differenceOf = (input: PlanInput, at = AT_9_14) => balanceDifference(input, `update-${at}`);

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
  expect((error as Error).message).not.toMatch(/Spending money|Travel|Rent|£|\d+\.\d\d/);
}

describe('Sam on Fri 6 Nov: what PrePenny expected (D683)', () => {
  it('expects £443.99 by the end of today, with £54.00 of spending money still to go today', () => {
    const account = accountOf(workOutPlan(sam));
    expect(account.expected).toBe(pounds('443.99'));
    expect(account.leftToSpend?.amount).toBe(pounds('54.00'));
    expect(account.leftToSpend?.until).toBe('2026-11-13');
  });

  it("less: £457.99 with today's spending money still to spend is £40.00 less since Sun 25 Oct", () => {
    const after = update(sam, '457.99');
    expect(differenceOf(after)).toEqual({
      accountId: 'current',
      updateId: `update-${AT_9_14}`,
      since: { checkedOn: '2026-10-25', checkedAt: '2026-10-25T08:30:00Z' },
      difference: -pounds('40.00'),
    });
    // Every balance from today on is £40.00 lower than before the update.
    const before = accountOf(workOutPlan(sam));
    const now = accountOf(workOutPlan(after));
    expect(now.lowestPoint.date).toBe(before.lowestPoint.date);
    expect(now.lowestPoint.balance).toBe(before.lowestPoint.balance - pounds('40.00'));
    expect(now.lowestPoint).toMatchObject({ date: '2026-11-10', balance: pounds('115.69') });
  });

  it('more: £510.29 is £12.30 more, with nothing to offer', () => {
    expect(differenceOf(update(sam, '510.29'))?.difference).toBe(pounds('12.30'));
  });

  it('exactly as expected: £497.99 makes no difference', () => {
    expect(differenceOf(update(sam, '497.99'))?.difference).toBe(0);
  });

  it('payments not ticked yet are still to come off, so they make no difference', () => {
    // The Family loan due today hasn't gone yet: the bank shows £125.00 more,
    // and the plan still takes it off today, so it's still £40.00 less.
    const loanRow = toTick(sam).find(
      (row) => row.payment.name === 'Family loan' && row.payment.originalDate === FRI_6_NOV,
    );
    expect(loanRow?.change).toBe(-pounds('125.00'));
    const leaveLoan = (row: PlanRow) => spendingToday(row) || sameRow(row, loanRow);
    expect(differenceOf(update(sam, '582.99', { leave: leaveLoan }))?.difference).toBe(
      -pounds('40.00'),
    );
    // With nothing ticked at all, none of it has gone, so the bank should
    // still show £267.54, as on Sun 25 Oct: £457.99 is £190.45 more.
    expect(differenceOf(update(sam, '457.99', { leave: () => true }))?.difference).toBe(
      pounds('190.45'),
    );
  });

  it('a balance checked twice the same day compares with the first, at its time', () => {
    const first = update(sam, '457.99');
    const second = update(first, '447.99', { at: '2026-11-06T17:30:00Z', leave: () => true });
    expect(differenceOf(second, '2026-11-06T17:30:00Z')).toMatchObject({
      since: { checkedOn: FRI_6_NOV, checkedAt: AT_9_14 },
      difference: -pounds('10.00'),
    });
    // And with the first £40.00 taken off in between, the second still compares with the plan as it was then.
    const offer = spendingMoneyOffer(first, 'current', pounds('40.00'));
    const taken = edited(first, offer.command as EditCommand).after;
    const again = update(taken, '447.99', { at: '2026-11-06T17:30:00Z', leave: () => true });
    expect(differenceOf(again, '2026-11-06T17:30:00Z')?.difference).toBe(-pounds('10.00'));
    const more = spendingMoneyOffer(again, 'current', pounds('10.00'));
    expect(more.weeks).toEqual([
      {
        start: FRI_6_NOV,
        end: '2026-11-12',
        number: 0,
        current: true,
        before: pounds('14.00'),
        after: pounds('4.00'),
      },
    ]);
  });

  it("an account's first balance, or an update that isn't the latest, has nothing to compare", () => {
    expect(balanceDifference(sam, 'current-25-oct')).toBeNull();
    const first = update(sam, '457.99');
    const second = update(first, '447.99', { at: '2026-11-06T17:30:00Z', leave: () => true });
    expect(balanceDifference(second, `update-${AT_9_14}`)).toBeNull();
  });
});

/** A budget's rows in the current account, to `until`: each day and what it leaves. */
function budgetDays(plan: Plan, budgetId: string, until: string): [string, number][] {
  return accountOf(plan)
    .rows.filter((row) => row.kind === 'budget' && row.budgetId === budgetId && row.date <= until)
    .map((row) => [row.date, -row.change]);
}

function sameRow(a: PlanRow, b: PlanRow | undefined): boolean {
  return (
    b !== undefined &&
    a.payment.seriesId === b.payment.seriesId &&
    a.payment.originalDate === b.payment.originalDate
  );
}

describe('"Take £40.00 off your spending money?" (D684)', () => {
  const less = update(sam, '457.99');

  it('takes it off this week\'s spending money: "This week: £14.00 instead of £54.00."', () => {
    const offer = spendingMoneyOffer(less, 'current', pounds('40.00'));
    expect(offer).toMatchObject({ wanted: pounds('40.00'), amount: pounds('40.00'), unit: 'week' });
    expect(offer.weeks).toEqual([
      {
        start: FRI_6_NOV,
        end: '2026-11-12',
        number: 0,
        current: true,
        before: pounds('54.00'),
        after: pounds('14.00'),
      },
    ]);
    expect(offer.command).toEqual({
      kind: 'take-off-spending-money',
      cuts: [
        {
          kind: 'payment',
          seriesId: 'spending-money',
          originalDate: FRI_6_NOV,
          amount: pounds('14.00'),
          // The amount it's worked out from, so it's refused if that changes first (step 4q).
          from: pounds('54.00'),
        },
      ],
    });
  });

  it('is one change with Undo, and puts the lowest point back where it was before the update', () => {
    const offer = spendingMoneyOffer(less, 'current', pounds('40.00'));
    const { edit, after } = edited(less, offer.command as EditCommand);
    const account = accountOf(workOutPlan(after));
    expect(account.leftToSpend?.amount).toBe(pounds('14.00'));
    expect(account.lowestPoint).toMatchObject({ date: '2026-11-10', balance: pounds('155.69') });
    expect(account.lowestPoint.balance).toBe(accountOf(workOutPlan(sam)).lowestPoint.balance);
    // Undo gives back exactly the records from before.
    const undone = edited(after, { kind: 'undo', edit }).after;
    expect(canonical(undone)).toEqual(canonical(less));
    // "No, leave it as it is" saves nothing: the plan is as the update left it.
    expect(accountOf(workOutPlan(less)).leftToSpend?.amount).toBe(pounds('54.00'));
  });

  it("more than this week's spending money goes on into next week's, never below £0.00", () => {
    const offer = spendingMoneyOffer(update(sam, '417.99'), 'current', pounds('80.00'));
    expect(offer.amount).toBe(pounds('80.00'));
    expect(offer.weeks).toEqual([
      { start: FRI_6_NOV, end: '2026-11-12', number: 0, current: true, before: 5400, after: 0 },
      {
        start: '2026-11-13',
        end: '2026-11-19',
        number: 1,
        current: false,
        before: 5400,
        after: 2800,
      },
    ]);
    expect(offer.command?.cuts).toEqual([
      {
        kind: 'payment',
        seriesId: 'spending-money',
        originalDate: FRI_6_NOV,
        amount: 0,
        from: 5400,
      },
      {
        kind: 'payment',
        seriesId: 'spending-money',
        originalDate: '2026-11-13',
        amount: 2800,
        from: 5400,
      },
    ]);
  });

  it('when the difference is more than all the spending money left, takes all of it and says how much', () => {
    // Sam's spending money stopping after Fri 13 Nov: £108.00 left in all.
    const ending = samPlan({
      today: FRI_6_NOV,
      series: samSeries.map((one) =>
        one.id === 'spending-money' ? { ...one, end: { kind: 'on', date: '2026-11-13' } } : one,
      ),
    });
    const offer = spendingMoneyOffer(update(ending, '347.99'), 'current', pounds('150.00'));
    expect(offer).toMatchObject({ wanted: pounds('150.00'), amount: pounds('108.00') });
    expect(offer.weeks.map((week) => [week.start, week.before, week.after])).toEqual([
      [FRI_6_NOV, 5400, 0],
      ['2026-11-13', 5400, 0],
    ]);
  });

  it('for any amount, what comes off adds up to the amount, and no week goes below £0.00', () => {
    for (const amount of [1, 5399, 5400, 5401, 10_800, 50_000]) {
      const offer = spendingMoneyOffer(less, 'current', amount);
      const taken = offer.weeks.reduce((sum, week) => sum + week.before - week.after, 0);
      expect(offer.amount).toBe(amount);
      expect(taken).toBe(amount);
      for (const week of offer.weeks) {
        expect(week.after).toBeGreaterThanOrEqual(0);
        expect(week.after).toBeLessThan(week.before);
      }
      const after = edited(less, offer.command as EditCommand).after;
      const lowest = accountOf(workOutPlan(after)).lowestPoint.balance;
      expect(lowest).toBeGreaterThanOrEqual(accountOf(workOutPlan(less)).lowestPoint.balance);
    }
  });

  it("can't take anything off spending money the person can't change: no offer", () => {
    const offer = spendingMoneyOffer(less, 'current', pounds('40.00'), new Set(['spending-money']));
    expect(offer).toMatchObject({ amount: 0, weeks: [], command: null });
  });

  it("leaves payments already ticked alone: today's spending money ticked, it starts next week", () => {
    const ticked = update(sam, '403.99', { leave: () => false });
    expect(differenceOf(ticked)?.difference).toBe(-pounds('40.00'));
    const offer = spendingMoneyOffer(ticked, 'current', pounds('40.00'));
    expect(offer.weeks).toEqual([
      {
        start: '2026-11-13',
        end: '2026-11-19',
        number: 1,
        current: false,
        before: 5400,
        after: 1400,
      },
    ]);
  });
});

describe('budgets: a week or month taken lower on its own (D682)', () => {
  // Sam's Travel budget, £25 a week from Friday, all at the start.
  const withTravel = (fields = {}, spends: readonly Spend[] = []) =>
    samPlan({ today: FRI_6_NOV, budgets: [samTravel(fields)], spends });
  const lessBy40 = (input: PlanInput) => {
    const expected = accountOf(workOutPlan(input)).expected;
    // Today's spending money and this week's Travel are still to spend.
    return update(input, ((expected + pounds('79.00') - pounds('40.00')) / 100).toFixed(2));
  };

  it('in the order the money leaves: Travel (added first) then the spending money, on the same day', () => {
    const input = lessBy40(withTravel());
    expect(differenceOf(input)?.difference).toBe(-pounds('40.00'));
    const offer = spendingMoneyOffer(input, 'current', pounds('40.00'));
    expect(offer.command?.cuts).toEqual([
      { kind: 'budget', budgetId: 'travel', periodStart: FRI_6_NOV, amount: 0, from: 2500 },
      {
        kind: 'payment',
        seriesId: 'spending-money',
        originalDate: FRI_6_NOV,
        amount: 3900,
        from: 5400,
      },
    ]);
    expect(offer.weeks).toEqual([
      { start: FRI_6_NOV, end: '2026-11-12', number: 0, current: true, before: 7900, after: 3900 },
    ]);
    const after = edited(input, offer.command as EditCommand).after;
    expect(after.changes).toContainEqual({
      seriesId: 'travel',
      originalDate: FRI_6_NOV,
      amount: 0,
    });
    const plan = workOutPlan(after);
    const travel = plan.budgets.find((one) => one.budget.id === 'travel');
    expect(travel?.current).toMatchObject({ start: FRI_6_NOV, base: 0, amount: 0, left: 0 });
    // Next week is £25.00 again.
    expect(travel?.periods[1]).toMatchObject({ start: '2026-11-13', base: 2500, left: 2500 });
    expect(accountOf(plan).leftToSpend?.amount).toBe(pounds('39.00'));
  });

  it("only what's left of this week comes off: £20.00 spent leaves £5.00 to take", () => {
    const spent = samSpend('shop-6-nov', '20.00', FRI_6_NOV, '2026-11-06T08:00:00Z');
    const input = lessBy40(withTravel({}, [spent]));
    const offer = spendingMoneyOffer(input, 'current', pounds('40.00'));
    expect(offer.command?.cuts).toEqual([
      { kind: 'budget', budgetId: 'travel', periodStart: FRI_6_NOV, amount: 2000, from: 2500 },
      {
        kind: 'payment',
        seriesId: 'spending-money',
        originalDate: FRI_6_NOV,
        amount: 1900,
        from: 5400,
      },
    ]);
    const travel = workOutPlan(edited(input, offer.command as EditCommand).after).budgets[0];
    expect(travel?.current).toMatchObject({ base: 2000, spent: 2000, left: 0 });
  });

  it("with roll-over, only the week's own amount comes off; what rolled over stays", () => {
    const spends = [samSpend('bus-31-oct', '18.00', '2026-10-31', '2026-10-31T10:00:00Z')];
    const input = lessBy40(withTravel({ rollOver: true }, spends));
    const before = workOutPlan(input).budgets[0]?.current;
    expect(before?.rolledOver).toBeGreaterThan(0);
    const offer = spendingMoneyOffer(input, 'current', pounds('40.00'));
    expect(offer.command?.cuts[0]).toEqual({
      kind: 'budget',
      budgetId: 'travel',
      periodStart: FRI_6_NOV,
      amount: 0,
      from: 2500,
    });
    const after = workOutPlan(edited(input, offer.command as EditCommand).after).budgets[0];
    expect(after?.current).toMatchObject({ base: 0, rolledOver: before?.rolledOver });
  });

  it('a spread budget comes down day by day, today first (D749); a monthly budget comes off this month', () => {
    const priya = { ...priyaPlan(), today: '2026-11-04' };
    const all = spendingMoneyOffer(priya, 'current', pounds('40.00'));
    expect(all.unit).toBe('month');
    // Food (added first, all at the start) leaves today, before Travel's day.
    expect(all.command?.cuts).toEqual([
      { kind: 'budget', budgetId: 'food', periodStart: '2026-10-30', amount: 22_000, from: 26_000 },
    ]);
    expect(all.weeks).toHaveLength(1);
    expect(all.weeks[0]).toMatchObject({ start: '2026-10-30', current: true });
    expect((all.weeks[0]?.before ?? 0) - (all.weeks[0]?.after ?? 0)).toBe(4000);
    // Travel alone: £25.00 this week, spread from Wed 4 Nov to Sun 8 Nov at
    // £5.00 a day. Question 41 (D749): £10.00 comes off Wednesday's £5.00,
    // then Thursday's, in the order the money leaves; Fri to Sun stay £5.00.
    // Until step 4q-2 the week came down to £15.00, spread at £3.00 a day (D682).
    const travel = spendingMoneyOffer(priya, 'current', pounds('10.00'), new Set(['food']));
    expect(travel.command?.cuts).toEqual([
      { kind: 'budget-day', budgetId: 'travel', day: '2026-11-04', amount: 0, from: 500 },
      { kind: 'budget-day', budgetId: 'travel', day: '2026-11-05', amount: 0, from: 500 },
    ]);
    const after = workOutPlan(edited(priya, travel.command as EditCommand).after);
    expect(after.budgets.find((one) => one.budget.id === 'travel')?.current).toMatchObject({
      base: 1500,
      left: 1500,
      perDay: 500,
    });
    expect(budgetDays(after, 'travel', '2026-11-08')).toEqual([
      ['2026-11-06', 500],
      ['2026-11-07', 500],
      ['2026-11-08', 500],
    ]);
  });

  it('a new amount for the budget replaces a week taken lower from this week on; earlier ones stay (D687)', () => {
    // Taken lower on Fri 30 Oct for that week, then again on Fri 6 Nov.
    const on30 = samPlan({ today: '2026-10-30', budgets: [samTravel()] });
    const lower = (input: PlanInput, start: string): PlanInput =>
      edited(input, {
        kind: 'take-off-spending-money',
        cuts: [{ kind: 'budget', budgetId: 'travel', periodStart: start, amount: 1000 }],
      }).after;
    const both = lower({ ...lower(on30, '2026-10-30'), today: FRI_6_NOV }, FRI_6_NOV);
    const changed = edited(both, {
      kind: 'change-budget',
      budgetId: 'travel',
      edits: { amount: pounds('30.00') },
    }).after;
    expect(changed.changes?.filter((one) => one.seriesId === 'travel')).toEqual([
      { seriesId: 'travel', originalDate: '2026-10-30', amount: 1000 },
    ]);
    expect(workOutPlan(changed).budgets[0]?.current).toMatchObject({ base: 3000 });
    // Switching it to a pay-later card is refused while it has a week taken lower (D152).
    refusedWith('budget-has-history', both, {
      kind: 'change-budget',
      budgetId: 'travel',
      edits: { leaves: 'pay-later', billDay: 29 },
    });
  });

  it('undo puts a budget week back, and undoing the undo takes it off again', () => {
    const input = withTravel();
    const command: EditCommand = {
      kind: 'take-off-spending-money',
      cuts: [{ kind: 'budget', budgetId: 'travel', periodStart: FRI_6_NOV, amount: 500 }],
    };
    const { edit, after } = edited(input, command);
    const first = edited(after, { kind: 'undo', edit });
    expect(canonical(first.after)).toEqual(canonical(input));
    const again = edited(first.after, { kind: 'undo', edit: first.edit }).after;
    expect(canonical(again)).toEqual(canonical(after));
    // Lowering the same week again keeps one change, at the new amount.
    const lower = edited(after, {
      kind: 'take-off-spending-money',
      cuts: [{ kind: 'budget', budgetId: 'travel', periodStart: FRI_6_NOV, amount: 0 }],
    }).after;
    expect(lower.changes?.filter((one) => one.seriesId === 'travel')).toEqual([
      { seriesId: 'travel', originalDate: FRI_6_NOV, amount: 0 },
    ]);
  });
});

describe('the change refuses what it must never do (D682)', () => {
  const travel = samPlan({ today: FRI_6_NOV, budgets: [samTravel()] });
  const one = (cut: object): EditCommand =>
    ({ kind: 'take-off-spending-money', cuts: [cut] }) as EditCommand;

  it("refuses anything that isn't spending money still to go", () => {
    refusedWith(
      'not-spending-money',
      travel,
      one({ kind: 'payment', seriesId: 'rent', originalDate: '2026-12-01', amount: 0 }),
    );
    const ticked = update(sam, '403.99', { leave: () => false });
    refusedWith(
      'already-ticked',
      ticked,
      one({ kind: 'payment', seriesId: 'spending-money', originalDate: FRI_6_NOV, amount: 0 }),
    );
  });

  it('refuses taking it up, or below £0.00', () => {
    refusedWith(
      'not-lower',
      travel,
      one({ kind: 'payment', seriesId: 'spending-money', originalDate: FRI_6_NOV, amount: 6000 }),
    );
    refusedWith(
      'not-lower',
      travel,
      one({ kind: 'budget', budgetId: 'travel', periodStart: FRI_6_NOV, amount: 2600 }),
    );
    expect(() =>
      editPlan(
        travel,
        one({ kind: 'payment', seriesId: 'spending-money', originalDate: FRI_6_NOV, amount: -1 }),
      ),
    ).toThrow(EngineInputError);
  });

  it('refuses a week that has ended, or a day no week starts on', () => {
    refusedWith(
      'week-ended',
      travel,
      one({ kind: 'budget', budgetId: 'travel', periodStart: '2026-10-30', amount: 0 }),
    );
    refusedWith(
      'not-a-week',
      travel,
      one({ kind: 'budget', budgetId: 'travel', periodStart: '2026-11-07', amount: 0 }),
    );
  });

  it("refuses a pay-later card's budget: its spending never leaves the account (D61)", () => {
    const food = {
      ...samTravel(),
      id: 'card-food',
      leaves: 'pay-later' as const,
      every: 'month' as const,
      billDay: 29,
      startsOn: FRI_6_NOV,
    };
    refusedWith(
      'not-spending-money',
      samPlan({ today: FRI_6_NOV, budgets: [food] }),
      one({ kind: 'budget', budgetId: 'card-food', periodStart: '2026-10-29', amount: 0 }),
    );
  });

  it('refuses the same piece twice, or nothing at all', () => {
    const cut = { kind: 'payment', seriesId: 'spending-money', originalDate: FRI_6_NOV, amount: 0 };
    refusedWith('bad-command', travel, {
      kind: 'take-off-spending-money',
      cuts: [cut, cut],
    } as EditCommand);
    refusedWith('bad-command', travel, { kind: 'take-off-spending-money', cuts: [] });
  });
});

describe('an offer worked out before the plan changed is refused (D685, step 4q)', () => {
  // From the outside review of Phase 4: the offer is worked out once, when
  // the balance is saved, and Done saves it later. Between the two, another
  // phone can change the spending money or record a spend.
  const travelSam = samPlan({ today: FRI_6_NOV, budgets: [samTravel()] });
  const lessBy40 = (input: PlanInput) => {
    const expected = accountOf(workOutPlan(input)).expected;
    return update(input, ((expected + pounds('79.00') - pounds('40.00')) / 100).toFixed(2));
  };
  const endOfToday = (input: PlanInput) =>
    accountOf(workOutPlan(input)).days.find((one) => one.date === FRI_6_NOV)?.balance ?? 0;

  it('refuses it when the payment was changed since, either way, and the plan stays as it is', () => {
    const less = update(sam, '403.99');
    const offer = spendingMoneyOffer(less, 'current', pounds('40.00'));
    expect(offer.command?.cuts).toHaveLength(1);
    for (const changed of ['100.00', '20.00']) {
      // Tom's phone changes Fri 6 Nov's spending money just this once.
      const partner = edited(less, {
        kind: 'just-this-one',
        seriesId: 'spending-money',
        originalDate: FRI_6_NOV,
        edits: { amount: pounds(changed) },
      }).after;
      refusedWith('not-lower', partner, offer.command as EditCommand);
    }
    // Worked out afresh, it's the £40.00 shown.
    const fresh = spendingMoneyOffer(less, 'current', pounds('40.00'));
    const after = edited(less, fresh.command as EditCommand).after;
    expect(endOfToday(after) - endOfToday(less)).toBe(pounds('40.00'));
  });

  it('refuses it when a spend was recorded since, so it never moves the plan by less than shown', () => {
    const input = lessBy40(travelSam);
    const offer = spendingMoneyOffer(input, 'current', pounds('40.00'));
    expect(offer.command?.cuts[0]).toMatchObject({ kind: 'budget', budgetId: 'travel', amount: 0 });
    // £20.00 of Travel spent on another phone before Done is tapped.
    const spent = edited(input, {
      kind: 'spend',
      spend: samSpend('bus-6-nov', '20.00', FRI_6_NOV, '2026-11-06T10:00:00Z'),
    }).after;
    refusedWith('not-lower', spent, offer.command as EditCommand);
  });

  it('refuses a week brought below what has been spent in it (D682), whoever built the change', () => {
    const spends = [samSpend('bus-6-nov', '20.00', FRI_6_NOV, '2026-11-06T08:00:00Z')];
    const input = samPlan({ today: FRI_6_NOV, budgets: [samTravel()], spends });
    refusedWith('not-lower', input, {
      kind: 'take-off-spending-money',
      cuts: [{ kind: 'budget', budgetId: 'travel', periodStart: FRI_6_NOV, amount: 1000 }],
    });
    // Down to what's spent is allowed: nothing left, never below £0.00.
    const after = edited(input, {
      kind: 'take-off-spending-money',
      cuts: [{ kind: 'budget', budgetId: 'travel', periodStart: FRI_6_NOV, amount: 2000 }],
    }).after;
    expect(workOutPlan(after).budgets[0]?.current).toMatchObject({ base: 2000, left: 0 });
  });
});

describe('how the weeks are named (D684)', () => {
  it('weekly pay and irregular pay by the week, monthly pay by the month, pay every 2 weeks by its dates', () => {
    const unit = (input: PlanInput) => spendingMoneyOffer(input, 'current', 100).unit;
    expect(unit(sam)).toBe('week');
    expect(unit({ ...kofiPlan(), today: '2026-10-28' })).toBe('week');
    expect(unit({ ...priyaPlan(), today: '2026-11-04' })).toBe('month');
    const fortnightly = samPlan({
      today: FRI_6_NOV,
      series: samSeries.map((one) =>
        one.id === 'pay' ? { ...one, schedule: { kind: 'weekly', every: 2 } } : one,
      ),
    });
    expect(unit(fortnightly)).toBe('pay');
    // No main pay: calendar months (D84).
    expect(unit({ ...sam, mainPayFamilyId: null })).toBe('month');
  });
});
