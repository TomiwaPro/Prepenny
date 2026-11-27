// What the outside review of Phase 4 found that only the real app shows
// (step 4q), at 320px and 360px wide, in light and dark, checked by axe. Each
// test fails without its fix.

import { expect, test } from '@playwright/test';
import { openHome, updateBalance } from './journeys.ts';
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
  });
}
