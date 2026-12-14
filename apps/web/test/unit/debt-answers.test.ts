// The owner's answers to step 2f, built in step 2g, checked on the figures
// the debt page is drawn from, with Sam's example on Sun 25 Oct 2026:
// "Make it £20.99 and stop after it" says first what else goes, closing a
// debt offers to remove its planned payments, and a debt's payments open the
// same edit sheet as on Coming up.

import { applyWrites, type PlanRecords, parsePounds } from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { examplePlan } from '../../data/example-plan.ts';
import { type DebtPaymentView, workOutDebtsView } from '../../lib/debts-view.ts';
import { runEdits } from '../../lib/edit.ts';
import { strings } from '../../strings/en-GB.ts';

const SUNDAY = '2026-10-25';

const debtNamed = (records: PlanRecords, name: string) => {
  const view = workOutDebtsView(records, SUNDAY);
  const debt = view.debts.find((one) => one.name === name);
  if (debt === undefined) throw new Error(`No debt called ${name}.`);
  return debt;
};

const paymentsOf = (records: PlanRecords, name: string) =>
  debtNamed(records, name).rows.filter((row): row is DebtPaymentView => row.kind === 'payment');

describe('"Make it £20.99 and stop after it" says first what else goes (answer 3)', () => {
  it('a card or a loan needs no fix since step 5b-5: its payments end by themselves (D862)', () => {
    // Before, the Credit card's Wed 15 Mar 2028 payment had the fix, and
    // said every later payment went. Now it's £20.99, the last one.
    const card = paymentsOf(examplePlan, 'Credit card');
    expect(card.some((row) => row.fix !== null)).toBe(false);
    expect(card.at(-1)).toMatchObject({ date: '2028-03-15', amount: parsePounds('20.99') });
    // The Laptop loan at £250.00: £150.00 on Tue 10 Nov leaves £100.00, so
    // Sun 20 Dec's payment is £100.00 and the last one, with no fix.
    const records: PlanRecords = {
      ...examplePlan,
      debts: (examplePlan.debts ?? []).map((one) =>
        one.id === 'laptop-loan' ? { ...one, balance: parsePounds('250.00') } : one,
      ),
    };
    expect(
      paymentsOf(records, 'Laptop loan').map((row) => [row.date, row.amount, row.fix]),
    ).toEqual([
      ['2026-11-10', parsePounds('150.00'), null],
      ['2026-12-20', parsePounds('100.00'), null],
    ]);
    expect(strings.debt.alsoRemoves('Credit card', 7, true)).toBe(
      'This also removes every later payment to Credit card. Undo puts them back.',
    );
  });

  it('on a pay-later purchase, it counts them: "This also removes 1 later payment to Sofa finance."', () => {
    // Sofa finance at £400.00: £77.00 on Tue 10 Nov and eight of £37.88 leave
    // £19.96, so the ninth £37.88, on Fri 23 Jul 2027, is £17.92 more than
    // what's left. A purchase keeps its own payments (D843), so it has the fix.
    const records: PlanRecords = {
      ...examplePlan,
      debts: (examplePlan.debts ?? []).map((one) =>
        one.id === 'sofa-finance' ? { ...one, balance: parsePounds('400.00') } : one,
      ),
    };
    const rows = paymentsOf(records, 'Sofa finance');
    const july = rows.find((row) => row.date === '2027-07-23');
    expect(july?.moreThanLeft).toBe(parsePounds('17.92'));
    expect(july?.fix?.amount).toBe(parsePounds('19.96'));
    expect(july?.fix?.alsoRemoves).toEqual({ count: 1, continues: false });
    expect(strings.debt.alsoRemoves('Sofa finance', 1, false)).toBe(
      'This also removes 1 later payment to Sofa finance. Undo puts it back.',
    );
    // The fix removes exactly that one: Mon 23 Aug 2027's £35.85.
    const fixed = runEdits(records, SUNDAY, july?.fix?.commands ?? []);
    const after = paymentsOf(fixed.records, 'Sofa finance');
    expect(after.at(-1)).toMatchObject({ date: '2027-07-23', amount: parsePounds('19.96') });
    expect(after).toHaveLength(rows.length - 1);
    // One Undo puts it back.
    const undone = applyWrites(fixed.records, fixed.edit.undo);
    expect(paymentsOf(undone, 'Sofa finance').map((row) => row.date)).toEqual(
      rows.map((row) => row.date),
    );
  });
});

describe('Closing a debt offers "Also remove its 3 planned payments?" (answer 4)', () => {
  it('counts the payments still to come, or says "every" when they never end', () => {
    expect(debtNamed(examplePlan, 'Family loan').planned?.removing).toEqual({
      count: 6,
      continues: false,
    });
    expect(debtNamed(examplePlan, 'Sofa finance').planned?.removing).toEqual({
      count: 11,
      continues: false,
    });
    // The Credit card's payments end once it's paid off (D862): 17 from Sun
    // 15 Nov 2026 to Wed 15 Mar 2028. Before step 5b-5 they never ended, so it said "every".
    expect(debtNamed(examplePlan, 'Credit card').planned?.removing).toEqual({
      count: 17,
      continues: false,
    });
    expect(strings.closing.alsoRemove(6, false)).toBe('Also remove its 6 planned payments?');
    expect(strings.closing.alsoRemove(1, false)).toBe('Also remove its planned payment?');
    expect(strings.closing.alsoRemove(42, true)).toBe('Also remove every payment planned to it?');
  });

  it('Yes removes them and closes it as one change, which one Undo puts back', () => {
    const debt = debtNamed(examplePlan, 'Family loan');
    const commands = [
      ...(debt.planned?.commands ?? []),
      { kind: 'close-debt' as const, debtId: debt.id },
    ];
    const closed = runEdits(examplePlan, SUNDAY, commands);
    const loan = closed.records.series.filter((one) => one.debtId === 'family-loan');
    // Each of the Family loan's series started after today, so each is removed.
    expect(loan).toEqual([]);
    expect(closed.records.debts?.find((one) => one.id === 'family-loan')?.closed).toBe(true);
    const undone = applyWrites(closed.records, closed.edit.undo);
    const byId = (list: PlanRecords['series']) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(byId(undone.series)).toEqual(byId(examplePlan.series));
    expect(undone.debts).toEqual(examplePlan.debts);
  });

  it('a payment paid early keeps its place, so Yes still works (found by the outside review)', () => {
    // The Family loan's Fri 4 Dec payment, ticked today: it comes off the
    // debt today, but it's still the fourth payment, after Fri 20 Nov's.
    const paidEarly = runEdits(examplePlan, SUNDAY, [
      {
        kind: 'tick',
        seriesId: 'family-loan',
        originalDate: '2026-12-04',
        tickedAt: '2026-10-25T09:00:00Z',
      },
    ]).records;
    const debt = debtNamed(paidEarly, 'Family loan');
    // Five still to come: Mon 26 Oct, Fri 6 Nov, Fri 20 Nov, Fri 18 Dec and Fri 1 Jan 2027.
    expect(debt.planned?.removing).toEqual({ count: 5, continues: false });
    const closed = runEdits(paidEarly, SUNDAY, [
      ...(debt.planned?.commands ?? []),
      { kind: 'close-debt', debtId: debt.id },
    ]);
    expect(closed.records.debts?.find((one) => one.id === 'family-loan')?.closed).toBe(true);
    // Only the payment ticked early is left, with its tick.
    const left = (
      workOutDebtsView(closed.records, SUNDAY).closed.find((one) => one.id === 'family-loan')
        ?.rows ?? []
    ).filter((row): row is DebtPaymentView => row.kind === 'payment');
    expect(left.map((row) => [row.originalDate, row.ticked])).toEqual([['2026-12-04', true]]);
  });

  it('a debt with nothing still to come asks nothing more', () => {
    // The Pay-later card is paid in full on Thu 29 Oct: once that's ticked,
    // nothing is planned for it.
    const ticked = runEdits(examplePlan, SUNDAY, [
      {
        kind: 'tick',
        seriesId: 'pay-later-card-in-full',
        originalDate: '2026-10-29',
        tickedAt: '2026-10-25T09:00:00Z',
      },
    ]).records;
    expect(debtNamed(ticked, 'Pay-later card').planned).toBeNull();
  });
});

describe("A debt's payments open the same edit sheet as on Coming up (answer 5)", () => {
  it('gives each payment the edit sheet row, looking as far ahead as the debt does', () => {
    const rows = paymentsOf(examplePlan, 'Credit card');
    expect(rows.every((row) => row.edit !== null)).toBe(true);
    const march = rows.find((row) => row.date === '2028-03-15');
    // The plan's row is £20.99, what's left, as it is on the debt (D862).
    expect(march?.edit).toMatchObject({
      seriesId: march?.seriesId,
      originalDate: '2028-03-15',
      name: 'Credit card',
      amount: parsePounds('20.99'),
      editing: 'payment',
      linkedToDebt: true,
    });
    // The Family loan's in pounds on the bank's side, with its bank balance after it.
    const family = paymentsOf(examplePlan, 'Family loan')[0];
    expect(family?.edit).toMatchObject({
      date: '2026-10-26',
      change: -parsePounds('125.00'),
      leftAfter: parsePounds('112.54'),
    });
  });
});
