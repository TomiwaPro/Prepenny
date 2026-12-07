// A pay-later purchase's boxes (step 5b-3, D843 to D848), the same in
// setup's Debts step, the Debts tab's Add a debt and Change its payments:
// its company, each payment, how often, the next and last payment's dates
// as the pay-later app shows them, and a different last amount only when
// it's needed. PrePenny counts the payments and adds them up (engine:
// payLaterPlan), so nobody types what they owe.

import {
  addPurchase,
  type BankHolidayLookup,
  COMPANY_LONGEST,
  changePurchase,
  type Debt,
  type EditCommand,
  type EditInput,
  PAY_LATER_EVERY,
  type PayLaterEvery,
  type PayLaterPlan,
  type PaymentRef,
  type PlanRecords,
  type PurchasePayments,
  payLaterLatest,
  payLaterPlan,
  type Series,
  workOutPayments,
} from '@prepenny/engine';
import { strings } from '../strings/en-GB.ts';
import { amountForTyping, parseAmount } from './amount.ts';
import { formatDay } from './dates.ts';
import { readDate } from './new-payment.ts';

/**
 * A pay-later purchase, not a card (D848, D851): a pay-later debt with its
 * company, no limit and no budget spent on it, whose linked payments all
 * end. Its payments keep it right, so Change its payments takes the place
 * of Update from statement, and a budget's "Which card is it on?" doesn't
 * offer it. A pay-later card is anything else: one with a limit, a budget
 * on it, or a payment that never ends.
 */
export function isPurchase(debt: Debt, records: Pick<PlanRecords, 'series' | 'budgets'>): boolean {
  if (debt.kind !== 'pay-later' || debt.company === undefined || debt.limit !== undefined) {
    return false;
  }
  if ((records.budgets ?? []).some((budget) => budget.cardId === debt.id)) return false;
  const linked = records.series.filter((one) => one.debtId === debt.id);
  return linked.length > 0 && linked.every(ends);
}

/** A series that ends: once, on chosen dates, or with an end. */
const ends = (series: Series) =>
  series.schedule.kind === 'once' ||
  series.schedule.kind === 'dates' ||
  series.end.kind !== 'never';

/** The companies offered by name (D847). Any other is typed. */
export const COMPANIES = ['Klarna', 'Clearpay', 'PayPal'] as const;
export type CompanyChoice = (typeof COMPANIES)[number] | 'another';

export interface PurchaseForm {
  /** Nothing chosen at the start (D265). */
  readonly company: CompanyChoice | null;
  /** With "Another": its name. */
  readonly otherCompany: string;
  readonly amount: string;
  /** Nothing chosen at the start, so a wrong guess never changes the sums (D843). */
  readonly every: PayLaterEvery | null;
  readonly next: string;
  readonly last: string;
  /** "The last payment is a different amount". */
  readonly differentLast: boolean;
  readonly lastAmount: string;
}

export type PurchaseField =
  | 'company'
  | 'otherCompany'
  | 'amount'
  | 'every'
  | 'next'
  | 'last'
  | 'lastAmount';

/** The boxes in the order they show, so focus can go to the first mistake. */
export const PURCHASE_FIELDS: readonly PurchaseField[] = [
  'company',
  'otherCompany',
  'amount',
  'every',
  'next',
  'last',
  'lastAmount',
];

export type PurchaseMistake =
  | 'companyError'
  | 'otherCompanyError'
  | 'otherCompanyLong'
  | 'amountError'
  | 'everyError'
  | 'dateError'
  | 'beforeToday'
  | 'lastBeforeNext'
  | 'lastTooFar'
  | 'lastAmountError';

export type PurchaseErrors = Partial<Record<PurchaseField, PurchaseMistake>>;

export const BLANK_PURCHASE: PurchaseForm = {
  company: null,
  otherCompany: '',
  amount: '',
  every: null,
  next: '',
  last: '',
  differentLast: false,
  lastAmount: '',
};

/** A stored company as its choice starts: one of the three by name, or Another with its name. */
export function companyChoiceOf(
  company: string | undefined,
): Pick<PurchaseForm, 'company' | 'otherCompany'> {
  if (company === undefined) return { company: null, otherCompany: '' };
  return (COMPANIES as readonly string[]).includes(company)
    ? { company: company as CompanyChoice, otherCompany: '' }
    : { company: 'another', otherCompany: company };
}

/** True once anything in the purchase's own boxes has been typed or chosen. */
export function purchaseTyped(form: PurchaseForm): boolean {
  return (
    form.company !== null ||
    form.otherCompany.trim() !== '' ||
    form.amount.trim() !== '' ||
    form.every !== null ||
    form.next !== '' ||
    form.last !== '' ||
    form.differentLast
  );
}

/** The company's name, or the mistake in it. */
function companyOf(form: PurchaseForm, errors: PurchaseErrors): string | null {
  if (form.company === null) {
    errors.company = 'companyError';
    return null;
  }
  if (form.company !== 'another') return form.company;
  const typed = form.otherCompany.trim();
  if (typed === '') {
    errors.otherCompany = 'otherCompanyError';
    return null;
  }
  if ([...typed].length > COMPANY_LONGEST) {
    errors.otherCompany = 'otherCompanyLong';
    return null;
  }
  return typed;
}

export type ReadPurchase =
  | {
      readonly ok: true;
      readonly company: string;
      readonly payments: PurchasePayments;
      readonly plan: PayLaterPlan;
    }
  | { readonly ok: false; readonly errors: PurchaseErrors };

/**
 * Reads the purchase's boxes, with every mistake at once. The next payment
 * is today or later; the last is on or after it, up to 10 years after today
 * (D845). A last payment off the pattern is fine: the nearest payment moves
 * onto it (D844).
 */
export function readPurchase(form: PurchaseForm, today: string): ReadPurchase {
  const errors: PurchaseErrors = {};
  const company = companyOf(form, errors);
  const amount = parseAmount(form.amount);
  if (amount === null || amount === 0) errors.amount = 'amountError';
  if (form.every === null || !PAY_LATER_EVERY.includes(form.every)) errors.every = 'everyError';
  const next = readDate(form.next);
  if (next === null) errors.next = 'dateError';
  else if (next < today) errors.next = 'beforeToday';
  const last = readDate(form.last);
  if (last === null) errors.last = 'dateError';
  else if (next !== null && next >= today && last < next) errors.last = 'lastBeforeNext';
  else if (last > payLaterLatest(today)) errors.last = 'lastTooFar';
  let lastAmount: number | null = null;
  if (form.differentLast) {
    lastAmount = parseAmount(form.lastAmount);
    if (lastAmount === null || lastAmount === 0) errors.lastAmount = 'lastAmountError';
  }
  if (
    Object.keys(errors).length > 0 ||
    company === null ||
    amount === null ||
    form.every === null ||
    next === null ||
    last === null
  ) {
    return { ok: false, errors };
  }
  const payments: PurchasePayments = {
    amount,
    every: form.every,
    next,
    last,
    ...(lastAmount === null ? {} : { lastAmount }),
  };
  return { ok: true, company, payments, plan: payLaterPlan({ ...payments, today }) };
}

/**
 * What PrePenny works out as the boxes are filled in, once the amounts,
 * how often and both dates are right: the company isn't needed for it.
 */
export function purchasePreview(form: PurchaseForm, today: string): PayLaterPlan | null {
  const read = readPurchase({ ...form, company: form.company ?? 'Klarna' }, today);
  return read.ok ? read.plan : null;
}

/** The words for a mistake in one of the purchase's boxes. */
export function purchaseMistakeWords(
  mistake: PurchaseMistake | undefined,
  today: string,
): string | undefined {
  const t = strings.purchase;
  switch (mistake) {
    case undefined:
      return undefined;
    case 'dateError':
      return strings.form.dateError;
    case 'beforeToday':
      return t.nextBeforeToday;
    case 'lastTooFar':
      return t.lastTooFar(formatDay(payLaterLatest(today), today));
    default:
      return t[mistake];
  }
}

/** The ids and time a new purchase needs: the app makes them. */
export interface PurchaseIds {
  readonly debtId: string;
  readonly seriesId: string;
  /** When it was typed in, a UTC time. */
  readonly madeAt: string;
}

/** What each payment is called on Coming up and the payday card: "Temu (Klarna)" (D849). */
export const paymentNameOf = (name: string, company: string) =>
  strings.purchase.paymentName(name, company);

/**
 * A new purchase's edits (D843 to D847): the debt, owing every payment
 * added up, and its payments. One edit, one Undo.
 */
export function buildPurchase(
  name: string,
  read: Extract<ReadPurchase, { ok: true }>,
  today: string,
  accountId: string,
  ids: PurchaseIds,
): EditCommand[] {
  return addPurchase(today, {
    debtId: ids.debtId,
    name,
    company: read.company,
    seriesId: ids.seriesId,
    accountId,
    paymentName: paymentNameOf(name, read.company),
    payments: read.payments,
    madeAt: ids.madeAt,
  });
}

/**
 * A pay-later debt's new payments (D848): the same debt, owing every new
 * payment added up from today, with every ticked payment kept. Any of its
 * payments from today or earlier that aren't ticked are ticked now, if the
 * person says so, or taken off.
 */
export function buildPurchaseChange(
  records: EditInput,
  debt: Debt,
  read: Extract<ReadPurchase, { ok: true }>,
  accountId: string,
  ticks: readonly PaymentRef[],
  ids: Omit<PurchaseIds, 'debtId'>,
): EditCommand[] {
  return changePurchase(records, {
    debtId: debt.id,
    company: read.company,
    seriesId: ids.seriesId,
    accountId,
    paymentName: paymentNameOf(debt.name, read.company),
    payments: read.payments,
    madeAt: ids.madeAt,
    ticks,
  });
}

/** How often, from a linked series' schedule, when it's one a purchase can have. */
function everyOf(series: Series): PayLaterEvery | null {
  const schedule = series.schedule;
  if (schedule.kind === 'monthly' && schedule.every === 1 && schedule.on.kind === 'day') {
    return 'month';
  }
  if (schedule.kind === 'weekly') {
    if (schedule.every === 1) return 'week';
    if (schedule.every === 2) return '2-weeks';
  }
  return null;
}

/** One of a debt's payments still to come, for Change its payments. */
export interface PaymentAhead {
  readonly seriesId: string;
  readonly date: string;
  readonly amount: number;
}

/**
 * Change its payments starts from what's planned (D848): the company, and,
 * when its payments still to come are one series a purchase could have,
 * each payment, how often, the next and the last. Anything else starts
 * empty, to be read off the pay-later app.
 */
export function purchaseFormOf(
  debt: Debt,
  upcoming: readonly PaymentAhead[],
  series: readonly Series[],
): PurchaseForm {
  const company = companyChoiceOf(debt.company);
  const first = upcoming[0];
  const last = upcoming.at(-1);
  const one = series.find((each) => each.id === first?.seriesId);
  const every = one === undefined ? null : everyOf(one);
  if (
    first === undefined ||
    last === undefined ||
    one === undefined ||
    every === null ||
    one.end.kind === 'never' ||
    upcoming.some((payment) => payment.seriesId !== one.id)
  ) {
    return { ...BLANK_PURCHASE, ...company };
  }
  const different = last.amount !== first.amount && upcoming.length > 1;
  return {
    ...BLANK_PURCHASE,
    ...company,
    amount: amountForTyping(first.amount),
    every,
    next: first.date,
    last: last.date,
    differentLast: different,
    lastAmount: different ? amountForTyping(last.amount) : '',
  };
}

/** A debt's planned payments from today, as far ahead as a purchase can go (D845). */
function paymentsOf(
  records: Pick<EditInput, 'series' | 'changes'>,
  holidays: BankHolidayLookup,
  debtId: string,
  today: string,
) {
  const ids = new Set(records.series.filter((one) => one.debtId === debtId).map((one) => one.id));
  if (ids.size === 0) return [];
  return workOutPayments({
    series: records.series.filter((one) => ids.has(one.id)),
    changes: (records.changes ?? []).filter((one) => ids.has(one.seriesId)),
    holidays,
    from: today,
    to: payLaterLatest(today),
  }).filter((one) => !one.skipped);
}

/**
 * A debt's payments still to pay, from today to its very last one, however
 * far ahead (D845): not ticked, not removed. Change its payments starts
 * from them.
 */
export function paymentsAheadOf(
  records: Pick<EditInput, 'series' | 'changes' | 'ticks'>,
  holidays: BankHolidayLookup,
  debtId: string,
  today: string,
): PaymentAhead[] {
  const ticked = new Set(
    (records.ticks ?? []).map((tick) => `${tick.seriesId} ${tick.originalDate}`),
  );
  return paymentsOf(records, holidays, debtId, today)
    .filter((one) => !ticked.has(`${one.seriesId} ${one.originalDate}`))
    .map((one) => ({ seriesId: one.seriesId, date: one.date, amount: one.amount }));
}

/**
 * The day a pay-later debt's last planned payment comes, from today, or
 * null when none is planned: for a purchase, the day it's paid off.
 */
export function lastPaymentOf(
  records: Pick<EditInput, 'series' | 'changes'>,
  holidays: BankHolidayLookup,
  debtId: string,
  today: string,
): string | null {
  return paymentsOf(records, holidays, debtId, today).at(-1)?.date ?? null;
}
