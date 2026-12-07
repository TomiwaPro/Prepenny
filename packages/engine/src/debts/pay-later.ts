// A pay-later purchase, worked out from its payments (step 5b-3, D843 to
// D846). The person types only each payment's amount, how often it's paid,
// the next payment's date and the last payment's date, read off their
// pay-later app, and, only if it's different, the last payment's amount.
// PrePenny counts the payments and works out what's left and the day it's
// paid off, however far ahead. Nobody types what they owe, and nobody
// subtracts anything. Pure: "today" is passed in. Whole pence throughout.

import { addMonths, type Day, formatDate, parseDate, partsOfDay } from '../dates/day.ts';
import type { BankHolidayLookup } from '../dates/working-days.ts';
import { EngineInputError } from '../errors.ts';
import { checkPence, type Pence, sumPence } from '../money/pence.ts';
import { prepareSeries } from '../schedule/series.ts';
import type { EndRule, Schedule } from '../schedule/types.ts';

/** How often a pay-later purchase is paid: the three ways pay-later apps use. */
export const PAY_LATER_EVERY = ['month', '2-weeks', 'week'] as const;
export type PayLaterEvery = (typeof PAY_LATER_EVERY)[number];

/** The furthest ahead a last payment can be: 10 years after today (D845). */
export const PAY_LATER_YEARS_AHEAD = 10;

/** What the person types for one purchase. Amounts are whole pence. */
export interface PayLaterInput {
  /** Each payment, above zero. */
  readonly amount: Pence;
  readonly every: PayLaterEvery;
  /** The next payment's date, "YYYY-MM-DD": today or later. */
  readonly next: string;
  /** The last payment's date, "YYYY-MM-DD", as the pay-later app shows it: on or after `next`. */
  readonly last: string;
  /** "The last payment is a different amount": that amount, above zero. Left out, it's `amount`. */
  readonly lastAmount?: Pence;
  /** The person's own date today. The engine has no clock. */
  readonly today: string;
}

/** One payment still to come. */
export interface PayLaterPayment {
  /** 0 for the next payment, then 1, 2 and so on. */
  readonly number: number;
  readonly date: string;
  readonly amount: Pence;
}

/** A purchase worked out from its payments. */
export interface PayLaterPlan {
  /** The last payment's date has gone: nothing is left to pay, and there's nothing to plan. */
  readonly finished: boolean;
  /** Every payment from the next to the last, in date order. None when it's finished. */
  readonly payments: readonly PayLaterPayment[];
  readonly count: number;
  /** What's left: every payment added up. */
  readonly left: Pence;
  /** The last payment's date, or null when it's finished. */
  readonly paidOffOn: string | null;
  /**
   * The last payment's date isn't on the pattern from the next one, so it's
   * the pattern's payment nearest it, moved onto the date typed (D844). Its
   * pattern date is here, for that move, or null when it's on the pattern.
   */
  readonly lastMovedFrom: string | null;
  /** The series' schedule: every month on the next payment's day, or every 1 or 2 weeks on its weekday. */
  readonly schedule: Schedule;
  /** The series starts on the next payment's date. */
  readonly start: string;
  /** It ends after `count` payments, so a split later keeps the count (D89). */
  readonly end: EndRule;
  /** The different last amount, only when it differs from `amount`. */
  readonly lastAmount: Pence | null;
}

/** No bank holidays: a pay-later payment keeps its date (D804), so its pattern needs none. */
const NO_HOLIDAYS: BankHolidayLookup = { isBankHoliday: () => false };

function refuse(code: string, message: string): never {
  throw new EngineInputError(code, message);
}

function aboveZero(value: unknown, what: string): Pence {
  const pence = checkPence(value, what);
  if (pence <= 0) refuse('bad-amount', `${what} must be above zero.`);
  return pence;
}

/** The schedule a purchase is paid on, from its next payment (D843). */
export function payLaterSchedule(every: PayLaterEvery, next: Day): Schedule {
  switch (every) {
    case 'month':
      // On the next payment's day of the month, or the month's last day when it's shorter.
      return { kind: 'monthly', every: 1, on: { kind: 'day', day: partsOfDay(next).day } };
    case '2-weeks':
      return { kind: 'weekly', every: 2 };
    case 'week':
      return { kind: 'weekly', every: 1 };
    default:
      return refuse('bad-every', 'How often must be every month, every 2 weeks or every week.');
  }
}

/**
 * Works out a pay-later purchase from its payments (step 5b-3, D843 to D846).
 *
 * - The payments fall on the pattern from the next payment: every month on
 *   its day of the month (the month's last day when it's shorter, as every
 *   monthly payment), or every 1 or 2 weeks on its weekday.
 * - The last one is on the last payment's date. When that date isn't on the
 *   pattern, as with a plan paid every 30 days, the pattern's payment
 *   nearest it is the last one, moved onto it; halfway between two, the
 *   later one, so the plan never leaves a payment out (D844).
 * - Every payment is `amount`, and the last is `lastAmount` when it's given.
 * - What's left is every payment added up, and it's paid off on the last
 *   payment's date, however far ahead.
 * - A last payment before today has gone: the purchase is finished, with
 *   nothing left and nothing to plan.
 */
export function payLaterPlan(input: PayLaterInput): PayLaterPlan {
  if (input === null || typeof input !== 'object') {
    refuse('bad-input', 'A pay-later purchase needs its payments.');
  }
  const today = parseDate(input.today, 'today');
  const amount = aboveZero(input.amount, 'Each payment');
  const lastAmount =
    input.lastAmount === undefined ? null : aboveZero(input.lastAmount, 'The last payment');
  if (!(PAY_LATER_EVERY as readonly unknown[]).includes(input.every)) {
    refuse('bad-every', 'How often must be every month, every 2 weeks or every week.');
  }
  const next = parseDate(input.next, 'the next payment');
  const last = parseDate(input.last, 'the last payment');
  const schedule = payLaterSchedule(input.every, next);
  const differentLast = lastAmount === null || lastAmount === amount ? null : lastAmount;
  if (last < today) {
    return {
      finished: true,
      payments: [],
      count: 0,
      left: 0,
      paidOffOn: null,
      lastMovedFrom: null,
      schedule,
      start: formatDate(next),
      end: { kind: 'after', payments: 1 },
      lastAmount: differentLast,
    };
  }
  if (next < today) refuse('next-before-today', 'The next payment is before today.');
  if (last < next) refuse('last-before-next', 'The last payment is before the next one.');
  if (last > addMonths(today, PAY_LATER_YEARS_AHEAD * 12)) {
    refuse('last-too-far', `The last payment is more than ${PAY_LATER_YEARS_AHEAD} years ahead.`);
  }

  // The pattern, worked out exactly as the plan will work out the series.
  const pattern = prepareSeries(
    {
      id: 'pay-later',
      accountId: 'pay-later',
      name: 'pay-later',
      direction: 'out',
      amount,
      start: formatDate(next),
      schedule,
      end: { kind: 'never' },
      holidayRule: 'keep',
      type: 'debt',
      isEstimate: false,
      familyId: 'pay-later',
      familyCreatedAt: '2000-01-01T00:00:00Z',
    },
    NO_HOLIDAYS,
  );
  let lastIndex = 0;
  if (last > next) {
    // The first pattern date on or after the last payment's date. Index 0 is
    // the next payment itself, which is before it, so this is 1 or more.
    const after = pattern.firstIndexOnOrAfter(last);
    const onOrAfter = pattern.dateAt(after);
    if (onOrAfter === last || after === 1) {
      lastIndex = after;
    } else {
      // Nearest of the two around it, the later one when it's halfway (D844).
      const before = pattern.dateAt(after - 1);
      lastIndex = onOrAfter - last <= last - before ? after : after - 1;
    }
  }
  const count = lastIndex + 1;
  const patternLast = pattern.dateAt(lastIndex);
  const payments: PayLaterPayment[] = [];
  for (let number = 0; number < count; number += 1) {
    const isLast = number === lastIndex;
    payments.push({
      number,
      date: formatDate(isLast ? last : pattern.dateAt(number)),
      amount: isLast && lastAmount !== null ? lastAmount : amount,
    });
  }
  return {
    finished: false,
    payments,
    count,
    left: sumPence(payments.map((one) => one.amount)),
    paidOffOn: formatDate(last),
    lastMovedFrom: patternLast === last ? null : formatDate(patternLast),
    schedule,
    start: formatDate(next),
    end: { kind: 'after', payments: count },
    lastAmount: differentLast,
  };
}

/** The latest day a last payment can be typed: 10 years after today (D845). */
export function payLaterLatest(today: string): string {
  return formatDate(addMonths(parseDate(today, 'today'), PAY_LATER_YEARS_AHEAD * 12));
}
