// A pay-later purchase as edits (step 5b-3, D843 to D848). The app saves
// these as one edit, so one Undo takes all of it back (D87). Built here, so
// the app and the tests use the same rules. Pure: "today" comes with the
// records, and every id and time is passed in. The engine makes no ids.

import { addMonths, formatDate, parseDate } from '../dates/day.ts';
import { workOutDebts } from '../debts/debts.ts';
import { type PayLaterInput, type PayLaterPlan, payLaterPlan } from '../debts/pay-later.ts';
import { EngineInputError } from '../errors.ts';
import { workOutPayments } from '../schedule/payments.ts';
import type { Payment } from '../schedule/types.ts';
import type { EditCommand, EditInput, NewSeries, PaymentRef } from './types.ts';

/** A purchase's payments, as typed: everything in `PayLaterInput` but today. */
export type PurchasePayments = Omit<PayLaterInput, 'today'>;

/** What both edits need: the payments and where they come from. */
interface PurchaseParts {
  /** The id for the purchase's payments. */
  readonly seriesId: string;
  /** The account the payments leave. */
  readonly accountId: string;
  /** What each payment is called on Coming up and the payday card. The app words it. */
  readonly paymentName: string;
  readonly payments: PurchasePayments;
  /** When it was typed in, a UTC time: the debt's balance time, and the payments' place in the day (D12). */
  readonly madeAt: string;
}

/** A new purchase (step 5b-3): the debt, then its payments. */
export interface NewPurchase extends PurchaseParts {
  readonly debtId: string;
  /** What was bought: "Temu". */
  readonly name: string;
  /** Klarna, Clearpay, PayPal or another the person types (D847). */
  readonly company: string;
}

/** New payments for a pay-later debt (step 5b-3, D848). */
export interface ChangedPurchase extends PurchaseParts {
  readonly debtId: string;
  /** Its company, when it's new or changed (D847). Left out, it stays as it is. */
  readonly company?: string;
  /**
   * Its linked payments from today or earlier that aren't ticked, which the
   * person ticks as paid, as in Update from statement (D62). Any left
   * unticked are taken off: the payments typed are all that's left.
   */
  readonly ticks: readonly PaymentRef[];
}

/** How far after today, or the debt's last tick, to look for its next payment. */
const LOOK_FOR_NEXT_YEARS = 5;

function refuse(code: string, message: string): never {
  throw new EngineInputError(code, message);
}

/** The purchase's payments, as a series linked to its debt. */
function seriesOf(parts: PurchaseParts, debtId: string, plan: PayLaterPlan): NewSeries {
  return {
    id: parts.seriesId,
    accountId: parts.accountId,
    name: parts.paymentName,
    direction: 'out',
    amount: parts.payments.amount,
    ...(plan.lastAmount === null ? {} : { lastAmount: plan.lastAmount }),
    start: plan.start,
    schedule: plan.schedule,
    end: plan.end,
    // A pay-later payment keeps its date (D231, D804).
    holidayRule: 'keep',
    type: 'debt',
    isEstimate: false,
    debtId,
  };
}

/** Adds the payments, and moves the last one onto its date when it's off the pattern (D844). */
function paymentCommands(parts: PurchaseParts, debtId: string, plan: PayLaterPlan): EditCommand[] {
  const commands: EditCommand[] = [
    { kind: 'add-payment', series: seriesOf(parts, debtId, plan), madeAt: parts.madeAt },
  ];
  if (plan.lastMovedFrom !== null && plan.paidOffOn !== null) {
    commands.push({
      kind: 'move',
      seriesId: parts.seriesId,
      originalDate: plan.lastMovedFrom,
      date: plan.paidOffOn,
    });
  }
  return commands;
}

/**
 * The edits for a new pay-later purchase (step 5b-3, D843 to D847). What's
 * owed is every payment added up, from today, and it started at that too:
 * nobody types it. A purchase whose last payment has gone is refused, as
 * there's nothing left to pay.
 */
export function addPurchase(today: string, purchase: NewPurchase): EditCommand[] {
  const plan = payLaterPlan({ ...purchase.payments, today });
  if (plan.finished) {
    refuse('purchase-finished', 'The last payment is before today, so nothing is left to pay.');
  }
  return [
    {
      kind: 'add-debt',
      debt: {
        id: purchase.debtId,
        name: purchase.name,
        kind: 'pay-later',
        currency: 'GBP',
        balance: plan.left,
        balanceOn: formatDate(parseDate(today, 'today')),
        balanceAt: purchase.madeAt,
        startingBalance: plan.left,
        company: purchase.company,
      },
    },
    ...paymentCommands(purchase, purchase.debtId, plan),
  ];
}

const keyOf = (one: PaymentRef) => `${one.seriesId} ${one.originalDate}`;

/** What's been paid off a debt so far, as Debts shows it today. */
function paidSoFarOf(records: EditInput, debtId: string): number {
  const plan = workOutDebts({
    debts: records.debts ?? [],
    series: records.series,
    changes: records.changes ?? [],
    ticks: records.ticks ?? [],
    budgets: records.budgets ?? [],
    spends: records.spends ?? [],
    holidays: records.holidays,
    today: records.today,
    to: records.today,
  });
  const found = plan.debts.find((one) => one.debt.id === debtId);
  if (found === undefined) refuse('unknown-debt', `Debt ${debtId} isn't in the plan.`);
  return found.paidSoFar;
}

/**
 * The edits that give a pay-later debt new payments, typed as a purchase
 * (step 5b-3, D848). This is how a pay-later debt made before step 5b-3
 * changes into the new form, and how a purchase's payments change later.
 *
 * - Nothing paid is lost: the debt keeps its id, name and every ticked
 *   payment, so what's been paid so far stays, with any payment ticked now
 *   added to it. What it started at becomes what's been paid so far and
 *   what's left, so Debts never says something was paid when the new
 *   payments only add up to less (D848). A plan whose last payment has gone
 *   has been paid in full: what it started at stays. Its company is set or
 *   changed only when one is given.
 * - What's owed becomes every new payment added up, from today, as an
 *   update from statement, with any of its earlier payments the person
 *   ticks now inside it (D62, D103). One Undo takes all of it back.
 * - Every linked payment that isn't ticked is taken off: from the first one
 *   after its last ticked payment, the rest of its series ends (D92), and
 *   any before that are removed one by one (D4).
 * - The new payments are added, linked to the debt. When its last payment
 *   has gone, it has none, and nothing is owed: it's paid off.
 */
export function changePurchase(records: EditInput, change: ChangedPurchase): EditCommand[] {
  const today = parseDate(records.today, 'today');
  const debt =
    (records.debts ?? []).find((one) => one.id === change.debtId) ??
    refuse('unknown-debt', `Debt ${change.debtId} isn't in the plan.`);
  if (debt.kind !== 'pay-later') {
    refuse('pay-later-only', `Debt ${debt.id}: only a pay-later debt has a purchase's payments.`);
  }
  const plan = payLaterPlan({ ...change.payments, today: records.today });
  const ticking = new Set(change.ticks.map(keyOf));
  const ticked = new Set((records.ticks ?? []).map(keyOf));
  const paidSoFar = paidSoFarOf(records, debt.id);
  const commands: EditCommand[] = [];
  const removals: EditCommand[] = [];
  let tickedNow = 0;

  // Each family of linked payments, so a series split in two is taken off once (D49).
  const linked = records.series.filter((one) => one.debtId === debt.id);
  const families = new Map<string, Set<string>>();
  for (const one of linked) {
    const ids = families.get(one.familyId) ?? new Set<string>();
    ids.add(one.id);
    families.set(one.familyId, ids);
  }
  for (const ids of families.values()) {
    const kept = (payment: Payment) => ticked.has(keyOf(payment)) || ticking.has(keyOf(payment));
    const from = Math.min(
      ...linked.filter((one) => ids.has(one.id)).map((one) => parseDate(one.start, 'its start')),
    );
    // Far enough ahead to find the payment after today and after its last tick.
    const lastTick = [...ticked, ...ticking]
      .map((key) => key.split(' '))
      .filter(([seriesId]) => ids.has(seriesId as string))
      .map(([, day]) => parseDate(day as string, 'a tick'))
      .reduce((a, b) => Math.max(a, b), today);
    const payments = workOutPayments({
      series: records.series,
      changes: records.changes ?? [],
      holidays: records.holidays,
      from: formatDate(from),
      to: formatDate(addMonths(lastTick, LOOK_FOR_NEXT_YEARS * 12)),
    })
      .filter((one) => ids.has(one.seriesId))
      .sort((a, b) => a.number - b.number);
    const lastKept = payments.reduce((last, one) => (kept(one) ? one.number : last), -1);
    for (const one of payments) {
      if (ticking.has(keyOf(one)) && !one.skipped) tickedNow += one.amount;
      if (one.number < lastKept && !kept(one) && !one.skipped) {
        removals.push({
          kind: 'remove-this-one',
          seriesId: one.seriesId,
          originalDate: one.originalDate,
        });
      }
    }
    const firstAfter = payments.find((one) => one.number > lastKept);
    if (firstAfter !== undefined) {
      removals.push({
        kind: 'remove-this-and-later',
        seriesId: firstAfter.seriesId,
        originalDate: firstAfter.originalDate,
      });
    }
  }

  // What it started at: paid so far, with what's ticked now, and what's left (D848).
  const startingBalance = plan.finished ? debt.startingBalance : paidSoFar + tickedNow + plan.left;
  const edits = {
    ...(change.company !== undefined && change.company !== debt.company
      ? { company: change.company }
      : {}),
    ...(startingBalance === debt.startingBalance ? {} : { startingBalance }),
  };
  if (Object.keys(edits).length > 0) commands.push({ kind: 'change-debt', debtId: debt.id, edits });
  commands.push({
    kind: 'update-from-statement',
    debtId: debt.id,
    balance: plan.left,
    balanceOn: formatDate(today),
    balanceAt: change.madeAt,
    ticks: change.ticks.map((one) => ({
      seriesId: one.seriesId,
      originalDate: one.originalDate,
      tickedAt: change.madeAt,
    })),
  });
  commands.push(...removals);
  if (!plan.finished) commands.push(...paymentCommands(change, debt.id, plan));
  return commands;
}
