// Founders, refer a friend and a free month when money's tight (step 5c,
// brief 4.17, D818 to D826), at 320px and 360px wide (the sign-in-320 and
// sign-in-360 projects), in light and dark, checked by axe, against the
// local Supabase with its billing function and the stand-in for Stripe
// (e2e/fake-stripe.ts), whose messages are signed as Stripe signs them.
//
// A. Founders' places at once: with 2 left, 8 people asking at the same
//    moment get 2 places between them, and never a 501st.
// B. The billing emails, with their exact words: before a free trial ends
//    (with the founders' price while places are left), before the first
//    payment, and 7 days before a yearly renewal.
// 1. Founders on the phone: Solo only with no places left; the founders'
//    price, with the places left, once there are; a place held while
//    Stripe's page is open and back when it closes unpaid; the price kept
//    while subscribed, and gone for good once the subscription ends.
// 2. "Can't afford it this month": one tap, no questions; the next payment
//    moves a month; a payment that didn't go through is let go; after 3 in a
//    year, kind words and a way to write to us.
// 3. Refer a friend: the link and its code; one's own code refused; the
//    friend's link kept on their phone through the whole of step 5b-2's
//    setup, on whatever day the test runs, with that day as her payday, a
//    debt and its kind included, and until they sign up; Home's "It's
//    payday" card on the day her pay comes (on a weekend or bank holiday,
//    the working day before, which has gone, so the next one); no free
//    month for a £0 first invoice; both get one after the friend's first real payment,
//    the referrer's waiting until they subscribe; and nothing for a friend
//    paying with the referrer's own card.
// 4. Couple and support: only the payer sees "Can't afford it this month";
//    support gives the covered partner a free month from the dashboard,
//    recorded with the time, and it moves the Couple payment.
//
// The founders' places are shared by the whole database: each test says how
// many are left when it starts (e2e/founders.ts).

import { randomUUID } from 'node:crypto';
import { expect, type Page, type TestInfo, test } from '@playwright/test';
import { addDays, addMonths, formatDate, parseDate, workingDayOnOrBefore } from '@prepenny/engine';
import { monthLater } from '../../../supabase/functions/billing/rules.ts';
import { dayWords } from '../lib/billing.ts';
import { englandAndWales } from '../lib/holidays.ts';
import { LOCAL_SUPABASE } from '../lib/sign-in-config.ts';
import { TEST_SETTING_KEY } from '../lib/test-setting.ts';
import { strings } from '../strings/en-GB.ts';
import { supportStrings } from '../strings/support-en-GB.ts';
import { layoutProblems } from './coming-up.ts';
import { DASHBOARD } from './dashboard.ts';
import { askedOf, expirePage, giveCard, invoicesOf, renew, sendNew } from './fake-stripe.ts';
import { settingScript } from './fixtures.ts';
import { foundersLeft, placesLeft, runBillingJobs } from './founders.ts';
import { allSentOn, jessAndTom } from './jess-and-tom.ts';
import { noSidewaysScroll } from './journeys.ts';
import {
  billOn,
  box,
  expectStep,
  fillBalance,
  fillDebts,
  fillPay,
  fillWhen,
  goToMyPlan,
  next,
  noAxeProblems,
  rentForm,
} from './setup.ts';
import { makeAPlan, newEmail, TODAY } from './sign-in-helpers.ts';
import { linkKeyFor, SUPPORT, supportKey, tokenFor, withSupport } from './support-account.ts';
import { appCode } from './totp.ts';
import {
  DEVICES,
  openMore,
  personOn,
  quoted,
  secondPhone,
  signUpFromMore,
  sql,
} from './two-phones.ts';

const t = strings.billing;
const r = strings.refer;
const s = supportStrings.supportTools;
const d = supportStrings.supportDashboard;
const SCREENS = '../../docs/screens/5c';
const INBOX = 'http://127.0.0.1:24324';

/** Dates keep their parts together with non-breaking spaces; plain spaces here, for reading. */
const plain = (text: string) => text.replaceAll(' ', ' ');

/** True for the one run that saves the screenshots: 360px, light. */
const shoots = (info: TestInfo, colorScheme: string) =>
  colorScheme === 'light' && info.project.name === 'sign-in-360';

/** Today in the UK, as the friend's phone would have it. */
const ukToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());

/**
 * The friend sets up on whatever day the test runs, and types it as her
 * weekly payday (D842). To try another day, set FRIEND_SETS_UP_ON, such as
 * FRIEND_SETS_UP_ON=2026-12-26 for a Saturday after Christmas.
 */
const FRIEND_DAY = process.env.FRIEND_SETS_UP_ON ?? ukToday();

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** A date as PrePenny writes it, "Fri 23 Oct", with the year when it isn't today's. */
function written(date: string, today: string): string {
  const at = new Date(`${date}T12:00:00Z`);
  const words = `${WEEKDAYS[at.getUTCDay()]} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`;
  return date.slice(0, 4) === today.slice(0, 4) ? words : `${words} ${date.slice(0, 4)}`;
}

/** The same, matched whatever space the page puts between the words. */
const writtenAs = (words: string) => words.replaceAll(' ', '\\s');

/**
 * What setup does with a weekly payday typed as today (D840): pay due on a
 * weekend or bank holiday comes the working day before. When that has gone,
 * the plan starts with the next payday, and Your pay says so.
 */
function friendsPay(today: string) {
  const holidays = englandAndWales();
  const day = parseDate(today);
  const comes = workingDayOnOrBefore(day, holidays);
  if (comes === day) return { first: today, line: null };
  const first = formatDate(workingDayOnOrBefore(addDays(day, 7), holidays));
  return {
    first,
    line: `Paid early on ${written(formatDate(comes), today)}, so your plan starts with the next one, ${written(first, today)}.`,
  };
}

/** The 1st of the month after today: the rent, and the card's first payment. */
function firstOfNextMonth(today: string): string {
  return formatDate(addMonths(parseDate(`${today.slice(0, 8)}01`), 1));
}

/**
 * A friend's setup through step 5b-2's screens (D798, D811), as a friend
 * opening a link would: what the bank shows, their pay, a bill and a debt with
 * its kind, then Home. Whatever day it is, she types it as her weekly payday:
 * on a weekday, Home starts with "It's payday" (D785); on a weekend or bank
 * holiday, the pay came the working day before, which has gone, so setup
 * starts her plan with the next one and says so (D840). Before D840, a
 * weekend couldn't get past Your pay (D830, D842).
 */
async function setUpToday(page: Page) {
  const pay = friendsPay(FRIEND_DAY);
  const firstOfMonth = firstOfNextMonth(FRIEND_DAY);
  await page.getByRole('button', { name: 'Make my plan' }).click();
  await expectStep(page, 1, 'Your balance');
  await fillBalance(page, { balance: '86.40' });
  await next(page);
  await expectStep(page, 2, 'Your pay');
  await fillPay(page, { often: 'Every week', date: FRIEND_DAY, amount: '520' });
  if (pay.line === null) {
    await expect(page.getByTestId(/-date-note-shown$/)).toHaveCount(0);
  } else {
    await expect(page.getByTestId(/-date-note-shown$/)).toHaveText(pay.line);
  }
  await next(page);
  await expectStep(page, 3, 'Home and bills');
  await box(rentForm(page), 'Amount').fill('650');
  await fillWhen(rentForm(page), { date: firstOfMonth });
  const phone = billOn(page, 'phone');
  await phone.getByRole('checkbox', { name: 'Phone', exact: true }).check();
  await box(phone, 'Amount').fill('18');
  await fillWhen(phone, { date: formatDate(addDays(parseDate(FRIEND_DAY), 3)) });
  await next(page);
  await expectStep(page, 4, 'Debts');
  await fillDebts(page, [
    {
      name: 'Credit card',
      kind: 'Card with a limit',
      owed: '600',
      perMonth: '50',
      date: firstOfMonth,
    },
  ]);
  await next(page);
  await expectStep(page, 6, "Here's your plan");
  // £600.00 at £50.00 a month: 12 payments, the last 11 months after the first.
  const paidOff = formatDate(addMonths(parseDate(firstOfMonth), 11));
  await expect(page.getByRole('heading', { level: 2, name: 'First debt paid off' })).toBeVisible();
  await expect(
    page.getByText(new RegExp(`^Credit card, ${writtenAs(written(paidOff, FRIEND_DAY))}$`)),
  ).toBeVisible();
  await goToMyPlan(page);
  await expect(page.getByTestId('balance')).toContainText('£86.40');
  await expectPayday(page, pay.first === FRIEND_DAY);
}

/** Home starts with "It's payday" and the pay planned, or, on any other day, without it. */
async function expectPayday(page: Page, payday: boolean) {
  const card = paydayCard(page);
  if (!payday) {
    await expect(card).toHaveCount(0);
    return;
  }
  await expect(card.getByRole('heading', { level: 2 })).toHaveText("It's payday");
  await expect(box(card, 'What came in')).toHaveValue('520.00');
}

/** Home's payday card (step 5b-2, D785). */
const paydayCard = (page: Page) => page.getByTestId('payday');

/** Ends the person's free trial in the account, as 30 days passing does. */
function endTrial(person: string) {
  sql(
    `update app.trials set ends_at = now() - interval '1 minute' where person_id = ${quoted(person)}`,
  );
}

/** One value of the person's subscription, as the account has it. */
const subscriptionField = (person: string, field: string) =>
  sql(`select ${field} from app.subscriptions where person_id = ${quoted(person)}
    order by app.going(status) desc, updated_at desc limit 1`);

const secondsOf = (person: string, field: string) =>
  Number(subscriptionField(person, `extract(epoch from ${field})::bigint`));

/** Waits for the database to say this, starting the billing function's jobs each time when asked. */
async function waitForSql(query: string, expected: string, message: string, jobs = false) {
  await expect
    .poll(
      async () => {
        if (jobs) await runBillingJobs();
        return sql(query);
      },
      { message, timeout: 30_000 },
    )
    .toBe(expected);
}

async function openSubscription(page: Page) {
  await page.goto('/app/subscription/');
  await expect(page.getByRole('heading', { level: 1, name: t.heading })).toBeVisible();
  await expect(page.getByTestId('subscription').getByText(t.loading)).toHaveCount(0);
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

/** The subscribe sheet, open. */
async function openSheet(page: Page) {
  await page.getByRole('button', { name: t.subscribe, exact: true }).click();
  const sheet = page.getByRole('dialog', { name: t.sheet.title });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Subscribes on the stand-in for Stripe's page, on this day of the month, or the one suggested. */
async function subscribeAndPay(page: Page, welcome: string, day?: number, couple = false) {
  const sheet = await openSheet(page);
  if (couple) await sheet.getByRole('radio', { name: t.sheet.couple }).check();
  if (day !== undefined) await sheet.getByLabel(t.sheet.day).selectOption(String(day));
  await sheet.getByRole('button', { name: t.sheet.go }).click();
  await page.getByRole('button', { name: 'Pay (test)' }).click();
  await expect(page.getByTestId('subscription-back')).toHaveText(welcome);
}

/** A day a few days on, so the next payment is soon: a part now and the full price then. */
const soonDay = () => ((new Date().getUTCDate() + 2) % 28) + 1;

/** Asks the billing function as someone signed in with this token. */
async function askBillingWith(
  token: string,
  body: Record<string, unknown>,
): Promise<{ status: number; answer: Record<string, unknown> }> {
  const response = await fetch(`${LOCAL_SUPABASE.url}/functions/v1/billing`, {
    method: 'POST',
    headers: {
      apikey: LOCAL_SUPABASE.key,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'x-prepenny-version': sql('select app.database_version()'),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, answer: (await response.json()) as Record<string, unknown> };
}

/** One of PrePenny's database steps, as someone signed in with this token. */
async function rpcWith(token: string, name: string, args: Record<string, unknown>) {
  const response = await fetch(`${LOCAL_SUPABASE.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: LOCAL_SUPABASE.key,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'x-prepenny-version': sql('select app.database_version()'),
    },
    body: JSON.stringify(args),
  });
  const text = await response.text();
  return {
    status: response.status,
    answer: (text === '' ? {} : JSON.parse(text)) as Record<string, unknown>,
  };
}

/** An account made straight from the local Supabase, its id and a sign-in for it. */
async function account(who: string): Promise<{ email: string; person: string; token: string }> {
  const email = newEmail(who);
  const token = await tokenFor(email);
  const person = sql(`select id from auth.users where email = ${quoted(email)}`);
  // A plan of their own, as their phone makes one: they're a person in PrePenny from then.
  const started = await rpcWith(token, 'start_plan', { plan: randomUUID(), nation: null });
  expect(started.status, 'their plan starts').toBeLessThan(300);
  expect(sql(`select count(*) from app.trials where person_id = ${quoted(person)}`)).toBe('1');
  return { email, person, token };
}

/** Subscribes with no phone: the billing function's Checkout page, paid on the stand-in. */
async function subscribeByApi(token: string, kind: string, every: string, day = 1) {
  const made = await askBillingWith(token, { ask: 'checkout', kind, every, day });
  expect(made.status, JSON.stringify(made.answer)).toBe(200);
  const url = String(made.answer.url);
  const paid = await fetch(`${url}/pay`, { method: 'POST', redirect: 'manual' });
  expect(paid.status).toBe(303);
}

/** The newest email with this subject to exactly this address: its words. */
async function newestEmail(address: string, subject: string): Promise<string> {
  let found = '';
  await expect
    .poll(
      async () => {
        const response = await fetch(
          `${INBOX}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`,
        );
        const { messages } = (await response.json()) as { messages: { ID: string }[] };
        for (const one of messages) {
          const message = (await (await fetch(`${INBOX}/api/v1/message/${one.ID}`)).json()) as {
            Subject: string;
            Text: string;
            To: { Address: string }[];
          };
          if (message.Subject === subject && message.To.some((to) => to.Address === address)) {
            found = message.Text;
            return true;
          }
        }
        return false;
      },
      { message: `"${subject}" to ${address}`, timeout: 20_000 },
    )
    .toBe(true);
  return found;
}

/** Signs support in on the dashboard, with the email's link and the authenticator app. */
async function openAsSupport(page: Page) {
  await page.addInitScript(settingScript, [TEST_SETTING_KEY, { today: TODAY }] as const);
  await withSupport(async () => {
    await page.goto(`${DASHBOARD}/#token_hash=${await linkKeyFor(SUPPORT)}&type=email`);
    await expect(page.getByRole('heading', { level: 1, name: d.linkHeading })).toBeVisible();
    await page.getByRole('button', { name: d.finishLink }).click();
    const setUp = page.getByRole('heading', { level: 1, name: d.setUpHeading });
    const second = page.getByRole('heading', { level: 1, name: d.secondHeading });
    await expect(setUp.or(second)).toBeVisible({ timeout: 20_000 });
    if (await setUp.isVisible()) {
      await page.getByRole('button', { name: d.setUp, exact: true }).click();
      const key = ((await page.getByTestId('dashboard-key').textContent()) ?? '').replace(
        /\s/g,
        '',
      );
      await box(page, d.appCodeLabel).fill(appCode(key));
      await page.getByRole('button', { name: d.turnOn, exact: true }).click();
    } else {
      await box(page, d.appCodeLabel).fill(appCode(supportKey()));
      await page.getByRole('button', { name: d.continue, exact: true }).click();
    }
    await expect(page.getByRole('heading', { level: 1, name: s.heading })).toBeVisible({
      timeout: 20_000,
    });
  });
}

// ---------------------------------------------------------------------------
// A and B: no screen of their own, so once at each width.

test("A. founders' places: with 2 left, 8 people asking at once get 2, and never a 501st", async () => {
  test.setTimeout(120_000);
  foundersLeft(2);
  const people = await Promise.all(
    Array.from({ length: 8 }, (_, n) => account(`founders-at-once-${n}`)),
  );
  // All 8 at the same moment, each making a Checkout page for the founders' price.
  const answers = await Promise.all(
    people.map((one) =>
      askBillingWith(one.token, { ask: 'checkout', kind: 'founders', every: 'month', day: 1 }),
    ),
  );
  const made = answers.filter((one) => one.status === 200 && typeof one.answer.url === 'string');
  const full = answers.filter(
    (one) => one.status === 409 && one.answer.problem === 'founders-full',
  );
  expect(made.length, 'two Checkout pages, one for each place').toBe(2);
  expect(full.length, 'the other six are told the places have gone').toBe(6);
  expect(placesLeft()).toBe(0);
  expect(sql('select count(*) from app.founders_places')).toBe('500');
  expect(sql('select max(place) from app.founders_places')).toBe('500');
  // The 2 who got a place pay, and those places are theirs.
  for (const one of made) {
    const paid = await fetch(`${String(one.answer.url)}/pay`, {
      method: 'POST',
      redirect: 'manual',
    });
    expect(paid.status).toBe(303);
  }
  const ids = people.map((one) => quoted(one.person)).join(', ');
  expect(
    sql(`select count(*) from app.founders_places where state = 'taken' and person_id in (${ids})`),
  ).toBe('2');
  expect(
    sql(`select count(*) from app.subscriptions where kind = 'founders' and person_id in (${ids})`),
  ).toBe('2');
  expect(sql('select count(*) from app.founders_places')).toBe('500');
});

test('B. the billing emails: before a free trial ends, before the first payment, and 7 days before a yearly renewal', async () => {
  test.setTimeout(120_000);

  // Before a free trial ends, 3 days before: the cheapest price anyone can
  // choose now, Solo's with no founders' places left.
  foundersLeft(0);
  const trial = await account('trial-email');
  sql(
    `update app.trials set ends_at = now() + interval '2 days' where person_id = ${quoted(trial.person)}`,
  );
  sql(`select app.send_billing_email(d.person_id, d.kind, d.about)
    from app.billing_emails_due() d where d.person_id = ${quoted(trial.person)}`);
  const trialDay = sql(
    `select app.moment_day_words(ends_at) from app.trials where person_id = ${quoted(trial.person)}`,
  );
  const ends = await newestEmail(trial.email, `Your PrePenny free trial ends on ${trialDay}`);
  expect(ends).toContain(
    'When it ends, nothing is deleted. You can still see your plan, update your balance, tick payments and get warnings.',
  );
  expect(ends).toContain(
    'To keep changing your plan, subscribe from £2.99 a month, about 69p a week. Nothing is taken unless you subscribe.',
  );
  expect(ends).toContain('We send this once, before your free trial ends.');
  // Sent once: asking again sends nothing more.
  sql(`select app.send_billing_email(${quoted(trial.person)}, 'trial-ends',
    (select ends_at from app.trials where person_id = ${quoted(trial.person)}))`);
  expect(
    sql(`select count(*) from app.billing_emails where person_id = ${quoted(trial.person)}`),
  ).toBe('1');

  // With founders' places left, the founders' price.
  foundersLeft(3);
  const founderTrial = await account('trial-email-founders');
  sql(
    `update app.trials set ends_at = now() + interval '2 days' where person_id = ${quoted(founderTrial.person)}`,
  );
  sql(`select app.send_billing_email(d.person_id, d.kind, d.about)
    from app.billing_emails_due() d where d.person_id = ${quoted(founderTrial.person)}`);
  const founderDay = sql(
    `select app.moment_day_words(ends_at) from app.trials where person_id = ${quoted(founderTrial.person)}`,
  );
  expect(
    await newestEmail(founderTrial.email, `Your PrePenny free trial ends on ${founderDay}`),
  ).toContain('subscribe from £1.99 a month, about 46p a week.');

  // Before the first payment: Solo yearly, chosen in the trial, its first
  // payment 3 days away.
  foundersLeft(0);
  const yearly = await account('first-payment-email');
  await subscribeByApi(yearly.token, 'solo', 'year');
  sql(`update app.subscriptions set trial_end = now() + interval '3 days'
    where person_id = ${quoted(yearly.person)}`);
  sql(`select app.send_billing_email(d.person_id, d.kind, d.about)
    from app.billing_emails_due() d where d.person_id = ${quoted(yearly.person)}`);
  const firstDay = subscriptionField(yearly.person, 'app.moment_day_words(trial_end)');
  const first = await newestEmail(yearly.email, `Your first PrePenny payment is on ${firstDay}`);
  expect(first).toContain(
    `Stripe will take £24.99 for PrePenny Solo on ${firstDay}, then once a year.`,
  );
  expect(first).toContain(
    'To change the day or your plan, or to cancel, open Subscription in PrePenny. Cancelling takes two taps, and then nothing is taken.',
  );
  expect(first).toContain("We email before a first payment, so it's never a surprise.");

  // 7 days before the yearly renewal, once a year has been paid.
  const subscription = subscriptionField(yearly.person, 'id');
  await renew(subscription);
  await waitForSql(
    `select count(*) from app.subscription_payments where subscription = ${quoted(subscription)}`,
    '1',
    'the payment is noted',
  );
  sql(`update app.subscriptions set period_end = now() + interval '7 days'
    where person_id = ${quoted(yearly.person)}`);
  sql(`select app.send_billing_email(d.person_id, d.kind, d.about)
    from app.billing_emails_due() d where d.person_id = ${quoted(yearly.person)}`);
  const renewDay = subscriptionField(yearly.person, 'app.moment_day_words(period_end)');
  const renewal = await newestEmail(yearly.email, `Your PrePenny year renews on ${renewDay}`);
  expect(renewal).toContain(
    `Stripe will take £24.99 for another year of PrePenny Solo on ${renewDay}. That's about 48p a week.`,
  );
  expect(renewal).toContain(
    'To pay monthly instead, change the day, or cancel, open Subscription in PrePenny. Cancelling takes two taps, and then nothing is taken.',
  );
  expect(renewal).toContain(
    "We email at least a week before a yearly payment, so it's never a surprise.",
  );
});

// ---------------------------------------------------------------------------
// 1 to 4, on the phone, in light and dark.

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Founders, refer a friend and free months, in ${colorScheme} mode`, () => {
    test.use({ userAgent: DEVICES.androidChrome });

    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
    });

    test("1. founders: offered while places are left, held while Stripe's page is open, and kept only while subscribed", async ({
      page,
    }, info) => {
      test.setTimeout(240_000);
      foundersLeft(0);
      const { person } = await signedUp(page, 'founder');

      // No places left: Solo, at Solo's price.
      await openSubscription(page);
      let sheet = await openSheet(page);
      await expect(sheet.getByRole('radio', { name: t.sheet.solo })).toBeChecked();
      await expect(sheet.getByRole('radio', { name: t.sheet.founders })).toHaveCount(0);
      await expect(
        sheet.getByRole('radio', { name: t.sheet.month('£2.99, about 69p a week') }),
      ).toBeChecked();
      await sheet.getByRole('button', { name: strings.sheet.close }).click();
      await expect(sheet).toBeHidden();

      // 3 places left: the founders' price takes Solo's place, with how many are left.
      foundersLeft(3);
      await page.reload();
      await expect(page.getByTestId('subscription').getByText(t.loading)).toHaveCount(0);
      sheet = await openSheet(page);
      await expect(sheet.getByRole('radio', { name: t.sheet.founders })).toBeChecked();
      await expect(sheet.getByRole('radio', { name: t.sheet.solo })).toHaveCount(0);
      await expect(sheet).toContainText(t.sheet.foundersHint(3, 500));
      await expect(
        sheet.getByRole('radio', { name: t.sheet.month('£1.99, about 46p a week') }),
      ).toBeChecked();
      await expect(
        sheet.getByRole('radio', { name: t.sheet.year('£14.99, about 29p a week') }),
      ).toBeVisible();
      await noAxeProblems(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/founders-sheet-360-light.png` });

      // Stripe's page open: the place is held, and the count goes down.
      await sheet.getByRole('button', { name: t.sheet.go }).click();
      await expect(page.getByRole('heading', { name: 'Test payment page' })).toBeVisible();
      const where = `person_id = ${quoted(person)}`;
      expect(sql(`select state from app.founders_places where ${where}`)).toBe('held');
      expect(placesLeft()).toBe(2);
      const session = sql(`select session from app.founders_places where ${where}`);
      const checkout = (await askedOf())
        .filter((one) => one.path === '/v1/checkout/sessions')
        .at(-1);
      expect(checkout?.fields['line_items[0][price]']).toBe('price_local_founders_month');

      // Back without paying: the place waits while Stripe's page could still
      // be paid, then comes back once the page has closed unpaid.
      await page.getByRole('button', { name: 'Go back without paying' }).click();
      await expect(page.getByTestId('subscription-back')).toHaveText(t.notPaid);
      expect(placesLeft()).toBe(2);
      await expirePage(session);
      sql(`update app.founders_places set held_until = now() - interval '1 minute' where ${where}`);
      sql('select app.billing_tick()');
      await waitForSql(
        `select count(*) from app.founders_places where ${where}`,
        '0',
        'the place comes back',
        true,
      );
      expect(placesLeft()).toBe(3);

      // Paid: the place is theirs, and so is the price while they stay subscribed.
      await page.reload();
      await subscribeAndPay(page, t.welcome('Founders'));
      expect(sql(`select state from app.founders_places where ${where}`)).toBe('taken');
      expect(placesLeft()).toBe(2);
      const card = page.getByTestId('subscription');
      await expect(card).toContainText('Founders, £1.99 a month, about 46p a week.');
      await expect(card).toContainText(t.foundersLine);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/founder-360-light.png` });

      // Cancelling says the price goes for good.
      await openMore(page);
      await expect(page.getByTestId('subscription-line')).toHaveText('Founders, £1.99 a month');
      await page
        .getByTestId('subscription-card')
        .getByRole('button', { name: t.more.cancel })
        .click();
      const cancel = page.getByRole('dialog', { name: t.cancel.title });
      await expect(cancel.getByTestId('cancel-founders')).toHaveText(
        t.cancel.founders('£2.99 a month, about 69p a week'),
      );
      await noAxeProblems(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/founder-cancel-360-light.png` });
      await cancel.getByRole('button', { name: t.cancel.no }).click();
      await expect(cancel).toBeHidden();

      // Once the subscription ends, the founders' price is gone for good,
      // even with places left: the place never comes back either.
      await sendNew(subscriptionField(person, 'id'), 'customer.subscription.deleted', 'canceled');
      await waitForSql(
        `select lost_at is not null from app.founders_places where ${where}`,
        't',
        'the place is lost',
      );
      expect(placesLeft()).toBe(2);
      await openSubscription(page);
      sheet = await openSheet(page);
      await expect(sheet.getByRole('radio', { name: t.sheet.solo })).toBeChecked();
      await expect(sheet.getByRole('radio', { name: t.sheet.founders })).toHaveCount(0);
      await expect(
        sheet.getByRole('radio', { name: t.sheet.month('£2.99, about 69p a week') }),
      ).toBeChecked();
    });

    test("2. can't afford it this month: one tap and no questions, a payment moved or let go, then kind words after 3", async ({
      page,
    }, info) => {
      test.setTimeout(240_000);
      foundersLeft(0);
      const { person } = await signedUp(page, 'afford');
      endTrial(person);
      await openSubscription(page);
      await subscribeAndPay(page, t.welcome('Solo'), soonDay());
      const subscription = subscriptionField(person, 'id');

      // The next payment, in a few days, can move a month.
      const from = secondsOf(person, 'period_end');
      const to = monthLater(from);
      const afford = page.getByTestId('afford');
      await expect(afford.getByRole('heading', { name: t.afford.button })).toBeVisible();
      await expect(afford).toContainText(
        plain(t.afford.move('£2.99', dayWords(from), dayWords(to))),
      );
      await expect(afford).toContainText(t.afford.left(3, 3));
      // Never asks why: nothing to type or choose, just the one button.
      await expect(afford.getByRole('textbox')).toHaveCount(0);
      await expect(afford.getByRole('radio')).toHaveCount(0);
      await expect(afford.getByRole('button')).toHaveCount(1);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await afford.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/afford-360-light.png` });
      }

      // One tap: no sheet, no question.
      await afford.getByRole('button', { name: t.afford.button }).click();
      const card = page.getByTestId('subscription');
      await expect(card).toContainText(plain(t.afford.moved('£2.99', dayWords(to))));
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await waitForSql(
        `select state || ' ' || how || ' ' || extract(epoch from moved_to)::bigint
          from app.free_months where person_id = ${quoted(person)} and why = 'afford'`,
        `given move ${to}`,
        'the month is given',
      );
      const moved = (await askedOf())
        .filter((one) => one.path === `/v1/subscriptions/${subscription}`)
        .at(-1);
      expect(moved?.fields.trial_end).toBe(String(to));
      expect(moved?.fields.proration_behavior).toBe('none');
      expect(secondsOf(person, 'trial_end')).toBe(to);
      if (shoots(info, colorScheme)) {
        await card.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/afford-moved-360-light.png` });
      }

      // A payment that didn't go through can be let go: Stripe won't try again.
      await renew(subscription, true);
      await waitForSql(
        `select status from app.subscriptions where id = ${quoted(subscription)}`,
        'past_due',
        "Stripe says the payment didn't go through",
      );
      const next = secondsOf(person, 'period_end');
      await page.reload();
      await expect(afford).toContainText(t.afford.letGo('£2.99'));
      await expect(afford).toContainText(t.afford.left(2, 3));
      await noAxeProblems(page);
      if (shoots(info, colorScheme)) {
        await afford.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/afford-let-go-360-light.png` });
      }
      await afford.getByRole('button', { name: t.afford.button }).click();
      await expect(card).toContainText(plain(t.afford.letGone(dayWords(next))));
      await waitForSql(
        `select status from app.subscriptions where id = ${quoted(subscription)}`,
        'active',
        'nothing is owed',
      );
      const invoices = await invoicesOf(subscription);
      expect(invoices.filter((one) => one.status === 'open')).toEqual([]);
      expect(invoices.filter((one) => one.status === 'void').length).toBe(1);
      expect(
        sql(`select count(*) from app.free_months where person_id = ${quoted(person)}
          and why = 'afford' and state = 'given'`),
      ).toBe('2');

      // A third, earlier in the year, and another payment that doesn't go
      // through: all 3 are used, so kind words and a way to write to us.
      sql(`insert into app.free_months (person_id, why, state, made_at, given_at)
        values (${quoted(person)}, 'afford', 'given', now() - interval '2 months', now() - interval '2 months')`);
      await renew(subscription, true);
      await waitForSql(
        `select status from app.subscriptions where id = ${quoted(subscription)}`,
        'past_due',
        "Stripe says the payment didn't go through",
      );
      const again = sql(`select app.utc_exact(app.afford_next_at(${quoted(person)}))`);
      await page.reload();
      await expect(afford).toContainText(plain(t.afford.usedUp(dayWords(again))));
      await expect(afford).toContainText(t.afford.askUs);
      await expect(afford.getByRole('link', { name: t.afford.writeToUs })).toHaveAttribute(
        'href',
        '/app/contact/',
      );
      await expect(afford.getByRole('button')).toHaveCount(0);
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme)) {
        await afford.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/afford-used-up-360-light.png` });
      }
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      expect(await layoutProblems(page)).toEqual([]);
    });

    test("3. refer a friend: the link, the friend's first real payment, a free month each, and never the same card", async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(300_000);
      foundersLeft(0);
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      const jess = await signedUp(page, 'referrer');

      // Refer a friend, from More: the link, to copy or share.
      await openMore(page);
      await expect(page.getByTestId('refer-row')).toContainText(t.more.referLine);
      await page.getByTestId('refer-row').click();
      await expect(page.getByRole('heading', { level: 1, name: r.heading })).toBeVisible();
      const linkBox = page.getByTestId('refer-link-text');
      await expect(linkBox).toHaveValue(/#friend=[2-9A-HJ-NP-Z]{8}$/);
      const code = sql(
        `select code from app.referral_codes where person_id = ${quoted(jess.person)}`,
      );
      const link = `http://127.0.0.1:4173/app/#friend=${code}`;
      await expect(linkBox).toHaveValue(link);
      await expect(page.getByText(r.code(code))).toBeVisible();
      await page.getByRole('button', { name: r.copy }).click();
      await expect(page.getByTestId('refer-said')).toHaveText(r.copied);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
      await expect(page.getByTestId('refer-used')).toHaveText(r.used(0, 12));
      for (const line of r.howLines) await expect(page.getByText(line)).toBeVisible();

      // Their own code is refused, kindly.
      const friendBox = page.getByTestId('refer-friend');
      await friendBox.getByRole('button', { name: r.friendUse }).click();
      await expect(friendBox).toContainText(r.problems.empty);
      await box(friendBox, r.friendLabel).fill(code.toLowerCase());
      await friendBox.getByRole('button', { name: r.friendUse }).click();
      await expect(friendBox).toContainText(r.problems['friend-code-own']);
      expect(
        sql(`select count(*) from app.referrals where friend_id = ${quoted(jess.person)}`),
      ).toBe('0');
      await noAxeProblems(page);
      await noSidewaysScroll(page);
      if (shoots(info, colorScheme))
        await page.screenshot({ path: `${SCREENS}/refer-360-light.png`, fullPage: true });

      // Priya opens the link on her own phone: it's kept there, out of the address.
      const priya = await secondPhone(
        browser,
        info,
        colorScheme,
        FRIEND_DAY,
        DEVICES.androidChrome,
      );
      const kept = () => priya.page.evaluate(() => localStorage.getItem('prepenny-friend-code'));
      try {
        await priya.page.goto(`/app/#friend=${code}`);
        await expect(priya.page).toHaveURL(/\/setup\/$/);
        expect(await kept()).toBe(code);
        await setUpToday(priya.page);
        // Kept through every screen of setup, to Home.
        expect(await kept()).toBe(code);
        await noAxeProblems(priya.page);
        await noSidewaysScroll(priya.page);
        const priyaEmail = newEmail('friend');
        await signUpFromMore(priya.page, priyaEmail);
        const priyaId = await personOn(priya.page);
        await waitForSql(
          `select referrer_id || ' ' || state from app.referrals where friend_id = ${quoted(priyaId)}`,
          `${jess.person} waiting`,
          "the friend's code is on her account",
        );
        expect(await kept()).toBeNull();
        // Her plan came with her, and Home starts with "It's payday" on the
        // day her pay comes: today, or the working day before the next one.
        await priya.page.goto('/app/');
        await expect(priya.page.getByTestId('balance')).toContainText('£86.40');
        const { first } = friendsPay(FRIEND_DAY);
        await expectPayday(priya.page, first === FRIEND_DAY);
        if (first !== FRIEND_DAY) {
          const payday = await priya.context.newPage();
          try {
            await payday.addInitScript(settingScript, [
              TEST_SETTING_KEY,
              { today: first },
            ] as const);
            await payday.goto('/app/');
            await expectPayday(payday, true);
            await noAxeProblems(payday);
            await noSidewaysScroll(payday);
          } finally {
            await payday.close();
          }
        }

        // Her Subscription and Refer a friend screens say so.
        await openSubscription(priya.page);
        const hers = priya.page.getByTestId('subscription');
        await expect(hers).toContainText(t.fromAFriend);
        await noAxeProblems(priya.page);
        if (shoots(info, colorScheme))
          await priya.page.screenshot({ path: `${SCREENS}/from-a-friend-360-light.png` });
        await priya.page.goto('/app/refer/');
        await expect(priya.page.getByTestId('refer-from')).toContainText(r.fromAFriend.waiting);
        await expect(priya.page.getByTestId('refer-friend')).toHaveCount(0);

        // Jess sees a friend waiting for their first payment.
        await page.reload();
        await expect(page.getByTestId('refer-waiting')).toHaveText(r.friendsWaiting(1));

        // Priya subscribes in her free trial: the first invoice is £0, so no free month yet.
        await openSubscription(priya.page);
        await subscribeAndPay(priya.page, t.welcome('Solo'));
        const priyaSub = subscriptionField(priyaId, 'id');
        expect(sql(`select state from app.referrals where friend_id = ${quoted(priyaId)}`)).toBe(
          'waiting',
        );
        expect(
          sql(`select count(*) from app.free_months where person_id = ${quoted(priyaId)}`),
        ).toBe('0');

        // Her first real payment: a free month each.
        await renew(priyaSub);
        await waitForSql(
          `select state from app.referrals where friend_id = ${quoted(priyaId)}`,
          'given',
          'the referral gives its months',
        );
        await waitForSql(
          `select state || ' ' || how from app.free_months where person_id = ${quoted(priyaId)}`,
          'given move',
          "Priya's month moves her next payment",
          true,
        );
        const priyaTo = secondsOf(priyaId, 'trial_end');
        expect(
          sql(`select extract(epoch from moved_to)::bigint from app.free_months
            where person_id = ${quoted(priyaId)}`),
        ).toBe(String(priyaTo));
        // Jess has no subscription yet: hers waits for one.
        expect(
          sql(
            `select why || ' ' || state from app.free_months where person_id = ${quoted(jess.person)}`,
          ),
        ).toBe('referrer waiting');
        await openSubscription(priya.page);
        await expect(hers).toContainText(plain(t.givenMoved(t.givenWho.friend, dayWords(priyaTo))));
        await priya.page.goto('/app/refer/');
        await expect(priya.page.getByTestId('refer-from')).toContainText(r.fromAFriend.given);

        // Jess: a month waiting, then hers once she subscribes.
        await openSubscription(page);
        const card = page.getByTestId('subscription');
        await expect(card).toContainText(t.monthsWaiting(1));
        await noAxeProblems(page);
        if (shoots(info, colorScheme))
          await page.screenshot({ path: `${SCREENS}/month-waiting-360-light.png` });
        await subscribeAndPay(page, t.welcome('Solo'));
        await waitForSql(
          `select state || ' ' || how from app.free_months where person_id = ${quoted(jess.person)}`,
          'given move',
          "Jess's month goes on her new subscription",
          true,
        );
        const jessTo = secondsOf(jess.person, 'trial_end');
        await page.reload();
        await expect(card).toContainText(
          plain(t.givenMoved(t.givenWho.referrer, dayWords(jessTo))),
        );
        await page.goto('/app/refer/');
        await expect(page.getByTestId('refer-used')).toHaveText(r.used(1, 12));
        await expect(page.getByTestId('refer-waiting')).toHaveCount(0);

        // Sam comes with Jess's code but pays with Jess's own card: nothing for either.
        const sam = await account('same-card');
        expect((await rpcWith(sam.token, 'use_friend_code', { code })).status).toBe(200);
        const made = await askBillingWith(sam.token, {
          ask: 'checkout',
          kind: 'solo',
          every: 'month',
          day: 1,
        });
        expect(made.status).toBe(200);
        const jessCustomer = sql(
          `select customer from app.billing_customers where person_id = ${quoted(jess.person)}`,
        );
        const samCustomer = sql(
          `select customer from app.billing_customers where person_id = ${quoted(sam.person)}`,
        );
        await giveCard(samCustomer, `fp_${jessCustomer}`);
        const paid = await fetch(`${String(made.answer.url)}/pay`, {
          method: 'POST',
          redirect: 'manual',
        });
        expect(paid.status).toBe(303);
        await renew(subscriptionField(sam.person, 'id'));
        await waitForSql(
          `select state || ' ' || refused_why from app.referrals where friend_id = ${quoted(sam.person)}`,
          'refused same-card',
          'the same card gives nothing',
          true,
        );
        expect(
          sql(`select count(*) from app.free_months where person_id = ${quoted(sam.person)}
            and state in ('waiting', 'giving', 'given')`),
        ).toBe('0');
        expect(
          sql(`select count(*) from app.free_months where person_id = ${quoted(jess.person)}
            and state in ('waiting', 'giving', 'given')`),
        ).toBe('1');
      } finally {
        await priya.context.close();
      }
    });

    test('4. Couple: only the payer can use "Can\'t afford it this month", and support\'s free month for the partner moves the Couple payment', async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(360_000);
      foundersLeft(0);
      const tom = await jessAndTom(page, browser, info, colorScheme);
      const dashboard = await secondPhone(browser, info, colorScheme);
      try {
        const jess = await personOn(page);
        const tomId = await personOn(tom.page);
        endTrial(jess);
        endTrial(tomId);

        // Jess pays for Couple, its next payment in a few days.
        await openSubscription(page);
        await subscribeAndPay(page, t.welcome('Couple'), soonDay(), true);
        const from = secondsOf(jess, 'period_end');
        const afford = page.getByTestId('afford');
        await expect(afford).toContainText(
          plain(t.afford.move('£4.49', dayWords(from), dayWords(monthLater(from)))),
        );

        // Tom is covered: no "Can't afford it this month" for a payment he doesn't make.
        await tom.page.goto('/app/subscription/');
        await expect(tom.page.getByTestId('subscription')).toContainText(t.partner('Jess'));
        await expect(tom.page.getByTestId('afford')).toHaveCount(0);

        // Support gives Tom a free month from the dashboard: it goes on Jess's Couple.
        await openAsSupport(dashboard.page);
        await dashboard.page.goto(`${DASHBOARD}/#account=${tomId}`);
        await expect(
          dashboard.page.getByRole('heading', { level: 1, name: s.accountHeading }),
        ).toBeVisible();
        const billing = dashboard.page.getByTestId('support-billing');
        await expect(billing).toContainText(s.billing.affordUsed(0));
        await expect(billing).toContainText(s.billing.friendUsed(0));
        const actions = dashboard.page.getByTestId('support-actions');
        await expect(actions).toContainText(s.billing.giveLine);
        await actions.getByRole('button', { name: s.billing.give }).click();
        const sheet = dashboard.page.getByRole('dialog', { name: s.billing.giveTitle });
        await expect(sheet).toContainText(s.billing.giveIntro);
        await noAxeProblems(dashboard.page);
        await sheet.getByRole('button', { name: s.billing.giveYes }).click();
        await expect(sheet).toBeHidden();
        await expect(dashboard.page.getByTestId('support-account-said')).toHaveText(
          s.billing.givenPayment,
        );
        const to = monthLater(from);
        await waitForSql(
          `select state || ' ' || subscription || ' ' || extract(epoch from moved_to)::bigint
            from app.free_months where person_id = ${quoted(tomId)} and why = 'support'`,
          `given ${subscriptionField(jess, 'id')} ${to}`,
          "Tom's month moves the Couple payment",
          true,
        );
        expect(secondsOf(jess, 'trial_end')).toBe(to);
        // Recorded with the time.
        await dashboard.page.reload();
        await expect(dashboard.page.getByTestId('support-did-entry').first()).toContainText(
          s.did['free-month'] ?? '',
        );
        await expect(dashboard.page.getByTestId('support-free-months')).toContainText(
          `${s.billing.monthWhy.support}, ${s.billing.monthState.given}`,
        );
        await noAxeProblems(dashboard.page);
        if (shoots(info, colorScheme))
          await dashboard.page.screenshot({
            path: `${SCREENS}/support-free-month-360-light.png`,
            fullPage: true,
          });

        // Jess pays it, so her phone has the new day for the Couple payment,
        // and her trial, long over, isn't mentioned.
        await page.reload();
        const hers = page.getByTestId('subscription');
        await expect(hers).toContainText(plain(t.next('£4.49', dayWords(to))));
        await expect(hers).not.toContainText('free trial');

        // Tom's phone says so, about the Couple payment, not one of his own.
        await tom.page.reload();
        await expect(tom.page.getByTestId('subscription')).toContainText(
          plain(t.givenMovedCouple(t.givenWho.support, dayWords(to))),
        );
        await noAxeProblems(tom.page);
        if (shoots(info, colorScheme))
          await tom.page.screenshot({ path: `${SCREENS}/partner-free-month-360-light.png` });
      } finally {
        await dashboard.context.close();
        await tom.context.close();
      }
    });
  });
}
