// A second example plan, only in a pull request's preview (step 5b-2): a
// made-up shift worker, Morgan, who works 12-hour shifts on a 4-week rota
// and is paid every Friday, about £520. It's the plan the new setup makes
// from three pay questions and the bills checklist, shown on a payday, Fri
// 11 Dec 2026, so the "It's payday" card can be tried on a phone. The same
// records are tested in the engine (packages/engine/test/fixtures/morgan.ts):
// £520.00 coming in, £249.00 due before Fri 18 Dec, £345.60 left to spend.
//
// The names here are text people read, so scripts/check-voice.ts checks them too.

import { type PlanRecords, parsePounds as pounds, type Series } from '@prepenny/engine';

/** The day the payday example always shows as today: a Friday, payday. */
export const PAYDAY_EXAMPLE_TODAY = '2026-12-11';

const made = '2026-12-10T19:00:00Z';

const bill = {
  accountId: 'current',
  direction: 'out',
  end: { kind: 'never' },
  holidayRule: 'working-day-after',
  isEstimate: false,
  familyCreatedAt: made,
} as const satisfies Partial<Series>;

const series: readonly Series[] = [
  {
    // "Every Friday, about £520": the three questions setup asks (step 5b-2).
    id: 'pay',
    familyId: 'pay',
    familyCreatedAt: made,
    accountId: 'current',
    name: 'Pay',
    direction: 'in',
    amount: pounds('520.00'),
    start: '2026-12-11',
    schedule: { kind: 'weekly', every: 1 },
    end: { kind: 'never' },
    holidayRule: 'working-day-before',
    type: 'pay',
    isEstimate: true,
  },
  {
    ...bill,
    id: 'rent',
    familyId: 'rent',
    name: 'Rent',
    amount: pounds('650.00'),
    start: '2027-01-01',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 1 } },
    type: 'rent',
  },
  {
    ...bill,
    id: 'council-tax',
    familyId: 'council-tax',
    name: 'Council tax',
    amount: pounds('131.00'),
    start: '2026-12-15',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 15 }, leaveOut: [2, 3] },
    type: 'bills',
  },
  {
    ...bill,
    id: 'energy',
    familyId: 'energy',
    name: 'Energy',
    amount: pounds('72.00'),
    start: '2026-12-15',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 15 } },
    type: 'bills',
    isEstimate: true,
  },
  {
    ...bill,
    id: 'phone',
    familyId: 'phone',
    name: 'Phone',
    amount: pounds('18.00'),
    start: '2026-12-14',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 14 } },
    type: 'bills',
  },
  {
    ...bill,
    id: 'broadband',
    familyId: 'broadband',
    name: 'Broadband',
    amount: pounds('28.00'),
    start: '2026-12-17',
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 17 } },
    type: 'bills',
  },
];

export const paydayExample: PlanRecords = {
  accounts: [
    {
      id: 'current',
      name: 'Current account',
      kind: 'current',
      overdraftLimit: 0,
      warningLevel: pounds('20.00'),
    },
  ],
  balanceUpdates: [
    {
      id: 'current-10-dec',
      accountId: 'current',
      balance: pounds('94.60'),
      checkedOn: '2026-12-10',
      checkedAt: made,
    },
  ],
  series,
  changes: [],
  ticks: [],
  debts: [],
  budgets: [],
  spends: [],
  goals: [],
  payProfiles: [],
  payWeeks: [],
  payAdjustments: [],
  settings: { nation: 'england-and-wales', mainPayFamilyId: 'pay' },
};
