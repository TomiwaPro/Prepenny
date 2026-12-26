// Subscriptions in test mode (step 5b, brief 4.17, brief 8.7 tests 7 and 8,
// D760 to D772), at 320px and 360px wide (the sign-in-320 and sign-in-360
// projects), in light and dark, checked by axe, against the local Supabase
// with its billing function and the stand-in for Stripe (e2e/fake-stripe.ts),
// so no test needs the network to Stripe.
//
// 1. Brief 8.7 test 7: a trial that ends without paying deletes nothing.
//    Home says so, calmly; updating the balance and ticking a payment still
//    save, in the account too; warnings still show; adding a payment,
//    changing a payment, What if, sharing and importing ask to subscribe,
//    with the price in weeks too.
// 2. Brief 8.7 test 8: subscribing on Stripe's page (the stand-in), coming
//    back to "You've subscribed to Solo."; no Stripe script and no request
//    anywhere but PrePenny's own site and its Supabase before Stripe's page,
//    and the same security policy as every other screen; the same message
//    from Stripe twice changes nothing; cancelling takes two taps from More;
//    and "Keep my subscription" undoes it.
// 3. Choosing the day of the month to be charged, after the trial: a part
//    now and the full price on that day; then changing the day, with the
//    days in between added to the next payment, said exactly before saving.
// 4. Couple, one payment for a shared plan, on two phones: with both trials
//    ended, Tom is asked to subscribe; once Jess pays for Couple, it covers
//    him, his phone says so, and he can change the plan again.
// 5. With his trial ended, Tom can't bring a phone's own plan into the shared
//    plan, as it adds to it (D778): the words say it needs a subscription and
//    how to keep the phone's plan, and nothing of it reaches the account.
//
// Each test starts with the 500 founders' places all taken (e2e/founders.ts),
// so Solo is at its own price; step 5c's tests try the founders' price.

import { expect, type Page, type TestInfo, test } from '@playwright/test';
import {
  dayChange,
  firstPayment,
  type OwnSubscription,
} from '../../../supabase/functions/billing/rules.ts';
import { dayWords, firstPaymentWords } from '../lib/billing.ts';
import { formatMoney } from '../lib/money.ts';
import { strings } from '../strings/en-GB.ts';
import { layoutProblems } from './coming-up.ts';
import { askedOf, customerOf, itemsOf, sendAgain, sendNew, sentTo } from './fake-stripe.ts';
import { foundersLeft } from './founders.ts';
import { allSentOn, jessAndTom } from './jess-and-tom.ts';
import { addPayment, noSidewaysScroll, openHome, updateBalance } from './journeys.ts';
import { planOnPhone } from './phone-plan.ts';
import { countTaps, noAxeProblems, radio } from './setup.ts';
import { makeAPlan, newEmail } from './sign-in-helpers.ts';
import {
  DEVICES,
  openMore,
  personOn,
  quoted,
  secondPhone,
  signIn,
  signUpFromMore,
  sql,
} from './two-phones.ts';

const t = strings.billing;
const SCREENS = '../../docs/screens/5b';
const SOLO_MONTH = { kind: 'solo', every: 'month', pence: 299 } as const;

/** Dates keep their parts together with non-breaking spaces; plain spaces here, for reading. */
const plain = (text: string) => text.replaceAll(' ', ' ');

/** True for the one run that saves the screenshots: 360px, light. */
const shoots = (info: TestInfo, colorScheme: string) =>
  colorScheme === 'light' && info.project.name === 'sign-in-360';

/** Ends the person's free trial in the account, as 30 days passing does. */
function endTrial(person: string) {
  sql(
    `update app.trials set ends_at = now() - interval '1 minute' where person_id = ${quoted(person)}`,
  );
}

const trialEndsAt = (person: string) =>
  sql(`select app.utc_exact(ends_at) from app.trials where person_id = ${quoted(person)}`);

async function openSubscription(page: Page) {
  await openMore(page);
  await page.getByTestId('subscription-card').getByRole('link', { name: t.more.link }).click();
  await expect(page.getByRole('heading', { level: 1, name: t.heading })).toBeVisible();
}

/** A plan of one's own, signed up, with everything sent to the account. */
async function signedUp(page: Page, who: string): Promise<{ person: string; email: string }> {
  await makeAPlan(page);
  const email = newEmail(who);
  await signUpFromMore(page, email);
  const person = await personOn(page);
  await allSentOn(page);
  return { person, email };
}

/** Subscribes from the Subscription screen, on the stand-in for Stripe's page. */
async function subscribe(page: Page, day: number, expectedWords: string) {
  await page.getByRole('button', { name: t.subscribe, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: t.sheet.title });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('radio', { name: t.sheet.solo })).toBeChecked();
  await expect(
    sheet.getByRole('radio', { name: t.sheet.month('£2.99, about 69p a week') }),
  ).toBeChecked();
  await expect(
    sheet.getByRole('radio', { name: t.sheet.year('£24.99, about 48p a week') }),
  ).toBeVisible();
  await sheet.getByLabel(t.sheet.day).selectOption(String(day));
  await expect(sheet.getByTestId('first-payment')).toHaveText(
    expectedWords.replaceAll(' ', ' ').replace(/ (?=(No|Then|Today|Stripe|£)\b)/g, ' '),
  );
  return sheet;
}

/** The rows a plan has in the account, by table, for "nothing is deleted". */
function rowsInPlan(person: string): Record<string, number> {
  const tables = ['accounts', 'balance_updates', 'series', 'payment_changes', 'ticks', 'settings'];
  return Object.fromEntries(
    tables.map((table) => [
      table,
      Number(
        sql(
          `select count(*) from public.${table} r join public.plan_members m on m.plan_id = r.plan_id where m.person_id = ${quoted(person)} and m.left_at is null and not r.deleted`,
        ),
      ),
    ]),
  );
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Subscriptions, in ${colorScheme} mode`, () => {
    test.use({ userAgent: DEVICES.androidChrome });

    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      // Solo at its own price, as once the 500 founders' places are gone (step 5c, D818).
      foundersLeft(0);
    });

    test('1. brief 8.7 test 7: a trial that ends without paying deletes nothing; balance, ticks and warnings work; other changes ask to subscribe', async ({
      page,
    }, info) => {
      test.setTimeout(240_000);
      await makeAPlan(page);
      await addPayment(page, { name: 'Phone bill', amount: '20', date: '2026-10-28' });
      const email = newEmail('trial');
      await signUpFromMore(page, email);
      const person = await personOn(page);
      await allSentOn(page);
      const before = rowsInPlan(person);
      expect(before.series, 'the phone bill is in the account').toBe(1);

      // In the trial, More says how long is left.
      await expect(page.getByTestId('subscription-line')).toHaveText(
        /^Free trial: (29|30) days left$/,
      );

      endTrial(person);
      await page.goto('/app/');
      const note = page.getByTestId('subscribe-note');
      await expect(note).toBeVisible();
      await expect(note.getByRole('heading', { name: t.home.ended })).toBeVisible();
      await expect(note).toContainText(t.home.line);
      // Warnings still show: the lowest point ahead is where it always is, above the note.
      await expect(page.getByTestId('lowest-point')).toBeVisible();
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await note.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/home-trial-ended-360-light.png` });
      }

      // Adding a payment asks to subscribe, calmly, with the price in weeks too.
      await page.getByRole('button', { name: strings.actions.addPayment, exact: true }).click();
      const ask = page.getByRole('dialog', { name: t.ask.titles.change });
      await expect(ask).toBeVisible();
      await expect(ask).toContainText(t.trialEndedNoDate);
      await expect(ask).toContainText('Subscribe from £2.99 a month, about 69p a week.');
      await expect(ask).toContainText(t.stillWorks);
      await expect(ask.getByRole('link', { name: t.ask.see })).toHaveAttribute(
        'href',
        '/app/subscription/?subscribe=1',
      );
      await noAxeProblems(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/ask-360-light.png` });
      await ask.getByRole('button', { name: t.ask.notNow }).click();
      await expect(ask).toBeHidden();
      await expect(page.getByRole('dialog', { name: strings.addPayment.title })).toHaveCount(0);

      // Updating the balance still saves.
      await updateBalance(page, {
        account: null,
        balance: '250.00',
        expected: '£267.54',
        difference: '£17.54 less',
        toTick: 0,
      });

      // Ticking still saves; skipping a payment asks to subscribe.
      await openHome(page);
      await page.getByTestId('next-due').getByText('Phone bill').first().click();
      const edit = page.getByRole('dialog', { name: 'Phone bill' });
      await expect(edit).toBeVisible();
      await expect(edit.getByTestId('change-needs')).toHaveText(t.changeNeeds);
      await noAxeProblems(page);
      await edit.getByRole('button', { name: strings.edit.skipThisOne }).click();
      await expect(ask).toBeVisible();
      await ask.getByRole('button', { name: t.ask.notNow }).click();
      await expect(ask).toBeHidden();
      await edit.getByRole('button', { name: strings.edit.markAsPaid }).click();
      await expect(edit).toBeHidden();
      await expect(page.getByText(strings.undo.markedPaid('Phone bill'))).toBeVisible();
      await allSentOn(page);

      // What if, sharing and importing a backup ask to subscribe too.
      await page.goto('/app/what-if/');
      await expect(page.getByTestId('needs-subscription')).toContainText(t.whatIfNeeds);
      await expect(page.getByTestId('side-by-side')).toHaveCount(0);
      await noAxeProblems(page);
      await page.goto('/app/share/');
      await expect(page.getByTestId('invite').getByTestId('needs-subscription')).toContainText(
        t.ask.titles.share,
      );
      await page.goto('/app/import/');
      await expect(page.getByTestId('needs-subscription')).toContainText(t.ask.titles.import);

      // Nothing was deleted, and the balance update and the tick are in the account.
      const after = rowsInPlan(person);
      for (const [table, count] of Object.entries(before)) {
        expect(after[table] ?? 0, `${table} kept`).toBeGreaterThanOrEqual(count);
      }
      expect(after.ticks).toBe((before.ticks ?? 0) + 1);
      expect(after.balance_updates).toBe((before.balance_updates ?? 0) + 1);
      expect(after.payment_changes, 'no change was saved').toBe(before.payment_changes);

      // More and the Subscription screen say where things are.
      await openMore(page);
      await expect(page.getByTestId('subscription-line')).toHaveText(t.more.trialEnded);
      await openSubscription(page);
      const card = page.getByTestId('subscription');
      await expect(card).toContainText(t.stillWorks);
      await expect(card).toContainText(t.toChange);
      await expect(card.getByRole('button', { name: t.subscribe, exact: true })).toBeVisible();
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      expect(await layoutProblems(page)).toEqual([]);
    });

    test("2. brief 8.7 test 8: subscribing on Stripe's page, the same message twice changes nothing, and cancelling takes two taps", async ({
      page,
    }, info) => {
      test.setTimeout(240_000);
      const { person, email } = await signedUp(page, 'solo');
      const ends = trialEndsAt(person);

      // Every request until Stripe's page: PrePenny's own site and its Supabase only.
      const requests: string[] = [];
      page.context().on('request', (request) => requests.push(request.url()));

      await openSubscription(page);
      const card = page.getByTestId('subscription');
      await expect(card).toContainText(t.trialLine);
      await expect(card).toContainText(t.neverSeesCard);
      // The same security policy as every other screen: nothing from Stripe.
      const policyHere = (await page.request.get('/app/subscription/')).headers()[
        'content-security-policy'
      ];
      expect(policyHere).not.toMatch(/stripe/i);
      expect(policyHere).toContain("script-src 'self'");
      expect(policyHere).toContain(
        "connect-src 'self' http://127.0.0.1:24321 ws://127.0.0.1:24321;",
      );
      expect(policyHere).toContain("form-action 'self'");
      await noAxeProblems(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/subscription-trial-360-light.png` });

      const now = Date.now();
      const sheet = await subscribe(page, 1, firstPaymentWords(SOLO_MONTH, 1, ends, now));
      await noAxeProblems(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/subscribe-360-light.png` });
      await sheet.getByRole('button', { name: t.sheet.go }).click();
      await expect(page.getByRole('heading', { name: 'Test payment page' })).toBeVisible();
      const beforeStripe = requests.filter((url) => !url.startsWith('http://127.0.0.1:4177/'));
      for (const url of beforeStripe) {
        expect(url, 'only PrePenny and its Supabase').toMatch(
          /^http:\/\/127\.0\.0\.1:(4173|24321)\//,
        );
      }
      expect(requests.join(' ')).not.toMatch(/stripe\.com|stripe\.network/);
      const scripts = await page.evaluate(() => document.scripts.length);
      expect(scripts, "the stand-in for Stripe's page runs no script either").toBe(0);

      // Only what a subscription needs went to Stripe: an email for receipts, and the price.
      const customer = await customerOf(email);
      expect(customer?.email).toBe(email);
      const asked = (await askedOf()).filter(
        (one) => one.fields.customer === customer?.id || one.fields.email === email,
      );
      const made = asked.find((one) => one.path === '/v1/customers');
      expect(Object.keys(made?.fields ?? {}).sort()).toEqual(['email', 'preferred_locales[0]']);
      const checkout = asked.find((one) => one.path === '/v1/checkout/sessions');
      expect(checkout?.fields['line_items[0][price]']).toBe('price_local_solo_month');
      expect(checkout?.fields['subscription_data[trial_end]']).toBe(
        String(firstPayment(Math.floor(now / 1000), Date.parse(ends) / 1000, 1).at),
      );
      expect(checkout?.key).toMatch(/^sk_test_/);

      await page.getByRole('button', { name: 'Pay (test)' }).click();
      await expect(page).toHaveURL(/\/app\/subscription\/$/);
      await expect(page.getByTestId('subscription-back')).toHaveText(t.welcome('Solo'));
      await expect(card).toContainText('Solo, £2.99 a month, about 69p a week.');
      const firstPaid = sql(
        `select app.utc_exact(trial_end) from app.subscriptions where person_id = ${quoted(person)}`,
      );
      await expect(card).toContainText(
        plain(t.firstFree(dayWords(firstPaid)))
          .replaceAll(' ', ' ')
          .replace(/ (?=(when|payment|until)\b)/g, ' ')
          .replace('No payment', 'No payment'),
      );
      await expect(card).toContainText(t.paidOn('1st'));
      expect(
        sql(
          `select status || ' ' || kind || ' ' || every || ' ' || charge_day from app.subscriptions where person_id = ${quoted(person)}`,
        ),
      ).toBe('trialing solo month 1');
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/subscribed-360-light.png` });

      // The same message from Stripe twice changes nothing the second time.
      // As Stripe does, the subscription's first invoice, £0 for the free
      // days, is paid too (step 5c's stand-in sends it, D822). The finished
      // page's own message comes as well since step 5d asks for it, for
      // organisations' extra places (D881): for a person it gives nothing.
      const messages = await sentTo(customer?.id ?? '');
      expect(messages.map((one) => one.type)).toEqual([
        'customer.subscription.created',
        'invoice.paid',
        'checkout.session.completed',
      ]);
      expect(
        sql(`select result from app.stripe_events where id = ${quoted(messages[2]?.id ?? '')}`),
      ).toBe('not-needed');
      const saved = sql(
        `select updated_at || ' ' || stripe_at || ' ' || status from app.subscriptions where person_id = ${quoted(person)}`,
      );
      for (const one of [...messages, ...messages]) {
        const again = await sendAgain(one.id);
        expect(again.status, `sent again: ${one.type}`).toBe(200);
        expect(again.answer.result).toBe('already');
      }
      expect(
        sql(
          `select updated_at || ' ' || stripe_at || ' ' || status from app.subscriptions where person_id = ${quoted(person)}`,
        ),
      ).toBe(saved);
      expect(
        sql(`select count(*) from app.stripe_events where id = ${quoted(messages[0]?.id ?? '')}`),
      ).toBe('1');

      // Cancelling takes two taps from More: "Cancel my subscription", then "Yes, cancel it".
      await countTaps(page);
      await page.goto('/app/more/');
      const more = page.getByTestId('subscription-card');
      await expect(page.getByTestId('subscription-line')).toHaveText('Solo, £2.99 a month');
      await more.getByRole('button', { name: t.more.cancel }).click();
      const cancel = page.getByRole('dialog', { name: t.cancel.title });
      await expect(cancel).toBeVisible();
      const endsOn = dayWords(firstPaid);
      await expect(cancel).toContainText(
        plain(t.cancel.intro('Solo', endsOn))
          .replace(/ /g, ' ')
          .replace(endsOn.replaceAll(' ', ' '), endsOn),
      );
      await expect(cancel).toContainText(t.cancel.nothingDeleted);
      await noAxeProblems(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/cancel-360-light.png` });
      await cancel.getByRole('button', { name: t.cancel.yes }).click();
      await expect(cancel).toBeHidden();
      await expect(more).toContainText(plain(t.cancelled('Solo', endsOn)));
      expect(await page.evaluate(() => (window as unknown as { __taps: number }).__taps)).toBe(2);
      await expect(page.getByTestId('subscription-line')).toHaveText(
        plain(t.more.ends('Solo', endsOn)),
      );
      expect(
        sql(
          `select ends_at is not null from app.subscriptions where person_id = ${quoted(person)}`,
        ),
      ).toBe('t');

      // Keeping it after all.
      await openSubscription(page);
      await expect(card).toContainText(plain(t.endsOn('Solo', endsOn)));
      await card.getByRole('button', { name: t.keep }).click();
      await expect(card).toContainText(t.kept('Solo'));
      expect(
        sql(`select ends_at is null from app.subscriptions where person_id = ${quoted(person)}`),
      ).toBe('t');
      const subscriptionId = sql(
        `select id from app.subscriptions where person_id = ${quoted(person)}`,
      );
      const changes = (await askedOf()).filter(
        (one) => one.path === `/v1/subscriptions/${subscriptionId}`,
      );
      expect(changes.slice(-2).map((one) => one.fields.cancel_at_period_end)).toEqual([
        'true',
        'false',
      ]);
    });

    test('3. choosing the day of the month to be charged, and changing it, with the days between said before saving', async ({
      page,
    }, info) => {
      test.setTimeout(240_000);
      const { person, email } = await signedUp(page, 'day');
      endTrial(person);
      await openSubscription(page);
      // A day a few days on, so the first payment is a part now and the full price then.
      const today = new Date().getUTCDate();
      const day = ((today + 2) % 28) + 1;
      const sheet = await subscribe(
        page,
        day,
        firstPaymentWords(SOLO_MONTH, day, null, Date.now()),
      );
      await sheet.getByRole('button', { name: t.sheet.go }).click();
      await page.getByRole('button', { name: 'Pay (test)' }).click();
      await expect(page.getByTestId('subscription-back')).toHaveText(t.welcome('Solo'));
      const card = page.getByTestId('subscription');
      await expect(card).toContainText(t.paidOn(t.nth(day)));
      expect(
        sql(
          `select status || ' ' || charge_day from app.subscriptions where person_id = ${quoted(person)}`,
        ),
      ).toBe(`active ${day}`);

      // A new day: what changes is said before saving, from the billing function itself.
      const periodEnd = Number(
        sql(
          `select extract(epoch from period_end)::bigint from app.subscriptions where person_id = ${quoted(person)}`,
        ),
      );
      const newDay = (day % 28) + 1;
      const expected = dayChange(
        {
          status: 'active',
          every: 'month',
          pence: 299,
          periodEnd,
          endsAt: null,
          trialEnd: null,
          extraPence: 0,
        } satisfies OwnSubscription,
        newDay,
        Math.floor(Date.now() / 1000),
        null,
      );
      if (!expected.ok) throw new Error('The day should change.');
      await card.getByRole('button', { name: t.changeDay }).click();
      const daySheet = page.getByRole('dialog', { name: t.day.title });
      await expect(daySheet).toBeVisible();
      await daySheet.getByLabel(t.sheet.day).selectOption(String(newDay));
      const preview = daySheet.getByTestId('day-preview');
      await expect(preview).toContainText(
        plain(t.day.moves(dayWords(expected.from), dayWords(expected.to))),
      );
      await expect(preview).toContainText(
        t.day.extra(
          formatMoney(299 + expected.extraPence),
          '£2.99',
          formatMoney(expected.extraPence),
          expected.days,
        ),
      );
      await expect(preview).toContainText(t.day.afterThat('£2.99', t.nth(newDay)));
      await noAxeProblems(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/change-day-360-light.png` });
      await daySheet.getByRole('button', { name: t.day.save }).click();
      await expect(daySheet).toBeHidden();
      await expect(card).toContainText(t.day.saved(t.nth(newDay)));
      expect(
        sql(
          `select extra_pence || ' ' || extract(epoch from period_end)::bigint from app.subscriptions where person_id = ${quoted(person)}`,
        ),
      ).toBe(`${expected.extraPence} ${expected.to}`);
      const customer = (await customerOf(email))?.id ?? '';
      const asked = await askedOf();
      const item = asked
        .filter((one) => one.path === '/v1/invoiceitems' && one.fields.customer === customer)
        .at(-1);
      expect(item?.fields.amount).toBe(String(expected.extraPence));
      expect(item?.fields.currency).toBe('gbp');
      await expect(card).toContainText(
        plain(
          t.nextWithExtra(
            formatMoney(299 + expected.extraPence),
            dayWords(expected.to),
            '£2.99',
            formatMoney(expected.extraPence),
          ),
        ),
      );
      await noAxeProblems(page);

      // Changed again before paying: it counts on from the day already
      // chosen, and the payment says all the days in between (D764).
      const secondDay = (newDay % 28) + 1;
      const second = dayChange(
        {
          status: 'trialing',
          every: 'month',
          pence: 299,
          periodEnd: expected.to,
          endsAt: null,
          trialEnd: expected.to,
          extraPence: expected.extraPence,
        },
        secondDay,
        Math.floor(Date.now() / 1000),
        null,
      );
      if (!second.ok) throw new Error('The day should change again.');
      const allExtra = expected.extraPence + second.extraPence;
      await card.getByRole('button', { name: t.changeDay }).click();
      await expect(daySheet).toBeVisible();
      await daySheet.getByLabel(t.sheet.day).selectOption(String(secondDay));
      await expect(preview).toContainText(
        t.day.extraAll(formatMoney(299 + allExtra), '£2.99', formatMoney(allExtra)),
      );
      await daySheet.getByRole('button', { name: t.day.save }).click();
      await expect(daySheet).toBeHidden();
      expect(
        sql(`select extra_pence from app.subscriptions where person_id = ${quoted(person)}`),
      ).toBe(String(allExtra));
      expect(await itemsOf(customer)).toEqual([expected.extraPence, second.extraPence]);

      // A payment that doesn't go through: only now, cancelling stops it at
      // once, and Stripe stops trying; nothing added for the new day is left
      // waiting to be billed.
      const subscription = sql(
        `select id from app.subscriptions where person_id = ${quoted(person)}`,
      );
      await sendNew(subscription, 'customer.subscription.updated', 'past_due');
      await page.reload();
      await expect(card).toContainText(t.paymentFailed);
      await expect(card.getByRole('button', { name: t.updateCard, exact: true })).toBeVisible();
      await expect(card.getByRole('button', { name: t.portal })).toHaveCount(0);
      await openMore(page);
      await expect(page.getByTestId('subscription-line')).toHaveText(t.more.paymentFailed);
      await page
        .getByTestId('subscription-card')
        .getByRole('button', { name: t.more.cancel })
        .click();
      const cancel = page.getByRole('dialog', { name: t.cancel.title });
      await expect(cancel).toContainText(t.cancel.introNow('Solo'));
      await noAxeProblems(page);
      await cancel.getByRole('button', { name: t.cancel.yes }).click();
      await expect(page.getByTestId('subscription-card')).toContainText(t.cancelledNow('Solo'));
      expect(await itemsOf(customer)).toEqual([]);
      expect(
        sql(
          `select status || ' ' || extra_pence from app.subscriptions where person_id = ${quoted(person)}`,
        ),
      ).toBe('canceled 0');
    });

    test('4. Couple: one payment covers both people in a shared plan, and each phone says so', async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(300_000);
      const tom = await jessAndTom(page, browser, info, colorScheme);
      try {
        const jess = await personOn(page);
        const tomId = await personOn(tom.page);
        endTrial(jess);
        endTrial(tomId);

        // Tom's trial has ended too, so adding a payment asks him to subscribe.
        // Ending it here moves its date sooner, which a real trial never does,
        // so first his phone hears from the account that it has ended, as Home
        // then says. Tapping before that, his phone still had the old date.
        await tom.page.goto('/app/');
        await expect(
          tom.page.getByTestId('subscribe-note').getByRole('heading', { name: t.home.ended }),
        ).toBeVisible();
        await tom.page
          .getByRole('button', { name: strings.actions.addPayment, exact: true })
          .click();
        const ask = tom.page.getByRole('dialog', { name: t.ask.titles.change });
        await expect(ask).toBeVisible();
        await ask.getByRole('button', { name: t.ask.notNow }).click();

        // Jess pays for Couple.
        await openSubscription(page);
        await page.getByRole('button', { name: t.subscribe, exact: true }).click();
        const sheet = page.getByRole('dialog', { name: t.sheet.title });
        await sheet.getByRole('radio', { name: t.sheet.couple }).check();
        await expect(
          sheet.getByRole('radio', { name: t.sheet.month('£4.49, about £1.04 a week') }),
        ).toBeChecked();
        await expect(
          sheet.getByRole('radio', { name: t.sheet.year('£34.99, about 67p a week') }),
        ).toBeVisible();
        await noAxeProblems(page);
        await sheet.getByRole('button', { name: t.sheet.go }).click();
        await page.getByRole('button', { name: 'Pay (test)' }).click();
        await expect(page.getByTestId('subscription-back')).toHaveText(t.welcome('Couple'));
        const card = page.getByTestId('subscription');
        await expect(card).toContainText('Couple, £4.49 a month, about £1.04 a week.');
        await expect(card).toContainText(t.coversYouAnd('Tom'));

        // It covers Tom: his phone says so, and he can change the plan again.
        await tom.page.goto('/app/subscription/');
        const his = tom.page.getByTestId('subscription');
        await expect(his).toContainText(t.partner('Jess'));
        await expect(his.getByRole('button', { name: t.subscribe, exact: true })).toHaveCount(0);
        await noAxeProblems(tom.page);
        if (shoots(info, colorScheme)) {
          await tom.page.screenshot({ path: `${SCREENS}/covered-by-partner-360-light.png` });
        }
        await openMore(tom.page);
        await expect(tom.page.getByTestId('subscription-line')).toHaveText(t.more.partner('Jess'));
        await tom.page.goto('/app/');
        await tom.page
          .getByRole('button', { name: strings.actions.addPayment, exact: true })
          .click();
        await expect(
          tom.page.getByRole('dialog', { name: strings.addPayment.title }),
        ).toBeVisible();
        await expect(ask).toHaveCount(0);
      } finally {
        await tom.context.close();
      }
    });

    test("5. with his trial ended, Tom can't bring a phone's own plan into the shared plan, and is told why", async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(300_000);
      const sh = strings.signIn.shared;
      const tom = await jessAndTom(page, browser, info, colorScheme);
      const tomId = await personOn(tom.page);
      endTrial(tomId);
      // A third phone, Tom's, with a plan of its own made before signing in.
      const phone = await secondPhone(browser, info, colorScheme);
      try {
        await planOnPhone(phone.page, 'Old phone cash', 'Old phone gift');
        await signIn(phone.page, sql(`select email from auth.users where id = ${quoted(tomId)}`));
        await expect(phone.page.getByRole('heading', { level: 1, name: sh.heading })).toBeVisible({
          timeout: 30_000,
        });
        await radio(phone.page, sh.bring).check();
        await phone.page.getByRole('button', { name: sh.bringIn }).click();
        const confirm = phone.page.getByRole('dialog', { name: sh.title });
        await confirm.getByRole('button', { name: sh.yes }).click();
        await expect(confirm).toContainText(strings.refusals.subscribe, { timeout: 30_000 });
        await expect(phone.page.getByTestId('sign-in-problem')).toContainText(sh.needsSubscription);
        await noAxeProblems(phone.page);
        await confirm.getByRole('button', { name: strings.signIn.goBack }).click();
        await expect(phone.page.getByTestId('sign-in-problem')).toContainText(sh.needsSubscription);
        expect(await layoutProblems(phone.page)).toEqual([]);

        // Nothing of it reached the account, and Tom is still in the one plan.
        expect(
          sql(`select count(*) from public.accounts a
            join public.plan_members m on m.plan_id = a.plan_id
            where m.person_id = ${quoted(tomId)} and a.name = 'Old phone cash'`),
        ).toBe('0');
        expect(
          sql(
            `select count(*) from public.plan_members where person_id = ${quoted(tomId)} and left_at is null`,
          ),
        ).toBe('1');
      } finally {
        await phone.context.close();
        await tom.context.close();
      }
    });
  });
}
