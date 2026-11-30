// The owner's answer on D755 (D757): typing a budget's usual amount again in
// Change this budget puts back what was taken off a week or month from this
// one on, and the sheet says so before saving, naming each week or month,
// with the total when there's more than one. Nothing taken off, nothing said.
// On Sam's example, at 320px and 360px, in light and dark, checked by axe:
//
// 1. Food, £120.00 a week, taken lower this week and next: the box starts
//    at this week's £80.00, and typing £120.00 says "£60.00 was taken off
//    Food: £40.00 this week and £20.00 next week. Saving puts it all back."
// 2. Only next week taken lower, as for a budget that leaves at the start
//    of each week, lowered mid-week: the box starts at the usual £120.00,
//    and typing it again says "£20.00 was taken off next week's Food.
//    Saving puts it back.", then puts it back; Undo takes that back.
//
// A day of question 41's Food, "this month's", is in bank-shows.spec.ts, test 6.

import type { Locator, Page } from '@playwright/test';
import type { PaymentChange, PlanRecords } from '@prepenny/engine';
import { examplePlan } from '../data/example-plan.ts';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { axeOnceStill } from './axe.ts';
import { AXE_TAGS as tags } from './coming-up.ts';
import { expect, settingScript, test } from './fixtures.ts';
import { noSidewaysScroll } from './journeys.ts';

async function noAxeProblems(page: Page) {
  expect((await (await axeOnceStill(page)).withTags(tags).analyze()).violations).toEqual([]);
}

/** Sam's example with Food, £120.00 a week, all of it leaving at the start of each week, Fri to Thu. */
function withFood(changes: readonly PaymentChange[]): PlanRecords {
  return {
    ...examplePlan,
    budgets: [
      {
        id: 'food',
        accountId: 'current',
        name: 'Food',
        amount: 12_000,
        every: 'week',
        leaves: 'at-start',
        rollOver: false,
        startsOn: '2026-10-30',
        createdAt: '2026-10-24T09:00:00Z',
      },
    ],
    changes: [...(examplePlan.changes ?? []), ...changes],
  };
}

/** A week of Food taken lower on its own, as "your bank shows less" keeps it (D682). */
const lower = (start: string, amount: number): PaymentChange => ({
  seriesId: 'food',
  originalDate: start,
  amount,
});

/** Budgets, on the test-only today (D201), with Food's card. */
async function openBudgets(page: Page, today: string, plan: PlanRecords): Promise<Locator> {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, { today, plan }] as const);
  await page.goto('/app/budgets/');
  const food = page.getByTestId('budget').and(page.locator('[data-budget="Food"]'));
  await expect(food).toBeVisible();
  return food;
}

async function changeFood(page: Page, food: Locator) {
  await food.getByRole('button', { name: 'Change Food' }).click();
  const sheet = page.getByRole('dialog', { name: 'Change this budget' });
  await expect(sheet).toBeVisible();
  return { sheet, amount: sheet.getByRole('textbox', { name: 'Amount' }) };
}

const undoBar = (page: Page) => page.getByTestId('undo-bar');

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Saving the usual amount puts back what was taken off, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('1. this week and next taken lower: each, and the total, before saving (D757)', async ({
      page,
    }) => {
      const food = await openBudgets(
        page,
        '2026-11-06',
        withFood([lower('2026-11-06', 8000), lower('2026-11-13', 10_000)]),
      );
      await expect(food).toContainText('£80.00 a week, from Current account');
      const { sheet, amount } = await changeFood(page, food);
      const line = sheet.getByTestId('puts-back');
      await expect(amount).toHaveValue('80.00');
      await expect(line).toHaveCount(0);

      await amount.fill('120');
      const words =
        '£60.00 was taken off Food: £40.00 this week and £20.00 next week. Saving puts it all back.';
      await expect(line).toHaveText(words);
      // Read out with the box, after "From this week on."
      await expect(amount).toHaveAccessibleDescription(`From this week on. ${words}`);
      await noSidewaysScroll(page);
      await noAxeProblems(page);

      // Any other amount replaces them, as before (D687): nothing extra.
      await amount.fill('90');
      await expect(line).toHaveCount(0);
      await amount.fill('120.00');
      await expect(line).toHaveText(words);

      await sheet.getByRole('button', { name: 'Save' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText('Food changed.');
      await expect(food).toContainText('£120.00 a week, from Current account');

      // Nothing taken off now, so nothing more to say.
      const again = await changeFood(page, food);
      await expect(again.amount).toHaveValue('120.00');
      await again.amount.fill('');
      await again.amount.fill('120');
      await expect(again.sheet.getByTestId('puts-back')).toHaveCount(0);
      await noAxeProblems(page);
    });

    test('2. only next week taken lower: typing the usual amount again puts it back (D757)', async ({
      page,
    }) => {
      // Sun 8 Nov: this week's Food left on Friday, so next week's was taken lower.
      const food = await openBudgets(page, '2026-11-08', withFood([lower('2026-11-13', 10_000)]));
      await expect(food).toContainText('£120.00 a week, from Current account');
      const { sheet, amount } = await changeFood(page, food);
      const line = sheet.getByTestId('puts-back');
      await expect(amount).toHaveValue('120.00');
      // Only once it's typed.
      await expect(line).toHaveCount(0);
      await amount.fill('');
      await amount.fill('120');
      const words = "£20.00 was taken off next week's Food. Saving puts it back.";
      await expect(line).toHaveText(words);
      await expect(amount).toHaveAccessibleDescription(`From this week on. ${words}`);
      await noSidewaysScroll(page);
      await noAxeProblems(page);

      await sheet.getByRole('button', { name: 'Save' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText('Food changed.');
      const again = await changeFood(page, food);
      await again.amount.fill('');
      await again.amount.fill('120');
      await expect(again.sheet.getByTestId('puts-back')).toHaveCount(0);
      await again.sheet.getByRole('button', { name: 'Close' }).click();
      await expect(again.sheet).toBeHidden();

      // Undo takes it back, so next week's is taken lower again.
      await undoBar(page).getByRole('button', { name: 'Undo' }).click();
      await expect(undoBar(page)).toHaveText('Change undone.');
      const undone = await changeFood(page, food);
      await undone.amount.fill('');
      await undone.amount.fill('120');
      await expect(undone.sheet.getByTestId('puts-back')).toHaveText(words);
    });
  });
}
