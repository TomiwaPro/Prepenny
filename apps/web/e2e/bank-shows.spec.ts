// Step 4n (Ideas 2, question 19, D681 to D686): "Your bank shows £40.00 less
// than PrePenny expected since Sun 25 Oct.", with the new lowest point, then
// "Take £40.00 off your spending money?". On Sam's example on Fri 6 Nov, at
// 320px and 360px, in light and dark, checked by axe:
//
// 1. Less, and the offer taken: neither answer is chosen at the start
//    (D265), Yes shows "This week: £14.00 instead of £54.00." before
//    saving, Done saves it as one change, and Undo takes it back.
// 2. "No, leave it as it is" changes nothing, after Yes showed two weeks.
// 3. More: "Your bank shows £12.30 more ...", with no offer.
// 4. Question 41 (D749): with Food, £120.00 a month spread across the days,
//    added before the Spending money, £40.00 comes off Friday's Food then
//    the Spending money: "This week: £47.60 instead of £87.60."
// 5. And £80.00 comes off this week's days of Food, one after another,
//    so it's all this week: "This week: £7.60 instead of £87.60."
// 6. Typing Food's own £120.00 back in Change this budget puts back the
//    day taken off (D755), and says so before saving: "£4.80 was taken off
//    this month's Food. Saving puts it back." (D757).
//
// Two people on two phones are in bank-shows-together.spec.ts.

import type { Locator, Page, TestInfo } from '@playwright/test';
import type { PlanRecords } from '@prepenny/engine';
import { examplePlan } from '../data/example-plan.ts';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { strings } from '../strings/en-GB.ts';
import { axeOnceStill } from './axe.ts';
import { layoutProblems, MINUS, AXE_TAGS as tags } from './coming-up.ts';
import { expect, settingScript, test } from './fixtures.ts';
import { noSidewaysScroll } from './journeys.ts';

const t = strings.updateBalance;
const s = ' ';
const FRI_6_NOV = '2026-11-06';
const SCREENS = '../../docs/screens/4n';

/** True for the runs that save the screenshots: 360px, light, and 320px, dark. */
const shoots = (info: TestInfo, colorScheme: string) =>
  (colorScheme === 'light' && info.project.name === 'phone-360') ||
  (colorScheme === 'dark' && info.project.name === 'phone-320');
const shot = (info: TestInfo, colorScheme: string, name: string) =>
  `${SCREENS}/${name}-${info.project.name === 'phone-320' ? '320' : '360'}-${colorScheme}.png`;

async function noAxeProblems(page: Page) {
  expect((await (await axeOnceStill(page)).withTags(tags).analyze()).violations).toEqual([]);
}

/** Sam's example on Fri 6 Nov (the test-only today, D201). */
async function openOnFri6Nov(page: Page) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, { today: FRI_6_NOV }] as const);
  await page.goto('/app/');
  await expect(page.getByTestId('balance')).toBeVisible();
  await expect(page.getByTestId('left-to-spend')).toHaveText('£54.00');
}

/**
 * Question 41's example (D749): Sam's example with Food, £120.00 a month
 * from the current account, spread across the days, added before his
 * Spending money. On Fri 6 Nov it leaves £4.80 a day to Mon 30 Nov.
 */
const withFood: PlanRecords = {
  ...examplePlan,
  budgets: [
    {
      id: 'food',
      accountId: 'current',
      name: 'Food',
      amount: 12_000,
      every: 'month',
      leaves: 'spread',
      rollOver: false,
      startsOn: '2026-10-25',
      createdAt: '2026-10-24T09:00:00Z',
    },
  ],
};

/** Sam's example with question 41's Food, on Fri 6 Nov: seven days of Food and £54.00 this week. */
async function openWithFood(page: Page) {
  await page.addInitScript(settingScript, [
    TEST_SETTING_KEY,
    { today: FRI_6_NOV, plan: withFood },
  ] as const);
  await page.goto('/app/');
  await expect(page.getByTestId('balance')).toBeVisible();
  await expect(page.getByTestId('left-to-spend')).toHaveText('£87.60');
}

const undoBar = (page: Page) => page.getByTestId('undo-bar');

/**
 * Update balance: what the bank shows, then everything from today or
 * earlier ticked as gone except today's £54.00 of spending money, which
 * is still to spend this week. Gives the sheet at its last step.
 */
async function updateTo(page: Page, balance: string, expected = '£443.99'): Promise<Locator> {
  await page.getByRole('button', { name: 'Update balance', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Update balance' });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Type what your bank shows now').fill(balance);
  await sheet.getByRole('button', { name: 'Next' }).click();
  await expect(sheet.getByTestId('balance-compare')).toContainText(
    `The plan expected ${expected} by the end of today.`,
  );
  await sheet.getByRole('button', { name: 'Next' }).click();
  await sheet.getByRole('button', { name: 'Tick all' }).click();
  await sheet
    .getByRole('checkbox', { name: `Fri${s}6${s}Nov, Spending money, ${MINUS}£54.00` })
    .uncheck();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet.getByRole('heading', { name: 'Balance updated' })).toBeVisible();
  await expect(sheet.getByText('10 payments ticked as paid.')).toBeVisible();
  return sheet;
}

const question = (sheet: Locator, amount: string) =>
  sheet.getByRole('group', { name: t.takeOff(amount) });

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Your bank shows less, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('1. less: £40.00 less since Sun 25 Oct, taken off this week, then Undo', async ({
      page,
    }, info) => {
      await openOnFri6Nov(page);
      const sheet = await updateTo(page, '457.99');
      await expect(sheet.getByTestId('bank-shows')).toHaveText(
        `Your bank shows £40.00 less than PrePenny expected since Sun${s}25${s}Oct.`,
      );
      await expect(sheet.getByTestId('balance-lowest')).toContainText(
        `£115.69 on Tue${s}10${s}Nov, after Sofa finance`,
      );
      const asked = question(sheet, '£40.00');
      await expect(asked).toBeVisible();
      const yes = asked.getByRole('radio', { name: 'Yes, take it off' });
      const no = asked.getByRole('radio', { name: 'No, leave it as it is' });
      // Neither answer is chosen at the start (D265).
      await expect(yes).not.toBeChecked();
      await expect(no).not.toBeChecked();
      await expect(sheet.getByTestId('take-off-weeks')).toHaveCount(0);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await sheet.screenshot({ path: shot(info, colorScheme, 'less-asked') });
      }

      // Done with neither chosen asks first, and changes nothing.
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet.getByText('Choose Yes or No first.')).toBeVisible();
      await expect(yes).toBeFocused();
      await noAxeProblems(page);

      // Yes shows the result before saving.
      await yes.check();
      await expect(sheet.getByText('Choose Yes or No first.')).toHaveCount(0);
      await expect(sheet.getByTestId('take-off-weeks').getByRole('listitem')).toHaveText([
        'This week: £14.00 instead of £54.00.',
      ]);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await sheet.screenshot({ path: shot(info, colorScheme, 'less-yes') });
      }
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet).toBeHidden();

      // One change, with Undo.
      await expect(undoBar(page)).toContainText('£40.00 taken off your spending money.');
      await expect(page.getByTestId('left-to-spend')).toHaveText('£14.00');
      await expect(page.getByTestId('balance')).toHaveText('£457.99');
      await expect(page.getByTestId('lowest-point')).toContainText('£155.69');
      await noAxeProblems(page);
      if (shoots(info, colorScheme)) {
        await page.screenshot({ path: shot(info, colorScheme, 'taken-off-home') });
      }
      await undoBar(page).getByRole('button', { name: 'Undo' }).click();
      await expect(undoBar(page)).toHaveText('Change undone.');
      await expect(page.getByTestId('left-to-spend')).toHaveText('£54.00');
      await expect(page.getByTestId('lowest-point')).toContainText('£115.69');
      // Only the spending money: the balance stays as it was typed in.
      await expect(page.getByTestId('balance')).toHaveText('£457.99');
    });

    test('2. "No, leave it as it is" changes nothing, after Yes showed this week and next', async ({
      page,
    }, info) => {
      await openOnFri6Nov(page);
      const sheet = await updateTo(page, '417.99');
      await expect(sheet.getByTestId('bank-shows')).toHaveText(
        `Your bank shows £80.00 less than PrePenny expected since Sun${s}25${s}Oct.`,
      );
      const asked = question(sheet, '£80.00');
      await asked.getByRole('radio', { name: 'Yes, take it off' }).check();
      // As far as this week's goes, then next week's, never below £0.00.
      await expect(sheet.getByTestId('take-off-weeks').getByRole('listitem')).toHaveText([
        'This week: £0.00 instead of £54.00.',
        'Next week: £28.00 instead of £54.00.',
      ]);
      await noAxeProblems(page);
      if (shoots(info, colorScheme)) {
        await sheet.screenshot({ path: shot(info, colorScheme, 'two-weeks') });
      }
      // With text at 200%, the words, the question and the weeks are cut off nowhere.
      const big = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      expect(await layoutProblems(page)).toEqual([]);
      await big.evaluate((tag) => (tag as Element).remove());
      await asked.getByRole('radio', { name: 'No, leave it as it is' }).check();
      await expect(sheet.getByTestId('take-off-weeks')).toHaveCount(0);
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet).toBeHidden();
      // The last change is still the balance update; the spending money is as it was.
      await expect(undoBar(page)).toContainText(
        'Current account balance updated, and 10 payments ticked.',
      );
      await expect(page.getByTestId('left-to-spend')).toHaveText('£54.00');
      await expect(page.getByTestId('lowest-point')).toContainText('£75.69');
    });

    test('3. more: £12.30 more since Sun 25 Oct, with no offer', async ({ page }, info) => {
      await openOnFri6Nov(page);
      const sheet = await updateTo(page, '510.29');
      await expect(sheet.getByTestId('bank-shows')).toHaveText(
        `Your bank shows £12.30 more than PrePenny expected since Sun${s}25${s}Oct.`,
      );
      await expect(sheet.getByRole('radio')).toHaveCount(0);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await sheet.screenshot({ path: shot(info, colorScheme, 'more') });
      }
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet).toBeHidden();
      await expect(page.getByTestId('left-to-spend')).toHaveText('£54.00');
    });

    test("4. question 41: a spread budget comes down day by day, Friday's Food then the Spending money", async ({
      page,
    }) => {
      await openWithFood(page);
      const lowestBefore = await page.getByTestId('lowest-point').textContent();
      // Today's £4.80 of Food and £54.00 of Spending money are still to go.
      const sheet = await updateTo(page, '457.99', '£439.19');
      await expect(sheet.getByTestId('bank-shows')).toHaveText(
        `Your bank shows £40.00 less than PrePenny expected since Sun${s}25${s}Oct.`,
      );
      await question(sheet, '£40.00').getByRole('radio', { name: 'Yes, take it off' }).check();
      // The whole £40.00 comes off this week (D749): until step 4q-2 it was
      // "This week: £76.40 instead of £87.60.", the rest spread over November.
      await expect(sheet.getByTestId('take-off-weeks').getByRole('listitem')).toHaveText([
        'This week: £47.60 instead of £87.60.',
      ]);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText('£40.00 taken off your spending money.');
      await expect(page.getByTestId('left-to-spend')).toHaveText('£47.60');
      // Every day from the end of today is back where it was before the update.
      await expect.poll(() => page.getByTestId('lowest-point').textContent()).toBe(lowestBefore);
      await noAxeProblems(page);

      // Food's page: still £4.80 a day, and £115.20 left this month.
      await page.goto('/app/budgets/');
      const food = page.getByTestId('budget').and(page.locator('[data-budget="Food"]'));
      await expect(food).toContainText('Spread across the days: £4.80 a day.');
      await expect(food).toContainText('£115.20');
      await noAxeProblems(page);
      await noSidewaysScroll(page);
    });

    test("5. question 41: £80.00 comes off this week's days of Food one after another, all this week", async ({
      page,
    }) => {
      await openWithFood(page);
      const sheet = await updateTo(page, '417.99', '£439.19');
      await expect(sheet.getByTestId('bank-shows')).toHaveText(
        `Your bank shows £80.00 less than PrePenny expected since Sun${s}25${s}Oct.`,
      );
      await question(sheet, '£80.00').getByRole('radio', { name: 'Yes, take it off' }).check();
      // Friday's Food and Spending money, then Food from Sat 7 to Tue 10 Nov,
      // and £2.00 of Wed 11 Nov's: £80.00, all this week.
      await expect(sheet.getByTestId('take-off-weeks').getByRole('listitem')).toHaveText([
        'This week: £7.60 instead of £87.60.',
      ]);
      await noAxeProblems(page);
      // With text at 200%, nothing is cut off.
      const big = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      expect(await layoutProblems(page)).toEqual([]);
      await big.evaluate((tag) => (tag as Element).remove());
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet).toBeHidden();
      await expect(page.getByTestId('left-to-spend')).toHaveText('£7.60');
      await undoBar(page).getByRole('button', { name: 'Undo' }).click();
      await expect(undoBar(page)).toHaveText('Change undone.');
      await expect(page.getByTestId('left-to-spend')).toHaveText('£87.60');
    });

    test("6. typing Food's own £120.00 back puts back the day taken off (D755)", async ({
      page,
    }) => {
      await openWithFood(page);
      const sheet = await updateTo(page, '457.99', '£439.19');
      await question(sheet, '£40.00').getByRole('radio', { name: 'Yes, take it off' }).check();
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet).toBeHidden();
      await expect(page.getByTestId('left-to-spend')).toHaveText('£47.60');
      await page.goto('/app/budgets/');
      const food = page.getByTestId('budget').and(page.locator('[data-budget="Food"]'));
      // November's own amount, less Friday's £4.80.
      await expect(food).toContainText('£115.20 a month, from Current account');
      await food.getByRole('button', { name: 'Change Food' }).click();
      const change = page.getByRole('dialog', { name: 'Change this budget' });
      const amount = change.getByRole('textbox', { name: 'Amount' });
      const putsBack = change.getByTestId('puts-back');
      await expect(amount).toHaveValue('115.20');
      await expect(putsBack).toHaveCount(0);
      // Said before saving, from the owner's answer (D757).
      await amount.fill('120');
      const words = "£4.80 was taken off this month's Food. Saving puts it back.";
      await expect(putsBack).toHaveText(words);
      await expect(amount).toHaveAccessibleDescription(`From this month on. ${words}`);
      await noAxeProblems(page);
      await amount.fill('115.20');
      await expect(putsBack).toHaveCount(0);
      await amount.fill('120');
      await expect(putsBack).toHaveText(words);
      await change.getByRole('button', { name: 'Save' }).click();
      await expect(change).toBeHidden();
      await expect(food).toContainText('£120.00 a month, from Current account');
      await expect(food).toContainText('Spread across the days: £4.80 a day.');
      await noAxeProblems(page);
      // Friday's Food is back; the Spending money stays at £18.80.
      await page.goto('/app/');
      await expect(page.getByTestId('left-to-spend')).toHaveText('£52.40');
    });
  });
}
