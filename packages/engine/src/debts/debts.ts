// workOutDebts: left now, paid off on, progress and owed now for every debt
// (brief 4.6 and 5.6, ARCHITECTURE.md 2.6, D27, D34, D42, D43, D62, D63,
// D98 to D101). Pure: "today" and the last day to look at are passed in.

import { indexTicks } from '../balance/ticks.ts';
import type { CheckedBudget, CheckedSpend } from '../budgets/check.ts';
import { checkBudgets, checkSpends } from '../budgets/check.ts';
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
import { fromOtherCurrency, type MinorUnits } from '../money/currency.ts';
import { divideRounded } from '../money/decimal.ts';
import { checkPence, sumPence } from '../money/pence.ts';
import { indexChanges, paymentAtIndex, paymentWithDates } from '../schedule/payments.ts';
import { markFamilies, type PreparedSeries, prepareSeries } from '../schedule/series.ts';
import type { Series } from '../schedule/types.ts';
import { statementOf } from './card.ts';
import { type CheckedDebt, checkDebtLinks, checkDebts, isCard } from './check.ts';
import { endsByItself, type KindRecords } from './ends.ts';
import { type CardSpending, cardSpending, cardUseOf } from './limits.ts';
import {
  compareEvents,
  type DebtEvent,
  type DebtRecords,
  debtEvents,
  PAID_OFF_AT,
  runDebt,
} from './run.ts';
import type { DebtPlan, DebtRow, DebtsInput, DebtsPlan } from './types.ts';

/** How many months ahead the Debts screen looks for "Paid off on" (D43). */
export const DEBTS_MONTHS_AHEAD = 24;

/**
 * The last day the Debts screen looks at (D43, D100): the same date 24
 * months after today, or that month's last day when it's shorter. Sun 25 Oct
 * 2026 gives Wed 25 Oct 2028. Never past 31 Dec 2999, the engine's last day.
 */
export function debtsLookAhead(today: string): string {
  const day = parseDate(today, 'today');
  if (partsOfDay(day).year + DEBTS_MONTHS_AHEAD / 12 > LAST_YEAR) {
    return formatDate(dayFromParts(LAST_YEAR, 12, 31));
  }
  return formatDate(addMonths(day, DEBTS_MONTHS_AHEAD));
}

interface Records extends DebtRecords {
  /** The plan's payments and budgets, to tell a pay-later card from a purchase (D851, D862). */
  readonly kinds: KindRecords;
  readonly today: Day;
  readonly to: Day;
  readonly purchasesToTheEnd: boolean;
}

/** One debt, worked out (brief 5.6, ARCHITECTURE.md 2.6). */
function workOutDebt(
  card: CheckedDebt,
  linked: readonly PreparedSeries[],
  records: Records,
  onCard: readonly CheckedBudget[],
  spendsOf: (budgetId: string) => readonly CheckedSpend[],
): DebtPlan {
  const { debt, balanceOn } = card;
  const to = lookAheadOf(card, linked, records);
  const { events, tickedAfter } = debtEvents(card, linked, records, to);
  // Paid off on: the first date 1p or less is left (brief 5.6, D34, D42).
  // A card with a limit or a loan stops there by itself (D862).
  const ends = endsByItself(debt, records.kinds);
  const run = runDebt(card, events, ends);
  const left = (exact: MinorUnits) => (exact <= PAID_OFF_AT ? 0 : exact);
  const rows: DebtRow[] = run.steps.map((step): DebtRow => {
    if (step.kind === 'statement') {
      return {
        kind: 'statement',
        date: formatDate(step.day),
        interest: step.interest,
        minimum: step.minimum,
        balanceAfter: step.balanceAfter,
        leftAfter: left(step.balanceAfter),
      };
    }
    const { event } = step;
    const shown =
      step.cutFrom === null
        ? event.payment
        : { ...event.payment, amount: step.pounds, isLast: true };
    return {
      kind: 'payment',
      payment: paymentWithDates(shown),
      date: formatDate(event.day),
      amount: step.amount,
      ticked: event.ticked,
      atStart: event.day < balanceOn,
      balanceAfter: step.balanceAfter,
      leftAfter: left(step.balanceAfter),
      paidOff: step.balanceAfter <= PAID_OFF_AT,
      moreThanLeft: step.moreThanLeft,
      cutFrom: step.cutFrom,
    };
  });
  const { paidOffOn, balance, isEstimate } = run;

  const now = leftNowOf(card, events, tickedAfter, records.today);
  const paidOffNow = now.exact <= PAID_OFF_AT;
  const leftNow = paidOffNow ? 0 : now.exact;
  const paidSoFar = Math.max(0, debt.startingBalance - leftNow);
  return {
    debt,
    leftNow,
    interestSinceUpdate: now.interest,
    leftNowIsEstimate: now.interest > 0,
    interestNotIncluded: debt.kind !== 'pay-later' && card.interestRate === null,
    leftNowInPounds: card.rate === null ? leftNow : fromOtherCurrency(leftNow, card.rate),
    paidOffNow,
    paidSoFar,
    percentPaid: percentPaid(paidSoFar, debt.startingBalance, paidOffNow),
    paidOffOn: paidOffOn === null ? null : formatDate(paidOffOn),
    leftAtEnd: paidOffOn === null ? left(balance) : null,
    isEstimate,
    rows,
    endsByItself: ends,
    card: isCard(debt.kind)
      ? cardUseOf(
          card,
          leftNow,
          rows,
          onCard.length === 0 ? NOTHING_ON_CARD : cardSpending(card, onCard, spendsOf, records),
          onCard.map((one) => one.budget.id),
          records.today,
          records.to,
        )
      : null,
  };
}

/**
 * How far ahead one debt is looked at (D43, D845): the last day asked for,
 * or with `purchasesToTheEnd`, for a pay-later debt whose payments all end,
 * its last payment's day when that's later, so a purchase paid off in 3
 * years still says the day it's paid off, however far ahead.
 */
function lookAheadOf(card: CheckedDebt, linked: readonly PreparedSeries[], records: Records): Day {
  if (!records.purchasesToTheEnd || card.debt.kind !== 'pay-later' || linked.length === 0) {
    return records.to;
  }
  let last = records.to;
  for (const one of linked) {
    if (!Number.isFinite(one.count)) return records.to;
    if (one.count === 0) continue;
    const payment = paymentAtIndex(one, one.count - 1, records.changes, records.holidays);
    if (payment.day > last) last = payment.day;
  }
  return last;
}

/** A card with no budget on it: nothing spent on it (D670). */
const NOTHING_ON_CARD: CardSpending = { spentNow: 0, steps: [], spentFrom: [] };

/**
 * Left now (D27, D62, D99, D104): from the balance on its date, take off
 * every linked payment ticked after it was typed in, on its paid date, and
 * for a credit card add the estimated interest on each statement day after
 * the balance date, or for a loan with a rate each month's (D868), up to
 * and including today. On a statement day, that
 * day's payments come off before the interest, and no interest is added
 * once it's paid off (D101). Payments not ticked yet don't come off: the
 * card hasn't seen them.
 */
function leftNowOf(
  card: CheckedDebt,
  statements: readonly DebtEvent[],
  tickedAfter: readonly DebtEvent[],
  today: Day,
): { exact: MinorUnits; interest: MinorUnits } {
  const events: DebtEvent[] = [
    ...statements.filter((event) => event.kind === 'statement' && event.day <= today),
    ...tickedAfter,
  ];
  events.sort(compareEvents);
  let balance = card.debt.balance;
  let interest = 0;
  let paidOff = balance <= PAID_OFF_AT;
  for (const event of events) {
    if (event.kind === 'statement') {
      if (paidOff) continue;
      const statement = statementOf(card, balance, event.day);
      interest += statement.interest;
      balance = statement.after;
      continue;
    }
    balance = checkPence(balance - event.amount, `Debt ${card.debt.id}: what's left`);
    if (balance <= PAID_OFF_AT) paidOff = true;
  }
  return { exact: balance, interest };
}

/**
 * Paid so far against the starting balance, to the nearest whole percent,
 * halves up (D99). Never 100% while more than 1p is left, so the bar is full
 * only when it says "Paid off".
 */
function percentPaid(paidSoFar: MinorUnits, start: MinorUnits, paidOffNow: boolean): number {
  if (paidOffNow) return 100;
  if (start <= 0) return 0;
  const percent = Number(divideRounded(BigInt(paidSoFar) * 100n, BigInt(start)));
  return Math.min(percent, 99);
}

/** Every series, prepared, with its family marked (D49). Refuses a list with one twice. */
export function prepareAll(
  series: readonly Series[],
  holidays: BankHolidayLookup,
): PreparedSeries[] {
  if (!Array.isArray(series)) {
    throw new EngineInputError('bad-series', 'The series must be a list.');
  }
  const seen = new Set<string>();
  const prepared = series.map((one) => {
    const ready = prepareSeries(one, holidays);
    if (seen.has(one.id)) {
      throw new EngineInputError('repeated-series', `Series ${one.id} is listed twice.`);
    }
    seen.add(one.id);
    return ready;
  });
  return markFamilies(prepared);
}

/**
 * Works out every debt (ARCHITECTURE.md 2.1, "Debts"): left now, paid off on
 * or what's still left at the end, progress, every linked payment with
 * what's left after it, and for credit cards each statement day's interest
 * and minimum, both estimates. Also "Owed now" across all debts, in pounds.
 *
 * The payments to a card with a limit, or to a loan or something else,
 * end by themselves once it's paid off, the last one being what's left
 * (D862). For any other debt nothing changes on its own (D63): a payment
 * bigger than what's left only says how much more it is.
 */
export function workOutDebts(input: DebtsInput): DebtsPlan {
  if (input === null || typeof input !== 'object') {
    throw new EngineInputError('bad-input', 'Working out debts needs the plan.');
  }
  const today = parseDate(input.today, 'today');
  const to = parseDate(input.to, 'to');
  if (to < today) {
    throw new EngineInputError('bad-window', '"to" must be on or after today.');
  }
  const debts = checkDebts(input.debts, today);
  const prepared = prepareAll(input.series, input.holidays);
  checkDebtLinks(input.series, debts);
  const records: Records = {
    changes: indexChanges(input.changes ?? []),
    ticks: indexTicks(input.ticks ?? []),
    holidays: input.holidays,
    kinds: { series: input.series, budgets: input.budgets ?? [] },
    today,
    to,
    purchasesToTheEnd: input.purchasesToTheEnd === true,
  };
  const linked = new Map<string, PreparedSeries[]>();
  for (const one of prepared) {
    const id = one.series.debtId;
    if (id === undefined) continue;
    linked.set(id, [...(linked.get(id) ?? []), one]);
  }
  // The pay-later budgets on each card (step 4m, D670), with their spends.
  const budgets = checkBudgets(
    input.budgets ?? [],
    new Set((input.budgets ?? []).map((one) => one?.accountId)),
  );
  const spends = checkSpends(input.spends ?? [], budgets);
  // A budget on something that isn't a card here, as when a partner changed
  // a card they share to a loan, is on no card: a stored plan always works
  // out. Adding or changing a budget refuses it (D670).
  const onCard = new Map<string, CheckedBudget[]>();
  for (const budget of budgets.values()) {
    const id = budget.budget.cardId;
    if (id === undefined) continue;
    const card = debts.get(id);
    if (card === undefined || !isCard(card.debt.kind)) continue;
    onCard.set(id, [...(onCard.get(id) ?? []), budget]);
  }
  const spendsOf = (budgetId: string) => spends.get(budgetId) ?? [];
  const plans = [...debts.values()].map((card) =>
    workOutDebt(
      card,
      linked.get(card.debt.id) ?? [],
      records,
      onCard.get(card.debt.id) ?? [],
      spendsOf,
    ),
  );
  const open = plans.filter((one) => one.debt.closed !== true);
  return {
    today: formatDate(today),
    to: formatDate(to),
    owedNow: sumPence(open.map((one) => one.leftNowInPounds)),
    owedNowIsEstimate: open.some((one) => one.leftNowIsEstimate),
    debts: plans,
  };
}
