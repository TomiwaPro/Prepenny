// Step 5b-2's payday card and More, Your pay (D785 to D789), at 320px and
// 360px wide, in light and dark, checked by axe. The example person is made
// up: Morgan, a shift worker paid about £520 every Friday, who sets up on
// Thu 10 Dec 2026 with £94.60, through the 5 screens (D798), as anyone would.
// Their payday on Fri 11 Dec is the engine's test (D788): £614.60 in the
// bank, £249.00 due before Fri 18 Dec, and £345.60 left to spend.

import { expect, type Page, test } from '@playwright/test';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { paydayButton } from './coming-up.ts';
import { settingScript } from './fixtures.ts';
import { noSidewaysScroll } from './journeys.ts';
import {
  addAccount,
  addIncome,
  billOn,
  box,
  countTaps,
  fillBalance,
  fillPay,
  fillWhen,
  goToMyPlan,
  next,
  noAxeProblems,
  noDebts,
  openYourPay,
  ownRecords,
  radio,
  rentForm,
  startSetup,
  tapsSoFar,
  yourPaySheet,
} from './setup.ts';

const SETUP_DAY = '2026-12-10';
const PAYDAY = '2026-12-11';
const NB = ' ';
const day = (text: string) => text.replaceAll(' ', NB);

/** Morgan's setup on Thu 10 Dec: what setup asks, and no debts. */
async function setUpMorgan(page: Page) {
  await startSetup(page, SETUP_DAY);
  await fillBalance(page, { balance: '94.60' });
  await next(page);
  await fillPay(page, { often: 'Every week', date: PAYDAY, amount: '520' });
  await next(page);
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
  await noDebts(page);
  await goToMyPlan(page);
}

/** Opens Home of Morgan's plan on another day, with the test-only today (D201). */
async function openHomeOn(page: Page, today: string) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, { today }] as const);
  await page.goto('/app/');
  await expect(page.getByTestId('lowest-point')).toBeVisible();
  await expect(page.getByText(/^Working out/)).toHaveCount(0);
}

const card = (page: Page) => page.getByTestId('payday');
const dueRows = (page: Page) => card(page).getByTestId('payday-due');

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`The payday card, ${colorScheme}`, () => {
    test.describe.configure({ timeout: 120_000 });
    test.use({ colorScheme });

    test("on payday Home starts with It's payday: what came in, what's due and what's left, in 6 taps (D785, D787, D788)", async ({
      page,
    }) => {
      await setUpMorgan(page);
      // The day before payday: no card.
      await expect(card(page)).toHaveCount(0);

      await openHomeOn(page, PAYDAY);
      await expect(card(page)).toBeVisible();
      // It's the first thing on Home, before the balance.
      const top = await card(page).boundingBox();
      const balance = await page.getByTestId('balance').first().boundingBox();
      expect(top !== null && balance !== null && top.y < balance.y).toBe(true);
      await expect(card(page).getByRole('heading', { level: 2 })).toHaveText("It's payday");
      await expect(card(page)).toContainText(
        `What came in, what's due before ${day('Fri 18 Dec')}, and what's left.`,
      );
      // Filled in with the usual amount, an estimate (D784, D800).
      const cameIn = box(card(page), 'What came in');
      await expect(cameIn).toHaveValue('520.00');
      await expect(card(page)).toContainText(
        'About £520.00 was planned. Change it to what your bank shows.',
      );
      await expect(card(page)).toContainText(`Due before ${day('Fri 18 Dec')}£249.00`);
      await expect(dueRows(page)).toHaveText([
        `Phone£18.00${day('Mon 14 Dec')}Mark paid`,
        `Council tax£131.00${day('Tue 15 Dec')}Mark paid`,
        `Energy£72.00${day('Tue 15 Dec')}Mark paid`,
        `Broadband£28.00${day('Thu 17 Dec')}Mark paid`,
      ]);
      const left = card(page).getByTestId('payday-left');
      await expect(left).toContainText(`Left to spend until ${day('Fri 18 Dec')}`);
      await expect(left).toContainText('£345.60');
      await expect(left).toContainText("After what's due, keeping at least £20.");
      // "This pay has to cover" isn't shown on payday: the card says it (D797).
      await expect(page.getByTestId('this-pay')).toHaveCount(0);
      await noAxeProblems(page);
      await noSidewaysScroll(page);

      // £548.20 came in, and each bill is marked paid: 6 taps (D787).
      await countTaps(page);
      await page.reload();
      await expect(card(page)).toBeVisible();
      await box(card(page), 'What came in').fill('548.20');
      await card(page).getByRole('button', { name: 'Save what came in' }).click();
      const came = card(page).getByTestId('payday-came-in');
      await expect(came).toContainText('£548.20 came in today.');
      await expect(came.getByRole('button', { name: 'Change what came in' })).toBeVisible();
      await expect(left).toContainText('£373.80');
      await expect(page.getByTestId('now')).toHaveText('About £642.80 now');
      for (const name of ['Phone', 'Council tax', 'Energy', 'Broadband']) {
        await card(page)
          .getByRole('button', { name: `Mark paid: ${name}` })
          .click();
        await expect(dueRows(page).filter({ hasText: name })).toContainText('Paid');
      }
      expect(await tapsSoFar(page)).toBe(6);
      // Paying what was planned leaves what's left to spend as it was.
      await expect(left).toContainText('£373.80');
      await noAxeProblems(page);
      await noSidewaysScroll(page);
    });

    test('marking a bill paid can be undone, and what came in can be changed (D785, D786)', async ({
      page,
    }) => {
      await setUpMorgan(page);
      await openHomeOn(page, PAYDAY);
      await box(card(page), 'What came in').fill('548.20');
      await card(page).getByRole('button', { name: 'Save what came in' }).click();
      await expect(page.getByTestId('now')).toHaveText('About £642.80 now');

      await card(page).getByRole('button', { name: 'Mark paid: Phone' }).click();
      await expect(dueRows(page).first()).toContainText('Paid');
      await expect(page.getByTestId('undo-bar')).toContainText('Phone marked as paid.');
      await expect(page.getByTestId('now')).toHaveText('About £624.80 now');
      await expect(card(page).getByTestId('payday-left')).toContainText('£373.80');
      await page.getByTestId('undo-bar').getByRole('button', { name: 'Undo' }).click();
      await expect(card(page).getByRole('button', { name: 'Mark paid: Phone' })).toBeVisible();
      await expect(page.getByTestId('now')).toHaveText('About £642.80 now');

      // Change: the box again, with what was saved.
      await card(page).getByRole('button', { name: 'Change what came in' }).click();
      await expect(box(card(page), 'What came in')).toHaveValue('548.20');
      await box(card(page), 'What came in').fill('550');
      await card(page).getByRole('button', { name: 'Save what came in' }).click();
      await expect(card(page).getByTestId('payday-came-in')).toContainText(
        '£550.00 came in today.',
      );
      await expect(card(page).getByTestId('payday-left')).toContainText('£375.60');
      await noAxeProblems(page);

      // The day after payday, the card has gone.
      await openHomeOn(page, '2026-12-12');
      await expect(card(page)).toHaveCount(0);
    });

    test('what came in left empty says what to type, with the cursor on the box', async ({
      page,
    }) => {
      await setUpMorgan(page);
      await openHomeOn(page, PAYDAY);
      await box(card(page), 'What came in').fill('');
      await card(page).getByRole('button', { name: 'Save what came in' }).click();
      await expect(card(page)).toContainText('Type what came in, for example 548.20.');
      await expect(box(card(page), 'What came in')).toBeFocused();
      await noAxeProblems(page);
      // Nothing was saved: the pay is still only planned.
      await expect(card(page).getByTestId('payday-came-in')).toHaveCount(0);
    });
  });

  test.describe(`More, Your pay, ${colorScheme}`, () => {
    test.describe.configure({ timeout: 150_000 });
    test.use({ colorScheme });

    test('a pay pattern from the next payday, moving at Christmas and New Year (D789)', async ({
      page,
    }) => {
      await setUpMorgan(page);
      await openYourPay(page);
      await expect(page.getByTestId('income')).toContainText(
        `About £520.00, every Friday, next ${day('Fri 11 Dec')}`,
      );
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      const sheet = await yourPaySheet(page, 'My pay changes in a pattern');
      await expect(sheet).toContainText(
        `Type what comes in each payday, from ${day('Fri 11 Dec')}. Up to 8 paydays.`,
      );
      const amounts = ['452', '469', '592', '618'];
      for (const [at, amount] of amounts.entries()) {
        if (at >= (await sheet.getByRole('textbox').count())) {
          await sheet.getByRole('button', { name: 'Add a payday' }).click();
        }
        await sheet.getByRole('textbox').nth(at).fill(amount);
      }
      await noAxeProblems(page);
      await sheet.getByRole('button', { name: 'Save the pattern' }).click();
      await expect(sheet).toBeHidden();
      await expect(page.getByTestId('income')).toContainText('It changes in a pattern.');
      await expect(page.getByTestId('income')).toContainText('About £452.00');

      // Coming up: each Friday's amount, round again from the fifth; Christmas
      // Day and New Year's Day move pay to the Thursday before.
      await page.goto('/app/coming-up/');
      for (const [date, amount] of [
        ['2026-12-11', '£452.00'],
        ['2026-12-18', '£469.00'],
        ['2026-12-24', '£592.00'],
        ['2026-12-31', '£618.00'],
      ] as const) {
        await expect(paydayButton(page, date)).toContainText(amount);
      }
      await page.getByRole('button', { name: 'Show another month' }).click();
      await expect(paydayButton(page, '2027-01-08')).toContainText('£452.00');
    });

    test('overtime, a second income, the main pay, and part put aside once there is a second account (D789)', async ({
      page,
    }) => {
      await setUpMorgan(page);
      // Overtime and missed shifts: saved to Your job.
      const overtime = await yourPaySheet(page, 'Overtime and missed shifts');
      await box(overtime, 'Overtime rate an hour').fill('15.50');
      await box(overtime, `${day('Fri 11 Dec')} pays for work up to`).fill('2026-12-06');
      await radio(overtime, 'Do this later').check();
      await noAxeProblems(page);
      await overtime.getByRole('button', { name: 'Save these details' }).click();
      await expect(overtime).toBeHidden();
      await expect(page.getByText('Overtime details saved.')).toBeVisible();

      // Put part aside needs a second account first.
      await openYourPay(page);
      await expect(page.getByText('Add a second account first, in More, Accounts.')).toBeVisible();

      // Another income: the main pay is still the first.
      await addIncome(page, async (sheet) => {
        await box(sheet, 'Name').fill('Weekend bar work');
        await radio(sheet, 'Every 2 weeks').check();
        await box(sheet, 'Next payday').fill('2026-12-19');
        await box(sheet, 'How much comes in, after tax').fill('120');
        await noAxeProblems(page);
      });
      await openYourPay(page);
      await expect(page.getByTestId('income')).toHaveCount(2);
      await expect(page.getByTestId('income').first()).toContainText('Main pay');
      await noAxeProblems(page);
      await noSidewaysScroll(page);

      // With savings, 10% of each pay goes aside from the next payday.
      await addAccount(page, { name: 'Savings', kind: 'Savings', balance: '0', warning: '0' });
      const aside = await yourPaySheet(page, 'Put part of it aside');
      await box(aside, 'How much, as a percentage').fill('10');
      await radio(aside.getByRole('group', { name: 'Move it to' }), 'Savings').check();
      await aside.getByRole('button', { name: 'Put it aside' }).click();
      await expect(aside).toBeHidden();
      await openYourPay(page);
      await expect(page.getByText('10% goes to Savings each payday.')).toBeVisible();
      const records = await ownRecords(page);
      expect(records.series.map((one) => one.name)).toContain('Weekend bar work');
    });
  });
}
