// Step 5b-3: a pay-later purchase worked out from its payments (D843 to
// D848). The person types each payment's amount, how often, the next
// payment's date and the last payment's date, as their pay-later app shows
// them. PrePenny counts the payments and works out what's left and the day
// it's paid off. Today is Mon 7 Dec 2026. Every name is made up.

import { describe, expect, it } from 'vitest';
import {
  addPurchase,
  type Debt,
  type DebtPlan,
  debtsLookAhead,
  type EditInput,
  EngineInputError,
  formatPounds,
  type PayLaterInput,
  type PayLaterPlan,
  payLaterLatest,
  payLaterPlan,
  sumPence,
  workOutDebts,
  workOutPayments,
} from '../../src/index.ts';
import { editedInTurn } from '../fixtures/edit.ts';
import { englandAndWales } from '../fixtures/holidays.ts';
import { pounds } from '../fixtures/plan.ts';

const today = '2026-12-07';

function plan(fields: Partial<PayLaterInput> & Pick<PayLaterInput, 'next' | 'last'>): PayLaterPlan {
  return payLaterPlan({ amount: pounds('10.00'), every: 'month', today, ...fields });
}

/** The payments as [date, pounds], to read at a glance. */
const paymentsText = (one: PayLaterPlan) =>
  one.payments.map((payment) => [payment.date, formatPounds(payment.amount)]);

function refusedWith(code: string, input: PayLaterInput): void {
  let error: unknown = null;
  try {
    payLaterPlan(input);
  } catch (caught) {
    error = caught;
  }
  expect(error, `expected a refusal: ${code}`).toBeInstanceOf(EngineInputError);
  expect((error as EngineInputError).code).toBe(code);
  // Privacy: no amounts in a refusal (CLAUDE.md).
  expect((error as Error).message).not.toMatch(/£|\d+\.\d\d/);
}

/** An empty plan with one current account, for adding purchases with real edits. */
const emptyPlan: EditInput & { to: string } = {
  accounts: [
    { id: 'current', name: 'Current account', kind: 'current', overdraftLimit: 0, warningLevel: 0 },
  ],
  balanceUpdates: [
    {
      id: 'current-7-dec',
      accountId: 'current',
      balance: pounds('300.00'),
      checkedOn: today,
      checkedAt: '2026-12-07T09:00:00Z',
    },
  ],
  series: [],
  changes: [],
  ticks: [],
  debts: [],
  mainPayFamilyId: null,
  holidays: englandAndWales,
  today,
  to: debtsLookAhead(today),
};

function debtPlan(records: EditInput, debtId: string): DebtPlan {
  return workOutDebts({
    debts: records.debts ?? [],
    series: records.series,
    changes: records.changes ?? [],
    ticks: records.ticks ?? [],
    holidays: records.holidays,
    today: records.today,
    to: debtsLookAhead(records.today),
    purchasesToTheEnd: true,
  }).debts.find((one) => one.debt.id === debtId) as DebtPlan;
}

describe("the owner's Klarna example (step 5b-3)", () => {
  const temu = plan({
    amount: pounds('39.00'),
    next: '2026-12-25',
    last: '2027-12-25',
  });
  const samsung = plan({
    amount: pounds('45.00'),
    next: '2027-01-03',
    last: '2027-11-03',
  });
  const amazon = plan({
    amount: pounds('128.00'),
    next: '2026-12-19',
    last: '2027-01-19',
    lastAmount: pounds('111.00'),
  });

  it('Temu: £39.00 every month on the 25th to Sat 25 Dec 2027 is 13 payments, £507.00', () => {
    expect(temu.count).toBe(13);
    expect(formatPounds(temu.left)).toBe('507.00');
    expect(temu.paidOffOn).toBe('2027-12-25');
    expect(temu.payments.map((one) => one.date)).toEqual([
      '2026-12-25',
      '2027-01-25',
      '2027-02-25',
      '2027-03-25',
      '2027-04-25',
      '2027-05-25',
      '2027-06-25',
      '2027-07-25',
      '2027-08-25',
      '2027-09-25',
      '2027-10-25',
      '2027-11-25',
      '2027-12-25',
    ]);
  });

  it('Samsung: £45.00 every month on the 3rd to Wed 3 Nov 2027 is 11 payments, £495.00', () => {
    expect(samsung.count).toBe(11);
    expect(formatPounds(samsung.left)).toBe('495.00');
    expect(samsung.paidOffOn).toBe('2027-11-03');
  });

  it('Amazon: £128.00 on Sat 19 Dec and £111.00 on Tue 19 Jan 2027 is 2 payments, £239.00', () => {
    expect(paymentsText(amazon)).toEqual([
      ['2026-12-19', '128.00'],
      ['2027-01-19', '111.00'],
    ]);
    expect(formatPounds(amazon.left)).toBe('239.00');
    expect(amazon.paidOffOn).toBe('2027-01-19');
  });

  it('Klarna in all: £1,241.00, all paid off on Sat 25 Dec 2027', () => {
    expect(formatPounds(sumPence([temu.left, samsung.left, amazon.left]))).toBe('1241.00');
  });
});

describe('how often (D843)', () => {
  it('every month on the 31st: the month’s last day when it’s shorter, so Fri 30 Apr is on the pattern', () => {
    const one = plan({ next: '2026-12-31', last: '2027-04-30' });
    expect(one.payments.map((payment) => payment.date)).toEqual([
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
    expect(one.lastMovedFrom).toBeNull();
    expect(one.schedule).toEqual({ kind: 'monthly', every: 1, on: { kind: 'day', day: 31 } });
  });

  it('every 2 weeks: Clearpay £25.00 from Sat 19 Dec to Sat 30 Jan 2027 is 4 payments, £100.00', () => {
    const one = plan({
      amount: pounds('25.00'),
      every: '2-weeks',
      next: '2026-12-19',
      last: '2027-01-30',
    });
    expect(paymentsText(one)).toEqual([
      ['2026-12-19', '25.00'],
      ['2027-01-02', '25.00'],
      ['2027-01-16', '25.00'],
      ['2027-01-30', '25.00'],
    ]);
    expect(formatPounds(one.left)).toBe('100.00');
    expect(one.schedule).toEqual({ kind: 'weekly', every: 2 });
  });

  it('every week: £12.50 from Fri 11 Dec to Fri 15 Jan 2027 is 6 payments, £75.00', () => {
    const one = plan({
      amount: pounds('12.50'),
      every: 'week',
      next: '2026-12-11',
      last: '2027-01-15',
    });
    expect(one.payments.map((payment) => payment.date)).toEqual([
      '2026-12-11',
      '2026-12-18',
      '2026-12-25',
      '2027-01-01',
      '2027-01-08',
      '2027-01-15',
    ]);
    expect(formatPounds(one.left)).toBe('75.00');
    expect(one.schedule).toEqual({ kind: 'weekly', every: 1 });
  });
});

describe('the last payment (D843 to D846)', () => {
  it('a different last payment: only the last one is that amount', () => {
    const one = plan({
      amount: pounds('33.34'),
      next: '2026-12-15',
      last: '2027-02-15',
      lastAmount: pounds('33.32'),
    });
    expect(paymentsText(one)).toEqual([
      ['2026-12-15', '33.34'],
      ['2027-01-15', '33.34'],
      ['2027-02-15', '33.32'],
    ]);
    expect(formatPounds(one.left)).toBe('100.00');
    expect(one.lastAmount).toBe(pounds('33.32'));
  });

  it('a "different" last amount that’s the same as the others is no different', () => {
    const one = plan({ next: '2026-12-15', last: '2027-01-15', lastAmount: pounds('10.00') });
    expect(one.lastAmount).toBeNull();
    expect(formatPounds(one.left)).toBe('20.00');
  });

  it('one payment left: the next is the last, and its amount is the last one’s', () => {
    const one = plan({ next: '2026-12-20', last: '2026-12-20', lastAmount: pounds('4.99') });
    expect(paymentsText(one)).toEqual([['2026-12-20', '4.99']]);
    expect(one.end).toEqual({ kind: 'after', payments: 1 });
  });

  it('years ahead: £20.00 every month to Mon 1 Dec 2031 is 60 payments, £1,200.00', () => {
    const one = plan({ amount: pounds('20.00'), next: '2027-01-01', last: '2031-12-01' });
    expect(one.count).toBe(60);
    expect(formatPounds(one.left)).toBe('1200.00');
    expect(one.paidOffOn).toBe('2031-12-01');
  });

  it('up to 10 years ahead: Tue 7 Dec 2036 is allowed, Wed 8 Dec 2036 is refused', () => {
    expect(payLaterLatest(today)).toBe('2036-12-07');
    expect(plan({ next: '2026-12-07', last: '2036-12-07' }).count).toBe(121);
    refusedWith('last-too-far', {
      amount: pounds('10.00'),
      every: 'month',
      next: '2026-12-07',
      last: '2036-12-08',
      today,
    });
  });

  it('the next payment today is the first of the plan', () => {
    const one = plan({ amount: pounds('15.00'), next: today, last: '2027-02-07' });
    expect(paymentsText(one)).toEqual([
      ['2026-12-07', '15.00'],
      ['2027-01-07', '15.00'],
      ['2027-02-07', '15.00'],
    ]);
    expect(formatPounds(one.left)).toBe('45.00');
  });
});

describe('a last payment date that isn’t on the pattern (D844)', () => {
  // Some plans are paid every 30 days, so the last date drifts off "the 19th".
  const from19Dec = (last: string, every: PayLaterInput['every'] = 'month') =>
    plan({ next: '2026-12-19', last, every });

  it('Sat 19 Dec, last Mon 18 Jan: 2 payments, the last moved from Tue 19 Jan', () => {
    const one = from19Dec('2027-01-18');
    expect(one.payments.map((payment) => payment.date)).toEqual(['2026-12-19', '2027-01-18']);
    expect(one.lastMovedFrom).toBe('2027-01-19');
  });

  it('Sat 19 Dec, last Wed 17 Feb: 3 payments, the last moved from Fri 19 Feb', () => {
    const one = from19Dec('2027-02-17');
    expect(one.payments.map((payment) => payment.date)).toEqual([
      '2026-12-19',
      '2027-01-19',
      '2027-02-17',
    ]);
    expect(one.lastMovedFrom).toBe('2027-02-19');
    expect(formatPounds(one.left)).toBe('30.00');
  });

  it('Sat 19 Dec, last Sat 20 Feb, a day after the pattern: still 3 payments', () => {
    const one = from19Dec('2027-02-20');
    expect(one.count).toBe(3);
    expect(one.paidOffOn).toBe('2027-02-20');
    expect(one.lastMovedFrom).toBe('2027-02-19');
  });

  it('halfway between two: the later one, so no payment is left out', () => {
    // Every 2 weeks from Sat 19 Dec: Sat 2 Jan and Sat 16 Jan are both 7 days from Sat 9 Jan.
    const one = from19Dec('2027-01-09', '2-weeks');
    expect(one.payments.map((payment) => payment.date)).toEqual([
      '2026-12-19',
      '2027-01-02',
      '2027-01-09',
    ]);
    expect(one.lastMovedFrom).toBe('2027-01-16');
  });

  it('a day after the next one: 2 payments, as the last isn’t the next', () => {
    const one = from19Dec('2026-12-20');
    expect(one.payments.map((payment) => payment.date)).toEqual(['2026-12-19', '2026-12-20']);
  });
});

describe('a plan that’s already finished (D846)', () => {
  it('the last payment was yesterday: nothing left and nothing to plan', () => {
    const one = plan({ next: '2026-11-06', last: '2026-12-06' });
    expect(one).toMatchObject({
      finished: true,
      payments: [],
      count: 0,
      left: 0,
      paidOffOn: null,
    });
  });

  it('can’t be added as a new purchase', () => {
    let error: unknown = null;
    try {
      addPurchase(today, {
        debtId: 'old',
        name: 'Old',
        company: 'Klarna',
        seriesId: 'old-payments',
        accountId: 'current',
        paymentName: 'Old (Klarna)',
        payments: {
          amount: pounds('10.00'),
          every: 'month',
          next: '2026-11-06',
          last: '2026-12-06',
        },
        madeAt: '2026-12-07T10:00:00Z',
      });
    } catch (caught) {
      error = caught;
    }
    expect((error as EngineInputError).code).toBe('purchase-finished');
  });
});

describe('what’s refused', () => {
  const good: PayLaterInput = {
    amount: pounds('10.00'),
    every: 'month',
    next: '2026-12-19',
    last: '2027-01-19',
    today,
  };

  it('an amount of nothing, or a last payment of nothing', () => {
    refusedWith('bad-amount', { ...good, amount: 0 });
    refusedWith('bad-amount', { ...good, lastAmount: 0 });
    refusedWith('bad-amount', { ...good, amount: -100 });
  });

  it('any other how often', () => {
    refusedWith('bad-every', { ...good, every: 'fortnight' as PayLaterInput['every'] });
  });

  it('a next payment before today, while the last is still to come', () => {
    refusedWith('next-before-today', { ...good, next: '2026-12-06' });
  });

  it('a last payment before the next one', () => {
    refusedWith('last-before-next', { ...good, next: '2027-01-19', last: '2026-12-19' });
  });
});

describe('a new purchase, added with real edits (D847, D848)', () => {
  const amazon = editedInTurn(
    emptyPlan,
    addPurchase(today, {
      debtId: 'amazon',
      name: 'Amazon',
      company: 'Klarna',
      seriesId: 'amazon-payments',
      accountId: 'current',
      paymentName: 'Amazon (Klarna)',
      payments: {
        amount: pounds('128.00'),
        every: 'month',
        next: '2026-12-19',
        last: '2027-01-19',
        lastAmount: pounds('111.00'),
      },
      madeAt: '2026-12-07T10:00:00Z',
    }),
  );

  it('owes £239.00 now, paid off on Tue 19 Jan 2027, with nothing paid yet', () => {
    const one = debtPlan(amazon, 'amazon');
    expect(formatPounds(one.leftNow)).toBe('239.00');
    expect(one.paidOffOn).toBe('2027-01-19');
    expect(one.paidSoFar).toBe(0);
    expect(one.debt).toMatchObject({ kind: 'pay-later', company: 'Klarna', currency: 'GBP' });
  });

  it('each payment is its own line on its own day, keeping its date', () => {
    const lines = workOutPayments({
      series: amazon.series,
      changes: amazon.changes ?? [],
      holidays: amazon.holidays,
      from: today,
      to: '2027-12-31',
    }).map((one) => [one.date, one.name, formatPounds(one.amount)]);
    // Sat 19 Dec is a weekend, and the payment still comes that day (D804).
    expect(lines).toEqual([
      ['2026-12-19', 'Amazon (Klarna)', '128.00'],
      ['2027-01-19', 'Amazon (Klarna)', '111.00'],
    ]);
  });

  it('a last payment off the pattern is moved onto its date', () => {
    const records = editedInTurn(
      emptyPlan,
      addPurchase(today, {
        debtId: 'boots',
        name: 'Boots',
        company: 'Clearpay',
        seriesId: 'boots-payments',
        accountId: 'current',
        paymentName: 'Boots (Clearpay)',
        payments: {
          amount: pounds('20.00'),
          every: 'month',
          next: '2026-12-19',
          last: '2027-02-17',
        },
        madeAt: '2026-12-07T10:00:00Z',
      }),
    );
    expect(records.changes).toEqual([
      { seriesId: 'boots-payments', originalDate: '2027-02-19', newDate: '2027-02-17' },
    ]);
    const one = debtPlan(records, 'boots');
    expect(formatPounds(one.leftNow)).toBe('60.00');
    expect(one.paidOffOn).toBe('2027-02-17');
  });

  it('years ahead, past the 24 months Debts looks at: paid off on Mon 1 Dec 2031', () => {
    const records = editedInTurn(
      emptyPlan,
      addPurchase(today, {
        debtId: 'sofa',
        name: 'Sofa',
        company: 'PayPal',
        seriesId: 'sofa-payments',
        accountId: 'current',
        paymentName: 'Sofa (PayPal)',
        payments: {
          amount: pounds('20.00'),
          every: 'month',
          next: '2027-01-01',
          last: '2031-12-01',
        },
        madeAt: '2026-12-07T10:00:00Z',
      }),
    );
    const one = debtPlan(records, 'sofa');
    expect(formatPounds(one.leftNow)).toBe('1200.00');
    expect(one.paidOffOn).toBe('2031-12-01');
    expect(one.leftAtEnd).toBeNull();
    // Only the Debts screen asks to look that far: brief Part 8 still stops at `to` (D43).
    const stopped = workOutDebts({
      debts: records.debts ?? [],
      series: records.series,
      changes: records.changes ?? [],
      holidays: records.holidays,
      today,
      to: debtsLookAhead(today),
    }).debts[0] as DebtPlan;
    expect(stopped.paidOffOn).toBeNull();
    expect(formatPounds(stopped.leftAtEnd ?? 0)).toBe('720.00');
  });

  it('the next payment today: in what’s owed now until it’s ticked', () => {
    const records = editedInTurn(
      emptyPlan,
      addPurchase(today, {
        debtId: 'shoes',
        name: 'Shoes',
        company: 'Klarna',
        seriesId: 'shoes-payments',
        accountId: 'current',
        paymentName: 'Shoes (Klarna)',
        payments: { amount: pounds('15.00'), every: 'month', next: today, last: '2027-02-07' },
        madeAt: '2026-12-07T10:00:00Z',
      }),
    );
    expect(formatPounds(debtPlan(records, 'shoes').leftNow)).toBe('45.00');
    const ticked = editedInTurn(records, [
      {
        kind: 'tick',
        seriesId: 'shoes-payments',
        originalDate: today,
        tickedAt: '2026-12-07T12:00:00Z',
      },
    ]);
    const after = debtPlan(ticked, 'shoes');
    expect(formatPounds(after.leftNow)).toBe('30.00');
    expect(formatPounds(after.paidSoFar)).toBe('15.00');
    expect(after.paidOffOn).toBe('2027-02-07');
  });
});

describe('the company (D847)', () => {
  const debt: Debt = {
    id: 'one',
    name: 'One',
    kind: 'pay-later',
    currency: 'GBP',
    balance: 100,
    balanceOn: today,
    balanceAt: '2026-12-07T10:00:00Z',
    startingBalance: 100,
  };
  const codeOf = (one: Debt): string | null => {
    try {
      workOutDebts({ debts: [one], series: [], holidays: englandAndWales, today, to: today });
      return null;
    } catch (caught) {
      return (caught as EngineInputError).code;
    }
  };

  it('a pay-later debt can say its company, up to 40 characters', () => {
    expect(codeOf({ ...debt, company: 'Klarna' })).toBeNull();
    expect(codeOf({ ...debt, company: 'x'.repeat(40) })).toBeNull();
    expect(codeOf({ ...debt, company: 'x'.repeat(41) })).toBe('bad-company');
    expect(codeOf({ ...debt, company: '' })).toBe('bad-company');
    expect(codeOf({ ...debt, company: ' Klarna' })).toBe('bad-company');
  });

  it('a credit card can say its company too, as a Klarna Card is one (D856)', () => {
    expect(codeOf({ ...debt, kind: 'credit-card', company: 'Klarna' })).toBeNull();
  });

  it('a loan, an overdraft or money owed to a person never has one', () => {
    expect(codeOf({ ...debt, kind: 'loan', company: 'Klarna' })).toBe('card-only');
    expect(codeOf({ ...debt, kind: 'overdraft', company: 'Klarna' })).toBe('card-only');
    expect(codeOf({ ...debt, kind: 'owed-to-a-person', company: 'Klarna' })).toBe('card-only');
  });
});
