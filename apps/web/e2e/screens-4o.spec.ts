// Step 4o's pictures for the owner: what the accessibility check and the
// design tidy-ups change, before and after, at 360px (and 320px where the
// change is about a small phone), in light. Taken only when asked, into
// docs/screens/4o/<SCREENS_FOLDER>, "before" from main's build and "after"
// from this step's:
//
//   SCREENS=1 SCREENS_FOLDER=after pnpm e2e --project phone-360 screens-4o

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const folder = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'docs',
  'screens',
  '4o',
  process.env.SCREENS_FOLDER ?? 'after',
);

test.skip(process.env.SCREENS === undefined, 'Screenshots are taken only when asked.');

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('h1').first()).toBeAttached();
  await expect(page.getByText(/^Working out/)).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const shot = (name: string) => join(folder, `${name}.png`);

test.beforeAll(() => {
  mkdirSync(folder, { recursive: true });
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
});

/** Marks "Spending money until payday" as paid from Home, so the undo bar shows. */
async function tickFromHome(page: Page) {
  await page
    .getByTestId('next-due')
    .getByRole('button', { name: /^Spending money until payday/ })
    .click({ timeout: 5_000 });
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Mark as paid' })
    .click({ timeout: 5_000 });
  await expect(page.getByTestId('undo-bar')).toBeVisible();
  await page.waitForTimeout(300);
}

for (const size of [200, 400]) {
  test(`Home at ${size}% text on a 320 by 640 phone, after ticking a payment`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page, '/app/');
    await page.addStyleTag({ content: `html { font-size: ${size}% !important; }` });
    // Before step 4o, at 400% the bars covered the row, so it couldn't be tapped.
    await tickFromHome(page).catch(() => undefined);
    await page.screenshot({ path: shot(`home-undo-bar-${size}-320`) });
  });
}

test('the navigation at 200% text on a 320px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, '/app/');
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.waitForTimeout(300);
  await page.getByRole('navigation', { name: 'Main' }).screenshot({ path: shot('nav-200-320') });
});

for (const [name, path] of [
  ['home', '/app/'],
  ['coming-up', '/app/coming-up/'],
  ['debts', '/app/debts/'],
  ['family-loan', '/app/debt/#id=family-loan'],
  ['more', '/app/more/'],
  ['what-if', '/app/what-if/'],
  ['accounts', '/app/accounts/'],
] as const) {
  test(`${name}, whole screen`, async ({ page }) => {
    await open(page, path);
    await page.waitForTimeout(300);
    await page.screenshot({ path: shot(`${name}-360`), fullPage: true });
  });
}

test('the pension percentage and Kind of hours, in the pay calculator', async ({ page }) => {
  await open(page, '/pay-calculator/');
  const kind = page.getByLabel('Kind of hours').first();
  await kind.scrollIntoViewIfNeeded();
  await page
    .locator('fieldset')
    .first()
    .screenshot({ path: shot('kind-of-hours-360') });
  const pension = page.getByLabel('Percentage that comes off');
  if ((await pension.count()) === 0) {
    await page.getByText('Workplace pension', { exact: false }).first().click();
  }
  await pension.scrollIntoViewIfNeeded();
  await pension.locator('xpath=ancestor::div[contains(@class, "field")][1]').screenshot({
    path: shot('pension-percent-360'),
  });
});

test('the interest rate box on a credit card', async ({ page }) => {
  await open(page, '/app/debt/#id=credit-card');
  await page.getByRole('button', { name: 'Change its details', exact: true }).click();
  const box = page.getByLabel('Interest rate a year, if any');
  await box.scrollIntoViewIfNeeded();
  await box.locator('xpath=ancestor::div[contains(@class, "field")][1]').screenshot({
    path: shot('interest-percent-360'),
  });
});

test('Type, in Add a payment', async ({ page }) => {
  await open(page, '/app/');
  await page.getByRole('button', { name: 'Add a payment', exact: true }).click();
  const type = page.getByRole('dialog').getByLabel('Type', { exact: true });
  await type.scrollIntoViewIfNeeded();
  await type.locator('xpath=ancestor::div[contains(@class, "field")][1]').screenshot({
    path: shot('payment-type-360'),
  });
});

for (const [name, path] of [
  ['sign-in', '/sign-in/'],
  ['pay-calculator', '/pay-calculator/'],
  ['help-site', '/help/'],
  ['contact', '/contact/'],
  ['not-found', '/app/no-such-page/'],
] as const) {
  test(`${name}, the end of the page`, async ({ page }) => {
    await open(page, path);
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.screenshot({ path: shot(`${name}-end-360`) });
  });
}
