// When a payment to a debt ends (step 5b-5, D862 to D865): for a card with
// a limit, or a loan or something else, the payment sheet, the Debts tab
// and setup's Debts step say how many payments are still to go, the last
// one's date and amount, and when the debt's paid off, instead of asking
// "When it ends". People type what they owe and what they pay; the engine
// works out the rest, the same way the Debts tab and the plan do (run.ts).

import { indexTicks } from '../balance/ticks.ts';
import type { Tick } from '../balance/types.ts';
import type { Budget } from '../budgets/types.ts';
import {
  addMonths,
  type Day,
  dayFromParts,
  formatDate,
  LAST_YEAR,
  parseDate,
  partsOfDay,
} from '../dates/day.ts';
import type { BankHolidayLookup } from '../dates/working-days.ts';
import { EngineInputError } from '../errors.ts';
import type { MinorUnits } from '../money/currency.ts';
import type { Pence } from '../money/pence.ts';
import { indexChanges } from '../schedule/payments.ts';
import type { PaymentChange, Series } from '../schedule/types.ts';
import { checkDebtLinks, checkDebts } from './check.ts';
import { prepareAll } from './debts.ts';
import { endsByItself } from './ends.ts';
import { type DebtRun, debtEvents, PAID_OFF_AT, type RunPayment, runDebt } from './run.ts';
import type { Debt } from './types.ts';

/** How far ahead a debt's end is looked for: past 100 years, it isn't paid off (as D102). */
export const DEBT_END_YEARS = 100;

/**
 * Once what's owed is 1,000 times what it was, the interest has outgrown
 * the payments: it's never paid off, and looking further would only count
 * sums too big to count.
 */
const GREW_TIMES = 1000;

/** What working out the end of a payment to a debt needs: the plan, with the payment in it. */
export interface DebtEndInput {
  readonly debts: readonly Debt[];
  /** Every series, with the payment being added or changed in it as it would be saved. */
  readonly series: readonly Series[];
  readonly changes?: readonly PaymentChange[];
  readonly ticks?: readonly Tick[];
  /** The plan's budgets, to tell a pay-later card from a purchase (D851). */
  readonly budgets?: readonly Budget[];
  readonly holidays: BankHolidayLookup;
  /** The person's own date today, "YYYY-MM-DD". The engine has no clock. */
  readonly today: string;
  /** The debt the payment is linked to. */
  readonly debtId: string;
  /** The payment's family (D49): a payment split by a change from a date is still one payment. */
  readonly familyId: string;
}

/** A payment's last payment still to go. */
export interface DebtEndLast {
  /** When it goes, "YYYY-MM-DD". */
  readonly date: string;
  /** What leaves the bank, in pounds. */
  readonly amount: Pence;
  /** It's what's left on the debt, less than the payment's own amount (D862). */
  readonly isLess: boolean;
}

/** When a payment to a debt ends, and when the debt's paid off. */
export interface DebtEnd {
  /**
   * The debt's payments end by themselves (D862). False for a pay-later
   * purchase: the person says when the payment ends, and nothing else here
   * is worked out.
   */
  readonly endsByItself: boolean;
  /** How many of the payment's payments are still to go, not ticked, until the debt is paid off or they end. */
  readonly payments: number;
  /** The last of them, or null when none is still to go. */
  readonly last: DebtEndLast | null;
  /** The day the debt's paid off, "YYYY-MM-DD", or null when it isn't in the next 100 years. */
  readonly paidOffOn: string | null;
  /** The payment's last one is the one that pays the debt off. */
  readonly paidOffByLast: boolean;
  /**
   * Why the debt isn't paid off in the next 100 years, when it isn't and
   * the payment never ends: `interest` when the interest is as much as the
   * payments, or more, so what's owed never goes down; `too-long` when it
   * goes down, but too slowly. Null otherwise.
   */
  readonly never: 'interest' | 'too-long' | null;
  /** What's still left after the payment's last one, when that doesn't pay it off, in the debt's currency. */
  readonly leftAfterLast: MinorUnits | null;
  /** The figures include a card's or a loan's interest, or a payment marked as an estimate (D100, D868). */
  readonly isEstimate: boolean;
  /** The figures include a card's or a loan's estimated interest (D868). */
  readonly withInterest: boolean;
}

const NOT_BY_ITSELF: DebtEnd = {
  endsByItself: false,
  payments: 0,
  last: null,
  paidOffOn: null,
  paidOffByLast: false,
  never: null,
  leftAfterLast: null,
  isEstimate: false,
  withInterest: false,
};

/** The last day looked at, `months` after today, never past 31 Dec 2999. */
function lastDay(today: Day, months: number): Day {
  if (partsOfDay(today).year + months / 12 >= LAST_YEAR) return dayFromParts(LAST_YEAR, 12, 31);
  return addMonths(today, months);
}

/**
 * When a payment to a debt ends (D862): how many of its payments are still
 * to go, its last one, and when the debt's paid off, from the debt's
 * balance and every payment linked to it, with a card's or a loan's interest.
 * The payment is worked out as part of the plan, so another payment to the
 * same debt, or one already ticked, counts too.
 */
export function debtEnd(input: DebtEndInput): DebtEnd {
  if (input === null || typeof input !== 'object') {
    throw new EngineInputError('bad-input', 'Working out when a debt ends needs the plan.');
  }
  const today = parseDate(input.today, 'today');
  const debts = checkDebts(input.debts, today);
  const card = debts.get(input.debtId);
  if (card === undefined) {
    throw new EngineInputError('unknown-debt', `Debt ${input.debtId} isn't in the plan.`);
  }
  const prepared = prepareAll(input.series, input.holidays);
  checkDebtLinks(input.series, debts);
  if (!endsByItself(card.debt, { series: input.series, budgets: input.budgets ?? [] })) {
    return NOT_BY_ITSELF;
  }
  const linked = prepared.filter((one) => one.series.debtId === input.debtId);
  const records = {
    changes: indexChanges(input.changes ?? []),
    ticks: indexTicks(input.ticks ?? []),
    holidays: input.holidays,
  };
  const stopAbove = Math.max(card.debt.balance, 100) * GREW_TIMES;
  const runTo = (to: Day): DebtRun =>
    runDebt(card, debtEvents(card, linked, records, to).events, true, stopAbove);
  // Most debts are paid off in a couple of years: look that far first, as
  // the Debts tab does (D43), then 100 years. Looking further never changes
  // what's found nearer (run.ts).
  let run = runTo(lastDay(today, 25));
  if (run.paidOffOn === null && !run.grew) run = runTo(lastDay(today, DEBT_END_YEARS * 12));
  const family = (step: RunPayment) => step.event.familyId === input.familyId && !step.event.ticked;
  const payments = mine(run, family);
  const lastStep = payments.at(-1) ?? null;
  const last: DebtEndLast | null =
    lastStep === null
      ? null
      : {
          date: formatDate(lastStep.event.day),
          amount: lastStep.pounds,
          isLess: lastStep.cutFrom !== null,
        };
  const paidOffByLast = lastStep !== null && run.paidOffBy === lastStep;
  const endless = linked.some(
    (series) => series.series.familyId === input.familyId && !Number.isFinite(series.count),
  );
  let never: DebtEnd['never'] = null;
  if (run.paidOffOn === null && endless) {
    // What's owed never goes down when the interest is as much as the payments, or more.
    never = run.grew || run.balance >= card.debt.balance ? 'interest' : 'too-long';
  }
  const leftAfterLast =
    lastStep === null || lastStep.balanceAfter <= PAID_OFF_AT || paidOffByLast
      ? null
      : lastStep.balanceAfter;
  return {
    endsByItself: true,
    payments: never === null ? payments.length : 0,
    last: never === null ? last : null,
    paidOffOn: run.paidOffOn === null ? null : formatDate(run.paidOffOn),
    paidOffByLast,
    never,
    leftAfterLast: never === null ? leftAfterLast : null,
    isEstimate: run.isEstimate,
    withInterest: run.interest > 0,
  };
}

/** The payment's own steps still to go, in order. */
function mine(run: DebtRun, family: (step: RunPayment) => boolean): RunPayment[] {
  return run.steps.filter((step): step is RunPayment => step.kind === 'payment' && family(step));
}
