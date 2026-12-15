// Step 5b-5 (D862 to D865): a payment that pays off a card with a limit,
// or a loan or something else, ends by itself when the debt is paid off.
// People type what they owe and what they pay; the engine works out the
// rest: how many payments, the last one's date and amount, and the day it's
// paid off. The plan, the Debts tab and the payment sheets all agree.
//
// Today is Mon 14 Dec 2026 in every test. A Car loan of £1,000.00 is paid
// on the 26th of each month from Sat 26 Dec 2026, unless a test says
// otherwise.

import { describe, expect, it } from 'vitest';
import {
  type Debt,
  type DebtEndInput,
  type DebtPaymentRow,
  type DebtPlan,
  type DebtsInput,
  debtEnd,
  endsByItself,
  formatPounds,
  type PaymentChange,
  type Series,
  workOutDebts,
  workOutPlan,
} from '../../src/index.ts';
import { noBankHolidays } from '../fixtures/holidays.ts';
import { accountOf, balanceUpdate, planInput, pounds } from '../fixtures/plan.ts';
import { series } from '../fixtures/series.ts';

const today = '2026-12-14';

const carLoan: Debt = {
  id: 'car-loan',
  name: 'Car loan',
  kind: 'loan',
  currency: 'GBP',
  balance: pounds('1000.00'),
  balanceOn: today,
  balanceAt: '2026-12-14T09:00:00Z',
  startingBalance: pounds('1000.00'),
};

const on26th = { kind: 'monthly', every: 1, on: { kind: 'day', day: 26 } } as const;

/** The Car loan's payment: monthly on the 26th from Sat 26 Dec 2026, unless changed. */
function payment(amount: string, fields: Partial<Series> = {}): Series {
  return series({
    id: 'car-loan-payment',
    debtId: 'car-loan',
    type: 'debt',
    name: 'Car loan',
    amount: pounds(amount),
    start: '2026-12-26',
    schedule: on26th,
    ...fields,
  });
}

function end(fields: Partial<DebtEndInput> = {}) {
  return debtEnd({
    debts: [carLoan],
    series: [payment('250.00')],
    holidays: noBankHolidays,
    today,
    debtId: 'car-loan',
    familyId: 'car-loan-payment',
    ...fields,
  });
}

function debtPlan(fields: Partial<DebtsInput> = {}, id = 'car-loan'): DebtPlan {
  const all = workOutDebts({
    debts: [carLoan],
    series: [payment('250.00')],
    holidays: noBankHolidays,
    today,
    to: '2028-12-14',
    ...fields,
  });
  return all.debts.find((one) => one.debt.id === id) as DebtPlan;
}

const paymentRows = (plan: DebtPlan) =>
  plan.rows.filter((row): row is DebtPaymentRow => row.kind === 'payment');

/** The plan's rows for a debt's payments, as "date amount": what leaves the bank. */
function planRows(
  debts: readonly Debt[],
  linked: readonly Series[],
  fields: { changes?: readonly PaymentChange[]; to?: string } = {},
): string[] {
  const plan = workOutPlan(
    planInput({
      today,
      to: fields.to ?? '2028-12-14',
      balanceUpdates: [balanceUpdate('current', '5000.00', today)],
      series: linked,
      changes: fields.changes ?? [],
      debts,
    }),
  );
  return accountOf(plan).rows.map((row) => `${row.date} ${formatPounds(-row.change)}`);
}

describe('£1,000.00 at £250.00 a month (D862)', () => {
  it('is 4 payments, last on Fri 26 Mar 2027. Then the Car loan is paid off', () => {
    expect(end()).toEqual({
      endsByItself: true,
      payments: 4,
      last: { date: '2027-03-26', amount: pounds('250.00'), isLess: false },
      paidOffOn: '2027-03-26',
      paidOffByLast: true,
      never: null,
      leftAfterLast: null,
      isEstimate: false,
      withInterest: false,
    });
  });

  it('goes out 4 times in the plan, and never again', () => {
    expect(planRows([carLoan], [payment('250.00')])).toEqual([
      '2026-12-26 250.00',
      '2027-01-26 250.00',
      '2027-02-26 250.00',
      '2027-03-26 250.00',
    ]);
  });

  it('has 4 payments on the Debts tab, the last one exactly what is left', () => {
    const plan = debtPlan();
    expect(plan.paidOffOn).toBe('2027-03-26');
    expect(
      paymentRows(plan).map((row) => [row.date, row.amount, row.leftAfter, row.cutFrom]),
    ).toEqual([
      ['2026-12-26', 25000, 75000, null],
      ['2027-01-26', 25000, 50000, null],
      ['2027-02-26', 25000, 25000, null],
      ['2027-03-26', 25000, 0, null],
    ]);
  });

  it('works out the plan the same without its debts, so nothing stops (D862)', () => {
    const plan = workOutPlan(
      planInput({
        today,
        to: '2027-06-30',
        balanceUpdates: [balanceUpdate('current', '5000.00', today)],
        series: [payment('250.00')],
      }),
    );
    expect(accountOf(plan).rows).toHaveLength(7);
  });
});

describe('£1,000.00 at £300.00 a month (D862)', () => {
  it('is 3 payments of £300.00, then £100.00 on Fri 26 Mar 2027', () => {
    expect(end({ series: [payment('300.00')] })).toMatchObject({
      payments: 4,
      last: { date: '2027-03-26', amount: pounds('100.00'), isLess: true },
      paidOffOn: '2027-03-26',
      paidOffByLast: true,
    });
  });

  it('takes £100.00 from the bank on Fri 26 Mar 2027, and nothing after', () => {
    expect(planRows([carLoan], [payment('300.00')])).toEqual([
      '2026-12-26 300.00',
      '2027-01-26 300.00',
      '2027-02-26 300.00',
      '2027-03-26 100.00',
    ]);
  });

  it('shows the last payment as £100.00, cut from £300.00, on the Debts tab', () => {
    const rows = paymentRows(debtPlan({ series: [payment('300.00')] }));
    expect(rows.at(-1)).toMatchObject({
      date: '2027-03-26',
      amount: pounds('100.00'),
      cutFrom: pounds('300.00'),
      moreThanLeft: null,
      leftAfter: 0,
      paidOff: true,
    });
    expect(rows.at(-1)?.payment).toMatchObject({ amount: pounds('100.00'), isLast: true });
    expect(rows).toHaveLength(4);
  });

  it('never cuts a payment for a penny over: 1p over is only rounding (D34)', () => {
    // £1,000.01 at £250.00: the fourth payment leaves 1p, which counts as paid off.
    const penny = { ...carLoan, balance: pounds('1000.01') };
    expect(end({ debts: [penny] })).toMatchObject({
      payments: 4,
      last: { amount: pounds('250.00'), isLess: false },
    });
    // £999.99 at £250.00: the fourth is 1p more than what's left, so it stays £250.00.
    const less = { ...carLoan, balance: pounds('999.99') };
    expect(end({ debts: [less] })).toMatchObject({
      payments: 4,
      last: { amount: pounds('250.00'), isLess: false },
    });
    // £999.98: the fourth is 2p more, so it's £249.98.
    const twoPence = { ...carLoan, balance: pounds('999.98') };
    expect(end({ debts: [twoPence] })).toMatchObject({
      payments: 4,
      last: { amount: pounds('249.98'), isLess: true },
    });
  });
});

describe('weekly and every 2 weeks (D862)', () => {
  it('at £300.00 a week from Fri 18 Dec 2026: 4 payments, the last £100.00 on Fri 8 Jan 2027', () => {
    const weekly = payment('300.00', {
      start: '2026-12-18',
      schedule: { kind: 'weekly', every: 1 },
    });
    expect(end({ series: [weekly] })).toMatchObject({
      payments: 4,
      last: { date: '2027-01-08', amount: pounds('100.00'), isLess: true },
      paidOffOn: '2027-01-08',
    });
    expect(planRows([carLoan], [weekly])).toEqual([
      '2026-12-18 300.00',
      '2026-12-25 300.00',
      '2027-01-01 300.00',
      '2027-01-08 100.00',
    ]);
  });

  it('at £300.00 every 2 weeks from Fri 18 Dec 2026: 4 payments, the last £100.00 on Fri 29 Jan 2027', () => {
    const fortnightly = payment('300.00', {
      start: '2026-12-18',
      schedule: { kind: 'weekly', every: 2 },
    });
    expect(end({ series: [fortnightly] })).toMatchObject({
      payments: 4,
      last: { date: '2027-01-29', amount: pounds('100.00'), isLess: true },
      paidOffOn: '2027-01-29',
    });
    expect(planRows([carLoan], [fortnightly])).toEqual([
      '2026-12-18 300.00',
      '2027-01-01 300.00',
      '2027-01-15 300.00',
      '2027-01-29 100.00',
    ]);
  });
});

describe('with interest: owner test 5’s card (D101, D102)', () => {
  // £420.99 on Sun 25 Oct 2026, 24.9% a year, statement day the 10th, the
  // minimum "interest plus 1% of the balance, at least £5", and £25.00 on
  // the 15th of each month.
  const card: Debt = {
    id: 'card',
    name: 'Credit card',
    kind: 'credit-card',
    currency: 'GBP',
    balance: pounds('420.99'),
    balanceOn: '2026-10-25',
    balanceAt: '2026-10-25T08:30:00Z',
    startingBalance: pounds('420.99'),
    interestRate: '24.9',
    statementDay: 10,
    minimumRule: { kind: 'rule', percent: '1', atLeast: pounds('5.00') },
  };
  const pay = (amount: string) =>
    series({
      id: 'card-payment',
      debtId: 'card',
      type: 'debt',
      amount: pounds(amount),
      start: '2026-11-15',
      schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 15 } },
    });
  const cardEnd = (amount: string, fields: Partial<DebtEndInput> = {}) =>
    debtEnd({
      debts: [card],
      series: [pay(amount)],
      holidays: noBankHolidays,
      today: '2026-10-25',
      debtId: 'card',
      familyId: 'card-payment',
      ...fields,
    });

  it('is 21 payments, the last £23.31 on Sat 15 Jul 2028, as D102 compares it', () => {
    // £420.99 owed plus £102.32 interest is £523.31: 20 payments of £25.00, then £23.31.
    expect(cardEnd('25.00')).toEqual({
      endsByItself: true,
      payments: 21,
      last: { date: '2028-07-15', amount: pounds('23.31'), isLess: true },
      paidOffOn: '2028-07-15',
      paidOffByLast: true,
      never: null,
      leftAfterLast: null,
      isEstimate: true,
      withInterest: true,
    });
  });

  it('pays less interest, and fewer payments, at £50.00 a month', () => {
    const fifty = cardEnd('50.00');
    expect(fifty.payments).toBeLessThan(21);
    expect(fifty.paidOffOn && fifty.paidOffOn < '2028-07-15').toBe(true);
    expect(fifty.withInterest).toBe(true);
  });

  it('is never paid off when the payment is smaller than the interest', () => {
    // £420.99 at 24.9% is £8.74 interest in the first month: £5.00 never catches up.
    expect(cardEnd('5.00')).toEqual({
      endsByItself: true,
      payments: 0,
      last: null,
      paidOffOn: null,
      paidOffByLast: false,
      never: 'interest',
      leftAfterLast: null,
      isEstimate: true,
      withInterest: true,
    });
  });

  it('is never paid off when the payment is exactly the interest: what is owed never goes down', () => {
    // £8.74 the day after each statement: the statement adds £8.74 to £420.99,
    // then the payment takes it off again, every month.
    const exactly = series({
      id: 'card-payment',
      debtId: 'card',
      type: 'debt',
      amount: pounds('8.74'),
      start: '2026-11-11',
      schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 11 } },
    });
    expect(cardEnd('8.74', { series: [exactly] }).never).toBe('interest');
  });

  it('keeps the plan’s payments going when it is never paid off', () => {
    const plan = workOutPlan(
      planInput({
        today: '2026-10-25',
        to: '2027-10-25',
        balanceUpdates: [balanceUpdate('current', '500.00', '2026-10-25')],
        series: [pay('5.00')],
        debts: [card],
      }),
    );
    expect(accountOf(plan).rows).toHaveLength(12);
  });

  it('works with a huge interest rate without counting sums too big to count', () => {
    const steep = { ...card, interestRate: '900' };
    expect(cardEnd('5.00', { debts: [steep] }).never).toBe('interest');
  });

  it('with a card that has a minimum payment: the minimum and the interest stop once it is paid off', () => {
    const plan = workOutDebts({
      debts: [card],
      series: [pay('25.00')],
      holidays: noBankHolidays,
      today: '2026-10-25',
      to: '2029-10-25',
    }).debts[0] as DebtPlan;
    const statements = plan.rows.filter((row) => row.kind === 'statement');
    expect(statements[0]).toMatchObject({ date: '2026-11-10', minimum: pounds('12.95') });
    expect(statements.at(-1)?.date).toBe('2028-07-10');
    expect(plan.rows.at(-1)).toMatchObject({ kind: 'payment', date: '2028-07-15', leftAfter: 0 });
    // A minimum typed from the statement ends the same way.
    const typed = { ...card, minimumRule: { kind: 'typed', amount: pounds('25.00') } } as const;
    expect(cardEnd('25.00', { debts: [typed] })).toMatchObject({
      payments: 21,
      last: { date: '2028-07-15', amount: pounds('23.31') },
    });
  });
});

describe('an extra payment, a new amount and a statement move the end by themselves (D862)', () => {
  const extra = series({
    id: 'extra',
    debtId: 'car-loan',
    type: 'debt',
    name: 'Extra to Car loan',
    amount: pounds('250.00'),
    start: '2027-01-15',
    schedule: { kind: 'once' },
  });

  it('an extra £250.00 on Fri 15 Jan 2027 makes it 3 payments, last on Fri 26 Feb 2027', () => {
    expect(end({ series: [payment('250.00'), extra] })).toMatchObject({
      payments: 3,
      last: { date: '2027-02-26', amount: pounds('250.00'), isLess: false },
      paidOffOn: '2027-02-26',
      paidOffByLast: true,
    });
    expect(planRows([carLoan], [payment('250.00'), extra])).toEqual([
      '2026-12-26 250.00',
      '2027-01-15 250.00',
      '2027-01-26 250.00',
      '2027-02-26 250.00',
    ]);
  });

  it('says the extra payment itself is 1 payment, with £500.00 left after it', () => {
    expect(end({ series: [payment('250.00'), extra], familyId: 'extra' })).toMatchObject({
      payments: 1,
      last: { date: '2027-01-15', amount: pounds('250.00') },
      paidOffOn: '2027-02-26',
      paidOffByLast: false,
      leftAfterLast: pounds('500.00'),
    });
  });

  it('a payment changed to £450.00 on Tue 26 Jan 2027 makes the last one £50.00', () => {
    const changes: PaymentChange[] = [
      { seriesId: 'car-loan-payment', originalDate: '2027-01-26', amount: pounds('450.00') },
    ];
    expect(end({ changes })).toMatchObject({
      payments: 4,
      last: { date: '2027-03-26', amount: pounds('50.00'), isLess: true },
    });
    expect(planRows([carLoan], [payment('250.00')], { changes })).toEqual([
      '2026-12-26 250.00',
      '2027-01-26 450.00',
      '2027-02-26 250.00',
      '2027-03-26 50.00',
    ]);
  });

  it('£500.00 a month instead makes it 2 payments, last on Tue 26 Jan 2027', () => {
    expect(end({ series: [payment('500.00')] })).toMatchObject({
      payments: 2,
      last: { date: '2027-01-26', amount: pounds('500.00'), isLess: false },
    });
  });

  it('a statement saying £600.00 is owed makes it 3 payments, the last £100.00 on Fri 26 Feb 2027', () => {
    const updated = { ...carLoan, balance: pounds('600.00'), balanceAt: '2026-12-14T10:00:00Z' };
    expect(end({ debts: [updated] })).toMatchObject({
      payments: 3,
      last: { date: '2027-02-26', amount: pounds('100.00'), isLess: true },
    });
    expect(planRows([updated], [payment('250.00')])).toEqual([
      '2026-12-26 250.00',
      '2027-01-26 250.00',
      '2027-02-26 100.00',
    ]);
  });
});

describe('a debt paid off today (D862)', () => {
  const on14th = { kind: 'monthly', every: 1, on: { kind: 'day', day: 14 } } as const;
  const dueToday = payment('250.00', { start: today, schedule: on14th });

  it('with £250.00 owed and £250.00 due today: 1 payment, today. Then it is paid off', () => {
    const owed = { ...carLoan, balance: pounds('250.00') };
    expect(end({ debts: [owed], series: [dueToday] })).toMatchObject({
      payments: 1,
      last: { date: today, amount: pounds('250.00'), isLess: false },
      paidOffOn: today,
      paidOffByLast: true,
    });
    expect(planRows([owed], [dueToday])).toEqual(['2026-12-14 250.00']);
  });

  it('with nothing owed: no payment goes out, from today on', () => {
    const nothing = { ...carLoan, balance: 0 };
    expect(end({ debts: [nothing], series: [dueToday] })).toMatchObject({
      payments: 0,
      last: null,
      paidOffOn: today,
      paidOffByLast: false,
    });
    expect(planRows([nothing], [dueToday])).toEqual([]);
  });

  it('keeps a payment that was ticked, even after it is paid off: it really went out', () => {
    const nothing = { ...carLoan, balance: 0 };
    const ticks = [
      {
        seriesId: 'car-loan-payment',
        originalDate: '2027-01-14',
        tickedAt: '2026-12-15T09:00:00Z',
        paidOn: '2026-12-15',
      },
    ];
    const plan = debtPlan({ debts: [nothing], series: [dueToday], today: '2026-12-16', ticks });
    expect(paymentRows(plan).map((row) => [row.date, row.ticked, row.moreThanLeft])).toEqual([
      ['2026-12-15', true, pounds('250.00')],
    ]);
  });
});

describe('a payment that would never pay it off in 100 years (D862)', () => {
  it('says it is not paid off in the next 100 years, when it goes down too slowly', () => {
    const big = { ...carLoan, balance: pounds('100000.00'), startingBalance: pounds('100000.00') };
    const penny = payment('0.01', { start: '2026-12-18', schedule: { kind: 'weekly', every: 1 } });
    expect(end({ debts: [big], series: [penny] })).toMatchObject({
      payments: 0,
      last: null,
      paidOffOn: null,
      never: 'too-long',
    });
  });

  it('says what is left after a payment that ends before it is paid off', () => {
    const twice = payment('300.00', { end: { kind: 'after', payments: 2 } });
    expect(end({ series: [twice] })).toMatchObject({
      payments: 2,
      last: { date: '2027-01-26', amount: pounds('300.00') },
      paidOffOn: null,
      never: null,
      leftAfterLast: pounds('400.00'),
    });
  });
});

describe('which debts end by themselves (D862, D863)', () => {
  const kinds = { series: [payment('250.00')], budgets: [] };

  it('a loan, an overdraft, money owed to a person and a credit card do', () => {
    for (const kind of ['loan', 'overdraft', 'owed-to-a-person', 'credit-card'] as const) {
      expect(endsByItself({ ...carLoan, kind }, kinds)).toBe(true);
    }
  });

  it('a pay-later card does: one with a limit, a budget on it, or a payment that never ends (D851)', () => {
    const payLater = { ...carLoan, kind: 'pay-later' as const };
    expect(endsByItself({ ...payLater, limit: pounds('500.00') }, { series: [] })).toBe(true);
    expect(endsByItself(payLater, kinds)).toBe(true);
  });

  it('a pay-later purchase does not: it keeps each payment and the last date (D843)', () => {
    const payLater = { ...carLoan, kind: 'pay-later' as const };
    const three = payment('250.00', { end: { kind: 'after', payments: 3 } });
    expect(endsByItself(payLater, { series: [three] })).toBe(false);
    expect(end({ debts: [payLater], series: [three] })).toMatchObject({
      endsByItself: false,
      payments: 0,
    });
    // Its payments go out as typed, even when they're more than what's left (D63).
    expect(planRows([{ ...payLater, balance: pounds('600.00') }], [three])).toHaveLength(3);
  });

  it('a closed card or loan does too: a payment kept when it was closed still stops (D863)', () => {
    const closed = { ...carLoan, closed: true };
    expect(endsByItself(closed, kinds)).toBe(true);
    expect(planRows([closed], [payment('250.00')], { to: '2027-06-30' })).toHaveLength(4);
  });
});

describe('another currency (D9, D862)', () => {
  // €1,000.00 owed, at €1.1612 per £1, paid £300.00 a month.
  const euros: Debt = { ...carLoan, currency: 'EUR', rate: '1.1612' };

  it('the last payment is what is left in euros, in pounds, rounded so it pays it off', () => {
    // £300.00 is €348.36 each time: €1,000.00 − 2 × €348.36 = €303.28 left, which is £261.18.
    const found = end({ debts: [euros], series: [payment('300.00')] });
    expect(found).toMatchObject({
      payments: 3,
      last: { date: '2027-02-26', amount: pounds('261.18'), isLess: true },
      paidOffOn: '2027-02-26',
    });
    const rows = paymentRows(debtPlan({ debts: [euros], series: [payment('300.00')] }));
    expect(rows.at(-1)).toMatchObject({ amount: 30328, leftAfter: 0, cutFrom: pounds('300.00') });
  });
});
