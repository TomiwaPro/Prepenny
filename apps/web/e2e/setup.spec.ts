// First-time setup (brief 4.1, D163, step 2e), from a phone with nothing on
// it, at 320px and 360px wide, in light and dark, checked by axe: the
// owner's tests 1 to 6, now on setup's 5 screens in 3 parts (D790, D798):
// Your balance, Your pay, Home and bills, Debts and Here's your plan. What
// setup no longer asks (D784, D791) is added after it on the app's own
// screens, and each person's plan comes out the same as before. And the
// whole of setup from the welcome to the plan, counting its screens and
// taps (test 7, D803); progress saved on each of the old 8 steps opens the
// matching screen with nothing lost (test 8); "Add a goal" on the plan
// (test 9); and the short Debts step (D798, D804). "Today" is the test-only
// today (D201).

import { expect, type Locator, type Page, test } from '@playwright/test';
import { type PlanRecords, workOutPlan } from '@prepenny/engine';
import { build, kofiSteps } from '../../../packages/engine/test/fixtures/from-empty.ts';
import { calendarFor as holidaysFor } from '../../../packages/engine/test/fixtures/holidays.ts';
import { priyaPlan } from '../../../packages/engine/test/fixtures/people.ts';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { openPeriod, paydayButton, period, rowIn } from './coming-up.ts';
import { settingScript } from './fixtures.ts';
import {
  addGoalOnPlan,
  asOldItems,
  back,
  billOn,
  box,
  comparable,
  countTaps,
  datesTyped,
  expectAddedOn,
  expectStep,
  fillBalance,
  fillDebts,
  fillPay,
  fillWhen,
  goToMyPlan,
  next,
  noAxeProblems,
  noDebts,
  OLD_STEP_OPENS,
  openFresh,
  ownRecords,
  radio,
  rentForm,
  SCREEN_TITLES,
  SETUP_SCREENS,
  setUpEverything,
  setUpKofi,
  setUpPriya,
  skip,
  startSetup,
  storedPlans,
  tapsSoFar,
} from './setup.ts';
import {
  buildFrom,
  KOFI_ALREADY_SPENT,
  KOFI_TODAY,
  kofiSetupCommands,
  PRIYA_ALREADY_SPENT,
  PRIYA_TODAY,
  priyaSetupCommands,
  withSetupRules,
} from './setup-answers.ts';

/** Each account's balance at the end of every day, to the same last day. */
function dayBalances(records: PlanRecords, today: string, to: string) {
  const plan = workOutPlan({
    ...records,
    mainPayFamilyId: records.settings?.mainPayFamilyId ?? null,
    holidays: holidaysFor(records.settings?.nation ?? 'england-and-wales'),
    today,
    to,
  });
  return plan.accounts.map((account) => ({
    account: account.account.name,
    days: account.days.map((day) => [day.date, day.balance]),
  }));
}

/** Every payment's dates for one series, by name, over a long view. */
function datesOf(records: PlanRecords, today: string, name: string): string[] {
  const plan = workOutPlan({
    ...records,
    mainPayFamilyId: records.settings?.mainPayFamilyId ?? null,
    holidays: holidaysFor(records.settings?.nation ?? 'england-and-wales'),
    today,
    to: '2028-10-31',
  });
  return (plan.accounts[0]?.rows ?? [])
    .filter((row) => row.payment.name === name && row.kind === 'payment')
    .map((row) => row.date);
}

/** The title of each of setup's screens, by its number (D798). */
const titleOf = (screen: number) =>
  SCREEN_TITLES[SETUP_SCREENS.indexOf(screen as (typeof SETUP_SCREENS)[number])] ?? '';

/** Morgan, a made-up shift worker (step 5b-2), sets up on Tue 8 Dec 2026. */
const MORGAN_TODAY = '2026-12-08';

/** Morgan's first three screens: £86.40, about £520 every Friday, rent and four bills. */
async function morganToDebts(page: Page) {
  await startSetup(page, MORGAN_TODAY);
  await fillBalance(page, { balance: '86.40' });
  await next(page);
  await expectStep(page, 2, 'Your pay');
  await fillPay(page, { date: '2026-12-11', amount: '520' });
  await next(page);
  await expectStep(page, 3, 'Home and bills');
  await box(rentForm(page), 'Amount').fill('650');
  await fillWhen(rentForm(page), { date: '2027-01-01' });
  for (const [key, name, amount, date] of [
    ['council-tax', 'Council tax', '131', '2026-12-15'],
    ['energy', 'Energy', '72', '2026-12-15'],
    ['phone', 'Phone', '18', '2026-12-14'],
    ['broadband', 'Broadband', '28', '2026-12-17'],
  ] as const) {
    await billOn(page, key).getByRole('checkbox', { name, exact: true }).check();
    await box(billOn(page, key), 'Amount').fill(amount);
    await fillWhen(billOn(page, key), { date });
  }
  await next(page);
  await expectStep(page, 4, 'Debts');
}

/** The quickest way to Debts: a balance, then Your pay and Home and bills skipped. */
async function straightToDebts(page: Page) {
  await startSetup(page, MORGAN_TODAY);
  await fillBalance(page, { balance: '86.40' });
  await next(page);
  await expectStep(page, 2, 'Your pay');
  await skip(page);
  await expectStep(page, 3, 'Home and bills');
  await skip(page);
  await expectStep(page, 4, 'Debts');
}

const MORGAN_CARD = {
  name: 'Credit card',
  kind: 'Card with a limit',
  owed: '600',
  perMonth: '50',
  date: '2026-12-21',
} as const;

/** "What kind?" on a debt's card in setup (D811), and its three choices in order. */
const kindGroup = (form: Locator) => form.getByRole('group', { name: 'What kind?' });
const KIND_CHOICES = ['Card with a limit', 'Pay later', 'Loan or something else'];
/** The line under each (D856). */
const KIND_HINTS = [
  'One bill each month, up to a limit. For example a credit card, or Klarna Card.',
  'Each thing you bought is paid in set payments. For example Klarna Pay in 3, Clearpay, Zilch.',
  'A bank loan, car finance, or money owed to family.',
];

/** Debts' question, its two buttons, and the words under them (D798). */
const question = (page: Page) =>
  page.getByRole('group', { name: 'Do you owe on any cards or loans?' });

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Setup, in ${colorScheme} mode`, () => {
    // Each test goes through several steps of setup, checking each with axe.
    test.describe.configure({ timeout: 180_000 });

    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('test 1: Priya sets up in 5 screens, adds the rest on the app’s own screens, and her plan is her test plan', async ({
      page,
    }) => {
      await setUpPriya(page, async (screen) => {
        if (screen !== 6) return;
        // The plan setup saved is the plan the step 2a commands build from the same answers.
        expect(comparable(await ownRecords(page))).toEqual(
          comparable(buildFrom(priyaSetupCommands(), PRIYA_TODAY)),
        );
        await expect(page.getByTestId('setup-first-debt')).toHaveCount(0);
      });
      // With the rest added in More (D789, D791), Home has the figures setup gave before step 5b-2.
      // £35.00 lower than before step 2f: what's left of this month's Food
      // (£30.00) and this week's Travel (£5.00) leaves today (D230).
      await expect(page.getByTestId('lowest-point')).toContainText('Lowest point ahead');
      await expect(page.getByTestId('lowest-point')).toContainText('£1,187.73');
      await expect(page.getByTestId('lowest-point')).toContainText('Thu 29 Oct');
      await expect(page.getByText('Left to spend until Fri 30 Oct', { exact: true })).toBeVisible();
      await expect(page.getByTestId('left-to-spend')).toHaveText('£49.28');
      await expect(page.getByTestId('balance')).toContainText('£1,240.00');
      await expect(page.getByTestId('example-banner')).toHaveCount(0);
      await noAxeProblems(page);

      // Every day's balance is her test plan's (D137), a year ahead, with the
      // owner's two answers for setup made on it: her budgets start this week
      // and month, with what she's already spent inside her balance (D230),
      // and rent and bills move to the next working day (D231).
      const saved = await ownRecords(page);
      const fixture = priyaPlan();
      expect(dayBalances(saved, PRIYA_TODAY, '2027-10-24')).toEqual(
        dayBalances(
          withSetupRules(
            { ...fixture, settings: { nation: 'england-and-wales', mainPayFamilyId: 'salary' } },
            PRIYA_TODAY,
            PRIYA_ALREADY_SPENT,
          ),
          PRIYA_TODAY,
          '2027-10-24',
        ),
      );
      // Rent on Sun 1 Nov moves to Mon 2 Nov; on a Tuesday it keeps its date (D231).
      expect(datesOf(saved, PRIYA_TODAY, 'Rent').slice(0, 2)).toEqual(['2026-11-02', '2026-12-01']);
      // Her pay on the last working day, moved to the working day before (brief 8.5).
      expect(datesOf(saved, PRIYA_TODAY, 'Pay').slice(0, 4)).toEqual([
        '2026-10-30',
        '2026-11-30',
        '2026-12-31',
        '2027-01-29',
      ]);
      // Car insurance once a year, and council tax with nothing in February or March.
      expect(datesOf(saved, PRIYA_TODAY, 'Car insurance')).toEqual(['2027-01-14', '2028-01-14']);
      expect(
        datesOf(saved, PRIYA_TODAY, 'Council tax').filter((date) => /-0[23]-/.test(date)),
      ).toEqual([]);

      // The holiday fund is reached with the 8th move of £150 (D137).
      await page.goto('/app/goals/');
      await expect(page.getByTestId('goal')).toContainText('Reached on Fri 28 May 2027');

      // Coming up shows her pay on Thu 31 Dec 2026 and Fri 29 Jan 2027.
      await page.goto('/app/');
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'Coming up', exact: true })
        .click();
      await expect(period(page, '2026-10-25')).toBeVisible();
      await expect(paydayButton(page, '2026-12-31')).toContainText('Thu 31 Dec');
      await expect(paydayButton(page, '2026-12-31')).toContainText('Pay £2,100.00 in');
      await page.getByRole('button', { name: 'Show another month' }).click();
      await expect(paydayButton(page, '2027-01-29')).toContainText('Fri 29 Jan 2027');
      // Car insurance comes in the payday from Thu 31 Dec; council tax isn't in Fri 29 Jan's.
      await openPeriod(page, '2026-12-31');
      await expect(rowIn(page, '2026-12-31', 'Car insurance')).toBeVisible();
      await openPeriod(page, '2027-01-29');
      await expect(rowIn(page, '2027-01-29', 'Rent')).toBeVisible();
      await expect(rowIn(page, '2027-01-29', 'Council tax')).toHaveCount(0);
      await noAxeProblems(page);
    });

    test('test 2: Kofi sets up his van finance in Debts, then three irregular incomes with 25% for tax in More, Your pay', async ({
      page,
    }) => {
      await setUpKofi(page, async (screen) => {
        if (screen !== 6) return;
        expect(comparable(await ownRecords(page))).toEqual(
          comparable(buildFrom(kofiSetupCommands(), KOFI_TODAY)),
        );
      });
      // £70.00 lower than before step 2f: what's left of this week's Fuel
      // (£40.00) and Food (£30.00) leaves today (D230).
      await expect(page.getByTestId('lowest-point')).toContainText('£86.00');
      await expect(page.getByTestId('lowest-point')).toContainText('Thu 5 Nov');
      await expect(page.getByTestId('left-to-spend')).toHaveText('£70.00');
      await expect(page.getByTestId('balance')).toContainText('£640.00');
      await noAxeProblems(page);

      const saved = await ownRecords(page);
      // Every day's balance is his test plan's as he set it up (D137, D157),
      // with the owner's two answers for setup made on it (D230, D231).
      const steps = kofiSteps();
      const atSetup = build(
        steps.slice(0, steps.findIndex((one) => one.command.kind === 'choose-main-pay') + 1),
      );
      expect(dayBalances(saved, KOFI_TODAY, '2027-02-28')).toEqual(
        dayBalances(
          withSetupRules(atSetup.records, KOFI_TODAY, KOFI_ALREADY_SPENT),
          KOFI_TODAY,
          '2027-02-28',
        ),
      );
      // Rent on Sun 1 Nov moves to Mon 2 Nov; his van finance keeps its date (D231).
      expect(datesOf(saved, KOFI_TODAY, 'Rent')[0]).toBe('2026-11-02');
      expect(datesOf(saved, KOFI_TODAY, 'Van finance').slice(0, 2)).toEqual([
        '2026-11-05',
        '2026-12-05',
      ]);

      // Weeks from Monday to Sunday (D14).
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'Coming up', exact: true })
        .click();
      // His first week is the one from Mon 26 Oct, shown from today.
      await expect(period(page, '2026-10-26').getByRole('heading').first()).toHaveText(
        'This pay, until Sun 1 Nov',
      );
      await expect(paydayButton(page, '2026-11-02')).toContainText('Mon 2 Nov');
      await page.getByRole('button', { name: 'Change view', exact: true }).click();
      await expect(page.getByRole('dialog').getByText('Mon to Sun', { exact: true })).toBeVisible();
    });

    test('test 3: skipping every screen but the first still gives a plan with one account and its balance', async ({
      page,
    }) => {
      await countTaps(page);
      await startSetup(page, '2026-11-04');
      await fillBalance(page, { balance: '412.30' });
      await next(page);
      for (const screen of [2, 3, 4] as const) {
        await expectStep(page, screen, titleOf(screen));
        await skip(page);
      }
      await expectStep(page, 6, "Here's your plan");
      // Make my plan, 1 box and Next, then 3 Skips (D798): 6 taps, then Go to my plan.
      expect(await tapsSoFar(page)).toBe(6);
      await expect(page.getByTestId('setup-lowest')).toContainText('£412.30');
      await expect(page.getByTestId('setup-left-to-spend')).toHaveCount(0);
      await noAxeProblems(page);
      const saved = await ownRecords(page);
      expect(saved.accounts).toHaveLength(1);
      expect(saved.accounts[0]?.name).toBe('Current account');
      expect(saved.accounts[0]?.warningLevel).toBe(2000);
      expect(saved.settings?.nation).toBe('england-and-wales');
      expect(saved.series).toEqual([]);
      expect(saved.debts ?? []).toEqual([]);
      await goToMyPlan(page);
      await expect(page.getByTestId('balance')).toHaveText('£412.30');
      await expect(page.getByText('Current account', { exact: true }).first()).toBeVisible();
      await noAxeProblems(page);

      // More keeps "Look at the example plan", and coming back finds the plan as it was.
      const before = await ownRecords(page);
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'More' })
        .click();
      await page.getByRole('button', { name: 'Look at the example plan' }).click();
      await expect(page.getByTestId('example-banner')).toBeVisible();
      await expect(page.getByTestId('balance')).toHaveText('£267.54');
      await page.getByRole('button', { name: 'Go back to my plan' }).click();
      await expect(page.getByTestId('example-banner')).toHaveCount(0);
      await expect(page.getByTestId('balance')).toHaveText('£412.30');
      expect(await ownRecords(page)).toEqual(before);
    });

    test('test 4: leaving after Home and bills and opening the app again carries on at Debts', async ({
      page,
      context,
    }) => {
      await startSetup(page, '2026-11-04');
      await fillBalance(page, { balance: '500' });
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
      await page.close();

      // Opening PrePenny again, in a new tab on the same phone.
      const again = await context.newPage();
      await again.emulateMedia({ colorScheme });
      await openAgain(again, '2026-11-04');
      await expectStep(again, 4, 'Debts');
      await back(again);
      await expectStep(again, 3, 'Home and bills');
      // Rent first, then the bills, each with Remove (D221, D356).
      await expect(again.getByTestId('added').getByRole('listitem')).toHaveCount(2);
      await expect(again.getByTestId('added').getByRole('listitem').first()).toContainText(
        'Rent£550.00, monthly on the 1st, next Tue 1 Dec',
      );
      await expect(again.getByTestId('added').getByRole('listitem').nth(1)).toContainText(
        'Phone£18.00, monthly on the 20th, next Fri 20 Nov',
      );
      // Rent is added, so its card has gone; the phone has left the checklist.
      await expect(rentForm(again)).toHaveCount(0);
      await expect(billOn(again, 'phone')).toHaveCount(0);
      await expect(billOn(again, 'energy')).toBeVisible();
      await noAxeProblems(again);

      // Anything added can be removed while setting up, as one undo (D221)…
      await again.getByRole('button', { name: 'Remove Rent' }).click();
      await expect(again.getByTestId('added').getByRole('listitem')).toHaveCount(1);
      await expect(box(rentForm(again), 'Amount')).toBeVisible();
      expect((await ownRecords(again)).series.map((one) => one.name)).toEqual(['Pay', 'Phone']);
      await again.getByRole('button', { name: 'Remove Phone' }).click();
      await expect(again.getByTestId('added')).toHaveCount(0);
      // Its row and button have gone, so focus moves to "Add another bill" (WCAG 2.4.3).
      await expect(again.getByRole('button', { name: 'Add another bill' })).toBeFocused();
      expect((await ownRecords(again)).series.map((one) => one.name)).toEqual(['Pay']);

      // Rent can still be left out on its own, as Skip on the old rent step
      // did, while the bills are added (D356).
      await radio(rentForm(again), "I'll add it later").check();
      await expect(box(rentForm(again), 'Amount')).toHaveCount(0);
      const water = billOn(again, 'water');
      await water.getByRole('checkbox', { name: 'Water', exact: true }).check();
      await box(water, 'Amount').fill('32');
      await fillWhen(water, { date: '2026-11-10' });
      await next(again);
      await expectStep(again, 4, 'Debts');
      expect((await ownRecords(again)).series.map((one) => one.name)).toEqual(['Pay', 'Water']);
      // And it's asked again on the way back, with nothing chosen for them.
      await back(again);
      await expect(radio(rentForm(again), 'Rent')).toBeChecked();
      await radio(rentForm(again), "I don't pay rent or a mortgage").check();
      await next(again);
      await expectStep(again, 4, 'Debts');
      await back(again);
      // "I don't pay rent or a mortgage" is kept when coming back.
      await expect(radio(rentForm(again), "I don't pay rent or a mortgage")).toBeChecked();
      // …except something a later step uses: the pay arrives in the account.
      await back(again);
      await expectStep(again, 2, 'Your pay');
      await back(again);
      await expectStep(again, 1, 'Your balance');
      await again.getByRole('button', { name: 'Remove Current account' }).click();
      await expect(again.getByTestId('added').getByRole('alert')).toHaveText(
        'Something added after this uses it. Remove that first.',
      );
      expect((await ownRecords(again)).accounts).toHaveLength(1);
    });

    test('test 5: looking at the example from the welcome changes nothing of the person’s own', async ({
      page,
    }) => {
      await startSetup(page, '2026-11-04');
      await fillBalance(page, { balance: '321.00' });
      await next(page);
      await expectStep(page, 2, 'Your pay');
      const before = await ownRecords(page);
      const plansBefore = (await storedPlans(page)).filter(
        (plan) => (plan as { isExample: boolean }).isExample === false,
      );

      await back(page);
      await expectStep(page, 1, 'Your balance');
      await back(page);
      await expect(page.getByRole('button', { name: 'Carry on making my plan' })).toBeVisible();
      await page.getByRole('button', { name: 'Look at an example plan' }).click();
      await expect(page).toHaveURL(/\/app\/$/);
      await expect(page.getByTestId('example-banner').locator('p')).toHaveText(
        'This is an example plan. Nothing here is yours.',
      );
      await expect(page.getByTestId('balance')).toContainText('£267.54');
      await noAxeProblems(page);
      // A change to the example stays in the example.
      await page
        .getByRole('button', { name: /^Family loan / })
        .first()
        .click();
      await page.getByRole('button', { name: 'Mark as paid' }).click();
      await expect(page.getByTestId('undo-bar')).toContainText('Family loan marked as paid.');

      await page.getByRole('button', { name: 'Go back to making my plan' }).click();
      await expect(page).toHaveURL(/\/setup\/$/);
      await page.getByRole('button', { name: 'Carry on making my plan' }).click();
      await expectStep(page, 1, 'Your balance');
      await expect(page.getByTestId('added')).toContainText('Current account');
      expect(await ownRecords(page)).toEqual(before);
      const plansAfter = (await storedPlans(page)).filter(
        (plan) => (plan as { isExample: boolean }).isExample === false,
      );
      expect(plansAfter.map((plan) => (plan as { id: string }).id)).toEqual(
        plansBefore.map((plan) => (plan as { id: string }).id),
      );
    });

    test('test 6: a date before today on any screen says so in plain words', async ({ page }) => {
      const message =
        "Pick today or a later date. If it's already gone, update your balance instead.";
      await startSetup(page, '2026-11-04');
      await fillBalance(page, { balance: '500' });
      await next(page);

      // Screen 2: the next payday.
      await expectStep(page, 2, 'Your pay');
      await fillPay(page, { date: '2026-11-03', amount: '450' });
      await next(page);
      await expect(page.getByText(message, { exact: true })).toBeVisible();
      await expect(box(page, 'Next payday')).toBeFocused();
      await noAxeProblems(page);
      await box(page, 'Next payday').fill('2026-11-06');
      await next(page);

      // Screen 3: rent and a bill, both before today. Nothing is saved until
      // both are right, and focus goes to the first, the rent (D203).
      await expectStep(page, 3, 'Home and bills');
      const rent = rentForm(page);
      await box(rent, 'Amount').fill('550');
      await fillWhen(rent, { date: '2026-11-01' });
      const phone = billOn(page, 'phone');
      await phone.getByRole('checkbox', { name: 'Phone', exact: true }).check();
      await box(phone, 'Amount').fill('18');
      await fillWhen(phone, { date: '2026-10-20' });
      await next(page);
      await expect(rent.getByText(message, { exact: true })).toBeVisible();
      await expect(phone.getByText(message, { exact: true })).toBeVisible();
      await expect(box(rent, 'Next payment')).toBeFocused();
      await noAxeProblems(page);
      expect((await ownRecords(page)).series.map((one) => one.name)).toEqual(['Pay']);
      await fillWhen(rent, { date: '2026-12-01' });
      await next(page);
      await expect(rent.getByText(message, { exact: true })).toHaveCount(0);
      await expect(box(phone, 'Next payment')).toBeFocused();
      await fillWhen(phone, { date: '2026-11-20' });
      // Rent left empty says to type it or choose no rent.
      await box(rent, 'Amount').fill('');
      await next(page);
      await expect(
        rent.getByText("Type the amount, for example 550. Or choose I'll add it later.", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(box(rent, 'Amount')).toBeFocused();
      await box(rent, 'Amount').fill('550');
      await next(page);

      // Screen 4: a debt's next payment (D798).
      await expectStep(page, 4, 'Debts');
      await fillDebts(page, [
        {
          name: 'Sofa finance',
          kind: 'Loan or something else',
          owed: '453.77',
          perMonth: '37.88',
          date: '2026-10-23',
        },
      ]);
      const debt = page.getByTestId('debt-form');
      await next(page);
      await expect(debt.getByText(message, { exact: true })).toBeVisible();
      await expect(box(debt, 'Next payment')).toBeFocused();
      await noAxeProblems(page);
      expect((await ownRecords(page)).debts ?? []).toEqual([]);
      await box(debt, 'Next payment').fill('2026-11-23');
      await next(page);

      // Here's your plan: money moved into a savings goal, from "Add a goal" (D356).
      await expectStep(page, 6, "Here's your plan");
      await page.getByRole('button', { name: 'Add a goal', exact: true }).click();
      const goal = page.getByRole('dialog', { name: 'Add a savings goal' });
      await box(goal, 'What are you saving for?').fill('Holiday');
      await box(goal, 'Target').fill('1200');
      await box(goal, 'Move into it').fill('50');
      // With one account, it's kept in a new savings account, named here (D226).
      await box(goal, 'Name of the savings account').fill('Savings');
      await radio(goal, 'Another way').check();
      await fillWhen(goal, { date: '2026-11-01' });
      await goal.getByRole('button', { name: 'Add goal', exact: true }).click();
      await expect(goal.getByText(message, { exact: true })).toBeVisible();
      await expect(box(goal, 'Next payment')).toBeFocused();
      await noAxeProblems(page);
      expect((await ownRecords(page)).goals ?? []).toEqual([]);
      await fillWhen(goal, { date: '2026-11-06' });
      await goal.getByRole('button', { name: 'Add goal', exact: true }).click();
      await expect(goal).toBeHidden();
      await expect(page.getByTestId('add-goal').getByTestId('added')).toContainText('Holiday');
    });

    test('test 7: the whole of setup, from the welcome to the plan, is 5 screens in 3 parts: Morgan with no debts in 23 taps', async ({
      page,
    }) => {
      // Counted as D363 and D787 do: every tap from Make my plan to Go to my plan (D803).
      await countTaps(page);
      await openFresh(page, MORGAN_TODAY);
      await expect(
        page.getByText('Set it up once, about 3 minutes. After that, just keep it up to date.', {
          exact: true,
        }),
      ).toBeVisible();
      expect(await tapsSoFar(page)).toBe(0);
      const seen: string[] = [];
      const bar = page.getByTestId('setup-parts');
      const fills = () =>
        bar
          .locator('span > span')
          .evaluateAll((parts) => parts.map((part) => (part as HTMLElement).style.width));
      const look = async () => {
        // Each screen's part at the top, with its bar of three, filled this far.
        await expect(bar.locator('span > span')).toHaveCount(3);
        seen.push((await page.getByRole('heading', { level: 1 }).textContent()) ?? '');
        await noAxeProblems(page);
      };
      await page.getByRole('button', { name: 'Make my plan' }).click();
      await expectStep(page, 1, 'Your balance');
      await look();
      expect(await fills()).toEqual(['50%', '0%', '0%']);
      await fillBalance(page, { balance: '86.40' });
      await next(page);
      await expectStep(page, 2, 'Your pay');
      await look();
      expect(await fills()).toEqual(['100%', '0%', '0%']);
      await fillPay(page, { date: '2026-12-11', amount: '520' });
      await next(page);
      await expectStep(page, 3, 'Home and bills');
      await look();
      expect(await fills()).toEqual(['100%', '50%', '0%']);
      await box(rentForm(page), 'Amount').fill('650');
      await fillWhen(rentForm(page), { date: '2027-01-01' });
      for (const [key, name, amount, date] of [
        ['council-tax', 'Council tax', '131', '2026-12-15'],
        ['energy', 'Energy', '72', '2026-12-15'],
        ['phone', 'Phone', '18', '2026-12-14'],
        ['broadband', 'Broadband', '28', '2026-12-17'],
      ] as const) {
        await billOn(page, key).getByRole('checkbox', { name, exact: true }).check();
        await box(billOn(page, key), 'Amount').fill(amount);
        await fillWhen(billOn(page, key), { date });
      }
      await next(page);
      await expectStep(page, 4, 'Debts');
      await look();
      expect(await fills()).toEqual(['100%', '100%', '0%']);
      await noDebts(page);
      await look();
      expect(await fills()).toEqual(['100%', '100%', '100%']);
      expect(seen).toEqual([...SCREEN_TITLES]);
      // His 6 date boxes (payday, rent and 4 bills) are each a tap.
      expect(await datesTyped(page)).toBe(6);
      const taps = (await tapsSoFar(page)) + 1;
      await goToMyPlan(page);
      test.info().annotations.push({
        type: 'setup',
        description: `${seen.length} screens after the welcome, ${taps} taps`,
      });
      expect(seen.length).toBe(5);
      expect(taps).toBe(MORGAN_TAPS);
    });

    test('test 7b: Morgan with a credit card sets up in 29 taps', async ({ page }) => {
      await countTaps(page);
      await morganToDebts(page);
      const before = await tapsSoFar(page);
      await fillDebts(page, [MORGAN_CARD]);
      await next(page);
      await expectStep(page, 6, "Here's your plan");
      // Yes, its name, its kind, the three boxes and Next (D811).
      expect((await tapsSoFar(page)) - before).toBe(7);
      const taps = (await tapsSoFar(page)) + 1;
      await goToMyPlan(page);
      test.info().annotations.push({ type: 'setup', description: `${taps} taps with a debt` });
      expect(taps).toBe(MORGAN_TAPS_WITH_A_DEBT);
    });

    test('test 8: progress saved on each of the old 8 steps opens the matching new screen, with nothing lost', async ({
      page,
    }) => {
      // Something added on every screen, a goal included, as the old steps had.
      await setUpEverything(page);
      const records = await ownRecords(page);
      const saved = await ownSetup(page);
      expect(saved.layout).toBe(2);
      const oldItems = asOldItems(saved.items);
      for (const [old, screen] of OLD_STEP_OPENS) {
        // As the old setup saved it: no layout, its own step numbers.
        await writeSetup(page, { step: old, items: oldItems, answers: saved.answers });
        await page.goto('/app/');
        await expect(page).toHaveURL(/\/setup\/$/);
        if (screen === null) {
          await expect(page.getByRole('button', { name: 'Carry on making my plan' })).toBeVisible();
          await page.getByRole('button', { name: 'Carry on making my plan' }).click();
          await expectStep(page, 1, 'Your balance');
        } else {
          await expectStep(page, screen, titleOf(screen));
        }
        await expectAddedOn(page, screen ?? 1);
        // Nothing lost: the plan is as it was.
        expect(await ownRecords(page)).toEqual(records);
      }
      await noAxeProblems(page);

      // An old "I don't pay rent" answer is still chosen (D358).
      await writeSetup(page, {
        step: 4,
        items: oldItems.filter((item) => item.kind !== 'rent'),
        answers: { ...saved.answers, noRent: true },
      });
      await page.goto('/app/');
      await expectStep(page, 3, 'Home and bills');
      await expect(radio(rentForm(page), "I don't pay rent or a mortgage")).toBeChecked();

      // A goal from the old savings step is on the plan's card, and Remove takes it back.
      await writeSetup(page, { step: 7, items: oldItems, answers: saved.answers });
      await page.goto('/app/');
      await expectStep(page, 6, "Here's your plan");
      await page.getByRole('button', { name: 'Remove Holiday' }).click();
      await expect(page.getByTestId('add-goal').getByRole('status')).toHaveText('Holiday removed.');
      expect((await ownRecords(page)).goals ?? []).toEqual([]);
      const goalGone = await ownRecords(page);

      // Every screen still lists what it added, and Remove still takes it back.
      await writeSetup(page, {
        step: 4,
        items: oldItems.filter((item) => item.kind !== 'goal'),
        answers: saved.answers,
      });
      await page.goto('/app/');
      await expectStep(page, 3, 'Home and bills');
      await page.getByRole('button', { name: 'Remove Phone' }).click();
      await expect(page.getByTestId('added').getByRole('listitem')).toHaveCount(1);
      expect((await ownRecords(page)).series.map((one) => one.name)).toEqual(
        goalGone.series.map((one) => one.name).filter((name) => name !== 'Phone'),
      );
      // Saving again saves the new layout, with every item on its new screen.
      const after = await ownSetup(page);
      expect(after.layout).toBe(2);
      expect(after.step).toBe(3);
      expect(after.items.map((item) => [item.kind, item.step])).toEqual(
        saved.items
          .filter((item) => item.kind !== 'bill' && item.kind !== 'goal')
          .map((item) => [item.kind, item.step]),
      );
    });

    test('test 9: "Add a goal" on the plan adds a savings goal, and Remove takes it back', async ({
      page,
    }) => {
      await startSetup(page, '2026-11-04');
      await fillBalance(page, { balance: '500' });
      await next(page);
      await fillPay(page, { date: '2026-11-06', amount: '450' });
      await next(page);
      for (const screen of [3, 4] as const) {
        await expectStep(page, screen, titleOf(screen));
        await skip(page);
      }
      await expectStep(page, 6, "Here's your plan");
      await expect(page.getByTestId('setup-first-goal')).toHaveCount(0);
      const card = page.getByTestId('add-goal');
      await expect(card).toContainText("Set a target and see the date you'll get there.");
      // With one account, the goal is kept in a new savings account, as before (D226).
      await addGoalOnPlan(page, { name: 'New phone', target: '300', move: '50' }, async (sheet) => {
        await expect(
          radio(sheet.getByRole('group', { name: 'Kept in' }), 'A new savings account'),
        ).toBeChecked();
        await box(sheet, 'Name of the savings account').fill('Savings');
        await expect(radio(sheet, 'Each payday, from Fri 6 Nov')).toBeChecked();
      });
      await expect(page.getByTestId('setup-first-goal')).toHaveText(
        'First savings goal reachedNew phone, Fri 11 Dec',
      );
      await expect(card.getByRole('button', { name: 'Add another goal' })).toBeFocused();
      await noAxeProblems(page);
      const records = await ownRecords(page);
      expect(records.goals?.map((one) => one.name)).toEqual(['New phone']);
      expect(records.accounts.map((one) => one.name)).toEqual(['Current account', 'Savings']);
      expect(records.series.map((one) => one.name)).toEqual(['Pay', 'Saving for New phone']);

      // Remove takes the goal, its new account and its moves back, as one undo (D221).
      await card.getByRole('button', { name: 'Remove New phone' }).click();
      await expect(card.getByRole('status')).toHaveText('New phone removed.');
      await expect(card.getByTestId('added')).toHaveCount(0);
      // Its row has gone, so focus moves to "Add a goal" (WCAG 2.4.3).
      await expect(card.getByRole('button', { name: 'Add a goal', exact: true })).toBeFocused();
      await expect(page.getByTestId('setup-first-goal')).toHaveCount(0);
      const after = await ownRecords(page);
      expect(after.goals ?? []).toEqual([]);
      expect(after.accounts.map((one) => one.name)).toEqual(['Current account']);

      // Added again, it's there on Home's plan and under More, Savings goals.
      await addGoalOnPlan(page, { name: 'New phone', target: '300', move: '50' }, async (sheet) => {
        await box(sheet, 'Name of the savings account').fill('Savings');
      });
      await goToMyPlan(page);
      await page
        .getByRole('navigation', { name: 'Main' })
        .getByRole('link', { name: 'More', exact: true })
        .click();
      await page.getByRole('link', { name: 'Savings goals' }).click();
      await expect(page.getByTestId('goal')).toContainText('New phone');
      await noAxeProblems(page);
    });

    test('test 10: on a slow phone, a debt added with "Add another debt" never takes the cursor from a box being typed in (D533)', async ({
      page,
    }) => {
      // The screen's next frame is held, as on a slow phone or a busy
      // computer, until the test lets it through: "Add another debt" moves
      // the cursor to the new form's name in that frame. GitHub's run found
      // the cursor taken from "What you owe now" while it was being typed
      // in, so the typing went into the debt's name.
      const holdFrames = () =>
        page.evaluate(() => {
          const held: FrameRequestCallback[] = [];
          Reflect.set(window, '__heldFrames', held);
          window.requestAnimationFrame = (callback) => held.push(callback);
        });
      const letFramesThrough = () =>
        page.evaluate(() => {
          const held = Reflect.get(window, '__heldFrames') as FrameRequestCallback[];
          for (const callback of held.splice(0)) callback(performance.now());
        });

      await straightToDebts(page);
      // Yes, then typing what's owed before the frame comes.
      await holdFrames();
      await page.getByRole('button', { name: 'Yes', exact: true }).click();
      const first = page.getByTestId('debt-form').first();
      await box(first, 'What you owe now').fill('600');
      await letFramesThrough();
      await expect(box(first, 'What you owe now')).toBeFocused();
      await expect(box(first, 'What you owe now')).toHaveValue('600');
      await expect(box(first, 'Name')).toHaveValue('');
      await box(first, 'Name').fill('Credit card');

      // "Add another debt", then typing what's owed before the frame comes.
      await page.getByRole('button', { name: 'Add another debt' }).click();
      const second = page.getByTestId('debt-form').last();
      await box(second, 'What you owe now').fill('453.77');
      await letFramesThrough();
      await expect(box(second, 'What you owe now')).toBeFocused();
      await expect(box(second, 'What you owe now')).toHaveValue('453.77');
      await expect(box(second, 'Name')).toHaveValue('');

      // With nothing typed before the frame, the cursor still goes to the new form's name.
      await page.getByRole('button', { name: 'Add another debt' }).click();
      await letFramesThrough();
      await expect(box(page.getByTestId('debt-form').last(), 'Name')).toBeFocused();
    });

    test('Debts (D798): the question has Yes and No and no Next, and No goes straight to the plan with no debt', async ({
      page,
    }) => {
      await morganToDebts(page);
      await expect(page.getByText('Part 2 of 3: Money out', { exact: true })).toBeVisible();
      await expect(
        page.getByText("Add anything you're paying off, to see the date each one is paid off.", {
          exact: true,
        }),
      ).toBeVisible();
      // A line in its card, not a headline (VOICE.md), naming the group of two buttons.
      await expect(question(page)).toBeVisible();
      await expect(question(page).getByRole('button')).toHaveText(['Yes', 'No']);
      await expect(
        page.getByRole('heading', { name: 'Do you owe on any cards or loans?' }),
      ).toHaveCount(0);
      // Nothing to go on with until it's answered, but Skip this step and Back as every screen.
      await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Skip this step', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add another debt' })).toHaveCount(0);
      await expect(
        page.getByText(
          'Interest, card limits and the rest are in the Debts tab, whenever you want them.',
          { exact: true },
        ),
      ).toBeVisible();
      await noAxeProblems(page);

      // No moves on in one tap.
      await page.getByRole('button', { name: 'No', exact: true }).click();
      await expectStep(page, 6, "Here's your plan");
      await expect(page.getByTestId('setup-first-debt')).toHaveCount(0);
      const records = await ownRecords(page);
      expect(records.debts ?? []).toEqual([]);
      expect(records.series.filter((one) => one.type === 'debt')).toEqual([]);
      expect((await ownSetup(page)).answers.noDebts).toBe(true);
      await noAxeProblems(page);

      // Back from the plan asks again: nothing was added.
      await back(page);
      await expectStep(page, 4, 'Debts');
      await expect(question(page)).toBeVisible();
    });

    test('Debts (D798, D811): Yes asks its name, its kind and three boxes, and Morgan’s card is saved as a credit card in pounds, paid monthly, paid off on Sun 21 Nov 2027', async ({
      page,
    }) => {
      await morganToDebts(page);
      await page.getByRole('button', { name: 'Yes', exact: true }).click();
      const form = page.getByTestId('debt-form');
      await expect(form).toHaveCount(1);
      // The cursor goes to its name, and the question has gone.
      await expect(box(form, 'Name')).toBeFocused();
      await expect(question(page)).toHaveCount(0);
      await expect(form.getByRole('heading', { name: 'A debt' })).toBeVisible();
      await expect(
        form.getByText('For example Credit card or Car loan.', { exact: true }),
      ).toBeVisible();
      // Only its name, its kind, what's owed now, and what's paid each month and when (D798, D811).
      await expect(form.getByRole('textbox')).toHaveCount(4);
      await expect(form.getByRole('checkbox')).toHaveCount(0);
      for (const label of ['Name', 'What you owe now', 'Paid each month', 'Next payment']) {
        await expect(box(form, label)).toBeVisible();
      }
      // "What kind?" comes after the name, with its three choices and nothing chosen (D265).
      await expect(kindGroup(form)).toBeVisible();
      await expect(form.getByRole('radio')).toHaveCount(3);
      for (const [index, choice] of KIND_CHOICES.entries()) {
        await expect(kindGroup(form).getByRole('radio').nth(index)).toHaveAccessibleName(choice);
        await expect(radio(kindGroup(form), choice)).not.toBeChecked();
      }
      const name = await box(form, 'Name').boundingBox();
      const kind = await kindGroup(form).boundingBox();
      const owed = await box(form, 'What you owe now').boundingBox();
      expect(name !== null && kind !== null && owed !== null).toBe(true);
      expect((name?.y ?? 0) < (kind?.y ?? 0) && (kind?.y ?? 0) < (owed?.y ?? 0)).toBe(true);
      await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Add another debt' })).toBeVisible();
      await noAxeProblems(page);
      await box(form, 'Name').fill(MORGAN_CARD.name);
      await radio(kindGroup(form), MORGAN_CARD.kind).check();
      await box(form, 'What you owe now').fill(MORGAN_CARD.owed);
      await box(form, 'Paid each month').fill(MORGAN_CARD.perMonth);
      await box(form, 'Next payment').fill(MORGAN_CARD.date);
      await expect(form.getByText('Mon 21 Dec', { exact: true })).toBeVisible();
      // Its payments end by themselves once it's paid off, and it says when (D862, D864).
      await expect(form.getByRole('group', { name: 'When it ends' })).toHaveCount(0);
      await expect(form.getByTestId('debt-end')).toHaveText(
        '12 payments, last on Sun 21 Nov 2027. Then Credit card is paid off.',
      );
      // Setup asks no rate, so it says no interest is counted, and where to add it (D869).
      await expect(form.getByTestId('debt-no-rate')).toHaveText(
        'No interest is counted. If it has interest, add its rate in the Debts tab.',
      );
      await noAxeProblems(page);
      await next(page);

      await expectStep(page, 6, "Here's your plan");
      // £600 at £50 a month from Mon 21 Dec 2026: its 12th payment, kept on a Sunday (D804).
      await expect(page.getByTestId('setup-first-debt')).toHaveText(
        'First debt paid offCredit card, Sun 21 Nov 2027',
      );
      await noAxeProblems(page);

      // Saved as a credit card in pounds (D811), with a payment on the 21st of every month, kept on that day.
      const records = await ownRecords(page);
      const current = records.accounts[0];
      expect(records.debts).toHaveLength(1);
      const debt = records.debts?.[0];
      expect(debt).toMatchObject({
        name: 'Credit card',
        kind: 'credit-card',
        currency: 'GBP',
        balance: 60000,
        balanceOn: MORGAN_TODAY,
        startingBalance: 60000,
      });
      const payments = records.series.filter((one) => one.debtId === debt?.id);
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({
        accountId: current?.id,
        name: 'Credit card',
        direction: 'out',
        amount: 5000,
        start: '2026-12-21',
        schedule: { kind: 'monthly', every: 1, on: { kind: 'day', day: 21 } },
        end: { kind: 'never' },
        holidayRule: 'keep',
        type: 'debt',
        isEstimate: false,
      });

      // The Debts tab says the same, and its interest, limit and the rest are there to add.
      await goToMyPlan(page);
      await page.goto('/app/debts/');
      const row = page.getByTestId('debt').filter({ hasText: 'Credit card' });
      await expect(row).toContainText('£600.00');
      await expect(row).toContainText('Paid off on Sun 21 Nov 2027');
      await page.getByRole('link', { name: /^Credit card/ }).click();
      await expect(page.getByTestId('left-now')).toContainText('£600.00');
      await page.getByRole('button', { name: 'Change its details', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Change this debt' });
      await expect(
        radio(sheet.getByRole('group', { name: 'What kind?' }), 'Card with a limit'),
      ).toBeChecked();
      await noAxeProblems(page);
    });

    test('Debts (D804, D811): each mistake says what to type, and the first takes the cursor', async ({
      page,
    }) => {
      await straightToDebts(page);
      await page.getByRole('button', { name: 'Yes', exact: true }).click();
      const form = page.getByTestId('debt-form');
      const kindMistake = 'Choose what kind of debt it is.';
      // Something typed, so it's checked: the rest is missing, its kind too.
      await box(form, 'Paid each month').fill('50');
      await next(page);
      await expect(
        form.getByText('Type a name, for example Credit card.', { exact: true }),
      ).toBeVisible();
      await expect(form.getByText(kindMistake, { exact: true })).toBeVisible();
      await expect(
        form.getByText('Type what you owe, for example 453.77.', { exact: true }),
      ).toBeVisible();
      await expect(form.getByText('Choose a date.', { exact: true })).toBeVisible();
      await expect(box(form, 'Name')).toBeFocused();
      await expect(box(form, 'Name')).toHaveAttribute('aria-invalid', 'true');
      for (const choice of KIND_CHOICES) {
        await expect(radio(kindGroup(form), choice)).toHaveAttribute('aria-invalid', 'true');
      }
      await noAxeProblems(page);
      expect((await ownRecords(page)).debts ?? []).toEqual([]);

      // Only its kind missing: the one mistake, read with each choice, and the cursor on the first.
      await box(form, 'Name').fill('Credit card');
      await box(form, 'What you owe now').fill('600');
      await box(form, 'Next payment').fill('2026-12-21');
      await next(page);
      await expect(form.getByText(kindMistake, { exact: true })).toBeVisible();
      await expect(
        form.getByText('Type a name, for example Credit card.', { exact: true }),
      ).toHaveCount(0);
      await expect(radio(kindGroup(form), 'Card with a limit')).toBeFocused();
      // Each is read with its own line, then the mistake (D856).
      for (const [index, choice] of KIND_CHOICES.entries()) {
        await expect(radio(kindGroup(form), choice)).toHaveAccessibleDescription(
          `${KIND_HINTS[index]} ${kindMistake}`,
        );
      }
      await noAxeProblems(page);
      expect((await ownRecords(page)).debts ?? []).toEqual([]);

      // A date before today, and nothing paid each month.
      await radio(kindGroup(form), 'Card with a limit').check();
      await box(form, 'Paid each month').fill('');
      await box(form, 'Next payment').fill('2026-12-01');
      await next(page);
      await expect(
        form.getByText('Type what you pay each month, for example 50.', { exact: true }),
      ).toBeVisible();
      await expect(
        form.getByText(
          "Pick today or a later date. If it's already gone, update your balance instead.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(form.getByText(kindMistake, { exact: true })).toHaveCount(0);
      await expect(radio(kindGroup(form), 'Card with a limit')).not.toHaveAttribute('aria-invalid');
      await expect(box(form, 'Paid each month')).toBeFocused();
      await noAxeProblems(page);
      await box(form, 'Paid each month').fill('50');
      await box(form, 'Next payment').fill('2026-12-21');
      await next(page);
      await expectStep(page, 6, "Here's your plan");
      expect((await ownRecords(page)).debts?.map((one) => [one.name, one.kind])).toEqual([
        ['Credit card', 'credit-card'],
      ]);
    });

    test('Debts (D811): each kind is saved as that kind, so a card’s limit works from day one', async ({
      page,
    }) => {
      await straightToDebts(page);
      await fillDebts(page, [
        MORGAN_CARD,
        {
          name: 'Trainers',
          kind: 'Pay later',
          company: 'Klarna',
          amount: '40',
          every: 'Every month',
          next: '2026-12-14',
          last: '2027-02-14',
        },
        {
          name: 'Car loan',
          kind: 'Loan or something else',
          owed: '2400',
          perMonth: '200',
          date: '2026-12-28',
        },
      ]);
      // Each card has its own choice: picking one leaves the others as they are.
      const forms = page.getByTestId('debt-form');
      await expect(forms).toHaveCount(3);
      await expect(radio(kindGroup(forms.nth(0)), 'Card with a limit')).toBeChecked();
      await expect(radio(kindGroup(forms.nth(1)), 'Pay later')).toBeChecked();
      await expect(radio(kindGroup(forms.nth(2)), 'Loan or something else')).toBeChecked();
      await noAxeProblems(page);
      await next(page);
      await expectStep(page, 6, "Here's your plan");
      // A pay-later choice is PrePenny's pay-later kind (D811), a purchase
      // with its company, owing its payments added up (D843).
      const debts = (await ownRecords(page)).debts ?? [];
      expect(debts.map((one) => [one.name, one.kind, one.company, one.balance])).toEqual([
        ['Credit card', 'credit-card', undefined, 60000],
        ['Trainers', 'pay-later', 'Klarna', 12000],
        ['Car loan', 'loan', undefined, 240000],
      ]);

      // A card's limit, added on the Debts tab, shows what's used straight away.
      await goToMyPlan(page);
      await page.goto('/app/debts/');
      await page.getByRole('link', { name: /^Credit card/ }).click();
      await page.getByRole('button', { name: 'Change its details', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Change this debt' });
      await box(sheet, 'Limit, if it has one').fill('1200');
      await sheet.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(sheet).toBeHidden();
      await expect(page.getByTestId('card-limit')).toContainText('£600.00 of £1,200.00 used');
      await noAxeProblems(page);
    });

    test('Debts (D798): "Add another debt", "Remove this debt", and coming back lists each debt with Remove', async ({
      page,
    }) => {
      await straightToDebts(page);
      await fillDebts(page, [MORGAN_CARD]);
      await page.getByRole('button', { name: 'Add another debt' }).click();
      const second = page.getByTestId('debt-form').last();
      await expect(page.getByTestId('debt-form')).toHaveCount(2);
      await expect(box(second, 'Name')).toBeFocused();
      await box(second, 'Name').fill('Car loan');
      await noAxeProblems(page);
      // Removing a form keeps nothing of it, and the cursor goes to "Add another debt".
      await second.getByRole('button', { name: 'Remove this debt' }).click();
      await expect(page.getByTestId('debt-form')).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Add another debt' })).toBeFocused();
      await next(page);
      await expectStep(page, 6, "Here's your plan");
      expect((await ownRecords(page)).debts?.map((one) => one.name)).toEqual(['Credit card']);

      // Back on Debts: the card, with Remove, and no question.
      await back(page);
      await expectStep(page, 4, 'Debts');
      const added = page.getByTestId('added').getByRole('listitem');
      await expect(added).toHaveCount(1);
      await expect(added.first()).toContainText(
        'Credit card£600.00 owed. £50.00, monthly on the 21st, next Mon 21 Dec',
      );
      await expect(question(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Add another debt' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible();
      await noAxeProblems(page);

      // Back to Home and bills, skipped as before, and on again: still there.
      await back(page);
      await expectStep(page, 3, 'Home and bills');
      await skip(page);
      await expectStep(page, 4, 'Debts');
      await expect(added).toHaveCount(1);

      // Remove takes the debt and its payment back, as one undo (D221), and the question is asked again.
      await page.getByRole('button', { name: 'Remove Credit card' }).click();
      await expect(page.getByTestId('added')).toHaveCount(0);
      await expect(question(page)).toBeVisible();
      const records = await ownRecords(page);
      expect(records.debts ?? []).toEqual([]);
      expect(records.series.filter((one) => one.type === 'debt')).toEqual([]);
    });

    test('Debts (D798): Skip this step goes on to the plan, and progress saved on Debts opens Debts again', async ({
      page,
      context,
    }) => {
      await straightToDebts(page);
      await page.close();
      const again = await context.newPage();
      await again.emulateMedia({ colorScheme });
      await openAgain(again, MORGAN_TODAY);
      await expectStep(again, 4, 'Debts');
      await expect(question(again)).toBeVisible();
      await noAxeProblems(again);
      await skip(again);
      await expectStep(again, 6, "Here's your plan");
      expect((await ownRecords(again)).debts ?? []).toEqual([]);
      // Skipped, not answered: Back asks the question again.
      expect((await ownSetup(again)).answers.noDebts).toBeUndefined();
      await back(again);
      await expectStep(again, 4, 'Debts');
      await expect(question(again)).toBeVisible();
    });
  });
}

/** Opens PrePenny again on the same phone, with the same test-only today. */
async function openAgain(page: Page, today: string) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, { today }] as const);
  await page.goto('/app/');
  await expect(page).toHaveURL(/\/setup\/$/);
}

test('the welcome says what PrePenny is, how long setting it up takes, with Make my plan and Look at an example plan', async ({
  page,
}) => {
  await openFresh(page, '2026-11-04');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('PrePenny');
  await expect(page.getByText('Plan every penny before payday.', { exact: true })).toBeVisible();
  await expect(
    page.getByText(
      "See what's left after every payment, the lowest point ahead and when each debt is paid off.",
      { exact: true },
    ),
  ).toBeVisible();
  // Before setup starts (D356).
  await expect(
    page.getByText('Set it up once, about 3 minutes. After that, just keep it up to date.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Look at an example plan' })).toBeVisible();
  await noAxeProblems(page);
  // The website's first page is the same welcome.
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Make my plan' })).toBeVisible();
});

/**
 * Every tap of Morgan's whole setup with no debts, from Make my plan to Go
 * to my plan (test 7, D803), counted as D363 does: Make my plan, the
 * balance and Next; the payday, the amount and Next; rent's amount and
 * date, each bill's tick, amount and date, and Next; No; Go to my plan.
 */
const MORGAN_TAPS = 23;

/**
 * The same with his credit card (test 7b, D803, D811): Yes, its name, its
 * kind, the three boxes and Next, where No was one tap.
 */
const MORGAN_TAPS_WITH_A_DEBT = 29;

interface StoredSetup {
  readonly layout?: number;
  readonly step: number | 'done';
  readonly items: readonly { readonly kind: string; readonly step: number }[];
  readonly answers: Record<string, unknown>;
}

/** How far setup has got, as the phone keeps it with the person's own plan. */
async function ownSetup(page: Page): Promise<StoredSetup> {
  const plans = (await storedPlans(page)) as { isExample: boolean; setup?: StoredSetup }[];
  const own = plans.find((plan) => !plan.isExample);
  if (own?.setup === undefined) throw new Error('No setup on the phone.');
  return own.setup;
}

/** Writes how far setup has got straight into the phone's database, as an older PrePenny saved it. */
async function writeSetup(page: Page, setup: unknown) {
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('prepenny');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const store = db.transaction('plans', 'readwrite').objectStore('plans');
          const all = store.getAll();
          all.onsuccess = () => {
            const own = (all.result as { isExample: boolean }[]).find((plan) => !plan.isExample);
            if (own === undefined) {
              db.close();
              reject(new Error('No plan of its own on the phone.'));
              return;
            }
            const put = store.put({ ...own, setup: value });
            put.onsuccess = () => {
              db.close();
              resolve();
            };
            put.onerror = () => reject(put.error);
          };
        };
      }),
    setup,
  );
}
