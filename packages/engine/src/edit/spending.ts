// "Take £40.00 off your spending money?" as one edit (step 4n, D682,
// D685): each payment of the type Spending money taken lower just this
// once, each week or month of a budget taken lower on its own, and each day
// of a budget spread across the days (step 4q-2, D749), saved together so
// one Undo takes all of it back (D87).

import { loweredOf, workOutBudget } from '../budgets/budgets.ts';
import type { CheckedBudget } from '../budgets/check.ts';
import { type Day, formatDate, parseDate } from '../dates/day.ts';
import { checkPenceNotNegative, type Pence } from '../money/pence.ts';
import type { PaymentChange } from '../schedule/types.ts';
import { budgetCalendar, budgetPayFor, recordNow } from './checks.ts';
import { type Context, changeOne, findPayment, refuse } from './context.ts';
import { changeWrite, clean } from './records.ts';
import type { EditCommand, SpendingCut } from './types.ts';

/** A budget's own amount for the period starting on `start`, before any week taken lower (D152). */
export function ownAmountFor(budget: CheckedBudget, start: Day): Pence {
  return budget.amountsBefore.find((one) => start <= one.until)?.amount ?? budget.budget.amount;
}

function lowerPayment(context: Context, cut: Extract<SpendingCut, { kind: 'payment' }>): void {
  const what = `Series ${cut.seriesId}`;
  if (context.checked.budgets.has(cut.seriesId)) {
    refuse('not-spending-money', `${what} is a budget's bills, not spending money.`);
  }
  const found = findPayment(context, cut);
  const { series } = found.prepared;
  if (series.type !== 'spending-money' || series.direction !== 'out') {
    refuse('not-spending-money', `${what} isn't spending money going out.`);
  }
  if (found.payment.skipped) {
    refuse(
      'already-removed',
      `${what}: the payment first due on ${found.originalDate} is removed.`,
    );
  }
  if (context.draft.tick(series.id, found.originalDate) !== null) {
    refuse('already-ticked', `${what}: the payment first due on ${found.originalDate} is ticked.`);
  }
  const amount = checkPenceNotNegative(cut.amount, `${what}: the amount`);
  if (amount > found.payment.amount) {
    refuse('not-lower', `${what}: the payment first due on ${found.originalDate} would go up.`);
  }
  // Worked out from another amount: it changed since, as on another phone (D685).
  if (cut.from !== undefined && cut.from !== found.payment.amount) {
    refuse(
      'not-lower',
      `${what}: the payment first due on ${found.originalDate} has changed since.`,
    );
  }
  changeOne(context, found, { amount });
}

function lowerBudgetWeek(context: Context, cut: Extract<SpendingCut, { kind: 'budget' }>): void {
  const id = cut.budgetId;
  const what = `Budget ${id}`;
  if (typeof id !== 'string' || id === '') refuse('bad-command', 'The cut needs its budget.');
  const budget =
    recordNow(context, 'budget', id) ?? refuse('unknown-budget', `${what} isn't in the plan.`);
  const checked = context.checked.budgets.get(id);
  if (checked === undefined) refuse('unknown-budget', `${what} isn't in the plan.`);
  if (budget.leaves === 'pay-later') {
    refuse('not-spending-money', `${what} is on a pay-later card, not spent from the account.`);
  }
  const day = parseDate(cut.periodStart, `${what}: the week's first day`);
  const calendar = budgetCalendar(context, checked);
  const period = calendar.periodOf(day);
  if (period.start !== day) {
    refuse('not-a-week', `${what}: no week or month of it starts on ${cut.periodStart}.`);
  }
  if (period.end < context.today) {
    refuse('week-ended', `${what}: the week or month from ${cut.periodStart} has ended.`);
  }
  const first = calendar.periodOf(checked.startsOn).start;
  const last = checked.endsOn === null ? null : calendar.periodOf(checked.endsOn).start;
  if (day < first || (last !== null && day > last)) {
    refuse('not-a-week', `${what} has no week or month from ${cut.periodStart}.`);
  }
  if (budget.leaves === 'spread') {
    // A spread budget comes down day by day (D749): changed on another phone
    // since the offer was worked out.
    refuse('not-a-week', `${what} is spread across the days, so it comes down by the day.`);
  }
  const own = ownAmountFor(checked, day);
  const kept = context.draft.change(id, cut.periodStart);
  const now = kept?.amount ?? own;
  const amount = checkPenceNotNegative(cut.amount, `${what}: the amount`);
  if (amount > now) {
    refuse('not-lower', `${what}: the week or month from ${cut.periodStart} would go up.`);
  }
  if (cut.from !== undefined && cut.from !== now) {
    refuse('not-lower', `${what}: the week or month from ${cut.periodStart} has changed since.`);
  }
  // What's spent stays spent: a week comes down at most to what's been spent
  // in it, less what rolled over into it, so what's left is never below
  // £0.00 (D682). A spend recorded since the offer was worked out is refused
  // here too, as the plan would move by less than the person was shown.
  const worked = workedNow(context, checked, period.end).periods.find((one) => one.start === day);
  // Days taken lower on their own come off it too (D749), as when a spread
  // budget became one that leaves all at the start.
  const takenOff = worked?.takenOff ?? 0;
  if (worked !== undefined && Math.max(0, amount - takenOff) + worked.rolledOver < worked.spent) {
    refuse('not-lower', `${what}: more is spent in the week or month from ${cut.periodStart}.`);
  }
  const change = clean<PaymentChange>({
    seriesId: id,
    originalDate: formatDate(day),
    amount: amount === own ? undefined : amount,
    takenOff: kept?.takenOff,
  });
  context.draft.set(
    changeWrite(id, formatDate(day), Object.keys(change).length > 2 ? change : null),
  );
}

/** A budget as the plan works it out now, from its stored records, to `to`. */
function workedNow(context: Context, checked: CheckedBudget, to: Day) {
  return workOutBudget(
    checked,
    context.checked.spends.get(checked.budget.id) ?? [],
    budgetPayFor(context, checked),
    context.today,
    to,
    loweredOf(checked, context.checked.changes.get(checked.budget.id)),
  );
}

/**
 * One day of a budget spread across the days, taken lower on its own (step
 * 4q-2, question 41, D749): the day leaves `amount` in place of what it
 * leaves now, and the budget's week or month that much less in all. What's
 * taken off is kept on the budget's one-off change for that day, added to
 * anything taken off it before, so the other days of the week or month go on
 * leaving what they did.
 */
function lowerBudgetDay(
  context: Context,
  cut: Extract<SpendingCut, { kind: 'budget-day' }>,
  takenInThisEdit: Map<string, Pence>,
): void {
  const id = cut.budgetId;
  const what = `Budget ${id}`;
  if (typeof id !== 'string' || id === '') refuse('bad-command', 'The cut needs its budget.');
  const budget =
    recordNow(context, 'budget', id) ?? refuse('unknown-budget', `${what} isn't in the plan.`);
  const checked = context.checked.budgets.get(id);
  if (checked === undefined) refuse('unknown-budget', `${what} isn't in the plan.`);
  if (budget.leaves === 'pay-later') {
    refuse('not-spending-money', `${what} is on a pay-later card, not spent from the account.`);
  }
  if (budget.leaves !== 'spread') {
    // Changed on another phone since the offer was worked out.
    refuse('not-a-week', `${what} leaves all at the start, so it comes down by the week.`);
  }
  const day = parseDate(cut.day, `${what}: the day`);
  if (day < context.today) refuse('day-gone', `${what}: ${cut.day} has gone.`);
  const calendar = budgetCalendar(context, checked);
  const period = calendar.periodOf(day);
  const first = calendar.periodOf(checked.startsOn).start;
  const last = checked.endsOn === null ? null : calendar.periodOf(checked.endsOn).start;
  if (period.start < first || (last !== null && period.start > last)) {
    refuse('not-a-week', `${what} has no week or month with ${cut.day} in it.`);
  }
  // What the day leaves now, as the plan has it.
  const worked = workedNow(context, checked, day);
  const now = worked.rows.find((row) => row.kind === 'budget' && row.day === day)?.amount ?? 0;
  const amount = checkPenceNotNegative(cut.amount, `${what}: the amount`);
  if (amount > now) refuse('not-lower', `${what}: ${cut.day} would go up.`);
  // Worked out from another amount: it changed since, as when a spend was
  // recorded or the budget changed on another phone (D685).
  if (cut.from !== undefined && cut.from !== now) {
    refuse('not-lower', `${what}: ${cut.day} has changed since.`);
  }
  if (amount === now) return;
  // Only the week's or month's own amount comes down, less what's taken off
  // it already, in this change too: what rolled over into it stays (D682).
  const key = `${id}|${formatDate(period.start)}`;
  const room =
    (worked.periods.find((one) => one.start === period.start)?.base ?? 0) -
    (takenInThisEdit.get(key) ?? 0);
  if (now - amount > room) {
    refuse('not-lower', `${what}: more would come off its week or month than its own amount.`);
  }
  takenInThisEdit.set(key, (takenInThisEdit.get(key) ?? 0) + now - amount);
  const kept = context.draft.change(id, cut.day);
  context.draft.set(
    changeWrite(
      id,
      formatDate(day),
      clean<PaymentChange>({
        seriesId: id,
        originalDate: formatDate(day),
        amount: kept?.amount,
        takenOff: (kept?.takenOff ?? 0) + now - amount,
      }),
    ),
  );
}

/**
 * Takes spending money lower (step 4n, D682): every cut in one edit. Each
 * piece is named once, and comes down only: a payment of the type Spending
 * money that isn't ticked or removed, or a week or month of a budget that
 * isn't on a pay-later card and hasn't ended.
 */
export function takeOffSpendingMoney(
  context: Context,
  command: Extract<EditCommand, { kind: 'take-off-spending-money' }>,
): void {
  const cuts = command.cuts;
  if (!Array.isArray(cuts) || cuts.length === 0) {
    refuse('bad-command', 'The command needs the spending money to take off.');
  }
  const seen = new Set<string>();
  const takenInThisEdit = new Map<string, Pence>();
  for (const cut of cuts) {
    if (cut === null || typeof cut !== 'object') {
      refuse('bad-command', 'Each cut must say what comes down.');
    }
    const key =
      cut.kind === 'payment'
        ? `payment|${cut.seriesId}|${cut.originalDate}`
        : cut.kind === 'budget'
          ? `budget|${cut.budgetId}|${cut.periodStart}`
          : `budget-day|${cut.budgetId}|${cut.day}`;
    if (seen.has(key)) refuse('bad-command', 'Each piece of spending money comes down once.');
    seen.add(key);
    if (cut.kind === 'payment') lowerPayment(context, cut);
    else if (cut.kind === 'budget') lowerBudgetWeek(context, cut);
    else if (cut.kind === 'budget-day') lowerBudgetDay(context, cut, takenInThisEdit);
    else refuse('bad-command', 'A cut is a payment, a week of a budget or a day of one.');
  }
}
