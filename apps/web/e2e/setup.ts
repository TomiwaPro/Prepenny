// Shared steps for the setup tests (brief 4.1, step 2e, D356): starting from
// the welcome on a phone with nothing on it, filling in each screen's boxes,
// and reading back the plan setup saved on the phone. Since step 5b-2 setup
// is 5 screens in 3 parts (D790, D798): money in (1, Your balance, and 2,
// Your pay), money out (3, Home and bills, and 4, Debts) and your plan (6;
// number 5 is no longer used). What setup no longer asks is added after it,
// on the app's own screens, as anyone would: More, Accounts; More, Your pay;
// More, Budgets; the Debts tab; and Savings goals (helpers below).

import { expect, type Locator, type Page } from '@playwright/test';
import type { PlanRecords } from '@prepenny/engine';
import { recordsOf, type StoredRecord } from '../data/db.ts';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { axeOnceStill } from './axe.ts';
import { AXE_TAGS } from './coming-up.ts';
import { settingScript } from './fixtures.ts';
import { KOFI_ALREADY_SPENT, KOFI_TODAY, PRIYA_TODAY } from './setup-answers.ts';

export async function noAxeProblems(page: Page) {
  expect((await (await axeOnceStill(page)).withTags(AXE_TAGS).analyze()).violations).toEqual([]);
}

/** Opens PrePenny on a phone with nothing on it, with the test-only today (D201). */
export async function openFresh(page: Page, today: string) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, { today }] as const);
  await page.goto('/app/');
  await expect(page).toHaveURL(/\/setup\/$/);
  await expect(page.getByRole('button', { name: 'Make my plan' })).toBeVisible();
}

/** Opens PrePenny fresh and taps "Make my plan". */
export async function startSetup(page: Page, today: string) {
  await openFresh(page, today);
  await page.getByRole('button', { name: 'Make my plan' }).click();
  await expectStep(page, 1, 'Your balance');
}

/** The words at the top of each screen (D356, D798). */
export const PART_OF_SCREEN: Readonly<Record<number, string>> = {
  1: 'Part 1 of 3: Money in',
  2: 'Part 1 of 3: Money in',
  3: 'Part 2 of 3: Money out',
  4: 'Part 2 of 3: Money out',
  6: 'Part 3 of 3: Your plan',
};

/** Setup's screens by number, in order: 5 is no longer used (step 5b-2). */
export const SETUP_SCREENS = [1, 2, 3, 4, 6] as const;
export type SetupScreen = (typeof SETUP_SCREENS)[number];

/**
 * The whole screen as a screen reader has it, whether Next is busy and what
 * has focus, for a failure's message. Kofi's setup stayed on screen 3 after
 * Next once on GitHub and once in about 100 runs on the building computer,
 * and GitHub's recording can't be fetched from there (D510): GitHub's log,
 * which can, says what the screen showed if it ever happens again.
 */
async function screenNow(page: Page): Promise<string> {
  const screen = await page
    .locator('main')
    .ariaSnapshot()
    .catch(() => '(no screen)');
  const nextBusy = await page
    .getByRole('button', { name: 'Next', exact: true })
    .getAttribute('aria-disabled', { timeout: 1000 })
    .catch(() => '(no Next)');
  const focused = await page.evaluate(
    () => document.activeElement?.outerHTML.slice(0, 300) ?? '(nothing)',
  );
  return `${screen}\nNext aria-disabled: ${nextBusy}\nFocus: ${focused}`;
}

/** The screen showing: its number, the part at the top, its title, which has focus. */
export async function expectStep(page: Page, screen: number, title: string) {
  try {
    await expect(page.locator('main[data-step]')).toHaveAttribute('data-step', String(screen));
  } catch (error) {
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}\n\nThe screen:\n${await screenNow(page)}`,
    );
  }
  await expect(page.getByText(PART_OF_SCREEN[screen] ?? '', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  // The title takes focus, so a screen reader starts there.
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

/** Each screen's title, in order (D356, D798). */
export const SCREEN_TITLES = [
  'Your balance',
  'Your pay',
  'Home and bills',
  'Debts',
  "Here's your plan",
] as const;

/** Screen 1: what the bank shows today, and an overdraft only when it's overdrawn (D791). */
export async function fillBalance(
  page: Page,
  answers: { readonly balance: string; readonly overdrawn?: boolean; readonly overdraft?: string },
) {
  await box(page, 'Type what your bank shows today').fill(answers.balance);
  if (answers.overdrawn === true) {
    await page.getByRole('checkbox', { name: "It's overdrawn, below £0.00" }).check();
    if (answers.overdraft !== undefined) {
      await box(page, 'Overdraft limit, if you have one').fill(answers.overdraft);
    }
  }
}

export interface SimplePay {
  /** As the screen words it, such as "Every week" (D784). */
  readonly often?: string;
  readonly date: string;
  readonly amount: string;
}

/** Screen 2: how often, the next payday and about how much (D784). */
export async function fillPay(page: Page, pay: SimplePay) {
  if (pay.often !== undefined) await radio(page, pay.often).check();
  await box(page, 'Next payday').fill(pay.date);
  await box(page, 'About how much comes in, after tax').fill(pay.amount);
}

/** A card or loan on screen 4: what's owed, what's paid each month and when. */
export interface ShortDebt {
  readonly name: string;
  /** "What kind?" (D811), by its words on the screen. */
  readonly kind: 'Credit card' | 'Loan or something else';
  readonly owed: string;
  readonly perMonth: string;
  readonly date: string;
}

/**
 * A pay-later purchase (step 5b-3, D843), on screen 4 or the Debts tab: its
 * company, each payment, how often, the next and last payment's dates, and
 * a different last amount only when it has one.
 */
export interface Purchase {
  readonly name: string;
  readonly kind: 'Pay later, such as Klarna';
  /** Klarna, Clearpay or PayPal, or any other, which is typed after "Another". */
  readonly company: string;
  readonly amount: string;
  readonly every: 'Every month' | 'Every 2 weeks' | 'Every week';
  readonly next: string;
  readonly last: string;
  readonly lastAmount?: string;
}

/** Fills in a purchase's own boxes, after its name and kind. */
export async function fillPurchase(form: Locator, purchase: Omit<Purchase, 'name' | 'kind'>) {
  const named = ['Klarna', 'Clearpay', 'PayPal'].includes(purchase.company);
  await radio(
    form.getByRole('group', { name: 'Which company?' }),
    named ? purchase.company : 'Another',
  ).check();
  if (!named) await box(form, "The company's name").fill(purchase.company);
  await box(form, 'Each payment').fill(purchase.amount);
  await radio(form.getByRole('group', { name: 'How often?' }), purchase.every).check();
  await box(form, 'Next payment').fill(purchase.next);
  await box(form, 'Last payment').fill(purchase.last);
  if (purchase.lastAmount !== undefined) {
    await form.getByRole('checkbox', { name: 'The last payment is a different amount' }).check();
    await box(form, 'Amount of the last payment').fill(purchase.lastAmount);
  }
}

/** Screen 4 (D798, D811): Yes, then each debt's name, kind and boxes, with "Add another debt" between them. */
export async function fillDebts(page: Page, debts: readonly (ShortDebt | Purchase)[]) {
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  for (const [index, debt] of debts.entries()) {
    if (index > 0) await page.getByRole('button', { name: 'Add another debt' }).click();
    const form = page.getByTestId('debt-form').last();
    await box(form, 'Name').fill(debt.name);
    await radio(form.getByRole('group', { name: 'What kind?' }), debt.kind).check();
    if (debt.kind === 'Pay later, such as Klarna') {
      await fillPurchase(form, debt);
      continue;
    }
    await box(form, 'What you owe now').fill(debt.owed);
    await box(form, 'Paid each month').fill(debt.perMonth);
    await box(form, 'Next payment').fill(debt.date);
  }
}

/** Screen 4 (D798): "Do you owe on any cards or loans?" No, which goes straight on to the plan. */
export async function noDebts(page: Page) {
  await expectStep(page, 4, 'Debts');
  await page.getByRole('button', { name: 'No', exact: true }).click();
  await expectStep(page, 6, "Here's your plan");
}

/**
 * The quickest plan: what the bank shows today, every other screen skipped,
 * on to Here's your plan, each screen waited for before the next tap.
 */
export async function setUpBalanceOnly(
  page: Page,
  today: string,
  balance: string,
  answers: { readonly overdrawn?: boolean; readonly overdraft?: string } = {},
) {
  await startSetup(page, today);
  await fillBalance(page, { balance, ...answers });
  await next(page);
  await skipToPlan(page, 2);
}

/** Skips from this screen on to Here's your plan. */
export async function skipToPlan(page: Page, from: 2 | 3 | 4) {
  for (const screen of SETUP_SCREENS.filter((one) => one >= from && one < 6)) {
    await expectStep(page, screen, SCREEN_TITLES[SETUP_SCREENS.indexOf(screen)] ?? '');
    await skip(page);
  }
  await expectStep(page, 6, "Here's your plan");
}

/** Taps "Go to my plan" on Here's your plan, and waits for Home. */
export async function goToMyPlan(page: Page) {
  await page.getByRole('button', { name: 'Go to my plan' }).click();
  await expect(page).toHaveURL(/\/app\/$/);
  await expect(page.getByTestId('balance')).toBeVisible();
}

/** More, Accounts, Add an account: what setup's first screen asked before step 5b-2. */
export async function addAccount(page: Page, answers: AccountAnswers) {
  await page.goto('/app/accounts/');
  await page.getByRole('button', { name: 'Add an account', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add an account' });
  await fillAccount(sheet, answers);
  await sheet.getByRole('button', { name: 'Add account', exact: true }).click();
  await expect(sheet).toBeHidden();
}

/**
 * More, Accounts, Change: the account setup made, "Current account" warned
 * under £20 (D791), given its own name, warning amount or overdraft.
 */
export async function changeAccount(
  page: Page,
  name: string,
  change: { readonly name?: string; readonly warning?: string; readonly overdraft?: string },
) {
  await page.goto('/app/accounts/');
  await page.getByRole('button', { name: `Change ${name}`, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Change this account' });
  if (change.name !== undefined) await box(sheet, 'Name of the account').fill(change.name);
  if (change.overdraft !== undefined) {
    await box(sheet, 'Overdraft limit, if you have one').fill(change.overdraft);
  }
  if (change.warning !== undefined) {
    await box(sheet, 'Warn me when it goes under').fill(change.warning);
  }
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toBeHidden();
}

/** More, Accounts, "Change where you live": England and Wales to start, as setup no longer asks (D801). */
export async function chooseNation(page: Page, nation: string) {
  await page.goto('/app/accounts/');
  await page.getByRole('button', { name: 'Change where you live', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Where you live' });
  await radio(sheet, nation).check();
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toBeHidden();
}

/** More, Your pay: the screen with each income and "Make your plan more exact" (D789). */
export async function openYourPay(page: Page) {
  await page.goto('/app/your-pay/');
  await expect(page.getByRole('heading', { level: 1, name: 'Your pay' })).toBeVisible();
  await expect(page.getByText(/^Working out/)).toHaveCount(0);
}

/** One of Your pay's sheets, by the start of its button's words. */
export async function yourPaySheet(page: Page, title: string): Promise<Locator> {
  await openYourPay(page);
  await page.getByRole('button', { name: new RegExp(`^${title}`) }).click();
  const sheet = page.getByRole('dialog', { name: title });
  await expect(sheet).toBeVisible();
  return sheet;
}

/**
 * More, Your pay, Add another income: everything setup asked for an income
 * before step 5b-2 (D789). `fill` types into the sheet; the first income
 * added is the main pay.
 */
export async function addIncome(page: Page, fill: (sheet: Locator) => Promise<void>) {
  const sheet = await yourPaySheet(page, 'Add another income');
  await fill(sheet);
  await sheet.getByRole('button', { name: 'Add this income', exact: true }).click();
  await expect(sheet).toBeHidden();
}

/** More, Budgets, Add a budget: `fill` types into the sheet. */
export async function addBudget(page: Page, fill: (sheet: Locator) => Promise<void>) {
  await page.goto('/app/budgets/');
  await page.getByRole('button', { name: 'Add a budget', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a budget' });
  await fill(sheet);
  await sheet.getByRole('button', { name: 'Add budget', exact: true }).click();
  await expect(sheet).toBeHidden();
}

/** The Debts tab, Add a debt: `fill` types into the sheet, as setup's old Debts screen asked. */
export async function addDebtOnTab(page: Page, fill: (sheet: Locator) => Promise<void>) {
  await page.goto('/app/debts/');
  await page.getByRole('button', { name: 'Add a debt', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a debt' });
  await fill(sheet);
  await sheet.getByRole('button', { name: 'Add this debt', exact: true }).click();
  await expect(sheet).toBeHidden();
}

/** The rent or mortgage card at the top of screen 3 (D356). */
export const rentForm = (page: Page) => page.getByTestId('rent-form');

/** A bill on the checklist on screen 3, by its key. */
export const billOn = (page: Page, key: string) => page.locator(`[data-bill="${key}"]`);

export const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true }).click();
export const skip = (page: Page) =>
  page.getByRole('button', { name: 'Skip this step', exact: true }).click();
export const back = (page: Page) => page.getByRole('button', { name: 'Back', exact: true }).click();

/** The last form of a kind on the step, such as the account just added. */
export const lastForm = (page: Page, kind: string) => page.getByTestId(`${kind}-form`).last();

export const radio = (where: Locator | Page, name: string) =>
  where.getByRole('radio', { name, exact: true });

export const box = (where: Locator | Page, label: string) =>
  where.getByLabel(label, { exact: true });

export interface AccountAnswers {
  readonly name: string;
  readonly kind?: 'Current account' | 'Savings' | 'Joint account';
  readonly balance: string;
  readonly overdraft?: string;
  readonly warning: string;
}

export async function fillAccount(form: Locator, answers: AccountAnswers) {
  await box(form, 'Name of the account').fill(answers.name);
  if (answers.kind !== undefined) await radio(form, answers.kind).check();
  await box(form, 'Type what your bank shows today').fill(answers.balance);
  if (answers.overdraft !== undefined) {
    await box(form, 'Overdraft limit, if you have one').fill(answers.overdraft);
  }
  await box(form, 'Warn me when it goes under').fill(answers.warning);
}

export interface WhenAnswers {
  readonly date: string;
  /** "Every month, or every few months" and the others, as the sheet words them. */
  readonly often?: string;
  readonly monthsApart?: string;
  readonly weeksApart?: string;
  readonly payments?: string;
}

/** The "when" boxes: the next payment's date, how often and when it ends. */
export async function fillWhen(form: Locator, answers: WhenAnswers) {
  await box(form, 'Next payment').fill(answers.date);
  if (answers.often !== undefined) await radio(form, answers.often).check();
  if (answers.monthsApart !== undefined) {
    await box(form, 'How many months apart').fill(answers.monthsApart);
  }
  if (answers.weeksApart !== undefined) {
    await box(form, 'How many weeks apart').fill(answers.weeksApart);
  }
  if (answers.payments !== undefined) {
    await radio(form, 'After a number of payments').check();
    await box(form, 'How many payments').fill(answers.payments);
  }
}

/** Every record of the person's own plan, read straight from the phone's database. */
export async function ownRecords(page: Page): Promise<PlanRecords> {
  const rows = await page.evaluate(
    () =>
      new Promise<StoredRecord[]>((resolve, reject) => {
        const request = indexedDB.open('prepenny');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const plans = db.transaction('plans').objectStore('plans').getAll();
          plans.onsuccess = () => {
            const own = (plans.result as { id: string; isExample: boolean }[]).find(
              (plan) => !plan.isExample,
            );
            if (own === undefined) {
              db.close();
              resolve([]);
              return;
            }
            const records = db.transaction('records').objectStore('records').getAll();
            records.onsuccess = () => {
              db.close();
              resolve((records.result as StoredRecord[]).filter((row) => row.planId === own.id));
            };
          };
        };
      }),
  );
  return recordsOf(rows);
}

/** The plans on the phone, as stored. */
export async function storedPlans(page: Page): Promise<unknown[]> {
  return page.evaluate(
    () =>
      new Promise<unknown[]>((resolve, reject) => {
        const request = indexedDB.open('prepenny');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const plans = db.transaction('plans').objectStore('plans').getAll();
          plans.onsuccess = () => {
            db.close();
            resolve(plans.result as unknown[]);
          };
        };
      }),
  );
}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** The fields that hold the id of a record. */
const ID_FIELDS = new Set([
  'id',
  'accountId',
  'toAccountId',
  'familyId',
  'debtId',
  'goalId',
  'budgetId',
  'payProfileId',
  'cyclePayWeeks',
  'splitFrom',
  'mirrorOf',
  'mainPayFamilyId',
]);

/**
 * A plan's records with every id swapped for the name of what it is, and
 * every time for "a time", so a plan built on the screens and one built by
 * the commands with their own ids can be compared. The order things were
 * made in is kept separately.
 */
export function comparable(records: PlanRecords) {
  const labels = new Map<string, string>();
  const name = (list: readonly { id: string; name?: string }[] | undefined, kind: string) => {
    for (const one of list ?? []) labels.set(one.id, `${kind}: ${one.name ?? ''}`);
  };
  name(records.accounts, 'account');
  name(records.series, 'series');
  name(records.debts, 'debt');
  name(records.budgets, 'budget');
  name(records.goals, 'goal');
  name(records.payProfiles, 'pay profile');
  name(records.payWeeks, 'pay week');
  for (const spend of records.spends ?? []) {
    labels.set(spend.id, `spend: ${labels.get(spend.budgetId) ?? ''} on ${spend.spentOn}`);
  }
  for (const update of records.balanceUpdates) {
    labels.set(update.id, `balance: ${labels.get(update.accountId)} on ${update.checkedOn}`);
  }
  const swap = (value: unknown, key = ''): unknown => {
    if (typeof value === 'string') {
      if (ID_FIELDS.has(key)) return labels.get(value) ?? value;
      return TIME.test(value) ? 'a time' : value;
    }
    if (Array.isArray(value)) return value.map((one) => swap(one, key));
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([field, one]) => [field, swap(one, field)]),
      );
    }
    return value;
  };
  const sorted = (list: readonly unknown[] | undefined) =>
    (
      (swap(list ?? [], 'list') as unknown[]).map((one) => JSON.stringify(one)).sort() as string[]
    ).map((one) => JSON.parse(one) as unknown);
  const madeOrder = [...records.series]
    .sort((a, b) => (a.familyCreatedAt < b.familyCreatedAt ? -1 : 1))
    .map((one) => one.name);
  const budgetOrder = [...(records.budgets ?? [])]
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    .map((one) => one.name);
  return {
    settings: swap(records.settings ?? null, 'settings'),
    accounts: sorted(records.accounts),
    balanceUpdates: sorted(records.balanceUpdates),
    series: sorted(records.series),
    changes: sorted(records.changes),
    ticks: sorted(records.ticks),
    debts: sorted(records.debts),
    budgets: sorted(records.budgets),
    spends: sorted(records.spends),
    goals: sorted(records.goals),
    payProfiles: sorted(records.payProfiles),
    payWeeks: sorted(records.payWeeks),
    payAdjustments: sorted(records.payAdjustments),
    madeOrder,
    budgetOrder,
  };
}

/**
 * Counts taps from here on, for the setup tests (D356, D363): every press
 * of a button, choice or tick box, and every box typed into, counted once
 * when typing starts there. Picking a date in a phone's own date picker
 * takes a few more taps, the same before and after.
 *
 * A box is counted by what's typed into it (the browser's "input" event),
 * once, not by it getting focus: filling in a date box, one browser says
 * the box got focus twice and another says once, so counting focus counted
 * each of Priya's 12 dates twice in one and once in the other (D363).
 */
export async function countTaps(page: Page) {
  await page.addInitScript(() => {
    const textBoxes = new Set(['text', 'date', 'number', 'email', 'tel', 'search', '']);
    const counter = window as unknown as { __taps: number; __datesTyped: number };
    counter.__taps = 0;
    counter.__datesTyped = 0;
    const isBox = (target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement =>
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement && textBoxes.has(target.type));
    // The box being typed in, once counted; null after a tap anywhere else.
    let typingIn: EventTarget | null = null;
    document.addEventListener(
      'pointerdown',
      (event) => {
        counter.__taps += 1;
        const box =
          event.target instanceof Element ? event.target.closest('input, textarea') : null;
        typingIn = isBox(box) ? box : null;
      },
      true,
    );
    document.addEventListener(
      'input',
      (event) => {
        const box = event.target;
        if (!isBox(box) || box === typingIn) return;
        // The first thing typed into a box since tapping elsewhere: one tap into it.
        counter.__taps += 1;
        typingIn = box;
        if (box instanceof HTMLInputElement && box.type === 'date') counter.__datesTyped += 1;
      },
      true,
    );
  });
}

export const tapsSoFar = (page: Page) =>
  page.evaluate(() => (window as unknown as { __taps: number }).__taps);

/** How many date boxes were typed into, each counted once. */
export const datesTyped = (page: Page) =>
  page.evaluate(() => (window as unknown as { __datesTyped: number }).__datesTyped);

export interface GoalAnswers {
  readonly name: string;
  readonly target: string;
  readonly by?: string;
  readonly saved?: string;
  readonly move?: string;
}

/**
 * "Saving for something? Add a goal" on Here's your plan (D356): the savings
 * goal sheet, the same as under More, then back on the plan with the goal
 * listed.
 */
export async function addGoalOnPlan(
  page: Page,
  answers: GoalAnswers,
  check: (sheet: Locator) => Promise<void> = async () => {},
) {
  const card = page.getByTestId('add-goal');
  await expect(card.getByText('Saving for something?', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: /^Add (a|another) goal$/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a savings goal' });
  await expect(sheet).toBeVisible();
  await box(sheet, 'What are you saving for?').fill(answers.name);
  await box(sheet, 'Target').fill(answers.target);
  if (answers.by !== undefined) await box(sheet, 'By, if you have a date').fill(answers.by);
  if (answers.saved !== undefined) await box(sheet, 'Already saved towards it').fill(answers.saved);
  if (answers.move !== undefined) await box(sheet, 'Move into it').fill(answers.move);
  await check(sheet);
  await sheet.getByRole('button', { name: 'Add goal', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(card.getByRole('status')).toHaveText(`${answers.name} added.`);
  await expect(card.getByTestId('added')).toContainText(answers.name);
}

/** Called on each of setup's screens, by its number (0 for the welcome). */
export type SetUpAt = (screen: number) => Promise<void>;

/** Add a budget, as the Budgets screen asks (D230, D246): what's already spent included. */
async function budgetOnScreen(
  page: Page,
  answers: {
    readonly name: string;
    readonly amount: string;
    readonly every: 'Week' | 'Month';
    readonly spread?: boolean;
    readonly alreadySpent: string;
    readonly today: string;
  },
) {
  await addBudget(page, async (sheet) => {
    await box(sheet, 'Name').fill(answers.name);
    await box(sheet, 'Amount').fill(answers.amount);
    await radio(sheet.getByRole('group', { name: 'Every' }), answers.every).check();
    if (answers.spread === true) await radio(sheet, 'Spread across the days').check();
    // It starts today, so its first week or month is this one (D107, D230), as setup's budgets did.
    await expect(box(sheet, 'Starts')).toHaveValue(answers.today);
    await expect(
      sheet.getByText('Its first week or month is the one with this day in it.', { exact: true }),
    ).toBeVisible();
    const spent = answers.every === 'Week' ? 'Already spent this week' : 'Already spent this month';
    await box(sheet, spent).fill(answers.alreadySpent);
    await noAxeProblems(page);
  });
}

/**
 * Priya (brief 8.5, D137): setup's 5 screens with what they ask (D784, D791,
 * D798), checking each with axe, then the rest of her plan on the app's own
 * screens, as she'd add it: her warning amount and Holiday savings in More,
 * Accounts; Food and Travel in More, Budgets; and her Holiday goal in
 * Savings goals. It ends on Home with the whole of her plan. `at` is called
 * on the welcome (0) and on each screen (1 to 4, and 6 for Here's your plan).
 */
export async function setUpPriya(page: Page, at: SetUpAt = async () => {}) {
  await openFresh(page, PRIYA_TODAY);
  await expect(
    page.getByText('Set it up once, about 3 minutes. After that, just keep it up to date.', {
      exact: true,
    }),
  ).toBeVisible();
  await at(0);
  await page.getByRole('button', { name: 'Make my plan' }).click();
  await expectStep(page, 1, 'Your balance');
  // The first screen can't be skipped (D163).
  await expect(page.getByRole('button', { name: 'Skip this step' })).toHaveCount(0);
  await noAxeProblems(page);
  await fillBalance(page, { balance: '1240.00' });
  await at(1);
  await next(page);

  await expectStep(page, 2, 'Your pay');
  await noAxeProblems(page);
  // Her salary on the last working day of the month (brief 8.5), saved as a usual amount (D784, D800).
  await fillPay(page, {
    often: 'On the last working day of the month',
    date: '2026-10-30',
    amount: '2100',
  });
  await noAxeProblems(page);
  await at(2);
  await next(page);

  // Rent at the top, then the bills, on one screen (D356), each asking only
  // the amount, the next payment and how often (D791).
  await expectStep(page, 3, 'Home and bills');
  await noAxeProblems(page);
  const rent = rentForm(page);
  await expect(radio(rent, 'Rent')).toBeChecked();
  await box(rent, 'Amount').fill('850');
  await fillWhen(rent, { date: '2026-11-01' });
  const bill = (key: string) => billOn(page, key);
  const tick = (key: string, name: string) =>
    bill(key).getByRole('checkbox', { name, exact: true }).check();
  await tick('council-tax', 'Council tax');
  await expect(
    bill('council-tax').getByRole('checkbox', { name: '10 payments, April to January' }),
  ).toBeChecked();
  await box(bill('council-tax'), 'Amount').fill('148');
  await fillWhen(bill('council-tax'), { date: '2026-11-01' });
  await tick('energy', 'Energy');
  await box(bill('energy'), 'Amount').fill('96');
  await fillWhen(bill('energy'), { date: '2026-11-15' });
  await tick('water', 'Water');
  await box(bill('water'), 'Amount').fill('118.60');
  await fillWhen(bill('water'), { date: '2026-11-05', monthsApart: '3' });
  await tick('phone', 'Phone');
  await box(bill('phone'), 'Amount').fill('18');
  await fillWhen(bill('phone'), { date: '2026-11-20' });
  await tick('broadband', 'Broadband');
  await box(bill('broadband'), 'Amount').fill('30');
  await fillWhen(bill('broadband'), { date: '2026-11-08' });
  await tick('tv-licence', 'TV licence');
  await box(bill('tv-licence'), 'Amount').fill('174.50');
  await fillWhen(bill('tv-licence'), { date: '2027-03-01', monthsApart: '12' });
  // A bill from the checklist is named already (D791), so her own names go in "Add another bill".
  for (const [name, amount, date, monthsApart] of [
    ['Car insurance', '612.40', '2027-01-14', '12'],
    ['Streaming', '10.99', '2026-11-12', undefined],
    ['Cloud storage', '2.99', '2026-10-27', undefined],
  ] as const) {
    await page.getByRole('button', { name: 'Add another bill' }).click();
    const other = lastForm(page, 'bill');
    await box(other, 'Name').fill(name);
    await box(other, 'Amount').fill(amount);
    await fillWhen(other, { date, ...(monthsApart === undefined ? {} : { monthsApart }) });
  }
  await noAxeProblems(page);
  await at(3);
  await next(page);

  await expectStep(page, 4, 'Debts');
  await noAxeProblems(page);
  await at(4);
  await noDebts(page);

  await expect(page.getByRole('button', { name: 'Skip this step' })).toHaveCount(0);
  await expect(page.getByTestId('setup-summary')).toBeVisible();
  await expect(page.getByTestId('from-now')).toHaveText(
    'From now on: update your balance when you check your bank, and tick payments as they go out.',
  );
  await noAxeProblems(page);
  await at(6);
  await goToMyPlan(page);

  // The rest of her plan, on the app's own screens (D789, D791).
  await changeAccount(page, 'Current account', { warning: '50.00' });
  await addAccount(page, {
    name: 'Holiday savings',
    kind: 'Savings',
    balance: '300',
    warning: '0',
  });
  // Her month runs payday to payday, her week from Monday (D29, D108): each starts today.
  await budgetOnScreen(page, {
    name: 'Food',
    amount: '260',
    every: 'Month',
    alreadySpent: '230',
    today: PRIYA_TODAY,
  });
  await budgetOnScreen(page, {
    name: 'Travel',
    amount: '25',
    every: 'Week',
    spread: true,
    alreadySpent: '20',
    today: PRIYA_TODAY,
  });
  await page.goto('/app/goals/');
  await page.getByRole('button', { name: 'Add a savings goal', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a savings goal' });
  await box(sheet, 'What are you saving for?').fill('Holiday');
  await box(sheet, 'Target').fill('1500');
  await box(sheet, 'By, if you have a date').fill('2027-07-30');
  await box(sheet, 'Already saved towards it').fill('300');
  await box(sheet, 'Move into it').fill('150');
  await expect(
    radio(sheet.getByRole('group', { name: 'Kept in' }), 'Holiday savings'),
  ).toBeChecked();
  await expect(radio(sheet, 'Each payday, from Fri 30 Oct')).toBeChecked();
  await expect(radio(sheet.getByRole('group', { name: 'From' }), 'Current account')).toBeChecked();
  await noAxeProblems(page);
  await sheet.getByRole('button', { name: 'Add goal', exact: true }).click();
  await expect(sheet).toBeHidden();
  await page.goto('/app/');
  await expect(page.getByTestId('balance')).toBeVisible();
}

/**
 * Kofi (brief Part 2, D137): setup's 5 screens with what they ask, checking
 * each with axe. His pay is three platforms, each an estimate with 25% put
 * aside for tax, so he skips Your pay and adds them in More, Your pay once
 * his Tax account is in More, Accounts (D789); his van finance goes in the
 * short Debts step (D798). Then his Self Assessment from Tax with Add a
 * payment, and Fuel and Food in More, Budgets. It ends on Home with the
 * whole of his plan; `at` as for Priya.
 */
export async function setUpKofi(page: Page, at: SetUpAt = async () => {}) {
  await startSetup(page, KOFI_TODAY);
  await noAxeProblems(page);
  await fillBalance(page, { balance: '640' });
  await at(1);
  await next(page);

  await expectStep(page, 2, 'Your pay');
  await at(2);
  await skip(page);

  await expectStep(page, 3, 'Home and bills');
  await box(rentForm(page), 'Amount').fill('650');
  await fillWhen(rentForm(page), { date: '2026-11-01' });
  const phone = billOn(page, 'phone');
  await phone.getByRole('checkbox', { name: 'Phone', exact: true }).check();
  await box(phone, 'Amount').fill('25');
  await fillWhen(phone, { date: '2026-11-20' });
  await page.getByRole('button', { name: 'Add another bill' }).click();
  const van = lastForm(page, 'bill');
  await box(van, 'Name').fill('Van insurance');
  await box(van, 'Amount').fill('96');
  await fillWhen(van, { date: '2026-11-12' });
  await noAxeProblems(page);
  await at(3);
  await next(page);

  await expectStep(page, 4, 'Debts');
  await fillDebts(page, [
    {
      name: 'Van finance',
      kind: 'Loan or something else',
      owed: '6936',
      perMonth: '289',
      date: '2026-11-05',
    },
  ]);
  await noAxeProblems(page);
  await at(4);
  await next(page);

  await expectStep(page, 6, "Here's your plan");
  await expect(page.getByTestId('setup-first-debt')).toContainText('Van finance');
  await noAxeProblems(page);
  await at(6);
  await goToMyPlan(page);

  // The rest of his plan, on the app's own screens.
  await changeAccount(page, 'Current account', { warning: '50' });
  await addAccount(page, { name: 'Tax', kind: 'Savings', balance: '1180', warning: '0' });
  // Rides first, so it's his main pay (D14).
  for (const [name, date, amount] of [
    ['Rides', '2026-11-02', '380'],
    ['Deliveries', '2026-10-28', '145'],
    ['Parcels', '2026-10-30', '90'],
  ] as const) {
    await addIncome(page, async (sheet) => {
      await box(sheet, 'Name').fill(name);
      await radio(sheet, 'It changes: plan with a weekly estimate').check();
      await box(sheet, 'Next payday').fill(date);
      await box(sheet, 'About how much comes in each week').fill(amount);
      await radio(sheet, 'Keep the date').check();
      await sheet.getByRole('checkbox', { name: 'Put part of it aside, such as for tax' }).check();
      await box(sheet, 'How much, as a percentage').fill('25');
      await radio(sheet.getByRole('group', { name: 'Move it to' }), 'Tax').check();
      await noAxeProblems(page);
    });
  }
  await openYourPay(page);
  await expect(
    page.getByText('Rides now. Your plan runs from one of its paydays to the next.', {
      exact: true,
    }),
  ).toBeVisible();

  // His Self Assessment, from Tax, with Add a payment on Home.
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Add a payment', exact: true }).click();
  const tax = page.getByRole('dialog', { name: 'Add a payment' });
  await box(tax, 'Name').fill('Self Assessment');
  await box(tax, 'Amount').fill('1450');
  await radio(tax.getByRole('group', { name: 'From' }), 'Tax').check();
  await box(tax, 'Next payment').fill('2027-01-29');
  await radio(tax, 'Once').check();
  await tax.getByLabel('Type', { exact: true }).selectOption({ label: 'Bills' });
  await tax.getByRole('checkbox', { name: 'This is an estimate' }).check();
  await tax.getByRole('button', { name: 'Add payment', exact: true }).click();
  await expect(tax).toBeHidden();

  // His weeks run Monday to Sunday, and each budget starts this week (D14, D108, D230).
  for (const [name, amount] of [
    ['Fuel', '70'],
    ['Food', '45'],
  ] as const) {
    await budgetOnScreen(page, {
      name,
      amount,
      every: 'Week',
      alreadySpent: KOFI_ALREADY_SPENT[name],
      today: KOFI_TODAY,
    });
  }
  await page.goto('/app/');
  await expect(page.getByTestId('balance')).toBeVisible();
}

/**
 * A plan with something added on every screen of setup: the balance, pay,
 * rent, a bill and a debt, and a goal from the plan. It ends on Here's your
 * plan.
 */
export async function setUpEverything(page: Page, today = '2026-11-04') {
  await startSetup(page, today);
  await fillEveryScreen(page);
}

/** setUpEverything's answers, from the first screen to Here's your plan. */
export async function fillEveryScreen(page: Page) {
  await expectStep(page, 1, 'Your balance');
  await fillBalance(page, { balance: '800' });
  await next(page);
  await expectStep(page, 2, 'Your pay');
  await fillPay(page, { date: '2026-11-06', amount: '450' });
  await next(page);
  await expectStep(page, 3, 'Home and bills');
  await box(rentForm(page), 'Amount').fill('550');
  await fillWhen(rentForm(page), { date: '2026-12-01' });
  const phone = billOn(page, 'phone');
  await phone.getByRole('checkbox', { name: 'Phone', exact: true }).check();
  await box(phone, 'Amount').fill('18');
  await fillWhen(phone, { date: '2026-11-20' });
  await next(page);
  await expectStep(page, 4, 'Debts');
  await fillDebts(page, [
    {
      name: 'Sofa finance',
      kind: 'Loan or something else',
      owed: '300',
      perMonth: '25',
      date: '2026-11-23',
    },
  ]);
  await next(page);
  await expectStep(page, 6, "Here's your plan");
  await addGoalOnPlan(page, { name: 'Holiday', target: '600' }, async (sheet) => {
    await box(sheet, 'Name of the savings account').fill('Savings');
  });
}

/** What each screen lists as added, from setUpEverything. */
export const ADDED_ON: Readonly<Record<number, readonly string[]>> = {
  1: ['Current account'],
  2: ['Pay'],
  3: ['Rent', 'Phone'],
  4: ['Sofa finance'],
  6: ['Holiday'],
};

export async function expectAddedOn(page: Page, screen: number) {
  const names = page.getByTestId('added').locator('li span:first-child');
  for (const name of ADDED_ON[screen] ?? []) {
    await expect(names.filter({ hasText: new RegExp(`^${name}$`) })).toHaveCount(1);
  }
}

/** The old 8 steps' number for each kind of thing setup adds (step 2e). */
const OLD_STEP_OF_KIND: Readonly<Record<string, number>> = {
  account: 1,
  income: 2,
  'pay-details': 2,
  rent: 3,
  bill: 4,
  debt: 5,
  budget: 6,
  goal: 7,
};

/** Items as the old 8 steps saved them, each with its old step's number. */
export function asOldItems<T extends { readonly kind: string }>(items: readonly T[]) {
  return items.map((item) => ({ ...item, step: OLD_STEP_OF_KIND[item.kind] }));
}

/**
 * Each old step, and the new screen it opens: null for the welcome (D356).
 * The old Spending money step opens the plan, as it left setup (step 5b-2).
 */
export const OLD_STEP_OPENS = [
  [0, null],
  [1, 1],
  [2, 2],
  [3, 3],
  [4, 3],
  [5, 4],
  [6, 6],
  [7, 6],
  [8, 6],
] as const;
