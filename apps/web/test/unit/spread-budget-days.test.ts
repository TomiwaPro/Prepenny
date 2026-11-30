// Step 4q-2, question 41 (D749): a budget spread across the days comes down
// day by day. Here, the app's part: the line Update balance shows before
// saving, on Sam's example with question 41's Food; the day's record going
// to the server and coming back, in a backup and in the spreadsheet; and
// Activity's words. The engine's own tests prove the sums.

import {
  applyWrites,
  type Budget,
  type EditCommand,
  editPlan,
  type PlanRecords,
} from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { samToday } from '../../../../packages/engine/test/fixtures/sam.ts';
import { examplePlan } from '../../data/example-plan.ts';
import { type ActivityEdit, activityWords } from '../../lib/activity-words.ts';
import { type Backup, backupText, readBackup, recordsForBackup } from '../../lib/backup.ts';
import { spreadsheetOf } from '../../lib/backup-csv.ts';
import { weekName, workOutBankShows } from '../../lib/bank-shows.ts';
import { formatMoney } from '../../lib/money.ts';
import { editInputOf, workOutPlanTo } from '../../lib/plan-input.ts';
import { refusalMessage } from '../../lib/refusals.ts';
import { mirrorRowOf, recordsFromRows, rowsOf } from '../../lib/sync-rows.ts';
import { strings } from '../../strings/en-GB.ts';

const FRI_6_NOV = '2026-11-06';
const t = strings.updateBalance;

/** Question 41's Food: £120.00 a month, spread across the days, made before Sam's Spending money. */
const food: Budget = {
  id: 'food',
  accountId: 'current',
  name: 'Food',
  amount: 12_000,
  every: 'month',
  leaves: 'spread',
  rollOver: false,
  startsOn: '2026-10-25',
  createdAt: '2026-10-24T09:00:00Z',
};

const withFood: PlanRecords = { ...examplePlan, budgets: [food] };

/** Sam's balance updated on Fri 6 Nov: everything ticked but today's spending money, £40.00 less. */
function updated(records: PlanRecords): PlanRecords {
  const plan = workOutPlanTo(records, FRI_6_NOV, FRI_6_NOV);
  const current = plan.accounts.find((one) => one.account.id === 'current');
  const rows = current?.rows ?? [];
  const ticks = rows
    .filter((row) => row.kind === 'payment' && !row.ticked && row.date <= FRI_6_NOV)
    .filter((row) => !(row.payment.type === 'spending-money' && row.date === FRI_6_NOV))
    .map((row) => ({
      seriesId: row.payment.seriesId,
      originalDate: row.payment.originalDate,
      tickedAt: '2026-11-06T09:14:00Z',
    }));
  // Today's Food and Spending money are still to spend.
  // A budget's rows have the type Spending money too (D79).
  const stillToday = rows
    .filter((row) => row.date === FRI_6_NOV && row.payment.type === 'spending-money')
    .reduce((sum, row) => sum - row.change, 0);
  const command: EditCommand = {
    kind: 'update-balance',
    update: {
      id: 'update-6-nov',
      accountId: 'current',
      balance: (current?.expected ?? 0) + stillToday - 4000,
      checkedOn: FRI_6_NOV,
      checkedAt: '2026-11-06T09:14:00Z',
    },
    ticks,
  };
  return applyWrites(records, editPlan(editInputOf(records, FRI_6_NOV), command).writes);
}

/** Each line Update balance shows before saving, as the sheet puts it together. */
function linesOf(view: ReturnType<typeof workOutBankShows>): string[] {
  const offer = view?.offer;
  if (offer === null || offer === undefined) return [];
  return offer.weeks.map((week) => {
    const name = weekName(offer.unit, week);
    expect(name.kind).toBe('this-week');
    return t.weekInstead(t.thisWeek, formatMoney(week.after), formatMoney(week.before));
  });
}

describe("question 41's example on Sam's example plan", () => {
  const less = updated(withFood);
  const view = workOutBankShows(less, FRI_6_NOV, 'update-6-nov', []);

  it('says £40.00 less, and asks to take £40.00 off', () => {
    expect(view).toMatchObject({ difference: -4000, offer: { amount: 4000, wanted: 4000 } });
    expect(t.takeOff(formatMoney(view?.offer?.amount ?? 0))).toBe(
      'Take £40.00 off your spending money?',
    );
  });

  it('shows exactly one line before saving: "This week: £47.60 instead of £87.60."', () => {
    expect(linesOf(view)).toEqual(['This week: £47.60 instead of £87.60.']);
  });

  it("Friday's Food first, then the Spending money, in the order they leave", () => {
    expect(view?.offer?.command.cuts).toEqual([
      { kind: 'budget-day', budgetId: 'food', day: FRI_6_NOV, amount: 0, from: 480 },
      {
        kind: 'payment',
        seriesId: 'spending-money',
        originalDate: FRI_6_NOV,
        amount: 1880,
        from: 5400,
      },
    ]);
  });
});

describe('a day taken lower, kept and brought back (D749)', () => {
  const taken: PlanRecords = {
    ...withFood,
    changes: [
      ...(withFood.changes ?? []),
      { seriesId: 'food', originalDate: FRI_6_NOV, takenOff: 480 },
    ],
  };
  // By its name: a backup gives every record a new id.
  const foodNow = (records: PlanRecords) =>
    workOutPlanTo(records, FRI_6_NOV, '2026-11-30').budgets.find(
      (one) => one.budget.name === 'Food',
    )?.current;

  it("is sent to the server as the budget's change for that day, and comes back as it was", () => {
    const PLAN = '01900000-0000-7000-8000-000000000001';
    const ME = '01900000-0000-7000-8000-00000000000a';
    const rows = [...rowsOf(taken, { planId: PLAN, personId: ME }, new Map(), undefined).values()];
    const row = rows.find(
      (one) => one.table === 'payment_changes' && one.values.budget_id === 'food',
    );
    expect(row?.values).toMatchObject({
      budget_id: 'food',
      series_id: null,
      original_date: FRI_6_NOV,
      amount: null,
      taken_off: 480,
    });
    const back = recordsFromRows(
      rows.map((one, index) =>
        mirrorRowOf(one.table, {
          ...one.values,
          id: one.id,
          version: 1,
          seq: index + 1,
          private_to: null,
          deleted: false,
        }),
      ),
      ME,
    ).records;
    expect(back.changes?.find((one) => one.seriesId === 'food')).toEqual({
      seriesId: 'food',
      originalDate: FRI_6_NOV,
      takenOff: 480,
    });
    expect(foodNow(back)).toEqual(foodNow(taken));
    expect(foodNow(taken)).toMatchObject({ base: 11_520, perDay: 480 });
  });

  it("comes back from a backup, on the budget's new id", () => {
    const backup: Backup = {
      app: 'PrePenny',
      kind: 'backup',
      version: 1,
      about: 'A test backup.',
      madeAt: '2026-11-06T10:00:00Z',
      plan: { nation: 'england-and-wales', records: recordsForBackup(taken) },
      account: null,
      people: null,
      history: null,
    };
    let n = 0;
    const got = readBackup(backupText(backup), {
      today: FRI_6_NOV,
      newId: () => {
        n += 1;
        return `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
      },
    });
    if (!got.ok) throw new Error(got.problem);
    expect(got.records.changes?.filter((one) => one.takenOff !== undefined)).toHaveLength(1);
    expect(foodNow(got.records)).toEqual(foodNow(taken));
  });

  it('a backup with nothing taken off, or a negative amount, is refused', () => {
    for (const takenOff of [0, -480]) {
      const bad = {
        ...taken,
        changes: [{ seriesId: 'food', originalDate: FRI_6_NOV, takenOff }],
      };
      const text = backupText({
        app: 'PrePenny',
        kind: 'backup',
        version: 1,
        about: 'A test backup.',
        madeAt: '2026-11-06T10:00:00Z',
        plan: { nation: 'england-and-wales', records: recordsForBackup(bad) },
        account: null,
        people: null,
        history: null,
      });
      expect(readBackup(text, { today: FRI_6_NOV, newId: () => crypto.randomUUID() }).ok).toBe(
        false,
      );
    }
  });

  it('is in the spreadsheet, under "Taken off that day (£)"', () => {
    const text = spreadsheetOf({
      records: taken,
      today: samToday,
      now: '2026-11-06T13:05:00Z',
      account: null,
      people: null,
      history: null,
    });
    const lines = text.split('\r\n');
    const heading = lines.indexOf(strings.yourData.csv.changes);
    expect(lines[heading + 1]).toContain('New amount (£),Taken off that day (£),New name');
    expect(lines).toContain('Food,2026-11-06,,,4.80,,,,');
  });
});

describe("Activity's words for a day taken lower (D686, D749)", () => {
  const context = {
    me: 'jess-id',
    nicknames: { 'jess-id': 'Jess', 'tom-id': 'Tom' },
    today: FRI_6_NOV,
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
  const foodDay = {
    table: 'payment_changes',
    id: 'c2',
    before: null,
    after: { budget_id: 'food', original_date: FRI_6_NOV, amount: null, taken_off: 480 },
    context: { name: 'Food', amount: 12_000, amounts_before: null },
  };
  const payment = {
    table: 'payment_changes',
    id: 'c1',
    before: { series_id: 'spending-money', original_date: FRI_6_NOV, amount: 5400 },
    after: { series_id: 'spending-money', original_date: FRI_6_NOV, amount: 1880 },
  };

  it('counts what came off the day, never the whole month', () => {
    expect(activityWords(edit([payment, foodDay]), context)).toBe(
      'Tom took £40.00 off Spending money and Food.',
    );
    expect(activityWords(edit([foodDay]), context)).toBe('Tom took £4.80 off Food.');
  });

  it('a day taken lower again counts only the new part', () => {
    const again = {
      ...foodDay,
      before: { ...foodDay.after, taken_off: 300 },
      after: { ...foodDay.after, taken_off: 480 },
    };
    expect(activityWords(edit([again]), context)).toBe('Tom took £1.80 off Food.');
  });

  it('with amounts hidden, names what changed only', () => {
    expect(activityWords(edit([foodDay]), context, { hideAmounts: true })).toBe(
      'Tom took money off Food.',
    );
  });
});

describe('a day that has gone by the time it is saved (D755)', () => {
  it('says so, and what to do', () => {
    expect(refusalMessage('day-gone')).toBe(
      'That day has gone, so nothing was taken off. Update your balance again to see it.',
    );
  });
});
