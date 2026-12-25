// When a payment to a card or a loan ends (step 5b-5, D862 to D865): the
// words the payment sheet, the Debts tab's Add a debt and setup's Debts step
// show in place of "When it ends", worked out by the engine from the plan
// with the payment in it. Today is Mon 14 Dec 2026, so dates in 2027 have
// their year.

import {
  type Debt,
  type DebtEnd,
  type EditCommand,
  type PlanRecords,
  parsePounds,
  type Series,
} from '@prepenny/engine';
import { describe, expect, it } from 'vitest';
import { examplePlan } from '../../data/example-plan.ts';
import {
  debtEndsByItself,
  draftSeries,
  endWords,
  newDebtEndWords,
  newDebtOf,
  noRateWords,
  previewEnd,
} from '../../lib/debt-end.ts';
import { englandAndWales } from '../../lib/holidays.ts';

const today = '2026-12-14';
const holidays = englandAndWales();
const carLoan = { name: 'Car loan', currency: 'GBP' };

const end = (fields: Partial<DebtEnd>): DebtEnd => ({
  endsByItself: true,
  payments: 4,
  last: { date: '2027-03-26', amount: parsePounds('250.00'), isLess: false },
  paidOffOn: '2027-03-26',
  paidOffByLast: true,
  never: null,
  leftAfterLast: null,
  isEstimate: false,
  withInterest: false,
  ...fields,
});

describe('the words (D864)', () => {
  it('says how many payments, the last date, and that it is then paid off', () => {
    expect(endWords(end({}), carLoan, today)).toBe(
      '4 payments, last on Fri\u00a026\u00a0Mar\u00a02027. Then Car loan is paid off.',
    );
  });

  it('says the last one when it is what is left: 3 of £300.00, then £100.00', () => {
    const less = end({ last: { date: '2027-03-26', amount: 10000, isLess: true } });
    expect(endWords(less, carLoan, today)).toBe(
      '4 payments, the last one £100.00 on Fri\u00a026\u00a0Mar\u00a02027. Then Car loan is paid off.',
    );
  });

  it('says 1 payment in its own words', () => {
    const one = end({ payments: 1, last: { date: '2026-12-26', amount: 25000, isLess: false } });
    expect(endWords(one, carLoan, today)).toBe(
      '1 payment, on Sat\u00a026\u00a0Dec. Then Car loan is paid off.',
    );
    const less = end({ payments: 1, last: { date: '2026-12-26', amount: 10000, isLess: true } });
    expect(endWords(less, carLoan, today)).toBe(
      '1 payment, £100.00 on Sat\u00a026\u00a0Dec. Then Car loan is paid off.',
    );
  });

  it('says when it is paid off when another payment pays it off', () => {
    const extra = end({
      payments: 1,
      last: { date: '2027-01-15', amount: 25000, isLess: false },
      paidOffOn: '2027-02-26',
      paidOffByLast: false,
      leftAfterLast: 50000,
    });
    expect(endWords(extra, carLoan, today)).toBe(
      '1 payment, on Fri\u00a015\u00a0Jan\u00a02027. Car loan is paid off on Fri\u00a026\u00a0Feb\u00a02027.',
    );
  });

  it('says what is left when its payments end first and nothing else pays it off', () => {
    const twice = end({
      payments: 2,
      last: { date: '2027-01-26', amount: 30000, isLess: false },
      paidOffOn: null,
      paidOffByLast: false,
      leftAfterLast: 40000,
    });
    expect(endWords(twice, carLoan, today)).toBe(
      '2 payments, last on Tue\u00a026\u00a0Jan\u00a02027. Then £400.00 is left on Car loan.',
    );
    // In the debt's own currency.
    expect(endWords(twice, { name: 'Family loan', currency: 'EUR' }, today)).toBe(
      '2 payments, last on Tue\u00a026\u00a0Jan\u00a02027. Then €400.00 is left on Family loan.',
    );
  });

  it('says plainly, and calmly, that a payment smaller than the interest never pays it off', () => {
    const never = end({
      payments: 0,
      last: null,
      paidOffOn: null,
      paidOffByLast: false,
      never: 'interest',
      isEstimate: true,
      withInterest: true,
    });
    expect(endWords(never, { name: 'Credit card', currency: 'GBP' }, today)).toBe(
      'At this amount, Credit card is never paid off. The interest is as much as each payment, or more.',
    );
    expect(endWords({ ...never, never: 'too-long' }, carLoan, today)).toBe(
      "At this amount, Car loan isn't paid off in the next 100 years.",
    );
  });

  it('says it is an estimate, and why, with interest or an estimated payment', () => {
    expect(endWords(end({ isEstimate: true, withInterest: true }), carLoan, today)).toBe(
      "4 payments, last on Fri\u00a026\u00a0Mar\u00a02027. Then Car loan is paid off. This includes interest, so it's an estimate.",
    );
    expect(endWords(end({ isEstimate: true }), carLoan, today)).toBe(
      '4 payments, last on Fri\u00a026\u00a0Mar\u00a02027. Then Car loan is paid off. This is an estimate.',
    );
  });

  it('says a payment after it is paid off will not go out', () => {
    const before = end({ payments: 0, last: null, paidOffOn: '2027-02-26', paidOffByLast: false });
    expect(endWords(before, carLoan, today)).toBe(
      "Car loan is paid off on Fri\u00a026\u00a0Feb\u00a02027, before this payment, so it won't go out.",
    );
    expect(endWords({ ...before, paidOffOn: today }, carLoan, today)).toBe(
      "Car loan is already paid off, so this payment won't go out.",
    );
  });

  it('says "this debt" before it has a name', () => {
    expect(endWords(end({}), { name: ' ', currency: 'GBP' }, today)).toBe(
      '4 payments, last on Fri\u00a026\u00a0Mar\u00a02027. Then this debt is paid off.',
    );
    const before = end({ payments: 0, last: null, paidOffOn: today, paidOffByLast: false });
    expect(endWords(before, { name: '', currency: 'GBP' }, today)).toBe(
      "This debt is already paid off, so this payment won't go out.",
    );
  });

  it('says nothing for a pay-later purchase, which says when it ends itself', () => {
    expect(endWords(end({ endsByItself: false }), carLoan, today)).toBeNull();
    expect(endWords(null, carLoan, today)).toBeNull();
  });
});

describe('worked out from the plan, with the payment as it would be saved (D862)', () => {
  const debt: Debt = {
    id: 'car-loan',
    name: 'Car loan',
    kind: 'loan',
    currency: 'GBP',
    balance: parsePounds('1000.00'),
    balanceOn: today,
    balanceAt: '2026-12-14T09:00:00Z',
    startingBalance: parsePounds('1000.00'),
  };
  const records: PlanRecords = { ...examplePlan, debts: [debt], series: [] };
  const commands = (amount: string): EditCommand[] => [
    { kind: 'add-debt', debt },
    {
      kind: 'add-payment',
      series: {
        id: 'new-payment',
        accountId: 'current',
        name: 'Car loan',
        direction: 'out',
        amount: parsePounds(amount),
        start: '2026-12-26',
        schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 26 } },
        end: { kind: 'never' },
        holidayRule: 'keep',
        type: 'debt',
        debtId: 'car-loan',
        isEstimate: false,
      },
      madeAt: '2026-12-14T09:00:00Z',
    },
  ];

  it('£1,000.00 at £250.00 a month: "4 payments, last on Fri 26 Mar 2027. Then Car loan is paid off."', () => {
    expect(
      newDebtEndWords(
        { ...records, debts: [] },
        holidays,
        today,
        commands('250.00'),
        '2026-12-14T09:00:00Z',
        'Car loan',
      ),
    ).toBe('4 payments, last on Fri\u00a026\u00a0Mar\u00a02027. Then Car loan is paid off.');
  });

  it('£1,000.00 at £300.00 a month: the last one £100.00', () => {
    expect(
      newDebtEndWords(
        { ...records, debts: [] },
        holidays,
        today,
        commands('300.00'),
        '2026-12-14T09:00:00Z',
        'Car loan',
      ),
    ).toBe(
      '4 payments, the last one £100.00 on Fri\u00a026\u00a0Mar\u00a02027. Then Car loan is paid off.',
    );
  });

  it("Sam's Credit card: 17 payments, the last one £20.99 on Wed 15 Mar 2028", () => {
    const sunday = '2026-10-25';
    expect(debtEndsByItself(examplePlan, 'credit-card')).toBe(true);
    expect(debtEndsByItself(examplePlan, 'sofa-finance')).toBe(false);
    const series = examplePlan.series.find((one) => one.id === 'credit-card') as Series;
    const found = previewEnd(examplePlan, holidays, sunday, { series });
    const debtOf = (examplePlan.debts ?? []).find((one) => one.id === 'credit-card') as Debt;
    expect(endWords(found, debtOf, sunday)).toBe(
      '17 payments, the last one £20.99 on Wed\u00a015\u00a0Mar\u00a02028. Then Credit card is paid off. This is an estimate.',
    );
  });

  it('a new payment counts with the ones already there: an extra £420.99 now pays the Credit card off', () => {
    const sunday = '2026-10-25';
    const extra = draftSeries(
      {
        id: 'new-payment',
        accountId: 'current',
        name: 'Clear the card',
        direction: 'out',
        amount: parsePounds('420.99'),
        start: '2026-11-01',
        schedule: { kind: 'once' },
        end: { kind: 'never' },
        holidayRule: 'keep',
        type: 'debt',
        debtId: 'credit-card',
        isEstimate: false,
      },
      '2026-10-25T09:00:00Z',
    );
    const found = previewEnd(examplePlan, holidays, sunday, { series: extra });
    expect(found).toMatchObject({ payments: 1, paidOffOn: '2026-11-01', paidOffByLast: true });
  });

  it('says nothing yet when the engine refuses the draft', () => {
    const broken = { ...debt, balance: Number.NaN };
    expect(
      newDebtEndWords(
        { ...records, debts: [] },
        holidays,
        today,
        [{ kind: 'add-debt', debt: broken }, ...commands('250.00').slice(1)],
        '2026-12-14T09:00:00Z',
        'Car loan',
      ),
    ).toBeNull();
  });
});

describe("a card or a loan with no rate: the owner's Car loan (D868, D869)", () => {
  // £5,000.00 owed, £200.00 a month from Sat 26 Dec 2026, 9.9% a year.
  const loan = (fields: Partial<Debt> = {}): Debt => ({
    id: 'car-loan',
    name: 'Car loan',
    kind: 'loan',
    currency: 'GBP',
    balance: parsePounds('5000.00'),
    balanceOn: today,
    balanceAt: '2026-12-14T09:00:00Z',
    startingBalance: parsePounds('5000.00'),
    ...fields,
  });
  const commands = (debt: Debt): EditCommand[] => [
    { kind: 'add-debt', debt },
    {
      kind: 'add-payment',
      series: {
        id: 'new-payment',
        accountId: 'current',
        name: 'Car loan',
        direction: 'out',
        amount: parsePounds('200.00'),
        start: '2026-12-26',
        schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 26 } },
        end: { kind: 'never' },
        holidayRule: 'keep',
        type: 'debt',
        debtId: 'car-loan',
        isEstimate: false,
      },
      madeAt: '2026-12-14T09:00:00Z',
    },
  ];
  const records: PlanRecords = { ...examplePlan, debts: [], series: [] };
  const words = (debt: Debt) =>
    newDebtEndWords(records, holidays, today, commands(debt), '2026-12-14T09:00:00Z', 'Car loan');

  it('with 9.9% saved: 28 payments, the last one £171.14, and no line after it', () => {
    const rated = loan({ interestRate: '9.9' });
    expect(words(rated)).toBe(
      "28 payments, the last one £171.14 on Mon\u00a026\u00a0Mar\u00a02029. Then Car loan is paid off. This includes interest, so it's an estimate.",
    );
    expect(noRateWords(rated, 'debts-tab')).toBeNull();
    expect(noRateWords(rated, 'box-above')).toBeNull();
  });

  it('with no rate: 25 payments, then a line that no interest is counted', () => {
    const plain = loan();
    expect(words(plain)).toBe(
      '25 payments, last on Tue\u00a026\u00a0Dec\u00a02028. Then Car loan is paid off.',
    );
    expect(noRateWords(plain, 'debts-tab')).toBe(
      'No interest is counted. If it has interest, add its rate in the Debts tab.',
    );
    expect(noRateWords(plain, 'box-above')).toBe(
      'No interest is counted. If it has interest, type its interest rate above.',
    );
    expect(newDebtOf(commands(plain))).toBe(plain);
  });

  it('says it for a card or anything else with no rate, never for pay later', () => {
    const line = 'No interest is counted. If it has interest, add its rate in the Debts tab.';
    for (const kind of ['credit-card', 'loan', 'overdraft', 'owed-to-a-person'] as const) {
      expect(noRateWords({ kind }, 'debts-tab')).toBe(line);
    }
    expect(noRateWords({ kind: 'credit-card', interestRate: '24.9' }, 'debts-tab')).toBeNull();
    expect(noRateWords({ kind: 'pay-later' }, 'debts-tab')).toBeNull();
  });
});
