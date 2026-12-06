// A phone with a plan of its own, never signed in (step 4l, PLAN.md item
// 57): set up on the phone, with one account and one payment. Used by
// tidying-up.spec.ts and security.spec.ts.

import { expect, type Page } from '@playwright/test';
import { strings } from '../strings/en-GB.ts';
import { addPayment } from './journeys.ts';
import { changeAccount, chooseNation, goToMyPlan, radio, setUpBalanceOnly } from './setup.ts';
import { TODAY } from './sign-in-helpers.ts';

/**
 * Sets up a plan on this phone: one account, `account`, and one payment,
 * `payment`, £43.21 on Thu 5 Nov. Setup asks only the balance (D791), so the
 * account's name, its warning and the part of the UK are changed in More,
 * Accounts after it.
 */
export async function planOnPhone(page: Page, account: string, payment: string, nation?: string) {
  await setUpBalanceOnly(page, TODAY, '80');
  await goToMyPlan(page);
  await changeAccount(page, 'Current account', { name: account, warning: '0' });
  if (nation !== undefined) await chooseNation(page, nation);
  await page.goto('/app/');
  await expect(page.getByTestId('balance')).toBeVisible();
  await addPayment(page, { name: payment, amount: '43.21', date: '2026-11-05' });
}

/** Brings this phone's plan into the shared plan, from the sign-in page's choice (D656). */
export async function bringItIn(page: Page) {
  const sh = strings.signIn.shared;
  await expect(page.getByRole('heading', { level: 1, name: sh.heading })).toBeVisible({
    timeout: 30_000,
  });
  await radio(page, sh.bring).check();
  await page.getByRole('button', { name: sh.bringIn }).click();
  const confirm = page.getByRole('dialog', { name: sh.title });
  await confirm.getByRole('button', { name: sh.yes }).click();
  await expect(page).toHaveURL(/\/app\/$/, { timeout: 30_000 });
}
