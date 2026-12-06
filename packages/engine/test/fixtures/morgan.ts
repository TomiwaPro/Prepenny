// A made-up shift worker for step 5b-2's tests: Morgan works 12-hour shifts
// on a 4-week rota and is paid every Friday, about £520. They set up with
// only the three pay questions (step 5b-2): how often, next payday and
// about how much. The bills are the ones setup's checklist asks about.

import type { BalanceUpdate, PlanInput, Series } from '../../src/index.ts';
import { englandAndWales } from './holidays.ts';
import { account, balanceUpdate, planInput, pounds } from './plan.ts';

/** Fri 11 Dec 2026: a payday. */
export const morganPayday = '2026-12-11';

/** Thu 10 Dec 2026, the evening before payday: £94.60. */
export const morganCheck: BalanceUpdate = balanceUpdate(
  'current',
  '94.60',
  '2026-12-10',
  '2026-12-10T19:00:00Z',
);

const bill = {
  accountId: 'current',
  direction: 'out',
  end: { kind: 'never' },
  holidayRule: 'working-day-after',
  isEstimate: false,
  familyCreatedAt: '2026-12-10T19:00:00Z',
} as const satisfies Partial<Series>;

export const morganSeries: readonly Series[] = [
  {
    // "Every Friday, about £520" (step 5b-2).
    id: 'pay',
    familyId: 'pay',
    familyCreatedAt: '2026-12-10T19:00:00Z',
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
    // Paid over 10 months: not in February or March.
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

/** Morgan's plan, looking 12 months ahead from payday as Home does (D178). */
export function morganPlan(overrides: Partial<PlanInput> = {}): PlanInput {
  return planInput({
    accounts: [account('current', { name: 'Current account' })],
    balanceUpdates: [morganCheck],
    series: morganSeries,
    mainPayFamilyId: 'pay',
    holidays: englandAndWales,
    today: morganPayday,
    to: '2027-12-11',
    ...overrides,
  });
}
