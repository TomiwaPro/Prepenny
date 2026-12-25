// When a payment to a card or a loan ends (step 5b-5, D862 to D865). It
// ends by itself when the debt is paid off, so the payment sheet, the Debts
// tab's Add a debt and setup's Debts step say how many payments, the last
// one and when it's paid off, in place of asking "When it ends". The
// engine works it out (debtEnd) from the plan with the payment in it, as it
// would be saved, the same way the plan and the Debts tab do.

import {
  type BankHolidayLookup,
  type Debt,
  type DebtEnd,
  debtEnd,
  type EditCommand,
  EngineInputError,
  endsByItself,
  type NewSeries,
  type PlanRecords,
  type Series,
} from '@prepenny/engine';
import { strings } from '../strings/en-GB.ts';
import { formatDay } from './dates.ts';
import { formatIn, formatMoney } from './money.ts';

const t = strings.debtEnd;

/** The records the end is worked out from. */
export type EndRecords = Pick<PlanRecords, 'debts' | 'series' | 'changes' | 'ticks' | 'budgets'>;

/** Whether the payments to a debt in the plan end by themselves (D862): a card with a limit or a loan. */
export function debtEndsByItself(records: EndRecords, debtId: string): boolean {
  const debt = (records.debts ?? []).find((one) => one.id === debtId);
  if (debt === undefined) return false;
  return endsByItself(debt, { series: records.series, budgets: records.budgets ?? [] });
}

/** A payment not saved yet, as it would be saved: its own family, made now. */
export function draftSeries(series: NewSeries & { readonly id: string }, madeAt: string): Series {
  return { ...series, familyId: series.id, familyCreatedAt: madeAt } as Series;
}

/**
 * When a payment to a debt ends, with the payment and the debt as they
 * would be saved: `debt` is a new debt, or one changed, and `series` the
 * payment, new or changed. Null when it can't be worked out yet, as when
 * a box still has a mistake the engine refuses.
 */
export function previewEnd(
  records: EndRecords,
  holidays: BankHolidayLookup,
  today: string,
  draft: { readonly debt?: Debt; readonly series: Series },
): DebtEnd | null {
  const debtId = draft.series.debtId;
  if (debtId === undefined) return null;
  const debts = (records.debts ?? []).filter((one) => one.id !== draft.debt?.id);
  const series = records.series.filter((one) => one.id !== draft.series.id);
  try {
    return debtEnd({
      debts: draft.debt === undefined ? debts : [...debts, draft.debt],
      series: [...series, draft.series],
      changes: records.changes ?? [],
      ticks: records.ticks ?? [],
      budgets: records.budgets ?? [],
      holidays,
      today,
      debtId,
      familyId: draft.series.familyId,
    });
  } catch (error) {
    // A draft the engine refuses has no end to say yet: its boxes say why on Save.
    if (error instanceof EngineInputError) return null;
    throw error;
  }
}

/**
 * The words for when a payment ends (D862, D864): "4 payments, last on Fri
 * 26 Mar. Then Car loan is paid off." Null when there's nothing to say, as
 * for a pay-later purchase, which says when it ends itself.
 */
export function endWords(
  end: DebtEnd | null,
  debt: { readonly name: string; readonly currency: string },
  today: string,
): string | null {
  if (end === null || !end.endsByItself) return null;
  const typed = debt.name.trim();
  const name = typed === '' ? t.thisDebt : typed;
  const start = typed === '' ? t.thisDebtStart : typed;
  const day = (date: string) => formatDay(date, today);
  const estimate = end.withInterest ? t.withInterest : end.isEstimate ? t.estimate : null;
  const words: string[] = [];
  if (end.never === 'interest') words.push(t.neverInterest(name));
  else if (end.never === 'too-long') words.push(t.neverTooLong(name));
  else if (end.last === null) {
    if (end.paidOffOn === null) return null;
    words.push(
      end.paidOffOn <= today ? t.alreadyPaidOff(start) : t.notNeeded(start, day(end.paidOffOn)),
    );
  } else {
    const last = end.last;
    words.push(
      last.isLess
        ? t.paymentsLess(end.payments, formatMoney(last.amount), day(last.date))
        : t.payments(end.payments, day(last.date)),
    );
    if (end.paidOffByLast) words.push(t.thenPaidOff(name));
    else if (end.paidOffOn !== null) words.push(t.paidOffOn(start, day(end.paidOffOn)));
    else if (end.leftAfterLast !== null) {
      words.push(t.leftAfter(formatIn(end.leftAfterLast, debt.currency), name));
    }
  }
  if (estimate !== null && end.never === null) words.push(estimate);
  return words.join(' ');
}

/**
 * The line after the end's words for a card or a loan with no rate saved
 * (D869), as no interest is counted: pointing to its rate box where it's
 * above, or else to the Debts tab. Null once a rate is typed, and for a
 * pay-later debt, which has no rate (D868).
 */
export function noRateWords(
  debt: Pick<Debt, 'kind' | 'interestRate'>,
  where: 'box-above' | 'debts-tab',
): string | null {
  if (debt.kind === 'pay-later' || debt.interestRate !== undefined) return null;
  return where === 'box-above' ? t.noRateAbove : t.noRate;
}

/** The new debt the commands would add, or null. */
export function newDebtOf(commands: readonly EditCommand[]): Debt | null {
  for (const command of commands) if (command.kind === 'add-debt') return command.debt;
  return null;
}

/**
 * The words for a new debt and its payment, from the commands that would
 * add them (setup's Debts step, the Debts tab's Add a debt), with the name
 * as typed: "this debt" until there is one. Null when the commands don't
 * add both yet.
 */
export function newDebtEndWords(
  records: EndRecords,
  holidays: BankHolidayLookup,
  today: string,
  commands: readonly EditCommand[],
  madeAt: string,
  name: string,
): string | null {
  let debt: Debt | null = null;
  let series: Series | null = null;
  for (const command of commands) {
    if (command.kind === 'add-debt') debt = command.debt;
    if (command.kind === 'add-payment') series = draftSeries(command.series, madeAt);
  }
  if (debt === null || series === null) return null;
  const end = previewEnd(records, holidays, today, { debt, series });
  return endWords(end, { name, currency: debt.currency }, today);
}
