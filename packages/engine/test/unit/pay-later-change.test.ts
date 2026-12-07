// Step 5b-3: a pay-later debt made before this step keeps working, and can
// change into the new form, its payments typed as a purchase, without
// losing anything (D848). Sam's Sofa finance (brief 8.1, D15) on Mon 7 Dec
// 2026: £453.77 owed on Sun 25 Oct, £77.00 on Tue 10 Nov, then £37.88 on
// the 23rd of each month and £35.85 last, on Mon 23 Aug 2027.

import { describe, expect, it } from 'vitest';
import {
  applyWrites,
  changePurchase,
  type DebtPlan,
  debtsLookAhead,
  type Edit,
  type EditCommand,
  type EditInput,
  editPlan,
  formatPounds,
  type PurchasePayments,
  paidDate,
  workOutDebts,
  workOutPayments,
} from '../../src/index.ts';
import { canonical } from '../fixtures/edit.ts';
import { pounds } from '../fixtures/plan.ts';
import { samDebts, samPlan } from '../fixtures/sam.ts';

const today = '2026-12-07';
const madeAt = '2026-12-07T10:00:00Z';

/** A tick, its paid date worked out as the app does (D71). The payments keep their dates. */
const tickOf = (seriesId: string, originalDate: string, tickedAt: string) => ({
  seriesId,
  originalDate,
  tickedAt,
  paidOn: paidDate(originalDate, tickedAt.slice(0, 10)),
});

/** Sam on Mon 7 Dec, having ticked the Sofa finance payments of Tue 10 Nov and Mon 23 Nov. */
const sam: EditInput = {
  ...samPlan({
    today,
    ticks: [
      tickOf('sofa-finance-first', '2026-11-10', '2026-11-10T08:00:00Z'),
      tickOf('sofa-finance', '2026-11-23', '2026-11-23T08:00:00Z'),
    ],
  }),
  debts: samDebts,
};

/** What his pay-later app shows: £37.88 next on Wed 23 Dec, £35.85 last on Mon 23 Aug 2027. */
const sofaPayments: PurchasePayments = {
  amount: pounds('37.88'),
  every: 'month',
  next: '2026-12-23',
  last: '2027-08-23',
  lastAmount: pounds('35.85'),
};

function debtsOf(records: EditInput): DebtPlan[] {
  return [
    ...workOutDebts({
      debts: records.debts ?? [],
      series: records.series,
      changes: records.changes ?? [],
      ticks: records.ticks ?? [],
      holidays: records.holidays,
      today: records.today,
      to: debtsLookAhead(records.today),
      purchasesToTheEnd: true,
    }).debts,
  ];
}

const sofaOf = (records: EditInput) =>
  debtsOf(records).find((one) => one.debt.id === 'sofa-finance') as DebtPlan;

/** Makes the edits in turn, as the app does (runEdits), keeping each for its undo. */
function inTurn(records: EditInput, commands: readonly EditCommand[]) {
  const edits: Edit[] = [];
  let after = records;
  for (const command of commands) {
    const edit = editPlan(after, command);
    edits.push(edit);
    after = applyWrites(after, edit.writes);
  }
  return { after, edits };
}

/** Undoes the edits, last first. */
function undone(records: EditInput, edits: readonly Edit[]): EditInput {
  return [...edits]
    .reverse()
    .reduce((now, edit) => applyWrites(now, editPlan(now, { kind: 'undo', edit }).writes), records);
}

/** The Sofa finance payments from today, as [date, pounds]. */
function sofaLines(records: EditInput): [string, string][] {
  return workOutPayments({
    series: records.series,
    changes: records.changes ?? [],
    holidays: records.holidays,
    from: today,
    to: '2027-12-31',
  })
    .filter((one) => one.name.startsWith('Sofa finance') && !one.skipped)
    .map((one) => [one.date, formatPounds(one.amount)]);
}

const change = (records: EditInput, more: Partial<Parameters<typeof changePurchase>[1]> = {}) =>
  changePurchase(records, {
    debtId: 'sofa-finance',
    seriesId: 'sofa-finance-purchase',
    accountId: 'current',
    paymentName: 'Sofa finance (Klarna)',
    company: 'Klarna',
    payments: sofaPayments,
    madeAt,
    ticks: [],
    ...more,
  });

describe('an old pay-later debt keeps working (step 5b-3)', () => {
  it('Sofa finance as Sam typed it: £338.89 left now, paid off on Mon 23 Aug 2027', () => {
    const sofa = sofaOf(sam);
    expect(formatPounds(sofa.leftNow)).toBe('338.89');
    expect(formatPounds(sofa.paidSoFar)).toBe('114.88');
    expect(sofa.paidOffOn).toBe('2027-08-23');
    expect(sofa.debt.company).toBeUndefined();
  });
});

describe('changing it into the new form loses nothing (D848)', () => {
  const before = sam;
  const { after, edits } = inTurn(before, change(before));

  it('keeps its id, name, kind, starting balance and ticks, and gets its company', () => {
    const debt = (after.debts ?? []).find((one) => one.id === 'sofa-finance');
    expect(debt).toMatchObject({
      id: 'sofa-finance',
      name: 'Sofa finance',
      kind: 'pay-later',
      startingBalance: pounds('453.77'),
      company: 'Klarna',
      balance: pounds('338.89'),
      balanceOn: today,
      balanceAt: madeAt,
    });
    expect(after.ticks).toEqual(before.ticks);
  });

  it('owes the same, has paid the same, and is paid off the same day', () => {
    const was = sofaOf(before);
    const now = sofaOf(after);
    expect(formatPounds(now.leftNow)).toBe('338.89');
    expect(now.leftNow).toBe(was.leftNow);
    expect(now.paidSoFar).toBe(was.paidSoFar);
    expect(now.percentPaid).toBe(was.percentPaid);
    expect(now.paidOffOn).toBe('2027-08-23');
  });

  it('pays the same on the same days, each its own line', () => {
    expect(sofaLines(after)).toEqual(sofaLines(before));
    expect(sofaLines(after)).toHaveLength(9);
    expect(sofaLines(after).at(-1)).toEqual(['2027-08-23', '35.85']);
  });

  it('changes none of Sam’s other debts', () => {
    const others = (records: EditInput) =>
      debtsOf(records)
        .filter((one) => one.debt.id !== 'sofa-finance')
        .map((one) => [one.debt.id, one.leftNow, one.paidOffOn, one.leftAtEnd]);
    expect(others(after)).toEqual(others(before));
  });

  it('one Undo puts every record back as it was', () => {
    expect(canonical(undone(after, edits))).toEqual(canonical(before));
  });
});

describe('its payments from today or earlier that aren’t ticked (D62, D848)', () => {
  // Sam hasn't ticked either payment: Tue 10 Nov £77.00 and Mon 23 Nov £37.88.
  const unticked: EditInput = { ...sam, ticks: [] };

  it('the one he ticks now is kept and inside the update; the one he leaves is taken off', () => {
    const { after } = inTurn(
      unticked,
      change(unticked, { ticks: [{ seriesId: 'sofa-finance-first', originalDate: '2026-11-10' }] }),
    );
    expect(after.ticks).toEqual([
      {
        seriesId: 'sofa-finance-first',
        originalDate: '2026-11-10',
        tickedAt: madeAt,
        paidOn: '2026-11-10',
        inDebtUpdate: 'sofa-finance',
      },
    ]);
    const sofa = sofaOf(after);
    // Typed in from his pay-later app, so the tick doesn't come off it again (D62).
    expect(formatPounds(sofa.leftNow)).toBe('338.89');
    expect(sofa.paidOffOn).toBe('2027-08-23');
    // Paid so far is the £77.00 he ticks, and no more: Mon 23 Nov was taken
    // off, not paid. What it started at is that and what's left (D848).
    expect(formatPounds(sofa.paidSoFar)).toBe('77.00');
    expect(formatPounds(sofa.debt.startingBalance)).toBe('415.89');
    // Mon 23 Nov isn't planned any more: the new payments are all that's left.
    const planned = workOutPayments({
      series: after.series,
      changes: after.changes ?? [],
      holidays: after.holidays,
      from: '2026-11-01',
      to: today,
    }).filter((one) => one.name.startsWith('Sofa finance') && !one.skipped);
    expect(planned.map((one) => one.date)).toEqual(['2026-11-10']);
  });

  it('a ticked payment after one that isn’t: the one before is taken off just by itself', () => {
    // He paid Wed 23 Dec early and ticked it, but never ticked Mon 23 Nov.
    const paidEarly: EditInput = {
      ...sam,
      ticks: [
        tickOf('sofa-finance-first', '2026-11-10', '2026-11-10T08:00:00Z'),
        tickOf('sofa-finance', '2026-12-23', '2026-12-05T08:00:00Z'),
      ],
    };
    const commands = change(paidEarly, {
      payments: { ...sofaPayments, next: '2027-01-23' },
    });
    expect(commands.filter((one) => one.kind.startsWith('remove'))).toEqual([
      { kind: 'remove-this-one', seriesId: 'sofa-finance', originalDate: '2026-11-23' },
      { kind: 'remove-this-and-later', seriesId: 'sofa-finance', originalDate: '2027-01-23' },
    ]);
    const { after } = inTurn(paidEarly, commands);
    expect(after.ticks).toEqual(paidEarly.ticks);
    const sofa = sofaOf(after);
    expect(formatPounds(sofa.leftNow)).toBe('301.01');
    expect(sofa.paidOffOn).toBe('2027-08-23');
    expect(sofaLines(after)[0]).toEqual(['2026-12-23', '37.88']);
    expect(sofaLines(after)).toHaveLength(9);
  });
});

describe('new payments that add up to less, or more: what’s been paid stays (D848)', () => {
  const paid = (last: string) => {
    const { after, edits } = inTurn(sam, change(sam, { payments: { ...sofaPayments, last } }));
    return { sofa: sofaOf(after), after, edits };
  };

  it('to Sun 23 May 2027: £225.25 left, still £114.88 paid, of £340.13, 34%', () => {
    const { sofa, after, edits } = paid('2027-05-23');
    expect(formatPounds(sofa.leftNow)).toBe('225.25');
    expect(formatPounds(sofa.paidSoFar)).toBe('114.88');
    expect(formatPounds(sofa.debt.startingBalance)).toBe('340.13');
    expect(sofa.percentPaid).toBe(34);
    expect(sofa.paidOffOn).toBe('2027-05-23');
    expect(canonical(undone(after, edits))).toEqual(canonical(sam));
  });

  it('to Thu 23 Dec 2027: £490.41 left, still £114.88 paid, of £605.29, 19%', () => {
    const { sofa } = paid('2027-12-23');
    expect(formatPounds(sofa.leftNow)).toBe('490.41');
    expect(formatPounds(sofa.paidSoFar)).toBe('114.88');
    expect(formatPounds(sofa.debt.startingBalance)).toBe('605.29');
    expect(sofa.percentPaid).toBe(19);
    expect(sofa.paidOffOn).toBe('2027-12-23');
  });
});

describe('a plan that’s already finished (D846, D848)', () => {
  it('its last payment has gone: nothing is left, it’s paid off, and nothing more is planned', () => {
    const { after } = inTurn(
      sam,
      change(sam, {
        payments: {
          amount: pounds('37.88'),
          every: 'month',
          next: '2026-11-23',
          last: '2026-11-23',
        },
      }),
    );
    const sofa = sofaOf(after);
    expect(sofa.leftNow).toBe(0);
    expect(sofa.paidOffNow).toBe(true);
    expect(formatPounds(sofa.paidSoFar)).toBe('453.77');
    expect(sofaLines(after)).toEqual([]);
    expect(after.ticks).toEqual(sam.ticks);
  });
});

describe('what’s refused', () => {
  it('a debt that isn’t pay-later', () => {
    expect(() =>
      changePurchase(sam, {
        debtId: 'laptop-loan',
        seriesId: 'x',
        accountId: 'current',
        paymentName: 'x',
        payments: sofaPayments,
        madeAt,
        ticks: [],
      }),
    ).toThrow(expect.objectContaining({ code: 'pay-later-only' }));
  });
});
