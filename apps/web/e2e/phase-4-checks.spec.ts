// What the outside review of Phase 4 found that only the real app shows
// (step 4q), at 320px and 360px wide, in light and dark, checked by axe. Each
// test fails without its fix.

import { expect, test } from '@playwright/test';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { strings } from '../strings/en-GB.ts';
import { settingScript } from './fixtures.ts';
import { nav, openHome, updateBalance } from './journeys.ts';
import {
  expectStep,
  fillAccount,
  lastForm,
  next,
  noAxeProblems,
  ownRecords,
  SCREEN_TITLES,
  skip,
} from './setup.ts';

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Phase 4 checks, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('1. a new day while PrePenny stays open: Update balance saves the balance as checked today', async ({
      page,
    }) => {
      // Opened at 11:57pm on Thu 26 Nov, after a late shift, and left open on
      // Home. With no test-only today (D201): the phone's own clock.
      await page.clock.install({ time: new Date('2026-11-26T23:57:00Z') });
      await page.goto('/app/');
      await expect(page).toHaveURL(/\/setup\/$/);
      await page.getByRole('button', { name: 'Make my plan' }).click();
      await expectStep(page, 1, 'Your account');
      await fillAccount(lastForm(page, 'account'), {
        name: 'Current account',
        balance: '267.54',
        warning: '20',
      });
      await next(page);
      for (const [screen, title] of SCREEN_TITLES.slice(1, 5).entries()) {
        await expectStep(page, (screen + 2) as 2, title);
        await skip(page);
      }
      await expectStep(page, 6, "Here's your plan");
      await page.getByRole('button', { name: 'Go to my plan' }).click();
      await expect(page.getByText('Checked today, Thu 26 Nov')).toBeVisible();

      // Midnight passes with PrePenny still open: within a minute, Home says
      // the balance was checked yesterday.
      await page.clock.fastForward('05:00');
      await expect(page.getByText('Checked Thu 26 Nov', { exact: true })).toBeVisible({
        timeout: 10_000,
      });
      await noAxeProblems(page);

      // Update balance, at 12:02am on Fri 27 Nov: saved as checked today, and
      // what the bank shows is since Thu 26 Nov.
      await updateBalance(page, {
        account: null,
        balance: '260.00',
        expected: '£267.54',
        difference: '£7.54 less',
        toTick: 0,
      });
      const saved = (await ownRecords(page)).balanceUpdates.find((one) => one.balance === 26000);
      expect(saved?.checkedOn).toBe('2026-11-27');
      await openHome(page);
      await expect(page.getByText('Checked today, Fri 27 Nov')).toBeVisible();
    });

    test('2. Debts\' Owed now counts the debts still owed, as its "? Why" does', async ({
      page,
    }) => {
      // Sam's example on Fri 30 Oct, with the pay-later card's Thu 29 Oct payment (Monzo Flex)
      // marked as paid: it's paid off now, still open and listed, owing nothing.
      await page.addInitScript(settingScript, [
        TEST_SETTING_KEY,
        { example: true, today: '2026-10-30' },
      ] as const);
      await page.goto('/app/coming-up/');
      const notTicked = page.getByTestId('not-ticked-yet');
      await notTicked.getByRole('button', { name: /^Pay-later card Thu 29 Oct/ }).click();
      const sheet = page.getByRole('dialog', { name: 'Pay-later card' });
      await sheet.getByRole('button', { name: 'Mark as paid' }).click();
      await expect(sheet).toBeHidden();
      await nav(page, 'Debts').click();
      const owed = page.getByTestId('owed-now');
      await expect(owed).toContainText(strings.debts.count(5));
      await page.getByTestId('owed-why').click();
      const why = page.getByRole('dialog', { name: /^Why Owed now is/ });
      await expect(why).toContainText(strings.why.owed.count(5));
      await noAxeProblems(page);
    });

    test('3. Searching help: the box points screen readers at the list it shows, named for what it is', async ({
      page,
    }) => {
      // On Sam's example, as the help centre's own tests: a phone with no plan
      // goes from any page of the app to the welcome screen.
      await page.addInitScript(settingScript, [TEST_SETTING_KEY, { example: true }] as const);
      const h = strings.help;
      await page.goto('/app/help/');
      const box = page.getByTestId('help-search');
      const list = page.getByTestId('help-list');
      await expect(page.getByRole('region', { name: h.all })).toBeVisible();
      await box.fill('balance');
      await expect(page.getByTestId('help-found')).not.toBeEmpty();
      const listId = await list.getAttribute('id');
      expect(listId).not.toBeNull();
      await expect(box).toHaveAttribute('aria-controls', listId ?? '');
      await expect(page.getByRole('region', { name: h.results })).toBeVisible();
      await expect(page.getByRole('region', { name: h.all })).toHaveCount(0);
      await noAxeProblems(page);
    });
  });
}
