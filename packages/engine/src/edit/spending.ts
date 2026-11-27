// "Take £40.00 off your spending money?" as one edit (step 4n, D682,
// D685): each payment of the type Spending money taken lower just this
// once, and each week or month of a budget taken lower on its own, saved
// together so one Undo takes all of it back (D87).

import { loweredWeeksOf, workOutBudget } from '../budgets/budgets.ts';
import type { CheckedBudget } from '../budgets/check.ts';
import { type Day, formatDate, parseDate } from '../dates/day.ts';
import { checkPenceNotNegative, type Pence } from '../money/pence.ts';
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
  const worked = workOutBudget(
    checked,
    context.checked.spends.get(id) ?? [],
    budgetPayFor(context, checked),
    context.today,
    period.end,
    loweredWeeksOf(checked, context.checked.changes.get(id)),
  ).periods.find((one) => one.start === day);
  if (worked !== undefined && amount + worked.rolledOver < worked.spent) {
    refuse('not-lower', `${what}: more is spent in the week or month from ${cut.periodStart}.`);
  }
  context.draft.set(
    changeWrite(
      id,
      formatDate(day),
      amount === own ? null : clean({ seriesId: id, originalDate: formatDate(day), amount }),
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
  for (const cut of cuts) {
    if (cut === null || typeof cut !== 'object') {
      refuse('bad-command', 'Each cut must say what comes down.');
    }
    const key =
      cut.kind === 'payment'
        ? `payment|${cut.seriesId}|${cut.originalDate}`
        : `budget|${cut.budgetId}|${cut.periodStart}`;
    if (seen.has(key)) refuse('bad-command', 'Each piece of spending money comes down once.');
    seen.add(key);
    if (cut.kind === 'payment') lowerPayment(context, cut);
    else if (cut.kind === 'budget') lowerBudgetWeek(context, cut);
    else refuse('bad-command', 'A cut is a payment or a week of a budget.');
  }
}
