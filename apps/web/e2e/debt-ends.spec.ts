// Step 5b-5: a payment to a card or a loan ends by itself when the debt is
// paid off (D862 to D865), at 320px and 360px wide, in light and dark,
// checked by axe. "Today" is Sun 25 Oct 2026, on Sam's example with a Car
// loan of £1,000.00 and a Store card of £600.00 at 24.9% a year, neither
// with a payment yet.
//
// 1. The payment sheet: linked to the Car loan, "When it ends" goes, and a
//    line says when it ends, again as the amount changes. A Store card
//    payment no bigger than its interest says plainly it's never paid off.
//    On the Debts tab, the last payment is what's left.
// 2. The Debts tab's Add a debt says the same, with "this debt" until it
//    has a name. A pay-later purchase has no line: it says when it ends
//    itself, from the dates typed (D843).
//
// Setup's Debts step says it too: in setup.spec.ts, on Morgan's card.

import type { Locator, Page } from '@playwright/test';
import { type Debt, type PlanRecords, parsePounds } from '@prepenny/engine';
import { examplePlan } from '../data/example-plan.ts';
import { TEST_SETTING_KEY, type TestSetting } from '../lib/test-setting.ts';
import { MINUS } from './coming-up.ts';
import { expect, settingScript, test } from './fixtures.ts';
import { noSidewaysScroll, openAction, undoBar } from './journeys.ts';
import { box, noAxeProblems, radio } from './setup.ts';

const balance = { balanceOn: '2026-10-25', balanceAt: '2026-10-25T08:30:00Z' } as const;

const carLoan: Debt = {
  ...balance,
  id: 'car-loan',
  name: 'Car loan',
  kind: 'loan',
  currency: 'GBP',
  balance: parsePounds('1000.00'),
  startingBalance: parsePounds('1000.00'),
};

const storeCard: Debt = {
  ...balance,
  id: 'store-card',
  name: 'Store card',
  kind: 'credit-card',
  currency: 'GBP',
  balance: parsePounds('600.00'),
  startingBalance: parsePounds('600.00'),
  interestRate: '24.9',
  statementDay: 10,
};

const withNewDebts: PlanRecords = {
  ...examplePlan,
  debts: [...(examplePlan.debts ?? []), carLoan, storeCard],
};

async function openWith(page: Page, setting: TestSetting, path: string) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, setting] as const);
  await page.goto(path);
}

/** "When it ends", asked of an ordinary payment that repeats. */
const whenItEnds = (sheet: Locator) => sheet.getByRole('group', { name: 'When it ends' });

/** Its different last amount, asked with it. */
const differentLast = (sheet: Locator) =>
  sheet.getByRole('checkbox', { name: 'The last payment is a different amount' });

const linkBox = (sheet: Locator) => sheet.getByLabel('Paying off a debt, or saving towards a goal');

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Debts that end by themselves, ${colorScheme}`, () => {
    test.describe.configure({ timeout: 120_000 });
    test.use({ colorScheme });

    test('1. the payment sheet says when a loan is paid off, in place of "When it ends"; the last payment is what\'s left', async ({
      page,
    }) => {
      await openWith(page, { plan: withNewDebts }, '/app/');
      await expect(page.getByTestId('balance')).toBeVisible();
      const sheet = await openAction(page, 'Add a payment');
      await box(sheet, 'Name').fill('Car loan');
      await box(sheet, 'Amount').fill('250');
      await box(sheet, 'Next payment').fill('2026-12-26');
      await radio(sheet, 'Every month, or every few months').check();
      await radio(
        sheet.getByRole('group', { name: 'On a weekend or bank holiday' }),
        'Keep the date',
      ).check();
      // An ordinary payment asks when it ends.
      await expect(whenItEnds(sheet)).toBeVisible();
      await expect(sheet.getByTestId('debt-end')).toHaveCount(0);

      await sheet.getByLabel('Type', { exact: true }).selectOption({ label: 'Debt' });
      await linkBox(sheet).selectOption({ label: 'Debt: Car loan' });
      await expect(whenItEnds(sheet)).toHaveCount(0);
      await expect(differentLast(sheet)).toHaveCount(0);
      const line = sheet.getByTestId('debt-end');
      await expect(line).toHaveText(
        '4 payments, last on Fri 26 Mar 2027. Then Car loan is paid off.',
      );
      // £1,000.00 at £300.00 a month is 3 payments of £300.00, then £100.00.
      await box(sheet, 'Amount').fill('300');
      await expect(line).toHaveText(
        '4 payments, the last one £100.00 on Fri 26 Mar 2027. Then Car loan is paid off.',
      );
      await noAxeProblems(page);

      // A payment no bigger than the interest never pays it off, said calmly.
      await linkBox(sheet).selectOption({ label: 'Debt: Store card' });
      await box(sheet, 'Amount').fill('10');
      await expect(line).toHaveText(
        'At this amount, Store card is never paid off. The interest is as much as each payment, or more.',
      );
      await box(sheet, 'Amount').fill('50');
      await expect(line).toHaveText(
        "15 payments, the last one £14.07 on Sat 26 Feb 2028. Then Store card is paid off. This includes interest, so it's an estimate.",
      );
      await noAxeProblems(page);

      await linkBox(sheet).selectOption({ label: 'Debt: Car loan' });
      await box(sheet, 'Amount').fill('300');
      await expect(line).toContainText('the last one £100.00');
      await sheet.getByRole('button', { name: 'Add payment' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText('Car loan added.');

      // The Debts tab: paid off on its fourth payment, which is what's left.
      await page.goto('/app/debts/');
      await expect(page.locator('[data-debt="Car loan"]')).toContainText(
        'Paid off on Fri 26 Mar 2027',
      );
      await page.getByRole('link', { name: /^Car loan/ }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Car loan' })).toBeVisible();
      const rows = page.getByTestId('debt-row');
      await expect(rows).toHaveCount(4);
      await expect(rows.last()).toContainText('Fri 26 Mar 2027');
      await expect(rows.last()).toContainText(`${MINUS}£100.00`);
      await expect(rows.last()).toContainText("Last payment: what's left");
      await expect(rows.last()).toContainText('Paid off');
      await expect(page.getByText(/more than what's left/)).toHaveCount(0);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
    });

    test('2. Add a debt on the Debts tab says when it ends, naming "this debt" until it has a name; pay later has no line', async ({
      page,
    }) => {
      await openWith(page, { example: true }, '/app/debts/');
      await expect(page.getByTestId('owed-now')).toBeVisible();
      await page.getByRole('button', { name: 'Add a debt', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: 'Add a debt' });
      const kind = sheet.getByRole('group', { name: 'What kind?' });
      await radio(kind, 'Loan or something else').check();
      await box(sheet, 'What you owe now').fill('1000');
      await box(sheet, 'Each payment').fill('300');
      await box(sheet, 'Next payment').fill('2026-12-26');
      await radio(sheet, 'Every month, or every few months').check();
      await expect(whenItEnds(sheet)).toHaveCount(0);
      const line = sheet.getByTestId('debt-end');
      await expect(line).toHaveText(
        '4 payments, the last one £100.00 on Fri 26 Mar 2027. Then this debt is paid off.',
      );
      await box(sheet, 'Name').fill('Car loan');
      await expect(line).toHaveText(
        '4 payments, the last one £100.00 on Fri 26 Mar 2027. Then Car loan is paid off.',
      );
      await noAxeProblems(page);

      // A pay-later purchase is typed as the pay-later app shows it, so it has no line.
      await radio(kind, 'Pay later').check();
      await expect(sheet.getByTestId('debt-end')).toHaveCount(0);
      await radio(kind, 'Loan or something else').check();
      await expect(line).toContainText('Then Car loan is paid off.');

      await sheet.getByRole('button', { name: 'Add this debt' }).click();
      await expect(sheet).toBeHidden();
      await expect(undoBar(page)).toContainText('Car loan added.');
      await expect(page.locator('[data-debt="Car loan"]')).toContainText(
        'Paid off on Fri 26 Mar 2027',
      );
      await noAxeProblems(page);
    });
  });
}
