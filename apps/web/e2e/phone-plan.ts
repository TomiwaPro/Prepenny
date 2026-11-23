// A phone with a plan of its own, never signed in (step 4l, PLAN.md item
// 57): set up on the phone, with one account and one payment. Used by
// tidying-up.spec.ts and security.spec.ts.

import { expect, type Page } from '@playwright/test';
import { strings } from '../strings/en-GB.ts';
import { addPayment } from './journeys.ts';
import {
  expectStep,
  fillAccount,
  lastForm,
  next,
  radio,
  SCREEN_TITLES,
  skip,
  startSetup,
} from './setup.ts';
import { TODAY } from './sign-in-helpers.ts';

/** Sets up a plan on this phone: one account, `account`, and one payment, `payment`, £43.21 on Thu 5 Nov. */
export async function planOnPhone(page: Page, account: string, payment: string, nation?: string) {
  await startSetup(page, TODAY);
  await fillAccount(lastForm(page, 'account'), { name: account, balance: '80', warning: '0' });
  if (nation !== undefined) await radio(page, nation).check();
  await next(page);
  for (const [screen, title] of SCREEN_TITLES.slice(1, 5).entries()) {
    await expectStep(page, (screen + 2) as 2, title);
    await skip(page);
  }
  await expectStep(page, 6, "Here's your plan");
  await page.getByRole('button', { name: 'Go to my plan' }).click();
  await expect(page).toHaveURL(/\/app\/$/);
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
