// One debt, worked out payment by payment (brief 5.6, D27, D34, D42, D62,
// D63, D100, D101, D105), shared by the Debts screen (debts.ts) and, since
// step 5b-5 (D862), by the plan, so a payment to a card or a loan that ends
// by itself stops on exactly the day the Debts screen says it's paid off.
//
// - Every linked payment ticked after the balance was typed in comes off on
//   its paid date (D27, D62, D138); every planned one from the balance date
//   on comes off on its own date (brief 5.6, D105); a removed one takes
//   nothing off unless it's ticked (D4, D83). On a statement day, that day's
//   payments come off before a credit card's interest (D101).
// - Paid off on is the first day 1p, or 1 cent, or less is left (D34, D42).
// - A loan's interest (D868): each month, straight after that month's
//   first payment to it, as a card's comes after its statement day's
//   payments (loan.ts).
// - A debt whose payments end by itself (D862, ends.ts): the payment that
//   pays it off is what's left, when it's more than that by more than 1p or
//   1 cent (D34), and no payment that isn't ticked comes after it. A ticked
//   payment really went out, so it always stays, at its own amount, except
//   the one that pays it off, which is what's left, as the plan showed it.
//   A payment whose amount was typed for just this one is kept exactly as
//   typed, ticked or not, before or after it's paid off (D867): only
//   payments the person didn't type are worked out.
// - Any other debt changes nothing on its own (D63): a payment bigger than
//   what's left only says how much more it is.

import { compareRows } from '../balance/order.ts';
import type { CheckedTick, TickIndex } from '../balance/ticks.ts';
import {
  type Day,
  dayOfMonthOrLast,
  LAST_YEAR,
  monthFromNumber,
  monthNumberOfDay,
} from '../dates/day.ts';
import { type Moment, parseTime } from '../dates/time.ts';
import type { BankHolidayLookup } from '../dates/working-days.ts';
import { fromOtherCurrency, type MinorUnits, toOtherCurrency } from '../money/currency.ts';
import { checkPence, type Pence } from '../money/pence.ts';
import {
  type ChangeIndex,
  type PaymentOnDays,
  paymentAtIndex,
  paymentsOfSeriesBetween,
} from '../schedule/payments.ts';
import type { PreparedSeries } from '../schedule/series.ts';
import { hasStatements, statementOf } from './card.ts';
import type { CheckedDebt } from './check.ts';
import { hasLoanInterest, loanInterestDays } from './loan.ts';

/** 1p, or 1 cent, or less left counts as paid off, including a small minus from rounding (D34, D42). */
export const PAID_OFF_AT = 1;

/** A linked payment that comes off the debt, in the order they happen. */
export interface PaymentEvent {
  readonly kind: 'payment';
  readonly day: Day;
  readonly payment: PaymentOnDays;
  /** What comes off the debt, in its own currency: the payment converted at its rate, rounded once (D9). */
  readonly amount: MinorUnits;
  readonly ticked: boolean;
  /** Its amount was typed for just this one (D867): it's kept as typed, never worked out. */
  readonly typed: boolean;
  readonly familyCreatedAt: Moment;
  readonly familyId: string;
}

/** A credit card's statement day (D13, D101), or a day a loan's interest is added (D868). */
export interface StatementEvent {
  readonly kind: 'statement';
  readonly day: Day;
}

export type DebtEvent = PaymentEvent | StatementEvent;

/** The plan's same-day order for a payment that comes off a debt (D12, D80, D89). */
export function orderOfPayment(event: Omit<PaymentEvent, 'kind' | 'amount' | 'ticked' | 'typed'>) {
  return {
    day: event.day,
    flow: 'out' as const,
    familyCreatedAt: event.familyCreatedAt,
    familyId: event.familyId,
    seriesId: event.payment.seriesId,
    name: event.payment.name,
    number: event.payment.number,
  };
}

/** Payments by day, then the plan's same-day order; a statement day's payments before its interest (D101). */
export function compareEvents(a: DebtEvent, b: DebtEvent): number {
  if (a.day !== b.day) return a.day - b.day;
  if (a.kind !== b.kind) return a.kind === 'payment' ? -1 : 1;
  if (a.kind === 'statement' || b.kind === 'statement') return 0;
  return compareRows(orderOfPayment(a), orderOfPayment(b));
}

/** The card's statement days after the balance date, up to `to` (D13, D101). */
export function statementDays(card: CheckedDebt, to: Day): Day[] {
  const days: Day[] = [];
  if (!hasStatements(card)) return days;
  const statementDay = card.statementDay as number;
  for (let month = monthNumberOfDay(card.balanceOn); ; month += 1) {
    const { year, month: m } = monthFromNumber(month);
    if (year > LAST_YEAR) break;
    const day = dayOfMonthOrLast(year, m, statementDay);
    if (day > to) break;
    if (day > card.balanceOn) days.push(day);
  }
  return days;
}

/**
 * True when a tick is already inside the debt's balance (D62, D105, D138):
 * made in its steps, or made at or before it with a paid date on or before
 * its balance date. A payment ticked before a statement update but paid
 * after the statement's date isn't inside that statement's balance.
 */
function insideBalance(tick: CheckedTick, card: CheckedDebt): boolean {
  if (tick.inDebtUpdate === card.debt.id) return true;
  return tick.tickedAt <= card.balanceAt && tick.paidOn <= card.balanceOn;
}

/** What working out a debt's payments needs. */
export interface DebtRecords {
  readonly changes: ChangeIndex;
  readonly ticks: TickIndex;
  readonly holidays: BankHolidayLookup;
}

/** Converts pounds to the debt's currency, rounded once (D9). */
export function converter(card: CheckedDebt): (pence: Pence) => MinorUnits {
  const rate = card.rate;
  return (pence) => (rate === null ? pence : toOtherCurrency(pence, rate));
}

/**
 * Every statement day and linked payment of one debt up to `to`, in the
 * order they come off, and the ticked ones on their own, wherever their
 * paid date is, for Left now (D99, D104).
 */
export function debtEvents(
  card: CheckedDebt,
  linked: readonly PreparedSeries[],
  records: DebtRecords,
  to: Day,
): { events: DebtEvent[]; tickedAfter: PaymentEvent[] } {
  const { changes, ticks, holidays } = records;
  const convert = converter(card);
  const events: DebtEvent[] = statementDays(card, to).map((day) => ({ kind: 'statement', day }));
  const tickedAfter: PaymentEvent[] = [];
  for (const one of linked) {
    const ticksOfSeries = ticks.get(one.series.id);
    const changesOfSeries = changes.get(one.series.id);
    const typed = (payment: PaymentOnDays) =>
      changesOfSeries?.get(payment.originalDay)?.change.amount !== undefined;
    const family = {
      familyCreatedAt: parseTime(one.series.familyCreatedAt),
      familyId: one.series.familyId,
    };
    // Ticked after the balance was typed in: it comes off, on its paid date,
    // wherever its own date is (D27, D62).
    for (const [originalDay, tick] of ticksOfSeries ?? []) {
      const index = one.firstIndexOnOrAfter(originalDay);
      // A tick for a payment that no longer exists is ignored (D83).
      if (index >= one.count || one.dateAt(index) !== originalDay) continue;
      if (insideBalance(tick, card)) continue;
      const payment = paymentAtIndex(one, index, changes, holidays);
      const event: PaymentEvent = {
        kind: 'payment',
        day: tick.paidOn,
        payment,
        amount: convert(payment.amount),
        ticked: true,
        typed: typed(payment),
        ...family,
      };
      tickedAfter.push(event);
      if (tick.paidOn <= to) events.push(event);
    }
    // Planned payments from the balance date on (brief 5.6, D105): one due on
    // the balance date itself comes off too, unless it was ticked at or
    // before the update, which the ticks above already sort out. A removed
    // payment takes nothing off unless it's ticked (D4, D83).
    for (const payment of paymentsOfSeriesBetween(one, card.balanceOn, to, changes, holidays)) {
      if (payment.skipped || ticksOfSeries?.has(payment.originalDay) === true) continue;
      events.push({
        kind: 'payment',
        day: payment.day,
        payment,
        amount: convert(payment.amount),
        ticked: false,
        typed: typed(payment),
        ...family,
      });
    }
  }
  if (hasLoanInterest(card)) events.push(...loanInterestDays(card, events));
  events.sort(compareEvents);
  return { events, tickedAfter };
}

/**
 * The payment, in pounds, that takes `left` off the debt to within 1p or 1
 * cent (D34, D42), and never more than the payment typed: what's left, or
 * for another currency what's left converted at its rate (D9), a penny more
 * if rounding would leave more than a cent.
 */
function poundsToClear(card: CheckedDebt, left: MinorUnits, typed: Pence): Pence {
  const rate = card.rate;
  if (rate === null) return Math.min(left, typed);
  let pounds = fromOtherCurrency(left, rate);
  if (toOtherCurrency(pounds, rate) < left - PAID_OFF_AT) pounds += 1;
  return Math.min(pounds, typed);
}

/** A payment as it comes off the debt, worked out. */
export interface RunPayment {
  readonly kind: 'payment';
  readonly event: PaymentEvent;
  /** What leaves the bank, in pounds: the payment's own amount, or what's left when it pays the debt off (D862). */
  readonly pounds: Pence;
  /** What comes off the debt, in its own currency. */
  readonly amount: MinorUnits;
  /** The payment's own amount, in pounds, when it pays the debt off and is made what's left (D862). Otherwise null. */
  readonly cutFrom: Pence | null;
  readonly balanceAfter: MinorUnits;
  /** More than what was left before it by more than 1p or 1 cent (D63, D100), or null. */
  readonly moreThanLeft: MinorUnits | null;
}

export interface RunStatement {
  readonly kind: 'statement';
  readonly day: Day;
  readonly interest: MinorUnits;
  readonly minimum: MinorUnits | null;
  readonly balanceAfter: MinorUnits;
}

/** One debt, worked out payment by payment. */
export interface DebtRun {
  readonly steps: readonly (RunPayment | RunStatement)[];
  /** The first day 1p or 1 cent or less is left, or null when it isn't by the last event. */
  readonly paidOffOn: Day | null;
  /** The payment that paid it off, or null when none did, as when it was paid off on its balance date. */
  readonly paidOffBy: RunPayment | null;
  /** Exactly what's left after the last event. It can be below zero. */
  readonly balance: MinorUnits;
  /** Credit card interest added, or a payment marked as an estimate, before it's paid off (D100). */
  readonly isEstimate: boolean;
  /** Credit card interest added before it's paid off. */
  readonly interest: MinorUnits;
  /** It stopped early: what's owed grew past `stopAbove`, so the interest outgrew the payments. */
  readonly grew: boolean;
}

/**
 * Counts a run's events against a debt, in order. With `endsByItself`, its
 * payments stop once it's paid off (D862). With `stopAbove`, it stops early
 * once a statement leaves more than that owed, so looking 100 years ahead
 * never works with sums too big to count.
 */
export function runDebt(
  card: CheckedDebt,
  events: readonly DebtEvent[],
  endsByItself: boolean,
  stopAbove?: MinorUnits,
): DebtRun {
  const { debt, balanceOn } = card;
  const convert = converter(card);
  let balance = debt.balance;
  let paidOffOn: Day | null = balance <= PAID_OFF_AT ? balanceOn : null;
  let paidOffBy: RunPayment | null = null;
  let isEstimate = false;
  let interest = 0;
  let grew = false;
  const steps: (RunPayment | RunStatement)[] = [];
  const left = (exact: MinorUnits) => (exact <= PAID_OFF_AT ? 0 : exact);
  for (const event of events) {
    if (event.kind === 'statement') {
      // No interest once it's paid off.
      if (paidOffOn !== null) continue;
      const statement = statementOf(card, balance, event.day);
      balance = statement.after;
      if (statement.interest > 0) {
        isEstimate = true;
        interest += statement.interest;
      }
      steps.push({
        kind: 'statement',
        day: event.day,
        interest: statement.interest,
        minimum: statement.minimum,
        balanceAfter: balance,
      });
      if (stopAbove !== undefined && balance > stopAbove) {
        grew = true;
        break;
      }
      continue;
    }
    // Once a debt that ends by itself is paid off, only a ticked payment
    // still comes after, because it really went out (D862), or one whose
    // amount was typed for just this one, because it's kept as typed (D867).
    if (endsByItself && paidOffOn !== null && !event.ticked && !event.typed) continue;
    let pounds = event.payment.amount;
    let amount = event.amount;
    let cutFrom: Pence | null = null;
    // What's left counts as nothing once it's 1p or less, and a penny or
    // cent over is only rounding (D34, D100). A typed amount is never cut,
    // so it says how much more it is than what's left (D63, D867).
    if (
      endsByItself &&
      !event.typed &&
      paidOffOn === null &&
      amount - left(balance) > PAID_OFF_AT
    ) {
      cutFrom = pounds;
      pounds = poundsToClear(card, left(balance), pounds);
      amount = convert(pounds);
    }
    const over = amount - left(balance);
    if (paidOffOn === null && event.payment.isEstimate) isEstimate = true;
    balance = checkPence(balance - amount, `Debt ${debt.id}: what's left`);
    const step: RunPayment = {
      kind: 'payment',
      event,
      pounds,
      amount,
      cutFrom,
      balanceAfter: balance,
      moreThanLeft: cutFrom === null && over > PAID_OFF_AT ? over : null,
    };
    // A payment that comes off at the start pays it off on the balance date,
    // never before it (as D39).
    if (paidOffOn === null && balance <= PAID_OFF_AT) {
      paidOffOn = Math.max(event.day, balanceOn);
      paidOffBy = step;
    }
    steps.push(step);
  }
  return { steps, paidOffOn, paidOffBy, balance, isEstimate, interest, grew };
}
