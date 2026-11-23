// Card limits (step 4m, D669 to D672): what's used on a credit card or a
// pay-later card now, and each run of days the plan takes it over its limit.
// Pure: "today" and the last day to look at are passed in.
//
// - Used now (D671) is Left now (D99, D104) plus what's been spent on the
//   card from a pay-later budget that says it's on that card (D670), dated
//   today or earlier, in a statement period whose bill isn't ticked as paid.
// - Ahead (D672), at the end of each day from today: what the debt has left
//   that day by its own rows (D100: planned and ticked payments, and a
//   credit card's interest), plus what's on the card from its budgets: each
//   spend from its day, and the rest of each statement period's budget from
//   the period's first day, or from today for the period with today in it,
//   as a budget leaves "all at the start" (brief 4.5, D2). A period's
//   spending comes off when its bill is paid: on its paid date once ticked,
//   otherwise on its date, or today when that's passed (as Not ticked yet is
//   taken at the start, brief 5.5), and never for a bill removed and not
//   ticked (D4, D83).
// - Over the limit means strictly more than the limit (as D10). A run of
//   days in a row over it is one warning, with its first day and how much
//   over it ends that day, as a shortfall is (D82).

import type { TickIndex } from '../balance/ticks.ts';
import { billSeriesOf, workOutBudget } from '../budgets/budgets.ts';
import type { CheckedBudget, CheckedSpend } from '../budgets/check.ts';
import type { BudgetPay } from '../budgets/periods.ts';
import { type Day, formatDate, MONDAY, parseDate } from '../dates/day.ts';
import type { BankHolidayLookup } from '../dates/working-days.ts';
import { type MinorUnits, toOtherCurrency } from '../money/currency.ts';
import type { Pence } from '../money/pence.ts';
import { type ChangeIndex, paymentAtIndex } from '../schedule/payments.ts';
import { prepareSeries } from '../schedule/series.ts';
import type { CheckedDebt } from './check.ts';
import type { CardUse, DebtRow, OverLimit } from './types.ts';

/** A pay-later card's periods follow its bill, never the pay (D61), so any pay will do. */
const NO_PAY: BudgetPay = { weekStarts: MONDAY, weeksFromPay: false, monthlyPaydays: null };

/** A day that never comes: a bill removed and not ticked never pays its period (D4, D83). */
const NEVER = Number.POSITIVE_INFINITY;

/** A change in what's on the card from its budgets, on a day. */
interface Step {
  readonly day: Day;
  readonly amount: MinorUnits;
}

/** What a card's budgets put on it: spent now, and each change ahead by day. */
export interface CardSpending {
  /** Spent on the card, dated today or earlier, and not paid by a ticked bill yet (D671). */
  readonly spentNow: MinorUnits;
  /** Every change in what's on the card, oldest first: spending on, and bills paying it off (D672). */
  readonly steps: readonly Step[];
}

interface Records {
  readonly changes: ChangeIndex;
  readonly ticks: TickIndex;
  readonly holidays: BankHolidayLookup;
  readonly today: Day;
  readonly to: Day;
}

/**
 * What one card's pay-later budgets put on it (D670 to D672), in the card's
 * own currency: each spend and each period's planned rest converted once
 * at the card's rate (D9).
 */
export function cardSpending(
  card: CheckedDebt,
  budgets: readonly CheckedBudget[],
  spendsOf: (budgetId: string) => readonly CheckedSpend[],
  records: Records,
): CardSpending {
  const { changes, ticks, holidays, today, to } = records;
  const convert = (pence: Pence): MinorUnits =>
    card.rate === null ? pence : toOtherCurrency(pence, card.rate);
  let spentNow = 0;
  const steps: Step[] = [];
  for (const budget of budgets) {
    const bills = billSeriesOf(budget);
    if (bills === null) continue;
    const prepared = prepareSeries(bills, holidays);
    const spends = spendsOf(budget.budget.id);
    const worked = workOutBudget(budget, spends, NO_PAY, today, to);
    const ticksOfBills = ticks.get(budget.budget.id);
    for (const period of worked.periods) {
      const billDay = period.bill as Day;
      // When the bill pays this period's spending off the card.
      const tick = ticksOfBills?.get(billDay);
      let paid: Day = NEVER;
      if (tick !== undefined) {
        paid = tick.paidOn;
      } else {
        const index = prepared.firstIndexOnOrAfter(billDay);
        if (index < prepared.count && prepared.dateAt(index) === billDay) {
          const bill = paymentAtIndex(prepared, index, changes, holidays);
          if (!bill.skipped) paid = Math.max(bill.day, today);
        }
      }
      const on: Step[] = [];
      for (const spend of spends) {
        if (spend.spentOn < period.start || spend.spentOn > period.end) continue;
        const amount = convert(spend.spend.amount);
        if (spend.spentOn <= today && tick === undefined) spentNow += amount;
        on.push({ day: spend.spentOn, amount });
      }
      // The rest of the period's budget, from its first day, or from today
      // for the period with today in it (brief 4.5, D2).
      if (period.end >= today && period.left > 0) {
        on.push({ day: Math.max(period.start, today), amount: convert(period.left) });
      }
      let onCard = 0;
      for (const step of on) {
        if (step.day >= paid) continue;
        steps.push(step);
        onCard += step.amount;
      }
      if (paid !== NEVER && onCard > 0) steps.push({ day: paid, amount: -onCard });
    }
  }
  steps.sort((a, b) => a.day - b.day);
  return { spentNow, steps };
}

/**
 * A card's use (D669 to D672): used now, its limit, and each run of days
 * ahead that the plan ends over the limit, from the debt's own rows (D100)
 * and what its budgets put on it.
 */
export function cardUseOf(
  card: CheckedDebt,
  leftNow: MinorUnits,
  rows: readonly DebtRow[],
  spending: CardSpending,
  budgetIds: readonly string[],
  today: Day,
  to: Day,
): CardUse {
  const used = leftNow + spending.spentNow;
  const limit = card.limit;
  const overLimit: OverLimit[] = [];
  if (limit !== null) {
    // What the debt has left at the end of each day: the last row by then (D100).
    const debtRows = rows.map((row) => ({ day: parseDate(row.date), left: row.leftAfter }));
    let debtLeft = card.debt.balance <= 1 ? 0 : card.debt.balance;
    let row = 0;
    let onCard = 0;
    let step = 0;
    const { steps } = spending;
    let run: { date: Day; over: MinorUnits; most: MinorUnits; mostOn: Day; last: Day } | null =
      null;
    const close = () => {
      if (run === null) return;
      overLimit.push({
        date: formatDate(run.date),
        over: run.over,
        lastDate: formatDate(run.last),
        most: run.most,
        mostOn: formatDate(run.mostOn),
      });
      run = null;
    };
    // The first day takes in every row and step up to today.
    for (let day = today; day <= to; day += 1) {
      while (row < debtRows.length && (debtRows[row] as { day: Day }).day <= day) {
        debtLeft = (debtRows[row] as { left: MinorUnits }).left;
        row += 1;
      }
      while (step < steps.length && (steps[step] as Step).day <= day) {
        onCard += (steps[step] as Step).amount;
        step += 1;
      }
      const over = debtLeft + onCard - limit;
      if (over > 0) {
        if (run === null) run = { date: day, over, most: over, mostOn: day, last: day };
        else {
          run.last = day;
          if (over > run.most) {
            run.most = over;
            run.mostOn = day;
          }
        }
      } else {
        close();
      }
    }
    close();
  }
  return {
    used,
    spent: spending.spentNow,
    limit,
    overNow: limit !== null && used > limit ? used - limit : null,
    overLimit,
    budgetIds,
  };
}
