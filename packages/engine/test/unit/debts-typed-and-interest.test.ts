// The owner's two changes to step 5b-5 (D867, D868), in whole pence.
//
// - A payment whose amount the person typed for just this one is kept
//   exactly as typed, ticked or not (D867). The debt still says Paid off,
//   and its row says how much more it is than what's left, as a pay-later
//   purchase's does (D63). Payments after it still stop by themselves. Only
//   payments the person didn't type are worked out.
// - A loan can have an interest rate (D868). Each month what's owed × the
//   rate ÷ 12, rounded once to the penny, is added straight after that
//   month's first payment, as a card's comes after its statement day's
//   payments. Car loan, £5,000.00 at £200.00 a month and 9.9%: 28 payments,
//   the last £171.14. With no rate saved: 25 payments, and its page says no
//   interest is added.
//
// Today is Mon 14 Dec 2026 in every test. The Car loan is paid on the 26th
// of each month from Sat 26 Dec 2026, unless a test says otherwise.

import { describe, expect, it } from 'vitest';
import {
  type Debt,
  type DebtPaymentRow,
  type DebtPlan,
  type DebtsInput,
  debtEnd,
  formatPounds,
  type PaymentChange,
  type Series,
  type Tick,
  workOutDebts,
  workOutPlan,
} from '../../src/index.ts';
import { noBankHolidays } from '../fixtures/holidays.ts';
import { accountOf, balanceUpdate, planInput, pounds } from '../fixtures/plan.ts';
import { series } from '../fixtures/series.ts';

const today = '2026-12-14';

function loanOf(owed: string, fields: Partial<Debt> = {}): Debt {
  return {
    id: 'car-loan',
    name: 'Car loan',
    kind: 'loan',
    currency: 'GBP',
    balance: pounds(owed),
    balanceOn: today,
    balanceAt: '2026-12-14T09:00:00Z',
    startingBalance: pounds(owed),
    ...fields,
  };
}

/** The Car loan's payment: monthly on the 26th from Sat 26 Dec 2026, unless changed. */
function payment(amount: string, fields: Partial<Series> = {}): Series {
  return series({
    id: 'car-loan-payment',
    debtId: 'car-loan',
    type: 'debt',
    name: 'Car loan',
    amount: pounds(amount),
    start: '2026-12-26',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 26 } },
    ...fields,
  });
}

/** "Just this one": a new amount for one payment, typed by the person (D867). */
const typed = (originalDate: string, amount: string): PaymentChange => ({
  seriesId: 'car-loan-payment',
  originalDate,
  amount: pounds(amount),
});

interface Records {
  readonly debt: Debt;
  readonly linked: Series;
  readonly changes?: readonly PaymentChange[];
  readonly ticks?: readonly Tick[];
}

function debtPlan(records: Records, fields: Partial<DebtsInput> = {}): DebtPlan {
  const all = workOutDebts({
    debts: [records.debt],
    series: [records.linked],
    changes: records.changes ?? [],
    ticks: records.ticks ?? [],
    holidays: noBankHolidays,
    today,
    to: '2029-12-31',
    ...fields,
  });
  return all.debts[0] as DebtPlan;
}

/** The Debts tab's payment rows, as [date, amount off the debt, more than what's left, left after]. */
const paymentRows = (plan: DebtPlan) =>
  plan.rows
    .filter((row): row is DebtPaymentRow => row.kind === 'payment')
    .map((row) => [row.date, row.amount, row.moreThanLeft, row.leftAfter]);

/** The plan's rows for the payment, as "date amount": what leaves the bank. */
function planRows(records: Records, to = '2029-12-31'): string[] {
  const plan = workOutPlan(
    planInput({
      today,
      to,
      balanceUpdates: [balanceUpdate('current', '9000.00', today)],
      series: [records.linked],
      changes: records.changes ?? [],
      ticks: records.ticks ?? [],
      debts: [records.debt],
    }),
  );
  return accountOf(plan).rows.map((row) => `${row.date} £${formatPounds(-row.change)}`);
}

function endOf(records: Records) {
  return debtEnd({
    debts: [records.debt],
    series: [records.linked],
    changes: records.changes ?? [],
    ticks: records.ticks ?? [],
    holidays: noBankHolidays,
    today,
    debtId: 'car-loan',
    familyId: 'car-loan-payment',
  });
}

describe('D867: a payment typed for just this one is kept exactly as typed', () => {
  // PrePenny thinks £100.00 is left on Car loan. The lender's letter says the
  // last payment is £180.00, and the person types £180.00 for just this one.
  const owner: Records = {
    debt: loanOf('100.00'),
    linked: payment('200.00'),
    changes: [typed('2026-12-26', '180.00')],
  };

  it('takes £180.00 from the bank, not £100.00, and nothing after it', () => {
    expect(planRows(owner)).toEqual(['2026-12-26 £180.00']);
    // Before, with the £200.00 not typed, PrePenny made it what's left.
    expect(planRows({ ...owner, changes: [] })).toEqual(['2026-12-26 £100.00']);
  });

  it('still says Paid off on Sat 26 Dec 2026, £80.00 more than what was left', () => {
    const plan = debtPlan(owner);
    expect(paymentRows(plan)).toEqual([['2026-12-26', 18000, 8000, 0]]);
    expect(plan.paidOffOn).toBe('2026-12-26');
    const row = plan.rows[0] as DebtPaymentRow;
    expect([row.paidOff, row.cutFrom, row.payment.amount]).toEqual([true, null, 18000]);
  });

  it('says 1 payment, £180.00, which pays it off', () => {
    expect(endOf(owner)).toEqual({
      endsByItself: true,
      payments: 1,
      last: { date: '2026-12-26', amount: 18000, isLess: false },
      paidOffOn: '2026-12-26',
      paidOffByLast: true,
      never: null,
      leftAfterLast: null,
      isEstimate: false,
      withInterest: false,
    });
  });

  it('stops the payments after it, from a bigger debt too', () => {
    // £500.00 at £200.00 a month: £200.00, £200.00, then £180.00 typed for the
    // third where £100.00 is left. No fourth.
    const bigger: Records = {
      debt: loanOf('500.00'),
      linked: payment('200.00'),
      changes: [typed('2027-02-26', '180.00')],
    };
    expect(planRows(bigger)).toEqual([
      '2026-12-26 £200.00',
      '2027-01-26 £200.00',
      '2027-02-26 £180.00',
    ]);
    expect(paymentRows(debtPlan(bigger))).toEqual([
      ['2026-12-26', 20000, null, 30000],
      ['2027-01-26', 20000, null, 10000],
      ['2027-02-26', 18000, 8000, 0],
    ]);
  });

  it('changes nothing when the typed amount is less than what is left', () => {
    // £50.00 typed where £100.00 is left: £50.00 goes, then the next £200.00
    // is made the £50.00 still left, as before D867.
    const less: Records = {
      debt: loanOf('100.00'),
      linked: payment('200.00'),
      changes: [typed('2026-12-26', '50.00')],
    };
    expect(planRows(less)).toEqual(['2026-12-26 £50.00', '2027-01-26 £50.00']);
    const plan = debtPlan(less);
    expect(paymentRows(plan)).toEqual([
      ['2026-12-26', 5000, null, 5000],
      ['2027-01-26', 5000, null, 0],
    ]);
    expect((plan.rows[1] as DebtPaymentRow).cutFrom).toBe(20000);
    expect(plan.paidOffOn).toBe('2027-01-26');
    expect(endOf(less)).toMatchObject({
      payments: 2,
      last: { date: '2027-01-26', amount: 5000, isLess: true },
      paidOffOn: '2027-01-26',
      paidOffByLast: true,
    });
  });

  it('keeps a typed one that is ticked too', () => {
    // Paid today, Mon 14 Dec 2026: £180.00 typed, then ticked.
    const onThe14th = payment('200.00', {
      start: today,
      schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 14 } },
    });
    const tick: Tick = {
      seriesId: 'car-loan-payment',
      originalDate: today,
      tickedAt: '2026-12-14T10:00:00Z',
      paidOn: today,
    };
    const ticked: Records = {
      debt: loanOf('100.00'),
      linked: onThe14th,
      changes: [typed(today, '180.00')],
      ticks: [tick],
    };
    expect(planRows(ticked)).toEqual(['2026-12-14 £180.00']);
    const plan = debtPlan(ticked);
    expect(paymentRows(plan)).toEqual([['2026-12-14', 18000, 8000, 0]]);
    expect([plan.paidOffOn, plan.leftNow, plan.paidOffNow]).toEqual(['2026-12-14', 0, true]);
    // Ticked but not typed, it's still what's left, as the plan showed it (D862).
    const untyped = { ...ticked, changes: [] };
    expect(planRows(untyped)).toEqual(['2026-12-14 £100.00']);
    expect(paymentRows(debtPlan(untyped))).toEqual([['2026-12-14', 10000, null, 0]]);
  });

  it('keeps a typed one that comes after the debt is paid off, and stops the rest', () => {
    // £100.00 left: Sat 26 Dec's £200.00 is made £100.00 and pays it off.
    // £180.00 typed for Tue 26 Jan still goes, as typed; Fri 26 Feb doesn't.
    const after: Records = {
      debt: loanOf('100.00'),
      linked: payment('200.00'),
      changes: [typed('2027-01-26', '180.00')],
    };
    expect(planRows(after)).toEqual(['2026-12-26 £100.00', '2027-01-26 £180.00']);
    const plan = debtPlan(after);
    expect(paymentRows(plan)).toEqual([
      ['2026-12-26', 10000, null, 0],
      ['2027-01-26', 18000, 18000, 0],
    ]);
    expect(plan.paidOffOn).toBe('2026-12-26');
  });
});

describe('D868: a loan with an interest rate', () => {
  // Car loan, £5,000.00 owed, £200.00 a month, 9.9% a year.
  const withRate: Records = {
    debt: loanOf('5000.00', { interestRate: '9.9' }),
    linked: payment('200.00'),
  };
  const noRate: Records = { debt: loanOf('5000.00'), linked: payment('200.00') };

  it('is 28 payments, the last one £171.14 on Mon 26 Mar 2029, with interest', () => {
    expect(endOf(withRate)).toEqual({
      endsByItself: true,
      payments: 28,
      last: { date: '2029-03-26', amount: 17114, isLess: true },
      paidOffOn: '2029-03-26',
      paidOffByLast: true,
      never: null,
      leftAfterLast: null,
      isEstimate: true,
      withInterest: true,
    });
  });

  it('is 25 payments, the last £200.00 on Tue 26 Dec 2028, with no rate saved', () => {
    expect(endOf(noRate)).toEqual({
      endsByItself: true,
      payments: 25,
      last: { date: '2028-12-26', amount: 20000, isLess: false },
      paidOffOn: '2028-12-26',
      paidOffByLast: true,
      never: null,
      leftAfterLast: null,
      isEstimate: false,
      withInterest: false,
    });
  });

  it('adds £39.60 straight after the first payment, then £38.28, then £36.94', () => {
    const plan = debtPlan(withRate);
    const firstSix = plan.rows
      .slice(0, 6)
      .map((row) =>
        row.kind === 'statement'
          ? ['interest', row.date, row.interest, row.leftAfter]
          : ['payment', row.date, row.amount, row.leftAfter],
      );
    expect(firstSix).toEqual([
      ['payment', '2026-12-26', 20000, 480000],
      ['interest', '2026-12-26', 3960, 483960],
      ['payment', '2027-01-26', 20000, 463960],
      ['interest', '2027-01-26', 3828, 467788],
      ['payment', '2027-02-26', 20000, 447788],
      ['interest', '2027-02-26', 3694, 451482],
    ]);
    // £571.14 of interest in all, none after the last payment.
    const interest = plan.rows.flatMap((row) => (row.kind === 'statement' ? [row.interest] : []));
    expect(interest.reduce((sum, one) => sum + one, 0)).toBe(57114);
    expect(plan.rows.at(-1)).toMatchObject({ kind: 'payment', amount: 17114, leftAfter: 0 });
    expect([plan.paidOffOn, plan.isEstimate, plan.interestNotIncluded]).toEqual([
      '2029-03-26',
      true,
      false,
    ]);
  });

  it('takes 27 payments of £200.00 from the bank, then £171.14, then stops', () => {
    const rows = planRows(withRate);
    expect(rows).toHaveLength(28);
    expect(rows.slice(-2)).toEqual(['2029-02-26 £200.00', '2029-03-26 £171.14']);
    expect(planRows(noRate)).toHaveLength(25);
  });

  it('counts its interest in Left now, after each payment, whether ticked or not', () => {
    // Sat 30 Jan 2027, nothing ticked: £41.25 on Sat 26 Dec on £5,000.00, then
    // £41.59 on Tue 26 Jan on £5,041.25, so £5,082.84.
    const later = { today: '2027-01-30' };
    const none = debtPlan(withRate, later);
    expect([none.leftNow, none.interestSinceUpdate, none.leftNowIsEstimate]).toEqual([
      508284,
      8284,
      true,
    ]);
    // Both ticked on their dates: £39.60 and £38.28 after them, so £4,677.88.
    const tickOn = (date: string): Tick => ({
      seriesId: 'car-loan-payment',
      originalDate: date,
      tickedAt: `${date}T10:00:00Z`,
      paidOn: date,
    });
    const both = debtPlan(
      { ...withRate, ticks: [tickOn('2026-12-26'), tickOn('2027-01-26')] },
      later,
    );
    expect([both.leftNow, both.interestSinceUpdate]).toEqual([467788, 7788]);
    // With no rate saved, none, and its page says so.
    const plain = debtPlan(noRate, later);
    expect([plain.leftNow, plain.interestSinceUpdate, plain.interestNotIncluded]).toEqual([
      500000,
      0,
      true,
    ]);
  });

  it("adds a month's interest after its own payment, even moved into the next month", () => {
    // Tue 26 Jan's payment moved to Tue 2 Feb: January's interest comes
    // straight after it, then February's after Fri 26 Feb's.
    const moved: Records = {
      ...withRate,
      changes: [
        { seriesId: 'car-loan-payment', originalDate: '2027-01-26', newDate: '2027-02-02' },
      ],
    };
    const dates = debtPlan(moved)
      .rows.slice(0, 6)
      .map((row) => `${row.kind} ${row.date}`);
    expect(dates).toEqual([
      'payment 2026-12-26',
      'statement 2026-12-26',
      'payment 2027-02-02',
      'statement 2027-02-02',
      'payment 2027-02-26',
      'statement 2027-02-26',
    ]);
  });

  it('adds nothing in a month whose payment is removed', () => {
    const skipped: Records = {
      ...withRate,
      changes: [{ seriesId: 'car-loan-payment', originalDate: '2027-01-26', skipped: true }],
    };
    const dates = debtPlan(skipped)
      .rows.slice(0, 4)
      .map((row) => `${row.kind} ${row.date}`);
    expect(dates).toEqual([
      'payment 2026-12-26',
      'statement 2026-12-26',
      'payment 2027-02-26',
      'statement 2027-02-26',
    ]);
  });

  it('works the same for an overdraft or money owed to a person with a rate', () => {
    for (const kind of ['overdraft', 'owed-to-a-person'] as const) {
      const other = { ...withRate, debt: loanOf('5000.00', { kind, interestRate: '9.9' }) };
      expect(endOf(other)).toMatchObject({ payments: 28, last: { amount: 17114 } });
    }
  });

  it('never adds interest to a credit card this way: its own comes on its statement day', () => {
    const card = loanOf('5000.00', { kind: 'credit-card', interestRate: '9.9', statementDay: 1 });
    const plan = debtPlan({ ...withRate, debt: card });
    const statements = plan.rows.flatMap((row) => (row.kind === 'statement' ? [row.date] : []));
    expect(statements.slice(0, 3)).toEqual(['2027-01-01', '2027-02-01', '2027-03-01']);
  });
});
