// A new payment whose first date the weekend and bank holiday rule moves to
// a day that has already gone (D840, the owner's answer to PLAN.md question
// 69, Way B). Pay due on Sun 25 Oct is paid early, on Fri 23 Oct; set up on
// Sat 24 Oct, that pay has come, so setup plans from the next one, Wed 25
// Nov, and says so. Worked out here, so every screen gets the same days.

import { type Day, formatDate, parseDate } from '../dates/day.ts';
import type { BankHolidayLookup } from '../dates/working-days.ts';
import { EngineInputError } from '../errors.ts';
import { type ChangeIndex, type PaymentOnDays, paymentAtIndex, stepOf } from './payments.ts';
import { prepareSeries } from './series.ts';
import type { Series } from './types.ts';

/** A new series has no one-off changes yet. */
const NO_CHANGES: ChangeIndex = new Map();

export interface FromTodayRequest {
  /** A new series: its start, the next payment typed, is today or later (D150). */
  readonly series: Series;
  /** "YYYY-MM-DD". */
  readonly today: string;
  readonly holidays: BankHolidayLookup;
}

/** One payment's two days. */
export interface PaymentDays {
  /** "YYYY-MM-DD": its date from the schedule (D78), such as Sun 25 Oct. */
  readonly originalDate: string;
  /** "YYYY-MM-DD": the day it lands, after the weekend and bank holiday rule, such as Fri 23 Oct. */
  readonly date: string;
}

export interface FromToday {
  /**
   * The series to save. The one given when its first payment lands today or
   * later; otherwise the same series starting with the first payment that
   * does, so every payment from then on keeps its day and amount: a pattern
   * carries on at the same step, and "after N payments" counts the ones left.
   * When none is left, the one given, which adding a payment refuses (D150).
   */
  readonly series: Series;
  /** The last payment the rule moved before today, or null when none was. */
  readonly gone: PaymentDays | null;
  /** The first payment landing today or later, or null when the series has none left. */
  readonly first: PaymentDays | null;
}

function daysOf(payment: PaymentOnDays): PaymentDays {
  return { originalDate: formatDate(payment.originalDay), date: formatDate(payment.day) };
}

/**
 * Where a new series starts from today (D840). Only the weekend and bank
 * holiday rule can bring a payment dated today or later before today, by at
 * most a fortnight, so only the first one or two are ever passed over.
 */
export function startFromToday(request: FromTodayRequest): FromToday {
  const { series, holidays } = request;
  const today: Day = parseDate(request.today, 'today');
  const prepared = prepareSeries(series, holidays);
  if (parseDate(series.start, `Series ${series.id}: the start`) < today) {
    throw new EngineInputError(
      'payment-before-today',
      `Series ${series.id}: the next payment, ${series.start}, is before today. A payment that has already gone is covered by Update balance.`,
    );
  }

  let gone: PaymentOnDays | null = null;
  let index = 0;
  for (; index < prepared.count; index += 1) {
    const payment = paymentAtIndex(prepared, index, NO_CHANGES, holidays);
    if (payment.day >= today) {
      const first = daysOf(payment);
      if (index === 0) return { series, gone: null, first };
      return {
        series: passOver(series, prepared, index),
        gone: daysOf(gone as PaymentOnDays),
        first,
      };
    }
    gone = payment;
  }
  return { series, gone: gone === null ? null : daysOf(gone), first: null };
}

/** The series starting at payment `index`, with every payment from there unchanged. */
function passOver(
  series: Series,
  prepared: ReturnType<typeof prepareSeries>,
  index: number,
): Series {
  const moved: { -readonly [K in keyof Series]: Series[K] } = {
    ...series,
    start: formatDate(prepared.dateAt(index)),
  };
  // Payment number k is on step (k + offset) of the pattern (brief 5.3), so
  // the payment that's now first keeps its step.
  if (prepared.cycle !== null) {
    moved.cycleOffset = stepOf(index, prepared.cycleOffset, prepared.cycle.length);
  }
  if (series.end.kind === 'after') {
    moved.end = { kind: 'after', payments: series.end.payments - index };
  }
  return moved;
}
