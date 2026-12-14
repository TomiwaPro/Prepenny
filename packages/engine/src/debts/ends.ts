// Which debts' payments end by themselves (step 5b-5, D862, D863): a card
// with a limit, or a loan or something else, closed or not. People type
// what they owe and what they pay, and the payments stop on the day it's
// paid off, the last one being what's left. A pay-later purchase keeps its
// own payments, each one and the last date, copied from the pay-later app
// (D843).

import type { Budget } from '../budgets/types.ts';
import type { Series } from '../schedule/types.ts';
import type { Debt } from './types.ts';

/** What telling a pay-later card from a purchase needs: the plan's payments and budgets. */
export interface KindRecords {
  readonly series: readonly Series[];
  readonly budgets?: readonly Budget[];
}

/** A series that ends: once, on chosen dates, or with an end. */
function seriesEnds(series: Series): boolean {
  return (
    series.schedule.kind === 'once' ||
    series.schedule.kind === 'dates' ||
    series.end.kind !== 'never'
  );
}

/**
 * A pay-later debt that's a card, as D851 tells it from a purchase: one with
 * a limit, a budget on it, or a payment that never ends.
 */
export function isPayLaterCard(debt: Debt, records: KindRecords): boolean {
  if (debt.kind !== 'pay-later') return false;
  if (debt.limit !== undefined) return true;
  if ((records.budgets ?? []).some((budget) => budget.cardId === debt.id)) return true;
  return records.series.some((one) => one.debtId === debt.id && !seriesEnds(one));
}

/**
 * True when the payments to a debt end by themselves once it's paid off
 * (D862, D863): anything but a pay-later purchase. A credit card, a
 * pay-later card, a loan, an overdraft or money owed to a person, closed or
 * not: a payment kept when a debt is closed still stops once it's paid off.
 */
export function endsByItself(debt: Debt, records: KindRecords): boolean {
  if (debt.kind !== 'pay-later') return true;
  return isPayLaterCard(debt, records);
}
