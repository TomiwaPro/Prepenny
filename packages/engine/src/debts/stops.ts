// Where the plan's payments to a debt stop (step 5b-5, D862): for each debt
// whose payments end by itself, the payment that pays it off is what's
// left, and no payment that isn't ticked goes out after it. A payment whose
// amount was typed for just this one goes as typed (D867). Worked out the
// same way as the Debts screen (run.ts), so the plan and the Debts screen
// always agree on the day and the amount.

import { compareRows } from '../balance/order.ts';
import type { Budget } from '../budgets/types.ts';
import type { Day } from '../dates/day.ts';
import type { Moment } from '../dates/time.ts';
import type { Pence } from '../money/pence.ts';
import type { PaymentOnDays } from '../schedule/payments.ts';
import type { PreparedSeries } from '../schedule/series.ts';
import type { CheckedDebt } from './check.ts';
import { endsByItself } from './ends.ts';
import { type DebtRecords, debtEvents, orderOfPayment, runDebt } from './run.ts';

/** Where one debt's payments stop. */
export interface DebtStop {
  /** The debt's balance date: payments before it don't come off it (D105). */
  readonly from: Day;
  /**
   * The payment that paid it off, in the plan's same-day order. Null when
   * it was paid off from its balance date on, so none of its payments are
   * needed.
   */
  readonly after: ReturnType<typeof orderOfPayment> | null;
  /** The payment that paid it off, made what's left, in pounds; null when it was exactly what was left. */
  readonly cut: {
    readonly seriesId: string;
    readonly originalDay: Day;
    readonly pounds: Pence;
  } | null;
}

/**
 * Where the payments of each series linked to a debt that ends by itself
 * stop, by series id, for every debt paid off by `to`. A debt not paid off
 * by then, or whose payments don't end by themselves, has none.
 */
export function paidOffStops(
  debts: ReadonlyMap<string, CheckedDebt>,
  prepared: readonly PreparedSeries[],
  budgets: readonly Budget[],
  records: DebtRecords,
  to: Day,
): Map<string, DebtStop> {
  const stops = new Map<string, DebtStop>();
  if (debts.size === 0) return stops;
  const linked = new Map<string, PreparedSeries[]>();
  for (const one of prepared) {
    const id = one.series.debtId;
    if (id === undefined) continue;
    linked.set(id, [...(linked.get(id) ?? []), one]);
  }
  const kinds = { series: prepared.map((one) => one.series), budgets };
  for (const [id, list] of linked) {
    const card = debts.get(id);
    if (card === undefined || !endsByItself(card.debt, kinds)) continue;
    const { events } = debtEvents(card, list, records, to);
    const run = runDebt(card, events, true);
    if (run.paidOffOn === null) continue;
    const by = run.paidOffBy;
    const stop: DebtStop = {
      from: card.balanceOn,
      after: by === null ? null : orderOfPayment(by.event),
      cut:
        by === null || by.cutFrom === null
          ? null
          : {
              seriesId: by.event.payment.seriesId,
              originalDay: by.event.payment.originalDay,
              pounds: by.pounds,
            },
    };
    for (const one of list) stops.set(one.series.id, stop);
  }
  return stops;
}

/**
 * What happens to one of a linked series' payments in the plan: it goes as
 * it is, it's what's left (its amount in pounds), or it doesn't go at all
 * because the debt's already paid off by then. A `kept` payment always goes
 * as it is: a ticked one really went out (D862), and one whose amount was
 * typed for just this one is kept as typed (D867), so it's never the one
 * made what's left.
 */
export function stoppedPayment(
  stop: DebtStop,
  payment: PaymentOnDays,
  kept: boolean,
  family: { readonly familyCreatedAt: Moment; readonly familyId: string },
): 'as-it-is' | 'not-needed' | Pence {
  const { cut } = stop;
  if (
    cut !== null &&
    cut.seriesId === payment.seriesId &&
    cut.originalDay === payment.originalDay
  ) {
    return cut.pounds;
  }
  if (kept || payment.day < stop.from) return 'as-it-is';
  if (stop.after === null) return 'not-needed';
  const order = orderOfPayment({ day: payment.day, payment, ...family });
  return compareRows(order, stop.after) > 0 ? 'not-needed' : 'as-it-is';
}
