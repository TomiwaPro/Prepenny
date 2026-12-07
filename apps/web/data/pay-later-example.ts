// A third example plan, only in a pull request's preview (step 5b-3): the
// payday example's Morgan a week on, on their next payday, Fri 18 Dec 2026,
// with three Klarna purchases typed in the evening before, as the new
// Debts step saves them (D843 to D849). So the owner can tap through them
// on a phone: Debts shows "Klarna, £1,241.00 left in all" over the three,
// and Coming up and the "It's payday" card show each payment on its own day.
//
// - Temu: £39.00 every month on the 25th, last Sat 25 Dec 2027: 13
//   payments, £507.00.
// - Samsung: £45.00 every month on the 3rd, last Wed 3 Nov 2027: 11
//   payments, £495.00.
// - Amazon: £128.00 on Sat 19 Dec, and a different last payment of £111.00
//   on Tue 19 Jan 2027: £239.00.
//
// apps/web/test/unit/purchase-form.test.ts checks these are the records the
// Debts step makes from those answers, and the totals.
//
// The names here are text people read, so scripts/check-voice.ts checks them too.

import { type Debt, type PlanRecords, parsePounds as pounds, type Series } from '@prepenny/engine';
import { paydayExample } from './payday-example.ts';

/** The day the pay-later example always shows as today: a Friday, payday. */
export const PAY_LATER_EXAMPLE_TODAY = '2026-12-18';

/**
 * When the purchases and the balance were typed in. Not the evening of Thu
 * 17 Dec, though that's the day they're for: a time already past when the
 * example was made, Mon 7 Dec 2026, so a change made on a phone, at its
 * real time, always comes after them. Otherwise Change its payments, or
 * Update balance, would be refused as older than what's there.
 */
const made = '2026-12-07T09:00:00Z';

const purchase = {
  kind: 'pay-later',
  currency: 'GBP',
  balanceOn: '2026-12-17',
  balanceAt: made,
  company: 'Klarna',
} as const satisfies Partial<Debt>;

const debts: readonly Debt[] = [
  {
    ...purchase,
    id: 'temu',
    name: 'Temu',
    balance: pounds('507.00'),
    startingBalance: pounds('507.00'),
  },
  {
    ...purchase,
    id: 'samsung',
    name: 'Samsung',
    balance: pounds('495.00'),
    startingBalance: pounds('495.00'),
  },
  {
    ...purchase,
    id: 'amazon',
    name: 'Amazon',
    balance: pounds('239.00'),
    startingBalance: pounds('239.00'),
  },
];

const payment = {
  accountId: 'current',
  direction: 'out',
  // A pay-later payment keeps its date (D231, D804).
  holidayRule: 'keep',
  type: 'debt',
  isEstimate: false,
  familyCreatedAt: made,
} as const satisfies Partial<Series>;

const payments: readonly Series[] = [
  {
    ...payment,
    id: 'temu-payments',
    familyId: 'temu-payments',
    name: 'Temu (Klarna)',
    amount: pounds('39.00'),
    start: '2026-12-25',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 25 } },
    end: { kind: 'after', payments: 13 },
    debtId: 'temu',
  },
  {
    ...payment,
    id: 'samsung-payments',
    familyId: 'samsung-payments',
    name: 'Samsung (Klarna)',
    amount: pounds('45.00'),
    start: '2027-01-03',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 3 } },
    end: { kind: 'after', payments: 11 },
    debtId: 'samsung',
  },
  {
    ...payment,
    id: 'amazon-payments',
    familyId: 'amazon-payments',
    name: 'Amazon (Klarna)',
    amount: pounds('128.00'),
    lastAmount: pounds('111.00'),
    start: '2026-12-19',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 19 } },
    end: { kind: 'after', payments: 2 },
    debtId: 'amazon',
  },
];

export const payLaterExample: PlanRecords = {
  ...paydayExample,
  balanceUpdates: [
    {
      // £94.60, then the £520.00 pay on Fri 11 Dec, less Phone, Council tax,
      // Energy and Broadband: £365.60 on the evening before payday.
      id: 'current-17-dec',
      accountId: 'current',
      balance: pounds('365.60'),
      checkedOn: '2026-12-17',
      checkedAt: made,
    },
  ],
  series: [...paydayExample.series, ...payments],
  // Last week's pay and bills, ticked as they went, so they're inside the
  // balance: the times are the same past time as the rest (above).
  ticks: (
    [
      ['pay', '2026-12-11'],
      ['phone', '2026-12-14'],
      ['council-tax', '2026-12-15'],
      ['energy', '2026-12-15'],
      ['broadband', '2026-12-17'],
    ] as const
  ).map(([seriesId, date]) => ({
    seriesId,
    originalDate: date,
    tickedAt: made,
    paidOn: date,
  })),
  debts,
};
