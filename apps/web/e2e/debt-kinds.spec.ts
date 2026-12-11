// Step 5b-4's three kinds of debt, by how it's paid back (D856), at 320px
// and 360px wide, in light and dark, checked by axe and with text at 200%:
//
// 1. Setup's Debts step: "What kind?" with its three choices, each with its
//    line under it and nothing chosen (D265). A card with a limit is saved
//    as a credit card.
// 2. The Debts tab's Add a debt: the same three, nothing chosen, and "Choose
//    what kind of debt it is." when none is. A Klarna Card, added as a card
//    with a limit from Klarna, sits in the Klarna group with its limit.
// 3. Debts made before keep their kind and their figures, and show under
//    the new names: Sam's Credit card is a card with a limit, his Sofa
//    finance pay later, and his Family loan a loan or something else, in
//    euros. Changing a card offers a card or a loan.

import { expect, type Locator, type Page, test } from '@playwright/test';
import { PAY_LATER_EXAMPLE_TODAY, payLaterExample } from '../data/pay-later-example.ts';
import { TEST_SETTING_KEY, type TestSetting } from '../lib/test-setting.ts';
import { layoutProblems } from './coming-up.ts';
import { settingScript } from './fixtures.ts';
import { noSidewaysScroll, undoBar } from './journeys.ts';
import {
  box,
  expectStep,
  fillBalance,
  next,
  noAxeProblems,
  ownRecords,
  radio,
  skip,
  startSetup,
} from './setup.ts';

/** The three choices, in order, each with its line, as the owner wrote them (D856). */
const KINDS = [
  {
    label: 'Card with a limit',
    hint: 'One bill each month, up to a limit. For example a credit card, or Klarna Card.',
  },
  {
    label: 'Pay later',
    hint: 'Each thing you bought is paid in set payments. For example Klarna Pay in 3, Clearpay, Zilch.',
  },
  {
    label: 'Loan or something else',
    hint: 'A bank loan, car finance, or money owed to family.',
  },
] as const;

const SETUP_DAY = '2026-12-08';

const kindGroup = (where: Locator) => where.getByRole('group', { name: 'What kind?' });

/** The three choices, in order, with their words and lines, and none chosen. */
async function threeKinds(where: Locator) {
  const group = kindGroup(where);
  await expect(group).toBeVisible();
  await expect(group.getByRole('radio')).toHaveCount(3);
  for (const [index, kind] of KINDS.entries()) {
    const choice = group.getByRole('radio').nth(index);
    await expect(choice).toHaveAccessibleName(kind.label);
    await expect(choice).toHaveAccessibleDescription(kind.hint);
    await expect(choice).not.toBeChecked();
    await expect(group.getByText(kind.hint, { exact: true })).toBeVisible();
  }
}

/** With text at 200%, nothing is cut off, under 44px to tap or wider than the screen. */
async function atDoubleText(page: Page) {
  const tag = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  expect(await layoutProblems(page)).toEqual([]);
  await noSidewaysScroll(page);
  await tag.evaluate((element) => (element as HTMLElement).remove());
}

async function openWith(page: Page, setting: TestSetting, path: string) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, setting] as const);
  await page.goto(path);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Three kinds of debt, ${colorScheme}`, () => {
    test.describe.configure({ timeout: 120_000 });
    test.use({ colorScheme });

    test('1. setup: the three kinds, each with its line, nothing chosen; a card is saved as a credit card', async ({
      page,
    }) => {
      await startSetup(page, SETUP_DAY);
      await fillBalance(page, { balance: '86.40' });
      await next(page);
      await expectStep(page, 2, 'Your pay');
      await skip(page);
      await expectStep(page, 3, 'Home and bills');
      await skip(page);
      await expectStep(page, 4, 'Debts');
      await page.getByRole('button', { name: 'Yes', exact: true }).click();
      const form = page.getByTestId('debt-form').last();
      await threeKinds(form);
      await noAxeProblems(page);
      await atDoubleText(page);

      await box(form, 'Name').fill('Credit card');
      await radio(kindGroup(form), 'Card with a limit').check();
      await box(form, 'What you owe now').fill('600');
      await box(form, 'Paid each month').fill('50');
      await box(form, 'Next payment').fill('2026-12-21');
      await noAxeProblems(page);
      await next(page);
      await expectStep(page, 6, "Here's your plan");
      const records = await ownRecords(page);
      expect(records.debts?.[0]).toMatchObject({
        name: 'Credit card',
        kind: 'credit-card',
        balance: 60_000,
      });
    });

    test('2. Debts: Add a debt asks the same three; a Klarna Card sits in the Klarna group', async ({
      page,
    }) => {
      await openWith(
        page,
        { plan: payLaterExample, today: PAY_LATER_EXAMPLE_TODAY },
        '/app/debts/',
      );
      await expect(page.getByTestId('owed-now')).toContainText('£1,241.00');
      await page.getByRole('button', { name: 'Add a debt', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Add a debt' });
      await threeKinds(sheet);
      // Only the name and the kind until one is chosen.
      await expect(box(sheet, 'What you owe now')).toHaveCount(0);
      await noAxeProblems(page);
      await atDoubleText(page);

      await box(sheet, 'Name').fill('Klarna Card');
      await sheet.getByRole('button', { name: 'Add this debt' }).click();
      await expect(
        sheet.getByText('Choose what kind of debt it is.', { exact: true }),
      ).toBeVisible();
      await expect(kindGroup(sheet).getByRole('radio').first()).toBeFocused();
      await noAxeProblems(page);

      await radio(kindGroup(sheet), 'Card with a limit').check();
      const company = sheet.getByRole('group', { name: 'Which company, if any?' });
      await expect(company).toBeVisible();
      await radio(company, 'Klarna').check();
      await box(sheet, 'What you owe now').fill('120');
      await box(sheet, 'Limit, if it has one').fill('500');
      await sheet
        .getByRole('checkbox', { name: "I don't have payments planned for it yet" })
        .check();
      await noAxeProblems(page);
      await atDoubleText(page);
      await sheet.getByRole('button', { name: 'Add this debt' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText('Klarna Card added.');

      // With Klarna's purchases: what's owed on it, not its limit.
      const klarna = page.locator('[data-testid="company"][data-company="Klarna"]');
      await expect(klarna).toContainText('£1,361.00 left in all');
      await expect(klarna.getByTestId('debt')).toHaveCount(4);
      await expect(klarna.locator('[data-debt="Klarna Card"]').getByTestId('card-used')).toHaveText(
        '£120.00 of £500.00 used',
      );
      await page.getByRole('link', { name: /^Klarna Card/ }).click();
      await expect(page.getByText('Card with a limit from Klarna', { exact: true })).toBeVisible();
      await noAxeProblems(page);
      await noSidewaysScroll(page);
    });

    test('3. debts made before keep their kind, under the new names; a card changes to a card or a loan', async ({
      page,
    }) => {
      await openWith(page, { example: true }, '/app/debts/');
      await expect(page.getByTestId('owed-now')).toBeVisible();
      const kindOf = async (name: string, words: string) => {
        await page.getByRole('link', { name: new RegExp(`^${name}`) }).click();
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        await expect(page.getByText(words, { exact: true })).toBeVisible();
      };
      await kindOf('Sofa finance', 'Pay later');
      await page.getByRole('link', { name: 'Back to Debts' }).click();
      await kindOf('Family loan', 'Loan or something else, in euros');
      await page.getByRole('link', { name: 'Back to Debts' }).click();
      await kindOf('Credit card', 'Card with a limit');
      await expect(page.getByTestId('left-now')).toContainText('£420.99');

      await page.getByRole('button', { name: 'Change its details' }).click();
      const sheet = page.getByRole('dialog', { name: 'Change this debt' });
      const group = kindGroup(sheet);
      await expect(group.getByRole('radio')).toHaveCount(2);
      await expect(radio(group, 'Card with a limit')).toBeChecked();
      await expect(radio(group, 'Loan or something else')).not.toBeChecked();
      // Still a credit card: its interest rate and statement day are there.
      await expect(box(sheet, 'Interest rate a year, if any')).toBeVisible();
      await noAxeProblems(page);
      await atDoubleText(page);
      await sheet.getByRole('button', { name: 'Save' }).click();
      await expect(sheet.getByText('Change something first, then save.')).toBeVisible();
    });
  });
}
