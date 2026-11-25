// "Your bank shows £40.00 less than PrePenny expected since Sun 25 Oct."
// and "Take £40.00 off your spending money?" (step 4n, Ideas 2, question 19,
// D681 to D686): what Update balance shows once a balance is saved, worked
// out in the background worker from the engine's own sums. Only figures and
// ids cross; the words are put together on the screen.

import {
  balanceDifference,
  type EditCommand,
  EngineInputError,
  type Pence,
  type PlanRecords,
  type SpendingUnit,
  type SpendingWeek,
  spendingMoneyOffer,
} from '@prepenny/engine';
import { editInputOf, HOME_MONTHS_AHEAD, planLookAhead } from './plan-input.ts';

/** What taking it off spending money would do, before anything is saved (D684). */
export interface SpendingOfferView {
  /** What would come off: the difference, or all the spending money there is when that's less. */
  readonly amount: Pence;
  /** How much less the bank shows. */
  readonly wanted: Pence;
  readonly unit: SpendingUnit;
  /** Each week whose spending money changes, in order: "This week: £14.00 instead of £54.00." */
  readonly weeks: readonly SpendingWeek[];
  /** The one change that does it (D685). */
  readonly command: Extract<EditCommand, { kind: 'take-off-spending-money' }>;
}

/** What a saved balance update changed (D683), and the offer when the bank shows less. */
export interface BankShowsView {
  readonly accountId: string;
  /** What the bank shows minus what PrePenny expected: below zero is less. */
  readonly difference: Pence;
  /** The balance update before it: "since Sun 25 Oct", or its time when it was today. */
  readonly since: { readonly checkedOn: string; readonly checkedAt: string };
  /**
   * Null when the bank shows the same or more, or when there's no spending
   * money this person can change (D686): they see the words but no offer.
   */
  readonly offer: SpendingOfferView | null;
}

/**
 * What balance update `updateId` changed, against the one before it, and
 * what taking it off spending money would do, looking as far ahead as Home
 * (D178). `leaveOut` names series and budgets this person can't change,
 * such as shared ones for someone who can view only (D686). Null for an
 * account's first balance, or an update that isn't its account's latest.
 */
export function workOutBankShows(
  records: PlanRecords,
  today: string,
  updateId: string,
  leaveOut: readonly string[],
): BankShowsView | null {
  const input = editInputOf(records, today);
  const found = balanceDifference(input, updateId);
  if (found === null) return null;
  const view = {
    accountId: found.accountId,
    difference: found.difference,
    since: found.since,
  };
  if (found.difference >= 0) return { ...view, offer: null };
  let offer: ReturnType<typeof spendingMoneyOffer>;
  try {
    offer = spendingMoneyOffer(
      { ...input, to: planLookAhead(today, HOME_MONTHS_AHEAD) },
      found.accountId,
      -found.difference,
      new Set(leaveOut),
    );
  } catch (error) {
    // The words still say what the bank shows; only the offer is left out.
    if (error instanceof EngineInputError) return { ...view, offer: null };
    throw error;
  }
  return {
    ...view,
    offer:
      offer.command === null
        ? null
        : {
            amount: offer.amount,
            wanted: offer.wanted,
            unit: offer.unit,
            weeks: offer.weeks,
            command: offer.command,
          },
  };
}

/**
 * Whether Update balance's last step will say what the bank shows against
 * what PrePenny expected (D683): when the balance made `now` is later than
 * the account's latest, which it always is unless this phone's clock was
 * fast when that one was made (PLAN.md, later phases, item 105). Step 2
 * leaves out its own "That's £4.53 less." when it will (D688). `now` is the
 * clock the balance is saved by, so the two agree.
 */
export function lastStepCompares(latestCheckedAt: string, now: string): boolean {
  return Date.parse(now) > Date.parse(latestCheckedAt);
}

/** What this phone knows about who can change what in a shared plan (D686). */
export interface WhoCanChange {
  /** "Can view only": nothing shared can change (D51, D292). */
  readonly viewOnly: boolean;
  readonly sharedAccounts: ReadonlySet<string>;
  /** Payments locked to someone else, such as "From Jess" (D16). */
  readonly lockedTo: ReadonlyMap<string, string>;
}

/**
 * The series and budgets this person can't change (D686): for someone who
 * can view only, everything in a shared account; for anyone, a payment
 * locked to someone else. Their own private ones are always theirs (D302).
 * Empty for a plan nobody shares.
 */
export function cannotChange(records: PlanRecords, who: WhoCanChange | null): string[] {
  if (who === null) return [];
  const ids: string[] = [];
  for (const series of records.series) {
    if (who.lockedTo.has(series.id)) ids.push(series.id);
    else if (who.viewOnly && who.sharedAccounts.has(series.accountId)) ids.push(series.id);
  }
  for (const budget of records.budgets ?? []) {
    if (who.viewOnly && who.sharedAccounts.has(budget.accountId)) ids.push(budget.id);
  }
  return ids;
}

/** Which week a line is about, as the words say it: "This week", "Next week", "Week from Fri 20 Nov". */
export type WeekName =
  | { readonly kind: 'this-week' | 'next-week' | 'this-month' | 'next-month' }
  | { readonly kind: 'week-from' | 'month-from'; readonly start: string }
  | { readonly kind: 'until'; readonly end: string }
  | { readonly kind: 'from-to'; readonly start: string; readonly end: string };

/**
 * How a week is named (D684): by the week or month for pay that comes every
 * week or every month, otherwise by its dates.
 */
export function weekName(unit: SpendingUnit, week: SpendingWeek): WeekName {
  if (unit === 'week') {
    if (week.number === 0) return { kind: 'this-week' };
    if (week.number === 1) return { kind: 'next-week' };
    return { kind: 'week-from', start: week.start };
  }
  if (unit === 'month') {
    if (week.number === 0) return { kind: 'this-month' };
    if (week.number === 1) return { kind: 'next-month' };
    return { kind: 'month-from', start: week.start };
  }
  return week.number === 0
    ? { kind: 'until', end: week.end }
    : { kind: 'from-to', start: week.start, end: week.end };
}
