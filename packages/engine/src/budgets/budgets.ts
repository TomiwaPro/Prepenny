// Working out budgets (brief 4.5 and 5.5 rule 7, ARCHITECTURE.md 2.5, D2,
// D30 to D32, D41, D61, D67, D107 to D111): each period's budget, spent and
// left, the rows the budget puts in the plan, and a pay-later card's bills.
// Pure: "today" and the plan's last day are passed in.

import { addDays, type Day, formatDate } from '../dates/day.ts';
import { checkPence, type Pence } from '../money/pence.ts';
import type { Series } from '../schedule/types.ts';
import type { CheckedBudget, CheckedSpend } from './check.ts';
import {
  type Bounds,
  type BudgetCalendar,
  type BudgetPay,
  calendarOf,
  followsPaydays,
  statementPeriods,
} from './periods.ts';
import type { BudgetBill, BudgetPeriod, BudgetPlan } from './types.ts';

/** One period of a budget, worked out. */
export interface PeriodWork extends Bounds {
  readonly base: Pence;
  readonly rolledOver: Pence;
  readonly amount: Pence;
  readonly spent: Pence;
  readonly left: Pence;
  /** A spread budget's amount each day, from the first day it leaves (D31). */
  readonly perDay: Pence | null;
  /** Taken off its days on their own (step 4q-2, D749): already out of `base`. */
  readonly takenOff: Pence;
  /**
   * It has ended and what's left of it rolls into the next period (D30,
   * D110). A pay-later bill for it is then estimated at what was spent, so
   * the unspent part counts once, in the next bill (D147).
   */
  readonly rollsOn: boolean;
}

/** A row a budget puts in its account's plan: part of the budget leaving, or a spend (D2, D31). */
export interface BudgetRow {
  readonly kind: 'budget' | 'spend';
  readonly day: Day;
  readonly amount: Pence;
  /** The period it's in, counted from the budget's first period. −1 for a spend outside them all. */
  readonly period: number;
  /** On the same day, the budget's spends go first, in order, then the rest of the budget. */
  readonly within: number;
  readonly spend: CheckedSpend | null;
}

/** A budget, worked out for a plan. */
export interface WorkedBudget {
  readonly checked: CheckedBudget;
  /** The pay its periods follow: the viewer's own, or the person's who added it (D508). */
  readonly pay: BudgetPay;
  /** Every period from the budget's first to the last one that starts by the plan's last day. */
  readonly periods: readonly PeriodWork[];
  /** The first period that hasn't ended by today. `periods.length` when every period has. */
  readonly currentIndex: number;
  /** The rows it puts in the plan. None for a pay-later budget: its spends are on the card (D32). */
  readonly rows: readonly BudgetRow[];
  /** A pay-later bill before the real one is typed in: the budget, or what was spent if more (D32). */
  billEstimate(billDay: Day): Pence;
}

function compareSpends(a: CheckedSpend, b: CheckedSpend): number {
  if (a.spentOn !== b.spentOn) return a.spentOn - b.spentOn;
  if (a.recordedAt !== b.recordedAt) return a.recordedAt < b.recordedAt ? -1 : 1;
  return a.spend.id < b.spend.id ? -1 : a.spend.id > b.spend.id ? 1 : 0;
}

/** The index of the period with `day` in it, or −1. Periods follow on with no gaps. */
function periodIndex(periods: readonly Bounds[], day: Day): number {
  let low = 0;
  let high = periods.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const period = periods[middle] as Bounds;
    if (day < period.start) high = middle - 1;
    else if (day > period.end) low = middle + 1;
    else return middle;
  }
  return -1;
}

/**
 * A budget's weeks, months and days taken lower on their own: its one-off
 * changes, by day. A pay-later budget's changes are its bills' (D111), so it
 * has none.
 */
export interface Lowered {
  /** A week's or month's own amount, by the day it starts (step 4n, D682). */
  readonly weeks: ReadonlyMap<Day, Pence>;
  /** How much less a day of a budget spread across the days leaves (step 4q-2, D749). */
  readonly days: ReadonlyMap<Day, Pence>;
}

/** Nothing of a budget taken lower on its own. */
export const NOT_LOWERED: Lowered = { weeks: new Map(), days: new Map() };

/**
 * The weeks or months of a budget taken lower on their own (step 4n, D682),
 * and the days (step 4q-2, D749): the budget's one-off changes with an
 * amount, by the day the period starts, and with something taken off, by
 * the day.
 */
export function loweredOf(
  budget: CheckedBudget,
  changes:
    | ReadonlyMap<Day, { readonly change: { readonly amount?: Pence; readonly takenOff?: Pence } }>
    | undefined,
): Lowered {
  if (changes === undefined || budget.budget.leaves === 'pay-later') return NOT_LOWERED;
  const weeks = new Map<Day, Pence>();
  const days = new Map<Day, Pence>();
  for (const [day, { change }] of changes) {
    if (change.amount !== undefined) weeks.set(day, change.amount);
    if (change.takenOff !== undefined) days.set(day, change.takenOff);
  }
  return { weeks, days };
}

/**
 * A spread budget's days from `firstDay` to the period's last day (D31,
 * D749). What's left, with what's taken off the days still to come put back
 * (`pool`), is shared out in equal daily amounts rounded down to the penny,
 * with the pennies left over on the last day, as always. Then each day taken
 * lower leaves that much less, never below £0.00: what a day can't take
 * comes off the days after it, and anything still over, off the days before
 * it, latest first, so the days always add up to exactly `pool − cut`.
 */
function spreadDays(
  pool: Pence,
  cut: Pence,
  firstDay: Day,
  lastDay: Day,
  takenOff: ReadonlyMap<Day, Pence>,
): { readonly perDay: Pence; readonly amounts: Pence[] } {
  const count = lastDay - firstDay + 1;
  const perDay = Math.floor(pool / count);
  const amounts: Pence[] = [];
  for (let day = firstDay; day <= lastDay; day += 1) {
    amounts.push(day === lastDay ? pool - perDay * (count - 1) : perDay);
  }
  let toCome = Math.min(cut, pool);
  let owed = 0;
  amounts.forEach((amount, i) => {
    owed += takenOff.get(firstDay + i) ?? 0;
    const off = Math.min(amount, owed, toCome);
    amounts[i] = amount - off;
    owed -= off;
    toCome -= off;
  });
  for (let i = amounts.length - 1; i >= 0 && toCome > 0; i -= 1) {
    const off = Math.min(amounts[i] as Pence, toCome);
    amounts[i] = (amounts[i] as Pence) - off;
    toCome -= off;
  }
  // "£4.80 a day" is what a day not taken lower leaves. With no such day
  // left, it's the days' average, as before any was taken lower.
  const plain = amounts.some(
    (amount, i) =>
      !takenOff.has(firstDay + i) &&
      amount === (i === count - 1 ? pool - perDay * (count - 1) : perDay),
  );
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  return { perDay: plain ? perDay : Math.floor(total / count), amounts };
}

/** Adds amounts of pence, checking the total still fits. */
function add(a: Pence, b: Pence, what: string): Pence {
  return checkPence(a + b, what);
}

/**
 * Works out one budget (D2, D30, D31, D32, D67):
 *
 * - Each period's budget is its own amount, plus what was left of the
 *   period before when roll-over is on and that period has ended (D30, D110).
 * - Spent is every spend dated in the period, whenever it was recorded, and
 *   left is the budget minus what's spent, never below zero.
 * - Periods that ended before today are settled: they put nothing more in
 *   the plan (D67). From the period with today in it on, what's left leaves
 *   on today, or on the period's first day for a later period (D2, D109):
 *   all at once, or spread across the days left (D31).
 * - Every spend is a row on its day. The plan leaves out those recorded at or
 *   before the account's latest balance update: they're already inside it
 *   (D2, D33).
 * - A pay-later budget puts no rows in: its bills are payments of their own (D32, D111).
 */
export function workOutBudget(
  checked: CheckedBudget,
  spends: readonly CheckedSpend[],
  pay: BudgetPay,
  today: Day,
  to: Day,
  lowered: Lowered = NOT_LOWERED,
): WorkedBudget {
  const { budget } = checked;
  const calendar: BudgetCalendar = calendarOf(checked, pay);
  const what = `Budget ${budget.id}`;
  // A period that had ended when the amount changed keeps the amount it had (D152).
  const amountFor = (start: Day): Pence =>
    checked.amountsBefore.find((one) => start <= one.until)?.amount ?? budget.amount;
  // One week or month taken lower on its own (step 4n, D682), found by the
  // day it starts. Never for a pay-later budget, whose changes are its bills.
  const baseFor = (start: Day): Pence =>
    budget.leaves === 'pay-later'
      ? amountFor(start)
      : (lowered.weeks.get(start) ?? amountFor(start));

  const first = calendar.periodOf(checked.startsOn);
  const lastStart = checked.endsOn === null ? null : calendar.periodOf(checked.endsOn).start;
  const bounds: Bounds[] = [];
  for (
    let period = first;
    period.start <= to && (lastStart === null || period.start <= lastStart);
    period = calendar.periodOf(addDays(period.end, 1))
  ) {
    bounds.push(period);
  }

  // Days taken lower on their own count in the period they're in (D749).
  const takenIn: Pence[] = bounds.map(() => 0);
  for (const [day, taken] of lowered.days) {
    const index = periodIndex(bounds, day);
    if (index >= 0) takenIn[index] = add(takenIn[index] as Pence, taken, what);
  }

  const sorted = [...spends].sort(compareSpends);
  const spentIn: Pence[] = bounds.map(() => 0);
  for (const spend of sorted) {
    const index = periodIndex(bounds, spend.spentOn);
    if (index >= 0) spentIn[index] = add(spentIn[index] as Pence, spend.spend.amount, what);
  }

  // An ended period rolls what's left of it into the next one, when
  // roll-over is on and was on when it ended (D30, D110).
  const endsAndRolls = (period: Bounds): boolean =>
    budget.rollOver &&
    period.end < today &&
    (checked.rollOverFrom === null || period.end >= checked.rollOverFrom) &&
    (lastStart === null || period.start < lastStart);
  const periods: PeriodWork[] = [];
  // A spread budget's days, from today or the period's first day (D31, D749).
  const daysOf = new Map<number, Pence[]>();
  bounds.forEach((period, i) => {
    const before = periods[i - 1];
    const rolledOver = before?.rollsOn === true ? before.left : 0;
    // Days taken lower on their own come off the week's or month's own amount (D749).
    const own = baseFor(period.start);
    const base = Math.max(0, own - (takenIn[i] as Pence));
    const amount = add(base, rolledOver, what);
    const spent = spentIn[i] as Pence;
    const left = Math.max(0, amount - spent);
    let perDay: Pence | null = null;
    if (budget.leaves === 'spread' && period.end >= today) {
      const firstDay = Math.max(today, period.start);
      // What's taken off the days still to come is shared out with the rest,
      // then comes off those days, so every other day leaves what it would.
      let toCome = 0;
      for (let day = firstDay; day <= period.end; day += 1) {
        toCome += lowered.days.get(day) ?? 0;
      }
      const cut = Math.min(toCome, own - base);
      const pool = Math.max(0, amount + cut - spent);
      const spread = spreadDays(pool, cut, firstDay, period.end, lowered.days);
      perDay = spread.perDay;
      daysOf.set(i, spread.amounts);
    }
    periods.push({
      ...period,
      base,
      rolledOver,
      amount,
      spent,
      left,
      perDay,
      takenOff: own - base,
      rollsOn: endsAndRolls(period),
    });
  });

  let currentIndex = periods.findIndex((period) => period.end >= today);
  if (currentIndex < 0) currentIndex = periods.length;

  const rows: BudgetRow[] = [];
  if (budget.leaves !== 'pay-later') {
    sorted.forEach((spend, i) => {
      rows.push({
        kind: 'spend',
        day: spend.spentOn,
        amount: spend.spend.amount,
        period: periodIndex(bounds, spend.spentOn),
        within: i,
        spend,
      });
    });
    const within = sorted.length;
    for (let i = currentIndex; i < periods.length; i += 1) {
      const period = periods[i] as PeriodWork;
      const firstDay = Math.max(today, period.start);
      if (budget.leaves === 'at-start') {
        if (period.left > 0 && firstDay <= to) {
          rows.push({
            kind: 'budget',
            day: firstDay,
            amount: period.left,
            period: i,
            within,
            spend: null,
          });
        }
        continue;
      }
      // Spread across the days (D31): equal amounts rounded down, the
      // pennies left over on the last day, and less on a day taken lower (D749).
      const amounts = daysOf.get(i) ?? [];
      for (let day = firstDay; day <= Math.min(period.end, to); day += 1) {
        const amount = amounts[day - firstDay] ?? 0;
        if (amount > 0) rows.push({ kind: 'budget', day, amount, period: i, within, spend: null });
      }
    }
  }

  const billIndex = new Map<Day, number>();
  periods.forEach((period, i) => {
    if (period.bill !== null) billIndex.set(period.bill, i);
  });
  const billEstimate = (billDay: Day): Pence => {
    const known = billIndex.get(billDay);
    if (known !== undefined) {
      const period = periods[known] as PeriodWork;
      // With roll-over, once the statement period has ended, what wasn't
      // spent has rolled into the next period, so this bill is what was
      // really spent (D147). Otherwise the budget, or more if more was spent (D32).
      return period.rollsOn ? period.spent : Math.max(period.amount, period.spent);
    }
    // A bill after the plan's last day: its period hasn't started by today,
    // so nothing has rolled over into it.
    let period = calendar.periodOf(addDays(billDay, -1));
    while (period.bill !== null && period.bill > billDay) {
      period = calendar.periodOf(addDays(period.start, -1));
    }
    let spent = 0;
    for (const spend of sorted) {
      if (spend.spentOn >= period.start && spend.spentOn <= period.end) {
        spent = add(spent, spend.spend.amount, what);
      }
    }
    return Math.max(amountFor(period.start), spent);
  };

  return { checked, pay, periods, currentIndex, rows, billEstimate };
}

/**
 * A pay-later budget's bills, as a series of its own (D32, D111): monthly on
 * the bill day from the bill for the budget's first period, to the bill for
 * its last. Its id is the budget's id, so a bill's tick and real amount are
 * found like any payment's, by that id and the bill's date. Null for the
 * other kinds of budget.
 */
export function billSeriesOf(checked: CheckedBudget): Series | null {
  const { budget, billDay } = checked;
  if (billDay === null) return null;
  const calendar = statementPeriods(billDay, checked.statementDay);
  const firstBill = calendar.periodOf(checked.startsOn).bill as Day;
  const lastBill = checked.endsOn === null ? null : (calendar.periodOf(checked.endsOn).bill as Day);
  return {
    id: budget.id,
    accountId: budget.accountId,
    name: budget.name,
    direction: 'out',
    amount: budget.amount,
    start: formatDate(firstBill),
    schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: billDay } },
    end: lastBill === null ? { kind: 'never' } : { kind: 'on', date: formatDate(lastBill) },
    // The bill keeps its date (D111).
    holidayRule: 'keep',
    // It pays for spending already done (D61, D79).
    type: 'bills',
    isEstimate: true,
    familyId: budget.id,
    familyCreatedAt: budget.createdAt,
  };
}

/** One budget as the plan gives it back (ARCHITECTURE.md 2.1, "Budgets"). */
export function budgetPlanOf(
  worked: WorkedBudget,
  billOf: (billDay: Day) => BudgetBill | null,
): BudgetPlan {
  const periods = worked.periods.slice(worked.currentIndex).map(
    (period): BudgetPeriod => ({
      start: formatDate(period.start),
      end: formatDate(period.end),
      base: period.base,
      rolledOver: period.rolledOver,
      amount: period.amount,
      spent: period.spent,
      left: period.left,
      perDay: period.perDay,
      bill: period.bill === null ? null : billOf(period.bill),
    }),
  );
  return {
    budget: worked.checked.budget,
    current: periods[0] ?? null,
    periods,
    followsPaydays: followsPaydays(worked.checked, worked.pay),
  };
}
