// Step 4n (Ideas 2, question 19, D681 to D686): what Update balance shows
// once a balance is saved, from Sam's example plan, who can change which
// spending money in a shared plan, how each week is named, and Activity's
// words for taking it off. The engine's own tests prove the sums.

import { applyWrites, type EditCommand, editPlan, type PlanRecords } from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { examplePlan } from '../../data/example-plan.ts';
import { type ActivityEdit, activityWords } from '../../lib/activity-words.ts';
import { type Backup, backupText, readBackup, recordsForBackup } from '../../lib/backup.ts';
import {
  cannotChange,
  lastStepCompares,
  weekName,
  workOutBankShows,
} from '../../lib/bank-shows.ts';
import { paymentRefsIn, withRefs } from '../../lib/payment-at.ts';
import { editInputOf, workOutPlanTo } from '../../lib/plan-input.ts';
import { strings } from '../../strings/en-GB.ts';

const FRI_6_NOV = '2026-11-06';

/** Sam's example plan with his balance updated on Fri 6 Nov, everything ticked but today's spending money. */
function updated(balance: number, records: PlanRecords = examplePlan): PlanRecords {
  const plan = workOutPlanTo(records, FRI_6_NOV, FRI_6_NOV);
  const current = plan.accounts.find((one) => one.account.id === 'current');
  const ticks = (current?.rows ?? [])
    .filter((row) => row.kind === 'payment' && !row.ticked && row.date <= FRI_6_NOV)
    .filter((row) => !(row.payment.type === 'spending-money' && row.date === FRI_6_NOV))
    .map((row) => ({
      seriesId: row.payment.seriesId,
      originalDate: row.payment.originalDate,
      tickedAt: '2026-11-06T09:14:00Z',
    }));
  const command: EditCommand = {
    kind: 'update-balance',
    update: {
      id: 'update-6-nov',
      accountId: 'current',
      balance,
      checkedOn: FRI_6_NOV,
      checkedAt: '2026-11-06T09:14:00Z',
    },
    ticks,
  };
  const edit = editPlan(editInputOf(records, FRI_6_NOV), command);
  return applyWrites(records, edit.writes);
}

describe("Update balance's last step on Sam's example (D683, D684)", () => {
  it('less: £40.00 less since Sun 25 Oct, and the offer for this week', () => {
    const view = workOutBankShows(updated(45_799), FRI_6_NOV, 'update-6-nov', []);
    expect(view).toMatchObject({
      accountId: 'current',
      difference: -4000,
      since: { checkedOn: '2026-10-25' },
      offer: { amount: 4000, wanted: 4000, unit: 'week' },
    });
    expect(view?.offer?.weeks).toEqual([
      { start: FRI_6_NOV, end: '2026-11-12', number: 0, current: true, before: 5400, after: 1400 },
    ]);
    const t = strings.updateBalance;
    expect(t.bankLess('£40.00', 'Sun 25 Oct')).toBe(
      'Your bank shows £40.00 less than PrePenny expected since Sun 25 Oct.',
    );
    expect(t.takeOff('£40.00')).toBe('Take £40.00 off your spending money?');
    expect(t.weekInstead(t.thisWeek, '£14.00', '£54.00')).toBe(
      'This week: £14.00 instead of £54.00.',
    );
  });

  it('more: £12.30 more, with no offer', () => {
    const view = workOutBankShows(updated(51_029), FRI_6_NOV, 'update-6-nov', []);
    expect(view).toMatchObject({ difference: 1230, offer: null });
    expect(strings.updateBalance.bankMore('£12.30', 'Sun 25 Oct')).toBe(
      'Your bank shows £12.30 more than PrePenny expected since Sun 25 Oct.',
    );
  });

  it('exactly as expected: no offer', () => {
    expect(workOutBankShows(updated(49_799), FRI_6_NOV, 'update-6-nov', [])).toMatchObject({
      difference: 0,
      offer: null,
    });
  });

  it("someone who can't change the spending money sees the words but no offer (D686)", () => {
    const view = workOutBankShows(updated(45_799), FRI_6_NOV, 'update-6-nov', ['spending-money']);
    expect(view).toMatchObject({ difference: -4000, offer: null });
  });
});

describe('step 2 leaves the difference to the last step (D688)', () => {
  it("when the new balance is later than the account's latest, as it always is with a right clock", () => {
    expect(lastStepCompares('2026-10-25T08:30:00Z', '2026-11-06T09:14:00Z')).toBe(true);
    expect(lastStepCompares('2026-11-06T09:14:00Z', '2026-11-06T09:14:00.001Z')).toBe(true);
  });

  it('but says it itself when the latest looks later, as from a phone whose clock was fast (item 105)', () => {
    expect(lastStepCompares('2026-11-06T10:14:00Z', '2026-11-06T09:16:00Z')).toBe(false);
    expect(lastStepCompares('2026-11-06T09:14:00Z', '2026-11-06T09:14:00Z')).toBe(false);
  });

  it('and the last step then has nothing to compare, as the engine works it out', () => {
    // Sam's example with his £457.99 checked an hour ahead of a second balance.
    const ahead = updated(45_799);
    const later: PlanRecords = {
      ...ahead,
      balanceUpdates: ahead.balanceUpdates.map((one) =>
        one.id === 'update-6-nov' ? { ...one, checkedAt: '2026-11-06T10:14:00Z' } : one,
      ),
    };
    const behind = applyWrites(
      later,
      editPlan(editInputOf(later, FRI_6_NOV), {
        kind: 'update-balance',
        update: {
          id: 'update-behind',
          accountId: 'current',
          balance: 44_799,
          checkedOn: FRI_6_NOV,
          checkedAt: '2026-11-06T09:16:00Z',
        },
        ticks: [],
      }).writes,
    );
    expect(lastStepCompares('2026-11-06T10:14:00Z', '2026-11-06T09:16:00Z')).toBe(false);
    expect(workOutBankShows(behind, FRI_6_NOV, 'update-behind', [])).toBeNull();
  });
});

describe('who can change which spending money (D686)', () => {
  const records: PlanRecords = {
    ...examplePlan,
    budgets: [
      {
        id: 'food',
        accountId: 'current',
        name: 'Food',
        amount: 5000,
        every: 'week',
        leaves: 'at-start',
        rollOver: false,
        startsOn: '2026-10-25',
        createdAt: '2026-10-25T09:00:00Z',
      },
    ],
  };
  const shared = new Set(['current']);

  it('"Can view only": nothing in a shared account', () => {
    const ids = cannotChange(records, {
      viewOnly: true,
      sharedAccounts: shared,
      lockedTo: new Map(),
    });
    expect(ids).toContain('spending-money');
    expect(ids).toContain('food');
    expect(ids).not.toContain('from-savings');
  });

  it('"Can edit": everything but what is locked to someone else', () => {
    expect(
      cannotChange(records, {
        viewOnly: false,
        sharedAccounts: shared,
        lockedTo: new Map([['rent', 'jess-id']]),
      }),
    ).toEqual(['rent']);
  });

  it('a plan nobody shares: everything', () => {
    expect(cannotChange(records, null)).toEqual([]);
  });
});

describe('each week named (D684)', () => {
  const week = (number: number) => ({
    start: '2026-11-20',
    end: '2026-11-26',
    number,
    current: number === 0,
    before: 5400,
    after: 0,
  });

  it('by the week or month, or by its dates', () => {
    expect(weekName('week', week(0))).toEqual({ kind: 'this-week' });
    expect(weekName('week', week(1))).toEqual({ kind: 'next-week' });
    expect(weekName('week', week(2))).toEqual({ kind: 'week-from', start: '2026-11-20' });
    expect(weekName('month', week(0))).toEqual({ kind: 'this-month' });
    expect(weekName('month', week(3))).toEqual({ kind: 'month-from', start: '2026-11-20' });
    expect(weekName('pay', week(0))).toEqual({ kind: 'until', end: '2026-11-26' });
    expect(weekName('pay', week(1))).toEqual({
      kind: 'from-to',
      start: '2026-11-20',
      end: '2026-11-26',
    });
  });
});

describe('a clash finds its payments again (step 3d)', () => {
  it('retargets the payments it lowers, and leaves a budget week as it is', () => {
    const command: EditCommand = {
      kind: 'take-off-spending-money',
      cuts: [
        { kind: 'payment', seriesId: 'spending-money', originalDate: FRI_6_NOV, amount: 1400 },
        { kind: 'budget', budgetId: 'food', periodStart: FRI_6_NOV, amount: 0 },
      ],
    };
    expect(paymentRefsIn(command)).toEqual([
      { seriesId: 'spending-money', originalDate: FRI_6_NOV },
    ]);
    expect(withRefs(command, (ref) => ({ ...ref, seriesId: `${ref.seriesId}-split` }))).toEqual({
      kind: 'take-off-spending-money',
      cuts: [
        {
          kind: 'payment',
          seriesId: 'spending-money-split',
          originalDate: FRI_6_NOV,
          amount: 1400,
        },
        { kind: 'budget', budgetId: 'food', periodStart: FRI_6_NOV, amount: 0 },
      ],
    });
  });
});

describe("Activity's words for taking it off (D686)", () => {
  const context = {
    me: 'jess-id',
    nicknames: { 'jess-id': 'Jess', 'tom-id': 'Tom' },
    today: '2026-11-06',
    nameOf: (table: string, id: string) =>
      table === 'series' && id === 'spending-money'
        ? 'Spending money'
        : table === 'budgets' && id === 'food'
          ? 'Food'
          : null,
    comesIn: () => false,
  };
  const edit = (records: ActivityEdit['records'], by = 'tom-id'): ActivityEdit => ({
    id: 'e1',
    by,
    madeAt: '2026-11-06T09:20:00Z',
    kind: 'take-off-spending-money',
    mine: by === 'jess-id',
    undone: false,
    undoes: null,
    canUndo: false,
    summary: null,
    records,
  });
  const budgetWeek = {
    table: 'payment_changes',
    id: 'c2',
    before: null,
    after: { budget_id: 'food', original_date: '2026-11-06', amount: 1000 },
    context: { name: 'Food', amount: 5000, amounts_before: null },
  };
  const payment = {
    table: 'payment_changes',
    id: 'c1',
    before: { series_id: 'spending-money', original_date: '2026-11-06', amount: 5400 },
    after: { series_id: 'spending-money', original_date: '2026-11-06', amount: 1400 },
  };

  it('says how much came off, and off what', () => {
    expect(activityWords(edit([budgetWeek]), context)).toBe('Tom took £40.00 off Food.');
    expect(activityWords(edit([payment, budgetWeek], 'jess-id'), context)).toBe(
      'You took £80.00 off Spending money and Food.',
    );
  });

  it('a week of a budget whose amount changed later counts what it had then (D152)', () => {
    const older = {
      ...budgetWeek,
      context: { amount: 6000, amounts_before: [{ until: '2026-11-12', amount: 5000 }] },
    };
    expect(activityWords(edit([older]), context)).toBe('Tom took £40.00 off Food.');
  });

  it("with amounts hidden, or an amount it can't tell, names what changed only", () => {
    expect(activityWords(edit([budgetWeek]), context, { hideAmounts: true })).toBe(
      'Tom took money off Food.',
    );
    const unknown = { ...payment, before: null };
    expect(activityWords(edit([unknown]), context)).toBe('Tom took money off Spending money.');
  });
});

describe('a week taken lower comes back from a backup (step 3h, D682)', () => {
  it("keeps the budget's lower week, on the budget's new id", () => {
    const food = {
      id: 'food',
      accountId: 'current',
      name: 'Food',
      amount: 5000,
      every: 'week' as const,
      leaves: 'at-start' as const,
      rollOver: false,
      startsOn: '2026-10-23',
      createdAt: '2026-10-23T09:00:00Z',
    };
    const records: PlanRecords = {
      ...examplePlan,
      budgets: [food],
      changes: [
        ...(examplePlan.changes ?? []),
        { seriesId: 'food', originalDate: '2026-10-23', amount: 1000 },
      ],
    };
    const backup: Backup = {
      app: 'PrePenny',
      kind: 'backup',
      version: 1,
      about: 'A test backup.',
      madeAt: '2026-11-12T10:00:00Z',
      plan: { nation: 'england-and-wales', records: recordsForBackup(records) },
      account: null,
      people: null,
      history: null,
    };
    let n = 0;
    const got = readBackup(backupText(backup), {
      today: '2026-10-25',
      newId: () => {
        n += 1;
        return `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
      },
    });
    if (!got.ok) throw new Error(got.problem);
    const week = (plan: PlanRecords) =>
      workOutPlanTo(plan, '2026-10-25', '2026-11-30').budgets[0]?.current;
    expect(week(got.records)).toEqual(week(records));
    expect(week(got.records)).toMatchObject({ start: '2026-10-23', base: 1000 });
  });
});
