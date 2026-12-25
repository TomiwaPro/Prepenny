// A loan's interest (step 5b-5, D868): a loan, or anything else that isn't a
// card, can have a yearly rate. Each month, what's owed × the rate ÷ 12,
// rounded once to the penny (D9, card.ts), is added straight after that
// month's first payment to it, after every payment that day, as a card's
// interest comes after its statement day's payments (D101). Car loan,
// £5,000.00 at 9.9% and £200.00 a month: 28 payments, the last £171.14.
//
// "That month" is the month of the payment's own date, before the weekend
// and bank holiday rule or a move, so a payment moved into the next month
// still has its own month's interest after it. With no payment in a month,
// as when one is removed, nothing is added that month.

import { type Day, monthNumberOfDay } from '../dates/day.ts';
import type { CheckedDebt } from './check.ts';
import type { DebtEvent, StatementEvent } from './run.ts';

/** True when a debt that isn't a credit card has an interest rate (D868). */
export function hasLoanInterest(card: CheckedDebt): boolean {
  return card.debt.kind !== 'credit-card' && card.interestRate !== null;
}

/**
 * The days a loan's interest is added, as far as `events` go: for each
 * month, the day of its first payment from the balance date on. Every
 * payment that day comes off first (compareEvents in run.ts).
 */
export function loanInterestDays(
  card: CheckedDebt,
  events: readonly DebtEvent[],
): StatementEvent[] {
  const first = new Map<number, Day>();
  for (const event of events) {
    if (event.kind !== 'payment' || event.day < card.balanceOn) continue;
    const month = monthNumberOfDay(event.payment.originalDay);
    const found = first.get(month);
    if (found === undefined || event.day < found) first.set(month, event.day);
  }
  return [...first.values()].map((day) => ({ kind: 'statement', day }));
}
