// The "It's payday" card (step 5b-2): on a day the main pay lands in an
// account, what came in, what's due from today to the day before the next
// main payday, and what's left to spend until then. Worked out from the
// same records and plan as everything else, in whole pence.

import { addDays, formatDate, parseDate } from '../dates/day.ts';
import { EngineInputError } from '../errors.ts';
import { checkPence, type Pence } from '../money/pence.ts';
import { workOutPayments } from '../schedule/payments.ts';
import type { Payment } from '../schedule/types.ts';
import type { LeftToSpend, Plan, PlanInput, PlanRow } from './types.ts';

/** One payment of the main pay landing today. */
export interface PaydayPay {
  readonly seriesId: string;
  readonly originalDate: string;
  readonly name: string;
  /** What the plan has for it today: its usual amount, or the amount typed in for this payday. */
  readonly amount: Pence;
  readonly isEstimate: boolean;
  /** Marked as arrived, inside a balance check or after one. */
  readonly ticked: boolean;
}

/** Everything the payday card shows. */
export interface Payday {
  /** Today, "YYYY-MM-DD": a payday of the main pay. */
  readonly date: string;
  readonly accountId: string;
  /** The main pay landing in this account today: usually one payment. */
  readonly pay: readonly PaydayPay[];
  /** What the pay adds up to. */
  readonly cameIn: Pence;
  /** True when every payment of it is marked as arrived. */
  readonly payTicked: boolean;
  /**
   * The next main payday, "YYYY-MM-DD", or the 1st of next month when the
   * main pay has no payday after today (D144): the same day Left to spend
   * runs until.
   */
  readonly until: string;
  /** The day before `until`: the last day it counts. */
  readonly lastDay: string;
  /**
   * What goes out of this account from today to `lastDay`, in date order:
   * payments, bills and money set aside, ticked or not. Not Spending money,
   * budgets or spends, which are Left to spend (D3, D28), and not money
   * paid before the last balance check, which is already in the balance.
   */
  readonly due: readonly PlanRow[];
  /** All of `due`. */
  readonly dueTotal: Pence;
  /** The part of `due` not marked as paid yet. */
  readonly stillToPay: Pence;
  /** Left to spend until `until`, as Home shows it. */
  readonly leftToSpend: LeftToSpend | null;
}

function isSpendingMoney(row: PlanRow): boolean {
  return (
    row.kind === 'budget' ||
    row.kind === 'spend' ||
    (row.kind === 'payment' && row.payment.type === 'spending-money')
  );
}

/**
 * The payday card for an account (step 5b-2), or null when the main pay
 * doesn't land in that account today. `plan` must be `workOutPlan(input)`.
 *
 * The pay is found from the schedule, not the rows, because once it's
 * ticked inside a balance check it's already in the balance and isn't a
 * row (D33, D138, D206). A payment of it removed for today doesn't count.
 * The plan must look at least to the day before the next main payday.
 */
export function workOutPayday(input: PlanInput, plan: Plan, accountId: string): Payday | null {
  const family = input.mainPayFamilyId;
  if (family === null || plan.today !== input.today) return null;
  const today = plan.today;
  if (!plan.mainPaydays.includes(today)) return null;
  const account = plan.accounts.find((one) => one.account.id === accountId);
  if (account === undefined) return null;

  const payments: Payment[] = workOutPayments({
    series: input.series.filter((one) => one.familyId === family),
    changes: input.changes ?? [],
    payAdjustments: input.payAdjustments ?? [],
    holidays: input.holidays,
    from: today,
    to: today,
  }).filter(
    (one) =>
      !one.skipped && one.date === today && one.accountId === accountId && one.direction === 'in',
  );
  if (payments.length === 0) return null;

  const ticks = input.ticks ?? [];
  const pay: PaydayPay[] = payments.map((one) => ({
    seriesId: one.seriesId,
    originalDate: one.originalDate,
    name: one.name,
    amount: one.amount,
    isEstimate: one.isEstimate,
    ticked: ticks.some(
      (tick) =>
        tick.seriesId === one.seriesId &&
        tick.originalDate === one.originalDate &&
        tick.setAside !== true,
    ),
  }));
  let cameIn = 0;
  for (const one of pay) cameIn = checkPence(cameIn + one.amount, 'What came in');

  const left = account.leftToSpend;
  const until = left?.until ?? plan.nextMainPayday;
  if (until === null || until === undefined) return null;
  const lastDay = left?.lastDay ?? formatDate(addDays(parseDate(until, 'until'), -1));
  // Everything due up to then has to be in the plan.
  if (plan.to < lastDay) {
    throw new EngineInputError(
      'bad-window',
      'The plan must look at least to the day before the next main payday.',
    );
  }

  const due = account.rows.filter(
    (row) =>
      !row.atStart &&
      row.date >= today &&
      row.date <= lastDay &&
      row.change < 0 &&
      !isSpendingMoney(row),
  );
  let dueTotal = 0;
  let stillToPay = 0;
  for (const row of due) {
    dueTotal = checkPence(dueTotal - row.change, 'Due before next payday');
    if (!row.ticked) stillToPay = checkPence(stillToPay - row.change, 'Still to pay');
  }

  return {
    date: today,
    accountId,
    pay,
    cameIn,
    payTicked: pay.every((one) => one.ticked),
    until,
    lastDay,
    due,
    dueTotal,
    stillToPay,
    leftToSpend: left,
  };
}
