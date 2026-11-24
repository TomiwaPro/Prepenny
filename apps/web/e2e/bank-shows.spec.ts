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
//
// Two people on two phones are in bank-shows-together.spec.ts.

import type { Locator, Page, TestInfo } from '@playwright/test';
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

const undoBar = (page: Page) => page.getByTestId('undo-bar');

/**
 * Update balance: what the bank shows, then everything from today or
 * earlier ticked as gone except today's £54.00 of spending money, which
 * is still to spend this week. Gives the sheet at its last step.
 */
async function updateTo(page: Page, balance: string): Promise<Locator> {
  await page.getByRole('button', { name: 'Update balance', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Update balance' });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Type what your bank shows now').fill(balance);
  await sheet.getByRole('button', { name: 'Next' }).click();
  await expect(sheet.getByTestId('balance-compare')).toContainText(
    'The plan expected £443.99 by the end of today.',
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
  });
}
