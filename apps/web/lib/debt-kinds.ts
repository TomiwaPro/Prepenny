// The three kinds of debt people choose from, by how it's paid back (step
// 5b-4, D856): "Card with a limit", "Pay later" and "Loan or something else",
// the same in setup's Debts step and the Debts tab's Add a debt.
//
// Each is kept as one of the engine's kinds, so no figure changes:
//
// - "Card with a limit" is a credit card: a bank's, or a pay-later company's
//   such as Klarna Card, with "Which company?" to put it in that company's
//   group. A pay-later card made before is one too, kept as it was: one with
//   a limit, a budget on it, or a payment that never ends (D851).
// - "Pay later" is a pay-later purchase, typed as its payments (D843), or a
//   pay-later debt made before step 5b-3 that isn't a card, such as sofa
//   finance paid in set payments.
// - "Loan or something else" is a loan. A loan, an overdraft or money owed to
//   a person made before is one too, kept as it was.

import { type Debt, type DebtKind, isCard, type PlanRecords, type Series } from '@prepenny/engine';
import { strings } from '../strings/en-GB.ts';

export const KIND_CHOICES = ['card', 'pay-later', 'loan'] as const;
export type KindChoice = (typeof KIND_CHOICES)[number];

/** Which of the three a debt is, from how it's kept. */
export function kindChoiceOf(
  debt: Debt,
  records: Pick<PlanRecords, 'series' | 'budgets'>,
): KindChoice {
  if (debt.kind === 'pay-later') return payLaterCard(debt, records) ? 'card' : 'pay-later';
  return isCard(debt.kind) ? 'card' : 'loan';
}

/** A pay-later card, as D851 tells it from a purchase: a limit, a budget on it, or a payment that never ends. */
function payLaterCard(debt: Debt, records: Pick<PlanRecords, 'series' | 'budgets'>): boolean {
  if (debt.limit !== undefined) return true;
  if ((records.budgets ?? []).some((budget) => budget.cardId === debt.id)) return true;
  return records.series.some((one) => one.debtId === debt.id && !ends(one));
}

/** A series that ends: once, on chosen dates, or with an end. */
const ends = (series: Series) =>
  series.schedule.kind === 'once' ||
  series.schedule.kind === 'dates' ||
  series.end.kind !== 'never';

/** A debt being changed: its kind as it's kept, and which of the three that is. */
export interface KindWas {
  readonly kind: DebtKind;
  readonly choice: KindChoice;
}

/**
 * The engine's kind for a choice. A debt being changed keeps its own kind
 * while it's still that choice, so a pay-later card stays one and an
 * overdraft stays one; a new one, or one changed to another choice, is a
 * credit card, a pay-later purchase or a loan.
 */
export function engineKindOf(choice: KindChoice, was?: KindWas): DebtKind {
  if (was !== undefined && was.choice === choice) return was.kind;
  if (choice === 'card') return 'credit-card';
  return choice === 'pay-later' ? 'pay-later' : 'loan';
}

/**
 * The choices a debt being changed can move to: a pay-later purchase can
 * become a card or a loan, but a card or a loan isn't typed as a
 * purchase's payments, so it can't become one here (D856).
 */
export function kindsToChange(was: KindWas): readonly KindChoice[] {
  return was.choice === 'pay-later' ? KIND_CHOICES : ['card', 'loan'];
}

/** The choice's words, and the line under them. */
export function kindWords(choice: KindChoice): { readonly label: string; readonly hint: string } {
  return strings.setup.debts.kinds[choice];
}

/** The three choices, each with the line under it, for a choice list. */
export function kindOptions(
  only: readonly KindChoice[] = KIND_CHOICES,
): { readonly value: KindChoice; readonly label: string; readonly hint: string }[] {
  return only.map((value) => ({ value, ...kindWords(value) }));
}
