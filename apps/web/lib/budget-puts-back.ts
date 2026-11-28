// What saving a budget's usual amount puts back (the owner's answer on D755,
// D757): each week or month, from the one with today in it, that was taken
// lower on its own (D682, D749), and how much. Change this budget says so
// before saving: "£40.00 was taken off this week's Food. Saving puts it back."
//
// It's worked out by making the change on a copy of the plan and comparing
// each week's or month's own amount, so the line says exactly what saving
// does (D685). Nothing taken off, nothing to say.

import {
  addDays,
  applyWrites,
  type BudgetEvery,
  EngineInputError,
  editPlan,
  formatDate,
  type Pence,
  type PlanRecords,
  parseDate,
} from '@prepenny/engine';
import { strings } from '../strings/en-GB.ts';
import { formatDay } from './dates.ts';
import { formatMoney } from './money.ts';
import { budgetsLookAhead } from './money-views.ts';
import { editInputOf, workOutPlanTo } from './plan-input.ts';

/** One week or month that saving the usual amount puts money back into. */
export interface PutBack {
  /** The week or month with today in it, the one after, or a later one. */
  readonly when: 'this' | 'next' | 'from';
  readonly start: string;
  readonly amount: Pence;
}

export interface PutsBack {
  readonly every: BudgetEvery;
  readonly weeks: readonly PutBack[];
  readonly total: Pence;
}

/**
 * What saving this budget's usual amount puts back, or null when nothing
 * was taken off it from this week or month on.
 */
export function whatSavingPutsBack(
  records: PlanRecords,
  today: string,
  budgetId: string,
): PutsBack | null {
  const budget = (records.budgets ?? []).find((one) => one.id === budgetId);
  if (budget === undefined || budget.leaves === 'pay-later') return null;
  // A budget's own changes are kept under its id (D682).
  const lowered = (records.changes ?? []).filter((one) => one.seriesId === budgetId);
  if (lowered.length === 0) return null;
  let after: PlanRecords;
  try {
    const edit = editPlan(editInputOf(records, today), {
      kind: 'change-budget',
      budgetId,
      edits: { amount: budget.amount },
    });
    if (edit.writes.length === 0) return null;
    after = applyWrites(records, edit.writes);
  } catch (error) {
    // Refused, so saving changes nothing.
    if (error instanceof EngineInputError) return null;
    throw error;
  }
  // Far enough ahead for the last week or month taken lower.
  let to = budgetsLookAhead(records, today);
  for (const one of lowered) {
    const past = formatDate(addDays(parseDate(one.originalDate), 62));
    if (past > to) to = past;
  }
  const periodsOf = (one: PlanRecords) =>
    workOutPlanTo(one, today, to).budgets.find((plan) => plan.budget.id === budgetId)?.periods ??
    [];
  const now = new Map(periodsOf(records).map((period) => [period.start, period.base]));
  const periods = periodsOf(after);
  const thisOne = periods.findIndex((period) => period.start <= today && today <= period.end);
  const weeks: PutBack[] = [];
  periods.forEach((period, index) => {
    const amount = period.base - (now.get(period.start) ?? period.base);
    if (amount <= 0) return;
    const when =
      thisOne < 0 ? 'from' : index === thisOne ? 'this' : index === thisOne + 1 ? 'next' : 'from';
    weeks.push({ when, start: period.start, amount });
  });
  if (weeks.length === 0) return null;
  return {
    every: budget.every,
    weeks,
    total: weeks.reduce((sum, one) => sum + one.amount, 0),
  };
}

/**
 * Change this budget's line before saving: "£40.00 was taken off this week's
 * Food. Saving puts it back.", or with more than one week or month, each and
 * the total: "£60.00 was taken off Food: £40.00 this week and £20.00 next
 * week. Saving puts it all back." (D757).
 */
export function putsBackLine(back: PutsBack, name: string, today: string): string {
  const t = strings.budgetSheet.putsBack;
  const week = back.every === 'week';
  const when = (one: PutBack) =>
    one.when === 'this'
      ? week
        ? t.thisWeek
        : t.thisMonth
      : one.when === 'next'
        ? week
          ? t.nextWeek
          : t.nextMonth
        : week
          ? t.weekFrom(formatDay(one.start, today))
          : t.monthFrom(formatDay(one.start, today));
  const [only] = back.weeks;
  if (back.weeks.length === 1 && only !== undefined) {
    const amount = formatMoney(only.amount);
    if (only.when === 'from') return t.oneLater(amount, name, when(only));
    const whose =
      only.when === 'this'
        ? week
          ? t.thisWeeks
          : t.thisMonths
        : week
          ? t.nextWeeks
          : t.nextMonths;
    return t.one(amount, whose, name);
  }
  return t.many(
    formatMoney(back.total),
    name,
    back.weeks.map((one) => t.each(formatMoney(one.amount), when(one))),
  );
}
