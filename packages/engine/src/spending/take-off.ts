// "Take £40.00 off your spending money?" (step 4n, Ideas 2, question 19,
// D681, D684): which spending money comes off, and what each week is left
// with. It comes off this week's spending money as far as it goes, then
// next week's, and so on, never below £0.00 in a week, and the person sees
// the result before anything is saved. Pure: "today" is passed in.

import { workOutPlan } from '../balance/plan.ts';
import type { AccountPlan, Plan, PlanInput, PlanRow } from '../balance/types.ts';
import { parseDate } from '../dates/day.ts';
import { type Moment, parseTime } from '../dates/time.ts';
import { editPlan } from '../edit/edit.ts';
import { applyWrites } from '../edit/records.ts';
import type { EditCommand, SpendingCut } from '../edit/types.ts';
import { EngineInputError } from '../errors.ts';
import { checkPence, type Pence } from '../money/pence.ts';
import { groupIntoPeriods } from '../periods/periods.ts';

/** One week (or month, or pay) whose spending money changes, before and after. */
export interface SpendingWeek {
  /** The plan period, "YYYY-MM-DD": from one main payday to the day before the next (D14). */
  readonly start: string;
  readonly end: string;
  /** Its place from today: 0 is the week with today in it, 1 the next, and so on. */
  readonly number: number;
  /** The week with today in it. */
  readonly current: boolean;
  /** Spending money still to leave in it from today: what Left to spend counts (D28). */
  readonly before: Pence;
  /** The same with the spending money taken off: never below £0.00. */
  readonly after: Pence;
}

/** How the plan's periods run, for the words: "This week", "This month", or by their dates. */
export type SpendingUnit = 'week' | 'month' | 'pay';

/** What "Take £40.00 off your spending money?" would do (D684). */
export interface SpendingOffer {
  readonly accountId: string;
  /** The amount asked for: how much less the bank shows. */
  readonly wanted: Pence;
  /**
   * What would come off: `wanted`, or all the spending money the plan has
   * from today when that's less. 0 when there's none the person can change.
   */
  readonly amount: Pence;
  /** Each week whose spending money changes, in order. */
  readonly weeks: readonly SpendingWeek[];
  readonly unit: SpendingUnit;
  /** The one change that does it (D685), or null when nothing would come off. */
  readonly command: Extract<EditCommand, { kind: 'take-off-spending-money' }> | null;
}

/** One piece of spending money that can come down: a payment, or one week or month of a budget. */
type Uncut<C> = C extends SpendingCut ? Omit<C, 'amount'> : never;

interface Piece {
  readonly cut: Uncut<SpendingCut>;
  /** Its amount now: the payment's, or the budget's own for that week. */
  readonly now: Pence;
  /** The most it can come down: all of a payment, or what's left of a budget's own amount that week. */
  readonly most: Pence;
  /** The day its money starts to leave the account. */
  readonly day: string;
  /** For the same-day order (D12): when its family or budget was made, then its name. */
  readonly made: Moment;
  /**
   * A day of a spread budget: its week or month, and the most all its days
   * can come down together, its own amount less what's taken off it already.
   * What rolled over into it stays (D682, D749).
   */
  readonly room?: { readonly key: string; readonly most: Pence };
  readonly name: string;
  readonly id: string;
}

/** Spending money still to leave the account from today (D28): budget rows, and unticked payments of the type Spending money. */
export function isSpendingMoney(row: PlanRow, today: string): boolean {
  if (row.date < today || row.atStart) return false;
  if (row.kind === 'budget') return true;
  return (
    row.kind === 'payment' &&
    row.flow === 'out' &&
    !row.ticked &&
    row.payment.type === 'spending-money'
  );
}

/** The later of two dates, "YYYY-MM-DD". */
function laterDate(a: string, b: string): string {
  return [a, b].sort()[1] as string;
}

function spendingBy(account: AccountPlan, plan: Plan): Map<string, Pence> {
  const totals = new Map<string, Pence>();
  const grouped = groupIntoPeriods(plan, 'pay').accounts.find(
    (one) => one.accountId === account.account.id,
  );
  for (const period of grouped?.periods ?? []) {
    let total = 0;
    for (const row of period.rows) {
      if (isSpendingMoney(row, plan.today)) total -= row.change;
    }
    totals.set(`${period.start}|${period.end}`, total);
  }
  return totals;
}

function accountOf(plan: Plan, accountId: string): AccountPlan {
  return (
    plan.accounts.find((one) => one.account.id === accountId) ??
    (() => {
      throw new EngineInputError('unknown-account', `Account ${accountId} isn't in the plan.`);
    })()
  );
}

/**
 * How the plan's periods run (D684): weeks, months, or neither. From the
 * main pay's own schedule, so a payday moved this once doesn't change it;
 * by calendar month with no main pay (D84); otherwise by the period's length.
 */
function unitOf(plan: Plan, input: PlanInput): SpendingUnit {
  const periods = groupIntoPeriods(plan, 'pay');
  if (periods.by === 'months') return 'month';
  if (plan.mainPay === 'irregular') return 'week';
  const main = input.series
    .filter((one) => one.familyId === input.mainPayFamilyId)
    .sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0))[0];
  if (main?.schedule.kind === 'weekly' && main.schedule.every === 1) return 'week';
  if (main?.schedule.kind === 'monthly' && main.schedule.every === 1) return 'month';
  const first = periods.accounts[0]?.periods[0];
  if (first !== undefined && parseDate(first.end) - parseDate(first.start) === 6) return 'week';
  return 'pay';
}

/**
 * Every piece of spending money in an account that can come down, from
 * today to the plan's last day, in the order its money leaves: unticked
 * payments of the type Spending money, each week or month of a budget that
 * leaves all at the start (D684), and each day of a budget spread across the
 * days, as its money leaves day by day (step 4q-2, question 41, D749). A
 * pay-later card's budget isn't spent from the account. `leaveOut` names
 * series and budgets the person can't change, such as shared ones for
 * someone who can view only (D686).
 */
function piecesOf(
  plan: Plan,
  input: PlanInput,
  accountId: string,
  leaveOut: ReadonlySet<string>,
): Piece[] {
  const account = accountOf(plan, accountId);
  const seriesById = new Map(input.series.map((one) => [one.id, one]));
  const budgetsById = new Map(plan.budgets.map((one) => [one.budget.id, one]));
  const pieces: Piece[] = [];
  for (const row of account.rows) {
    if (row.kind === 'budget' && isSpendingMoney(row, plan.today)) {
      // A day of a budget spread across the days (D749).
      const worked = budgetsById.get(row.budgetId ?? '');
      const budget = worked?.budget;
      if (budget?.leaves !== 'spread' || leaveOut.has(budget.id)) continue;
      const period = worked?.periods.find((one) => one.start <= row.date && row.date <= one.end);
      if (period === undefined) continue;
      pieces.push({
        cut: { kind: 'budget-day', budgetId: budget.id, day: row.date },
        now: -row.change,
        most: -row.change,
        day: row.date,
        made: parseTime(budget.createdAt),
        room: { key: `${budget.id}|${period.start}`, most: period.base },
        name: budget.name,
        id: budget.id,
      });
      continue;
    }
    if (row.kind !== 'payment' || !isSpendingMoney(row, plan.today)) continue;
    const series = seriesById.get(row.payment.seriesId);
    if (series === undefined || leaveOut.has(series.id)) continue;
    pieces.push({
      cut: { kind: 'payment', seriesId: series.id, originalDate: row.payment.originalDate },
      now: row.payment.amount,
      most: row.payment.amount,
      day: row.date,
      made: parseTime(series.familyCreatedAt),
      name: series.name,
      id: series.id,
    });
  }
  const changes = new Map(
    (input.changes ?? []).map((one) => [`${one.seriesId}|${one.originalDate}`, one]),
  );
  for (const one of plan.budgets) {
    const { budget } = one;
    if (budget.accountId !== accountId || budget.leaves !== 'at-start') continue;
    if (leaveOut.has(budget.id)) continue;
    for (const period of one.periods) {
      if (period.start > plan.to) continue;
      const most = Math.min(period.left, period.base);
      // The week's own amount: as it was taken lower, or the budget's (D152).
      const own =
        changes.get(`${budget.id}|${period.start}`)?.amount ??
        budget.amountsBefore?.find((before) => period.start <= before.until)?.amount ??
        budget.amount;
      pieces.push({
        cut: { kind: 'budget', budgetId: budget.id, periodStart: period.start },
        now: own,
        most,
        day: laterDate(period.start, plan.today),
        made: parseTime(budget.createdAt),
        name: budget.name,
        id: budget.id,
      });
    }
  }
  return pieces
    .filter((piece) => piece.most > 0)
    .sort(
      (a, b) =>
        (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) ||
        (a.made < b.made ? -1 : a.made > b.made ? 1 : 0) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
}

/**
 * What taking `wanted` off an account's spending money would do (D684):
 * its spending money from today, in the order it leaves the account, comes
 * down as far as each piece goes, never below £0.00, until `wanted` is
 * covered or there's none left the person can change. Gives the one change
 * that does it, and each week's spending money before and after, from the
 * plan worked out again with it. Nothing is saved.
 *
 * `input.to` is how far ahead it looks: the app uses Home's 12 months (D178).
 */
export function spendingMoneyOffer(
  input: PlanInput,
  accountId: string,
  wanted: Pence,
  leaveOut: ReadonlySet<string> = new Set(),
): SpendingOffer {
  if (checkPence(wanted, 'The amount to take off') <= 0) {
    throw new EngineInputError('bad-amount', 'The amount to take off must be above zero.');
  }
  const plan = workOutPlan(input);
  const unit = unitOf(plan, input);
  let left = wanted;
  const cuts: SpendingCut[] = [];
  // What each spread budget's week or month can still come down by (D749).
  const rooms = new Map<string, Pence>();
  for (const piece of piecesOf(plan, input, accountId, leaveOut)) {
    if (left === 0) break;
    let take = Math.min(left, piece.most);
    if (piece.room !== undefined) {
      const room = rooms.get(piece.room.key) ?? piece.room.most;
      take = Math.min(take, room);
      rooms.set(piece.room.key, room - take);
    }
    if (take === 0) continue;
    left -= take;
    // With the amount it's worked out from, so it's refused if that changes first (D685).
    cuts.push({ ...piece.cut, amount: piece.now - take, from: piece.now } as SpendingCut);
  }
  const amount = wanted - left;
  if (cuts.length === 0) {
    return { accountId, wanted, amount: 0, weeks: [], unit, command: null };
  }
  const command: Extract<EditCommand, { kind: 'take-off-spending-money' }> = {
    kind: 'take-off-spending-money',
    cuts,
  };
  const edit = editPlan(input, command);
  const after = workOutPlan(applyWrites(input, edit.writes));
  const beforeTotals = spendingBy(accountOf(plan, accountId), plan);
  const afterTotals = spendingBy(accountOf(after, accountId), after);
  const weeks: SpendingWeek[] = [];
  let number = 0;
  for (const [key, before] of beforeTotals) {
    const now = afterTotals.get(key) ?? before;
    const [start, end] = key.split('|') as [string, string];
    if (now !== before) {
      weeks.push({
        start,
        end,
        number,
        current: start <= plan.today && plan.today <= end,
        before,
        after: now,
      });
    }
    number += 1;
  }
  return { accountId, wanted, amount, weeks, unit, command };
}
