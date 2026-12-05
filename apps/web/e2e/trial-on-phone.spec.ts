// A plan on a phone with no account, and Stripe kept off every screen (step
// 5b, D761, D762, CLAUDE.md), at 320px and 360px wide, in light and dark,
// checked by axe. No account and no network: the phone projects.
//
// 1. A plan on a phone with no account has its own 30 days; once they've
//    passed, nothing is deleted, updating the balance still works, and
//    adding a payment asks to sign up, then subscribe. Sam's example never asks.
// 2. Every screen's security policy is as strict as before, naming nothing
//    of Stripe's, and opening every screen asks nothing of Stripe.

import { expect, test } from '@playwright/test';
import { strings } from '../strings/en-GB.ts';
import { SCREENS } from './every-screen.ts';
import { addPayment, openHome, updateBalance } from './journeys.ts';
import { noAxeProblems } from './setup.ts';
import { makeAPlan } from './sign-in-helpers.ts';

const t = strings.billing;
const DAY = 86_400_000;

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`A plan on a phone with no account, in ${colorScheme} mode`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test('1. its own 30 days, then nothing is deleted, the balance still updates, and changes ask to sign up first', async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await makeAPlan(page);
      await addPayment(page, { name: 'Phone bill', amount: '20', date: '2026-10-28' });

      // In its trial, More says how long is left on this phone.
      await page.goto('/app/more/');
      await expect(page.getByTestId('subscription-line')).toHaveText(
        /^Free trial on this phone: (29|30) days left$/,
      );

      // 31 days on, by the phone's clock.
      await page.evaluate(
        (moment) => localStorage.setItem('prepenny-trial', String(moment)),
        Date.now() - 31 * DAY,
      );
      await page.goto('/app/');
      const note = page.getByTestId('subscribe-note');
      await expect(note.getByRole('heading', { name: t.home.ended })).toBeVisible();
      await expect(note.getByRole('link', { name: t.signIn })).toHaveAttribute('href', '/sign-in/');
      await noAxeProblems(page);

      await page.getByRole('button', { name: strings.actions.addPayment, exact: true }).click();
      const ask = page.getByRole('dialog', { name: t.ask.titles.change });
      await expect(ask).toBeVisible();
      await expect(ask).toContainText(t.phoneTrialEnded);
      await expect(ask).toContainText(t.ask.signUp);
      await expect(ask).toContainText(t.stillWorks);
      await expect(ask.getByRole('link', { name: t.signIn })).toHaveAttribute('href', '/sign-in/');
      await noAxeProblems(page);
      await ask.getByRole('button', { name: t.ask.notNow }).click();

      // Nothing was deleted, and the balance still updates.
      await updateBalance(page, {
        account: null,
        balance: '250.00',
        expected: '£267.54',
        difference: '£17.54 less',
        toTick: 0,
      });
      await openHome(page);
      await expect(page.getByTestId('next-due')).toContainText('Phone bill');

      await page.goto('/app/subscription/');
      const card = page.getByTestId('subscription');
      await expect(card).toContainText(t.phoneTrialEnded);
      await expect(card).toContainText(t.signInFirst);
      await noAxeProblems(page);

      // Sam's example never asks.
      await page.goto('/app/more/');
      await page.getByRole('button', { name: strings.more.lookAtExample }).click();
      await openHome(page);
      await expect(page.getByTestId('subscribe-note')).toHaveCount(0);
      await page.getByRole('button', { name: strings.actions.addPayment, exact: true }).click();
      await expect(page.getByRole('dialog', { name: strings.addPayment.title })).toBeVisible();
      await expect(ask).toHaveCount(0);
    });
  });
}

test("2. every screen's security policy is as strict as before, and no screen asks anything of Stripe", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const asked: string[] = [];
  page.context().on('request', (request) => asked.push(request.url()));
  const general = (await page.request.get('/app/more/')).headers()['content-security-policy'] ?? '';
  for (const screen of [...SCREENS, { path: '/app/subscription/' }]) {
    const policy = (await page.request.get(screen.path)).headers()['content-security-policy'] ?? '';
    expect(policy, screen.path).not.toMatch(/stripe/i);
    expect(policy, screen.path).toMatch(/script-src 'self'( 'sha256-[A-Za-z0-9+/=]+')*;/);
    expect(policy, screen.path).toContain(
      "connect-src 'self' http://127.0.0.1:24321 ws://127.0.0.1:24321;",
    );
    expect(policy, screen.path).toContain("frame-ancestors 'none'");
    expect(policy, screen.path).toContain("form-action 'self'");
    await page.goto(screen.path);
    await expect(page.locator('h1').first()).toBeVisible();
    const scripts = await page.evaluate(() =>
      Array.from(document.scripts, (script) => script.src).filter((src) => src !== ''),
    );
    for (const src of scripts) expect(src, screen.path).toMatch(/^http:\/\/127\.0\.0\.1:4173\//);
  }
  expect(general).not.toMatch(/stripe/i);
  expect(asked.filter((url) => /stripe/i.test(url))).toEqual([]);
});
