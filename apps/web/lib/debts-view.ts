// What the Debts screens show (brief 4.6, ARCHITECTURE.md 4.6, D43, D99 to
// D106): Owed now across every open debt, each debt in the order it's paid
// off, and for one debt every linked payment with what's left after it, a
// credit card's statement days and what's needed to compare ways to pay.
// Worked out in the background worker from the engine's own figures, 24
// months ahead (D43). A card's or a loan's payments end by themselves when
// it's paid off, the last one being what's left (step 5b-5, D862). A
// pay-later purchase's payment bigger than what's left carries the one-tap
// fix as the engine's commands: "Make it £20.99 and stop after it" (D63).

import {
  addDays,
  type CardComparison,
  compareCardPayments,
  type Debt,
  type DebtKind,
  type DebtPlan,
  debtsLookAhead,
  type EditCommand,
  formatDate,
  fromOtherCurrency,
  isCard,
  type MinimumRule,
  type MinorUnits,
  type Pence,
  type PlanRecords,
  parseDate,
  type Series,
  workOutDebts,
  workOutPayments,
} from '@prepenny/engine';
import { type KindChoice, kindChoiceOf } from './debt-kinds.ts';
import { holidaysOf } from './holidays.ts';
import { workOutPlanTo } from './plan-input.ts';
import { isPurchase } from './purchase-form.ts';
import { type RowView, rowMaker } from './rows.ts';

/** A linked payment as it comes off the debt. */
export interface DebtPaymentView {
  readonly kind: 'payment';
  readonly key: string;
  readonly seriesId: string;
  readonly originalDate: string;
  /** When it comes off the debt. */
  readonly date: string;
  readonly name: string;
  /** What leaves the bank account, in pence. */
  readonly amount: Pence;
  /** What comes off the debt, in the debt's own currency. */
  readonly inDebt: MinorUnits;
  readonly ticked: boolean;
  readonly isEstimate: boolean;
  /** What's left after it, never below zero (D34). */
  readonly leftAfter: MinorUnits;
  readonly paidOff: boolean;
  /** "£4.01 more than what's left" (D63), in the debt's own currency, or null. */
  readonly moreThanLeft: MinorUnits | null;
  /** The one-tap fix, on the first payment that's more than what's left (D63). */
  readonly fix: DebtFix | null;
  /** The last payment, made what's left (D862): its own amount, in pounds. Otherwise null. */
  readonly cutFrom: Pence | null;
  /**
   * The payment as the edit sheet changes it, from the plan worked out as
   * far ahead as the debt looks, or null when it has no row in the plan, as
   * when it was ticked before the balance was last updated (step 2g).
   */
  readonly edit: RowView | null;
}

/**
 * How many payments a removal takes away, up to the last day looked at, and
 * whether it takes more after that day too, so the words say "every" rather
 * than a number that isn't all of them (step 2g).
 */
export interface Removing {
  readonly count: number;
  readonly continues: boolean;
}

/** A credit card's statement day: the month's interest and minimum, both estimates (brief 5.6). */
export interface DebtStatementView {
  readonly kind: 'statement';
  readonly key: string;
  readonly date: string;
  readonly interest: MinorUnits;
  readonly minimum: MinorUnits | null;
  readonly leftAfter: MinorUnits;
}

export type DebtRowView = DebtPaymentView | DebtStatementView;

/** "Make it £20.99 and stop after it" (D63): the payment's new amount, and the commands that make it. */
export interface DebtFix {
  /** The payment's new amount in pounds: what was left before it, converted at the debt's rate. */
  readonly amount: Pence;
  /** That amount's own currency figure: what was left before it. */
  readonly inDebt: MinorUnits;
  /** The new amount for just this one, then every later payment to the debt removed. One change, one undo. */
  readonly commands: readonly EditCommand[];
  /** The later payments to the debt it removes, said before the tap (step 2g). */
  readonly alsoRemoves: Removing;
}

/** "Also remove its 3 planned payments?" when the debt is closed (step 2g). */
export interface PlannedPayments {
  readonly removing: Removing;
  /** "Remove this and later" from each linked series' next payment from today. */
  readonly commands: readonly EditCommand[];
}

/** What comparing ways to pay needs (D102): the card has a statement day. */
export interface CompareStart {
  /** What's left to clear: Left now. */
  readonly left: MinorUnits;
  /** The day of the month the card's payment goes out, from its linked payment, or null when there's none. */
  readonly paysOn: number | null;
  /** The linked payment's amount, to start the fixed amount with. */
  readonly fixed: Pence | null;
  /** Today's payment is ticked, so Left now already has it taken off (D146). */
  readonly paidOnFrom: boolean;
}

export interface CardView {
  readonly interestRate: string | null;
  readonly zeroInterestUntil: string | null;
  readonly statementDay: number | null;
  readonly minimumRule: MinimumRule | null;
  /** The next statement day from today, with its interest and minimum, both estimates. */
  readonly nextStatement: {
    readonly date: string;
    readonly interest: MinorUnits;
    readonly minimum: MinorUnits | null;
  } | null;
  /** Null when the card has no statement day, so there's nothing to compare from. */
  readonly compare: CompareStart | null;
}

/** A linked payment from today or earlier that isn't ticked yet, for Update from statement (D103). */
export interface DebtTick {
  readonly seriesId: string;
  readonly originalDate: string;
  readonly date: string;
  readonly name: string;
  readonly amount: Pence;
}

/**
 * A card's limit (step 4m, D669 to D672): what's used of it, and one warning
 * at a time (VOICE.md): over the limit now, or the first day the plan takes
 * it over. Only for a card with a limit typed in: one without looks as it
 * did before.
 */
export interface LimitView {
  /** What you owe on it now, plus what's spent on it and not paid by its bill yet. */
  readonly used: MinorUnits;
  readonly limit: MinorUnits;
  /** The spending inside `used`, and the budgets it's from, by name. */
  readonly spent: MinorUnits;
  readonly budgets: readonly string[];
  /** How much it's over the limit now, or null. */
  readonly overNow: MinorUnits | null;
  /** When it isn't over now: the first day ahead the plan takes it over, and by how much that day. */
  readonly overOn: { readonly date: string; readonly amount: MinorUnits } | null;
}

export interface DebtView {
  readonly id: string;
  /** The debt as it's stored, for its edit sheet. */
  readonly debt: Debt;
  readonly name: string;
  readonly kind: DebtKind;
  readonly currency: string;
  readonly rate: string | null;
  readonly closed: boolean;
  readonly leftNow: MinorUnits;
  readonly leftNowInPounds: Pence;
  readonly leftNowIsEstimate: boolean;
  /** A credit card's estimated interest inside Left now, since the last update (D104). */
  readonly interestSinceUpdate: MinorUnits;
  readonly interestNotIncluded: boolean;
  readonly paidOffNow: boolean;
  readonly startingBalance: MinorUnits;
  readonly paidSoFar: MinorUnits;
  readonly percentPaid: number;
  readonly paidOffOn: string | null;
  readonly leftAtEnd: MinorUnits | null;
  readonly isEstimate: boolean;
  readonly rows: readonly DebtRowView[];
  readonly card: CardView | null;
  /** A card's limit and what's used of it (step 4m), or null with no limit typed in. */
  readonly limit: LimitView | null;
  /**
   * A card's pay-later budgets, by name, whose spending can still count on
   * it: those that haven't ended, and any with spending its bill hasn't paid
   * (D670, D671). Update from statement says to leave their spending out of
   * the balance (question 36, D679). None for a debt that isn't a card.
   */
  readonly cardBudgets: readonly string[];
  readonly toTick: readonly DebtTick[];
  /** How many payments are linked to it, so the page can say when there are none. */
  readonly linkedSeries: number;
  /**
   * A pay-later debt that isn't a card: no limit and no budget on it, so its
   * payments can be typed as a purchase's (step 5b-3, D848).
   */
  readonly purchase: boolean;
  /**
   * A purchase, not a card (D851): with its company and payments that end,
   * so its payments keep it right and Change its payments takes the place
   * of Update from statement.
   */
  readonly byPayments: boolean;
  /** Which of the three kinds it shows as, by how it's paid back (step 5b-4, D856). */
  readonly choice: KindChoice;
  /** Its payments still to come from today, which closing it can also remove, or null when there are none. */
  readonly planned: PlannedPayments | null;
}

/**
 * The debt-free chart on Debts (step 4n-2, D626): what's owed across every
 * open debt, in pounds, from Owed now to the day the last one is paid off,
 * read off the same rows as each debt's "Paid off on", so the two never
 * disagree.
 */
export interface DebtFreeChart {
  readonly from: string;
  /** A little after the debt-free day, so the line is seen at £0.00, or the last day looked at. */
  readonly to: string;
  /** Owed now, then what's owed at the end of each day it changes, in pounds. */
  readonly points: readonly { readonly date: string; readonly owed: Pence }[];
  /** The day the last open debt is paid off, or null when one is still owed on the last day looked at. */
  readonly debtFreeOn: string | null;
  /** What's still owed on the last day looked at, when it isn't all paid off by then. */
  readonly stillOwed: Pence | null;
  /** Each open debt paid off by the last day looked at, in order, with what's still owed across the rest that day. */
  readonly paidOff: readonly {
    readonly date: string;
    readonly name: string;
    readonly owedAfter: Pence;
  }[];
  /** Some of it depends on an estimate: interest, or a payment marked as one (D100). */
  readonly isEstimate: boolean;
}

export interface DebtsView {
  readonly today: string;
  /** The last day looked at: 24 months ahead (D43). */
  readonly to: string;
  readonly owedNow: Pence;
  readonly owedNowIsEstimate: boolean;
  /** Open debts in another currency, for "Family loan counted at €1.1612 per £1." */
  readonly rates: readonly {
    readonly name: string;
    readonly currency: string;
    readonly rate: string;
  }[];
  /** Open debts, in the order they're paid off; those still owed at the end come last. */
  readonly debts: readonly DebtView[];
  readonly closed: readonly DebtView[];
  /** Null with no open debt still owed. */
  readonly freeChart: DebtFreeChart | null;
}

/**
 * One entry in the Debts list (step 5b-3, D847): a debt on its own, or a
 * pay-later company with every open debt that says it, and what's left on
 * them in all.
 */
export type DebtsEntry =
  | { readonly kind: 'debt'; readonly debt: DebtView }
  | {
      readonly kind: 'company';
      readonly company: string;
      /** Every one's Left now, in pounds. */
      readonly left: Pence;
      readonly debts: readonly DebtView[];
    };

/** 1p, or 1 cent, or less left counts as paid off (D34, D42). */
const PAID_OFF_AT = 1;

/** The day of the month a monthly payment goes out, for the comparison (D102): 31 for the last day. */
function paysOnOf(series: Series): number | null {
  if (series.schedule.kind !== 'monthly' || series.schedule.every !== 1) return null;
  const on = series.schedule.on;
  if (on.kind === 'day') return on.day;
  if (on.kind === 'last-day') return 31;
  return null;
}

/**
 * The commands for "Make it £20.99 and stop after it" (D63): this payment
 * becomes what's left, and every later payment to the debt is removed,
 * from the first one of each linked series after it.
 */
function fixCommands(
  records: PlanRecords,
  debt: Debt,
  row: { readonly seriesId: string; readonly originalDate: string; readonly date: string },
  number: number,
  amount: Pence,
  today: string,
): EditCommand[] {
  const holidays = holidaysOf(records);
  const own = records.series.find((one) => one.id === row.seriesId);
  const commands: EditCommand[] = [
    {
      kind: 'just-this-one',
      seriesId: row.seriesId,
      originalDate: row.originalDate,
      edits: { amount },
    },
  ];
  const from = formatDate(addDays(parseDate(row.date), 1));
  // Far enough ahead to find the next payment of any linked series.
  const to = formatDate(addDays(parseDate(debtsLookAhead(today)), 400));
  const families = new Map<string, Series[]>();
  for (const series of records.series) {
    if (series.debtId !== debt.id) continue;
    families.set(series.familyId, [...(families.get(series.familyId) ?? []), series]);
  }
  for (const [familyId, list] of families) {
    const later = workOutPayments({
      series: list,
      changes: records.changes ?? [],
      holidays,
      from: familyId === own?.familyId ? row.date : from,
      to,
    }).find((payment) =>
      familyId === own?.familyId ? payment.number > number : payment.date > row.date,
    );
    if (later === undefined) continue;
    commands.push({
      kind: 'remove-this-and-later',
      seriesId: later.seriesId,
      originalDate: later.originalDate,
    });
  }
  return commands;
}

/** Finds the edit sheet's row for a linked payment, by its series and original date. */
type EditRows = (seriesId: string, originalDate: string) => RowView | null;

/** Whether a family of series has a payment after the last day looked at. */
function continuesAfter(
  records: PlanRecords,
  familyId: string,
  to: string,
  holidays: ReturnType<typeof holidaysOf>,
): boolean {
  const list = records.series.filter((one) => one.familyId === familyId);
  const last = parseDate(to);
  return workOutPayments({
    series: list,
    changes: records.changes ?? [],
    holidays,
    from: formatDate(addDays(last, 1)),
    to: formatDate(addDays(last, 400)),
  }).some((payment) => !payment.skipped);
}

type PaymentRowOf = Extract<DebtPlan['rows'][number], { kind: 'payment' }>;

/**
 * Closing a debt can also remove its payments still to come (step 2g, D250):
 * every linked payment from today on that isn't ticked. "Remove this and
 * later" from each linked series' first one after its last ticked payment,
 * and any before that ticked one on their own (D92).
 */
function plannedOf(
  records: PlanRecords,
  plan: DebtPlan,
  today: string,
  to: string,
): PlannedPayments | null {
  const familyOf = new Map(records.series.map((one) => [one.id, one.familyId]));
  const byFamily = new Map<string, PaymentRowOf[]>();
  for (const row of plan.rows) {
    if (row.kind !== 'payment') continue;
    const family = familyOf.get(row.payment.seriesId);
    if (family === undefined) continue;
    byFamily.set(family, [...(byFamily.get(family) ?? []), row]);
  }
  const holidays = holidaysOf(records);
  const commands: EditCommand[] = [];
  let count = 0;
  let continues = false;
  for (const [familyId, inDateOrder] of byFamily) {
    // In payment order, not by the day each comes off: a payment paid early,
    // or moved, keeps its place among the others.
    const rows = [...inDateOrder].sort((a, b) => a.payment.number - b.payment.number);
    let lastTicked = -1;
    rows.forEach((row, i) => {
      if (row.ticked) lastTicked = i;
    });
    // After the last ticked one: "Remove this and later" from the first one
    // from today (D92). Before it, each one from today on its own, because
    // "Remove this and later" can't go past a payment that's ticked.
    const from = rows.findIndex((row, i) => i > lastTicked && row.payment.date >= today);
    for (const row of rows.slice(0, Math.max(lastTicked, 0))) {
      if (row.ticked || row.payment.date < today) continue;
      commands.push({
        kind: 'remove-this-one',
        seriesId: row.payment.seriesId,
        originalDate: row.payment.originalDate,
      });
      count += 1;
    }
    const first = rows[from];
    if (first !== undefined) {
      commands.push({
        kind: 'remove-this-and-later',
        seriesId: first.payment.seriesId,
        originalDate: first.payment.originalDate,
      });
      count += rows.length - from;
    }
    // Only a family that still has payments planned after the last day looked
    // at carries on: never a card's or a loan's once it's paid off (D862).
    const stops = plan.endsByItself && plan.paidOffOn !== null;
    if (first !== undefined && !stops) {
      continues ||= continuesAfter(records, familyId, to, holidays);
    }
  }
  return commands.length === 0 ? null : { removing: { count, continues }, commands };
}

function rowsOf(
  records: PlanRecords,
  plan: DebtPlan,
  today: string,
  to: string,
  editRow: EditRows,
): { rows: DebtRowView[]; toTick: DebtTick[] } {
  const debt = plan.debt;
  const rows: DebtRowView[] = [];
  const toTick: DebtTick[] = [];
  const familyOf = new Map(records.series.map((one) => [one.id, one.familyId]));
  const payments = plan.rows.filter((row): row is PaymentRowOf => row.kind === 'payment');
  let fixed = false;
  for (const row of plan.rows) {
    if (row.kind === 'statement') {
      if (row.interest === 0 && row.minimum === null) continue;
      rows.push({
        kind: 'statement',
        key: `statement ${row.date}`,
        date: row.date,
        interest: row.interest,
        minimum: row.minimum,
        leftAfter: row.leftAfter,
      });
      continue;
    }
    const payment = row.payment;
    let fix: DebtFix | null = null;
    if (!fixed && row.moreThanLeft !== null && !row.ticked) {
      const leftBefore = row.amount - row.moreThanLeft;
      if (leftBefore > PAID_OFF_AT) {
        fixed = true;
        const amount =
          debt.rate === undefined ? leftBefore : fromOtherCurrency(leftBefore, debt.rate);
        const commands = fixCommands(records, debt, payment, payment.number, amount, today);
        // What else goes: the payments after this one that the commands remove.
        const family = familyOf.get(payment.seriesId);
        const removed = new Set(
          commands.flatMap((command) =>
            command.kind === 'remove-this-and-later' ? [familyOf.get(command.seriesId)] : [],
          ),
        );
        const later = payments.filter((other) => {
          const otherFamily = familyOf.get(other.payment.seriesId);
          if (!removed.has(otherFamily)) return false;
          return otherFamily === family
            ? other.payment.number > payment.number
            : other.payment.date > payment.date;
        });
        const holidays = holidaysOf(records);
        fix = {
          amount,
          inDebt: leftBefore,
          commands,
          alsoRemoves: {
            count: later.length,
            continues: [...removed].some(
              (one) => one !== undefined && continuesAfter(records, one, to, holidays),
            ),
          },
        };
      }
    }
    if (!row.ticked && payment.date <= today) {
      toTick.push({
        seriesId: payment.seriesId,
        originalDate: payment.originalDate,
        date: payment.date,
        name: payment.name,
        amount: payment.amount,
      });
    }
    rows.push({
      kind: 'payment',
      key: `payment ${payment.seriesId} ${payment.originalDate}`,
      seriesId: payment.seriesId,
      originalDate: payment.originalDate,
      date: row.date,
      name: payment.name,
      amount: payment.amount,
      inDebt: row.amount,
      ticked: row.ticked,
      isEstimate: payment.isEstimate,
      leftAfter: row.leftAfter,
      paidOff: row.paidOff,
      moreThanLeft: row.moreThanLeft,
      fix,
      cutFrom: row.cutFrom,
      edit: editRow(payment.seriesId, payment.originalDate),
    });
  }
  return { rows, toTick };
}

function cardOf(records: PlanRecords, plan: DebtPlan, today: string): CardView | null {
  const debt = plan.debt;
  if (debt.kind !== 'credit-card') return null;
  const linked = records.series.filter((one) => one.debtId === debt.id);
  // The linked payment the card is paid by from now on: the one with the latest start.
  const paying = [...linked]
    .filter((one) => paysOnOf(one) !== null)
    .sort((a, b) => (a.start < b.start ? 1 : -1))[0];
  const next = plan.rows.find(
    (row): row is Extract<DebtPlan['rows'][number], { kind: 'statement' }> =>
      row.kind === 'statement' && row.date > today,
  );
  const paidOnFrom = plan.rows.some(
    (row) => row.kind === 'payment' && row.ticked && row.payment.date === today,
  );
  return {
    interestRate: debt.interestRate ?? null,
    zeroInterestUntil: debt.zeroInterestUntil ?? null,
    statementDay: debt.statementDay ?? null,
    minimumRule: debt.minimumRule ?? null,
    nextStatement:
      next === undefined
        ? null
        : { date: next.date, interest: next.interest, minimum: next.minimum },
    compare:
      debt.statementDay === undefined
        ? null
        : {
            left: plan.leftNow,
            paysOn: paying === undefined ? null : paysOnOf(paying),
            fixed: paying?.amount ?? null,
            paidOnFrom,
          },
  };
}

function limitOf(records: PlanRecords, plan: DebtPlan): LimitView | null {
  const use = plan.card;
  if (use === null || use.limit === null) return null;
  const first = use.overLimit[0];
  return {
    used: use.used,
    limit: use.limit,
    spent: use.spent,
    budgets: use.spentFrom.flatMap((id) => {
      const budget = (records.budgets ?? []).find((one) => one.id === id);
      return budget === undefined ? [] : [budget.name];
    }),
    overNow: use.overNow,
    overOn:
      use.overNow !== null || first === undefined ? null : { date: first.date, amount: first.over },
  };
}

function cardBudgetsOf(records: PlanRecords, plan: DebtPlan, today: string): string[] {
  const use = plan.card;
  if (use === null) return [];
  return use.budgetIds.flatMap((id) => {
    const budget = (records.budgets ?? []).find((one) => one.id === id);
    if (budget === undefined) return [];
    const going = budget.endsOn === undefined || budget.endsOn >= today;
    return going || use.spentFrom.includes(id) ? [budget.name] : [];
  });
}

function viewOf(
  records: PlanRecords,
  plan: DebtPlan,
  today: string,
  to: string,
  editRow: EditRows,
): DebtView {
  const debt = plan.debt;
  const { rows, toTick } = rowsOf(records, plan, today, to, editRow);
  return {
    id: debt.id,
    debt,
    name: debt.name,
    kind: debt.kind,
    currency: debt.currency,
    rate: debt.rate ?? null,
    closed: debt.closed === true,
    leftNow: plan.leftNow,
    leftNowInPounds: plan.leftNowInPounds,
    leftNowIsEstimate: plan.leftNowIsEstimate,
    interestSinceUpdate: plan.interestSinceUpdate,
    interestNotIncluded: plan.interestNotIncluded,
    paidOffNow: plan.paidOffNow,
    startingBalance: debt.startingBalance,
    paidSoFar: plan.paidSoFar,
    percentPaid: plan.percentPaid,
    paidOffOn: plan.paidOffOn,
    leftAtEnd: plan.leftAtEnd,
    isEstimate: plan.isEstimate,
    rows,
    card: cardOf(records, plan, today),
    limit: limitOf(records, plan),
    cardBudgets: cardBudgetsOf(records, plan, today),
    toTick,
    linkedSeries: records.series.filter((one) => one.debtId === debt.id).length,
    planned: debt.closed === true ? null : plannedOf(records, plan, today, to),
    purchase:
      debt.kind === 'pay-later' &&
      debt.limit === undefined &&
      !(records.budgets ?? []).some((budget) => budget.cardId === debt.id),
    byPayments: isPurchase(debt, records),
    choice: kindChoiceOf(debt, records),
  };
}

/**
 * The Debts list with each pay-later company's debts together (step 5b-3,
 * D847), so "Klarna: £1,241.00 left in all" sits over its purchases and its
 * card with a limit, such as Klarna Card (D856). A company is where its
 * last one is paid off, among the rest, in the order they're paid off;
 * inside it, its own in that order too. A debt with no company is on its
 * own, as before.
 */
export function debtsByCompany(debts: readonly DebtView[]): DebtsEntry[] {
  const groups = new Map<string, DebtView[]>();
  for (const debt of debts) {
    const company = debt.debt.company;
    if (company === undefined || !isCard(debt.kind)) continue;
    groups.set(company, [...(groups.get(company) ?? []), debt]);
  }
  const entries: DebtsEntry[] = [];
  for (const debt of debts) {
    const company = debt.debt.company;
    const group = company === undefined ? undefined : groups.get(company);
    if (company === undefined || group === undefined) {
      entries.push({ kind: 'debt', debt });
      continue;
    }
    // Where its last one comes: every one of them is paid off by then.
    if (group.at(-1) !== debt) continue;
    entries.push({
      kind: 'company',
      company,
      left: group.reduce((sum, one) => sum + one.leftNowInPounds, 0),
      debts: group,
    });
  }
  return entries;
}

/** Paid off first, first; those still owed at the end last, in the order they were added. */
function byPaidOff(a: DebtView, b: DebtView): number {
  if (a.paidOffOn === null || b.paidOffOn === null) {
    return (a.paidOffOn === null ? 1 : 0) - (b.paidOffOn === null ? 1 : 0);
  }
  return a.paidOffOn < b.paidOffOn ? -1 : a.paidOffOn > b.paidOffOn ? 1 : 0;
}

/** Everything the Debts screens show, looking 24 months ahead (D43). */
export function workOutDebtsView(records: PlanRecords, today: string): DebtsView {
  const to = debtsLookAhead(today);
  const debts = records.debts ?? [];
  if (debts.length === 0) {
    return {
      today,
      to,
      owedNow: 0,
      owedNowIsEstimate: false,
      rates: [],
      debts: [],
      closed: [],
      freeChart: null,
    };
  }
  const plan = workOutDebts({
    ...records,
    debts,
    holidays: holidaysOf(records),
    today,
    to,
    // A pay-later purchase is looked at to its last payment, however far ahead (D845).
    purchasesToTheEnd: true,
  });
  // The plan as far ahead as the debts look, for the edit sheet's rows (step 2g).
  const whole = workOutPlanTo(records, today, to);
  const make = rowMaker(whole, records);
  const linked = new Set(
    records.series.flatMap((one) => (one.debtId === undefined ? [] : [one.id])),
  );
  const found = new Map<string, RowView>();
  for (const account of whole.accounts) {
    for (const row of account.rows) {
      if (row.kind !== 'payment' || !linked.has(row.payment.seriesId)) continue;
      found.set(`${row.payment.seriesId}|${row.payment.originalDate}`, make(row, null));
    }
  }
  const editRow: EditRows = (seriesId, originalDate) =>
    found.get(`${seriesId}|${originalDate}`) ?? null;
  const views = plan.debts.map((one) => viewOf(records, one, today, to, editRow));
  const open = views.filter((one) => !one.closed);
  return {
    today,
    to,
    owedNow: plan.owedNow,
    owedNowIsEstimate: plan.owedNowIsEstimate,
    rates: open.flatMap((one) =>
      one.rate === null ? [] : [{ name: one.name, currency: one.currency, rate: one.rate }],
    ),
    // A stable sort keeps the order they were added among debts paid off the same day.
    debts: [...open].sort(byPaidOff),
    closed: views.filter((one) => one.closed),
    freeChart: debtFreeChartOf(open, plan.owedNow, today, to),
  };
}

/** What's left on a debt in pounds: its own currency converted at its rate, as Owed now does (D99). */
function inPounds(debt: DebtView, left: MinorUnits): Pence {
  return debt.rate === null ? left : fromOtherCurrency(left, debt.rate);
}

/**
 * The debt-free chart's figures (step 4n-2, D626): Owed now, then at the end
 * of each day from today that any open debt's rows change what's left, the
 * sum of what's left on each, in pounds. A debt's figure at the end of a day
 * is what's left after its last row that day or before, or Left now before
 * its first; its last figure is £0.00 on its "Paid off on" day. A payment
 * from before today that isn't ticked yet is still to come off, as the plan
 * applies it first (brief 5.5, rule 2), so it comes off on today (D702).
 */
export function debtFreeChartOf(
  open: readonly DebtView[],
  owedNow: Pence,
  today: string,
  to: string,
): DebtFreeChart | null {
  const owing = open.filter((debt) => !debt.paidOffNow);
  if (owing.length === 0) return null;
  const left = new Map(owing.map((debt) => [debt.id, inPounds(debt, debt.leftNow)]));
  const onOrAfterToday = (date: string) => (date < today ? today : date);
  const changes = owing
    .flatMap((debt) =>
      debt.rows.map((row) => ({
        debt,
        date: onOrAfterToday(row.date),
        left: inPounds(debt, row.leftAfter),
      })),
    )
    // A stable sort keeps each debt's own order within a day: the last of the day is its figure.
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const points: { date: string; owed: Pence }[] = [{ date: today, owed: owedNow }];
  for (let index = 0; index < changes.length; index += 1) {
    const change = changes[index] as (typeof changes)[number];
    left.set(change.debt.id, change.left);
    if (changes[index + 1]?.date === change.date) continue;
    let owed = 0;
    for (const value of left.values()) owed += value;
    // A day that changes nothing in all, such as a statement with no interest, adds no point.
    if (owed !== (points.at(-1) as { owed: Pence }).owed) points.push({ date: change.date, owed });
  }
  const owedOn = (date: string) => {
    let owed = owedNow;
    for (const point of points) {
      if (point.date > date) break;
      owed = point.owed;
    }
    return owed;
  };
  const allPaidOff = owing.every((debt) => debt.paidOffOn !== null);
  const debtFreeOn = allPaidOff
    ? owing.reduce(
        (last, debt) => ((debt.paidOffOn as string) > last ? (debt.paidOffOn as string) : last),
        today,
      )
    : null;
  // Only up to the debt-free day: after it, every figure is £0.00 (D34). Not
  // all paid off, only up to the last day looked at, though a purchase is
  // looked at to its last payment (D845).
  const shown = points.filter((point) => point.date <= (debtFreeOn ?? to));
  let end = to;
  if (debtFreeOn !== null) {
    // A little room after the last one, a tenth of the way again, so £0.00 shows.
    const span = parseDate(debtFreeOn) - parseDate(today);
    end = formatDate(addDays(parseDate(debtFreeOn), Math.max(7, Math.round(span / 10))));
  }
  return {
    from: today,
    to: end,
    points: shown,
    debtFreeOn,
    stillOwed: debtFreeOn === null ? owedOn(to) : null,
    paidOff: owing
      .flatMap((debt) =>
        debt.paidOffOn === null || (debtFreeOn === null && debt.paidOffOn > to)
          ? []
          : [
              {
                date: onOrAfterToday(debt.paidOffOn),
                name: debt.name,
                owedAfter: owedOn(onOrAfterToday(debt.paidOffOn)),
              },
            ],
      )
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    isEstimate: owing.some((debt) => debt.isEstimate),
  };
}

/** What the comparison asks for (D102). */
export interface CompareAsk {
  readonly debtId: string;
  /** The fixed amount each month, in the card's own currency. */
  readonly fixed: MinorUnits;
  /** The day of the month payments go out. */
  readonly paysOn: number;
}

/** Paying the minimum, a fixed amount and the full balance, side by side (brief 4.6, D102). Numbers only. */
export function compareWaysToPay(
  records: PlanRecords,
  today: string,
  ask: CompareAsk,
): CardComparison {
  const view = workOutDebtsView(records, today);
  const debt = [...view.debts, ...view.closed].find((one) => one.id === ask.debtId);
  const start = debt?.card?.compare ?? null;
  if (debt === undefined || start === null) {
    throw new Error('There is no card to compare.');
  }
  return compareCardPayments({
    card: debt.debt,
    left: start.left,
    from: today,
    paysOn: ask.paysOn,
    fixed: ask.fixed,
    paidOnFrom: start.paidOnFrom,
  });
}
