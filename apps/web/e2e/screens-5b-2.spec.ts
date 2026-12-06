// Step 5b-2's pictures for the owner: the shorter setup with its short
// Debts step (D798), the "It's payday" card and More, Your pay, at 360px in light and dark, from a build made the
// way a pull request's preview is (NEXT_PUBLIC_PREVIEW=true), so the payday
// example is there. Taken only when asked, into docs/screens/5b-2:
//
//   SCREENS=1 pnpm e2e --project phone-360 screens-5b-2
//
// At 320px they go to SCREENS_FOLDER instead, only to look at. Each screen's
// words go to SCREENS_WORDS, when it's given. The example person is made up:
// Morgan, a shift worker paid about £520 every Friday.

import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { billOn, box, fillWhen, next, openFresh, rentForm } from './setup.ts';

test.skip(process.env.SCREENS === undefined, 'Screenshots are taken only when asked.');

const SETUP_DAY = '2026-12-08';

function folderFor(width: number) {
  if (process.env.SCREENS_FOLDER !== undefined) return process.env.SCREENS_FOLDER;
  return join(import.meta.dirname, '..', '..', '..', 'docs', 'screens', '5b-2', String(width));
}

/** Both pictures of the screen as it is now, light and dark, and its words. */
async function shoot(page: Page, name: string) {
  const width = page.viewportSize()?.width ?? 360;
  const folder = folderFor(width);
  mkdirSync(folder, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // Nothing wider than the phone.
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide, `${name} is wider than the phone`).toBeLessThanOrEqual(0);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(folder, `${name}-${scheme}.png`), fullPage: true });
  }
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  const words = process.env.SCREENS_WORDS;
  if (words !== undefined && width === 360) {
    const dialog = page.getByRole('dialog');
    // The words as they show, a line each, which only innerText gives.
    const shown = (await dialog.count()) > 0 ? dialog.last() : page.locator('main').first();
    // biome-ignore lint/performance/useDomNodeTextContent: the words as the screen shows them, a line each
    const text = await shown.innerText();
    appendFileSync(words, `\n=== ${name} ===\n${text}\n`);
  }
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
});

test('setup, as Morgan', async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page, SETUP_DAY);
  await shoot(page, '00-welcome');
  await page.getByRole('button', { name: 'Make my plan' }).click();
  await expect(page.locator('main[data-step="1"]')).toBeVisible();
  await shoot(page, '01-your-balance');
  await page.getByRole('checkbox', { name: "It's overdrawn, below £0.00" }).check();
  await shoot(page, '01-your-balance-overdrawn');
  await page.getByRole('checkbox', { name: "It's overdrawn, below £0.00" }).uncheck();
  await box(page, 'Type what your bank shows today').fill('86.40');
  await next(page);

  await expect(page.locator('main[data-step="2"]')).toBeVisible();
  await box(page, 'Next payday').fill('2026-12-11');
  await box(page, 'About how much comes in, after tax').fill('520');
  await shoot(page, '02-your-pay');
  await next(page);

  await expect(page.locator('main[data-step="3"]')).toBeVisible();
  const rent = rentForm(page);
  await box(rent, 'Amount').fill('650');
  await fillWhen(rent, { date: '2027-01-01' });
  const bill = (key: string) => billOn(page, key);
  const tick = (key: string, name: string) =>
    bill(key).getByRole('checkbox', { name, exact: true }).check();
  await tick('council-tax', 'Council tax');
  await box(bill('council-tax'), 'Amount').fill('131');
  await fillWhen(bill('council-tax'), { date: '2026-12-15' });
  await tick('energy', 'Energy');
  await box(bill('energy'), 'Amount').fill('72');
  await fillWhen(bill('energy'), { date: '2026-12-15' });
  await tick('phone', 'Phone');
  await box(bill('phone'), 'Amount').fill('18');
  await fillWhen(bill('phone'), { date: '2026-12-14' });
  await tick('broadband', 'Broadband');
  await box(bill('broadband'), 'Amount').fill('28');
  await fillWhen(bill('broadband'), { date: '2026-12-17' });
  await shoot(page, '03-home-and-bills');
  await next(page);

  // Debts (D798, D811): the question, then Morgan's credit card. First its
  // kind is left out, to show that mistake; then, on a new card, all of it.
  await expect(page.locator('main[data-step="4"]')).toBeVisible();
  await shoot(page, '04-debts');
  const debt = page.getByTestId('debt-form');
  const fillCard = async () => {
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(box(debt, 'Name')).toBeFocused();
    await box(debt, 'Name').fill('Credit card');
    await box(debt, 'What you owe now').fill('600');
    await box(debt, 'Paid each month').fill('50');
    await box(debt, 'Next payment').fill('2026-12-21');
  };
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(box(debt, 'Name')).toBeFocused();
  await shoot(page, '04-debts-yes');
  await page.getByRole('button', { name: 'Remove this debt' }).click();
  await fillCard();
  await next(page);
  await expect(debt.getByText('Choose what kind of debt it is.', { exact: true })).toBeVisible();
  await shoot(page, '04-debts-kind-mistake');
  await page.getByRole('button', { name: 'Remove this debt' }).click();
  await fillCard();
  await debt
    .getByRole('group', { name: 'What kind?' })
    .getByRole('radio', { name: 'Credit card', exact: true })
    .check();
  await shoot(page, '04-debts-filled');
  await next(page);

  await expect(page.locator('main[data-step="6"]')).toBeVisible();
  await shoot(page, '05-your-plan');
  await page.getByRole('button', { name: 'Go to my plan' }).click();
  await expect(page).toHaveURL(/\/app\/$/);
  await expect(page.getByText(/^Working out/)).toHaveCount(0);
  await page.waitForTimeout(400);
  await shoot(page, '06-home-after-setup');
  await page.goto('/app/debts/');
  await expect(page.getByText(/^Working out/)).toHaveCount(0);
  await expect(page.getByText('Credit card').filter({ visible: true }).first()).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, '07-debts-tab');

  await page.goto('/app/more/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shoot(page, '20-more');
  await page.goto('/app/your-pay/');
  await expect(page.getByRole('heading', { level: 1, name: 'Your pay' })).toBeVisible();
  await expect(page.getByText(/^Working out/)).toHaveCount(0);
  await shoot(page, '21-your-pay');
  for (const [name, title] of [
    ['22-your-pay-pattern', 'My pay changes in a pattern'],
    ['23-your-pay-overtime', 'Overtime and missed shifts'],
    ['24-your-pay-add-income', 'Add another income'],
  ] as const) {
    await page.getByRole('button', { name: new RegExp(`^${title}`) }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.waitForTimeout(300);
    await shoot(page, name);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  // Morgan's pattern, from Fri 11 Dec: 452, 469, 592 and 618.
  await page.getByRole('button', { name: /^My pay changes in a pattern/ }).click();
  const sheet = page.getByRole('dialog');
  const boxes = sheet.getByRole('textbox');
  const amounts = ['452', '469', '592', '618'];
  for (const [at, amount] of amounts.entries()) {
    if (at >= (await boxes.count())) {
      await sheet.getByRole('button', { name: 'Add a payday' }).click();
    }
    await boxes.nth(at).fill(amount);
  }
  await shoot(page, '25-your-pay-pattern-filled');
  await sheet.getByRole('button', { name: 'Save the pattern' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForTimeout(400);
  await shoot(page, '26-your-pay-with-pattern');
});

test('the payday example, from the welcome', async ({ page }) => {
  test.setTimeout(120_000);
  await openFresh(page, '2026-12-11');
  await page.getByTestId('payday-example').click();
  await expect(page).toHaveURL(/\/app\/$/);
  await expect(page.getByTestId('payday')).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, '10-payday');
  const card = page.getByTestId('payday');
  await card.getByLabel('What came in').fill('548.20');
  await card.getByRole('button', { name: 'Save what came in' }).click();
  await expect(card.getByTestId('payday-came-in')).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, '11-payday-came-in');
  await card.getByRole('button', { name: 'Mark paid: Phone' }).click();
  await expect(card.getByText('Paid', { exact: true })).toBeVisible();
  await page.waitForTimeout(400);
  await shoot(page, '12-payday-phone-paid');
});
