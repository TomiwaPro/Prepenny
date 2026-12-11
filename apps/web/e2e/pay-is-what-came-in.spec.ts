// Step 5b-4: pay is what came in (D855), at 320px and 360px wide, in light
// and dark, checked by axe. Home has three buttons and no "Overtime or
// missed shift"; More has no Pay calculator or Your job; Your pay keeps
// only the usual amount and payday, a pattern, putting part aside and other
// incomes; on payday, the "It's payday" card takes what came in, whatever
// extra shifts or fewer hours made it. A plan made before keeps the
// overtime and missed shifts already in it, as the amounts they made.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { PlanRecords } from '@prepenny/engine';
import { PAYDAY_EXAMPLE_TODAY, paydayExample } from '../data/payday-example.ts';
import { TEST_SETTING_KEY, type TestSetting } from '../lib/test-setting.ts';
import { strings } from '../strings/en-GB.ts';
import { layoutProblems, openComingUp, openPeriod, rowIn } from './coming-up.ts';
import { expect, settingScript, test } from './fixtures.ts';
import { noSidewaysScroll } from './journeys.ts';
import { noAxeProblems, openYourPay } from './setup.ts';

/** Words for what PrePenny no longer has, in any of its forms. */
const GONE = /overtime|missed shift|pay calculator|your job|usual week|tax code/i;

async function useSetting(page: Page, setting: TestSetting) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, setting] as const);
}

/** Sam's plan as main's engine made it before this step, with two overtimes and a missed shift. */
function samBefore(): PlanRecords {
  const file = join(
    import.meta.dirname,
    '..',
    '..',
    '..',
    'packages',
    'engine',
    'test',
    'fixtures',
    'kept-records.json',
  );
  const {
    mainPayFamilyId,
    today: _today,
    to: _to,
    ...records
  } = JSON.parse(readFileSync(file, 'utf8'))['sam-with-shifts-and-every-debt'];
  return { ...records, settings: { nation: 'england-and-wales', mainPayFamilyId } };
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Pay is what came in, ${colorScheme}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('Home has three buttons: Update balance across the top, Add a payment and I spent under it', async ({
      page,
    }) => {
      await page.goto('/app/');
      await expect(page.getByTestId('lowest-point')).toBeVisible();
      const actions = page.getByRole('region', { name: strings.actions.label });
      expect(await actions.getByRole('button').allTextContents()).toEqual([
        'Update balance',
        'Add a payment',
        'I spent',
      ]);
      await expect(page.getByText(GONE)).toHaveCount(0);
      const [update, add, spent] = await actions.getByRole('button').evaluateAll((buttons) =>
        buttons.map((button) => {
          const box = button.getBoundingClientRect();
          return { x: box.x, y: box.y, right: box.right, height: box.height };
        }),
      );
      if (update === undefined || add === undefined || spent === undefined) {
        throw new Error('Three buttons were expected.');
      }
      expect(Math.abs(update.x - add.x)).toBeLessThan(1);
      expect(Math.abs(update.right - spent.right)).toBeLessThan(1);
      expect(add.y).toBeGreaterThan(update.y);
      expect(Math.abs(add.y - spent.y)).toBeLessThan(1);
      for (const one of [add, spent]) expect(Math.abs(one.height - update.height)).toBeLessThan(1);
      // Each opens its own sheet.
      for (const name of ['Update balance', 'Add a payment', 'I spent']) {
        await actions.getByRole('button', { name, exact: true }).click();
        const sheet = page.getByRole('dialog', { name });
        await expect(sheet).toBeVisible();
        await sheet.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(sheet).toBeHidden();
      }
      expect(await layoutProblems(page)).toEqual([]);
      await noSidewaysScroll(page);
      await noAxeProblems(page);

      // With text at 200%, one under another if they need the room, every word showing.
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await expect(actions.getByRole('button')).toHaveCount(3);
      expect(await layoutProblems(page)).toEqual([]);
      await noSidewaysScroll(page);
    });

    test('More has Your pay, and no Pay calculator or Your job', async ({ page }) => {
      await page.goto('/app/more/');
      await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
      const yourPay = page.getByRole('link', { name: /^Your pay/ });
      await expect(yourPay).toBeVisible();
      await expect(yourPay).toContainText('Pay pattern and other income');
      await expect(page.getByRole('link', { name: /^Pay calculator/ })).toHaveCount(0);
      await expect(page.getByRole('link', { name: /^Your job/ })).toHaveCount(0);
      await expect(page.getByText(GONE)).toHaveCount(0);
      expect(await layoutProblems(page)).toEqual([]);
      await noSidewaysScroll(page);
      await noAxeProblems(page);
    });

    test('Your pay keeps the usual amount and payday, a pattern, putting part aside and other incomes', async ({
      page,
    }) => {
      await useSetting(page, { plan: paydayExample, today: PAYDAY_EXAMPLE_TODAY });
      await openYourPay(page);
      await expect(page.getByTestId('income')).toHaveCount(1);
      await expect(page.getByTestId('income')).toContainText('About £520.00');
      const extras = page.getByRole('navigation', { name: strings.yourPay.moreExact });
      // One income, one account: the pattern, putting part aside (which
      // needs a second account first) and another income.
      const items = extras.getByRole('listitem');
      await expect(items).toHaveCount(3);
      for (const [index, label] of [
        'My pay changes in a pattern',
        'Put part of it aside',
        'Add another income',
      ].entries()) {
        await expect(items.nth(index)).toContainText(label);
      }
      await expect(page.getByText(GONE)).toHaveCount(0);
      expect(await layoutProblems(page)).toEqual([]);
      await noSidewaysScroll(page);
      await noAxeProblems(page);
    });

    test('on payday, what came in is typed on the card: extra shifts just make it a different amount', async ({
      page,
    }) => {
      await useSetting(page, { plan: paydayExample, today: PAYDAY_EXAMPLE_TODAY });
      await page.goto('/app/');
      const card = page.getByTestId('payday');
      await expect(card.getByRole('heading', { name: "It's payday" })).toBeVisible();
      const box = card.getByLabel('What came in');
      await expect(box).toBeVisible();
      await expect(page.getByText(GONE)).toHaveCount(0);
      await noAxeProblems(page);
      // About £520.00 was planned; extra shifts made it £548.20.
      await box.fill('548.20');
      await card.getByRole('button', { name: 'Save what came in' }).click();
      await expect(card.getByTestId('payday-came-in')).toContainText('£548.20 came in today.');
      expect(await layoutProblems(page)).toEqual([]);
      await noSidewaysScroll(page);
      await noAxeProblems(page);
    });
  });
}

test('the old addresses of the pay calculator and Your job go to Your pay', async ({ page }) => {
  for (const path of ['/app/pay/', '/app/job/']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/app\/your-pay\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your pay' })).toBeVisible();
  }
});

test('a plan made before keeps its overtime and missed shift as the amounts they made', async ({
  page,
}) => {
  await useSetting(page, { plan: samBefore(), today: '2026-10-25' });
  await openComingUp(page);
  // Fri 6 Nov: £618.46 and £155.12 of overtime. Fri 20 Nov: £592.17 and
  // £68.80. Fri 27 Nov: £452.17 less £65.69 for a missed shift.
  for (const [date, amount] of [
    ['2026-11-06', '£773.58'],
    ['2026-11-20', '£660.97'],
    ['2026-11-27', '£386.48'],
  ] as const) {
    await openPeriod(page, date);
    await expect(rowIn(page, date, 'Pay')).toContainText(amount);
  }
});
