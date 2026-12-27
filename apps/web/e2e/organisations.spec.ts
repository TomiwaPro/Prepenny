// Places for organisations (step 5d, brief 4.17, D875 to D888), at 320px and
// 360px wide (the sign-in-320 and sign-in-360 projects), in light and dark,
// checked by axe, against the local Supabase with its billing function and
// the stand-in for Stripe (e2e/fake-stripe.ts).
//
// 1. Brief 8.7 test 9: Riverside Homes chooses 12 places on For
//    organisations, signs in with the email's link, pays on Stripe's page
//    (the stand-in) and shares its link. Sam, whose free trial has ended,
//    opens it, is told what they can and can't see, signs up and takes a
//    place: full access, nothing to pay. The dashboard says 0 until the
//    next morning's count, then 1 of 12, and never who. When the places
//    end, Sam is asked to subscribe and nothing of his is deleted.
// 2. Adding places part-way through a year, for exactly the amount shown;
//    fewer from the next renewal; keeping them all; stopping and starting
//    renewal; replacing the link; and changing the name.
// 3. A renewal that doesn't go through, ending the places, getting some
//    again on the same link, and deleting the sign-in, with a page of
//    Stripe's paid or left open.
// 4. Someone who already pays for Solo, the founders' price or Couple, is
//    covered by a partner's Couple, or has a place somewhere else, is told
//    what a place means for them; giving a place back; and a full or
//    replaced link.
// 5. Its sign-in is its own: the app says so and opens nothing, and an
//    address with a plan can't be an organisation. Coming back from Stripe's
//    page without paying, and Stripe's messages coming late.
// 6. 25 people opening the link at the same moment, for 10 places: exactly
//    10 get one.
// 7. A sign-in deleted while Stripe's page is open or just paid: nothing
//    paid for is lost, and an unpaid page can't be paid afterwards.
// 8. Fewer places chosen just after adding some stay chosen, and none can
//    be changed in the last hour of the year.
// 9. As requests: nobody but its own sign-in can see or change its places,
//    and it can't see or change anyone's plan.

import { randomUUID } from 'node:crypto';
import { expect, type Page, type TestInfo, test } from '@playwright/test';
import { firstPayment, morePlaces } from '../../../supabase/functions/billing/rules.ts';
import { dayWords } from '../lib/billing.ts';
import { formatMoney } from '../lib/money.ts';
import { LOCAL_SUPABASE } from '../lib/sign-in-config.ts';
import { strings } from '../strings/en-GB.ts';
import { layoutProblems } from './coming-up.ts';
import {
  askedOf,
  holdMessages,
  movePeriod,
  placesAt,
  renew,
  sendAgain,
  sendNew,
  sentTo,
} from './fake-stripe.ts';
import { foundersLeft, runBillingJobs } from './founders.ts';
import { noSidewaysScroll } from './journeys.ts';
import {
  askBilling,
  countedOf,
  countNow,
  customerIdOf,
  dashboardAnswer,
  fillPlaces,
  linkOf,
  organisationWith,
  payOn,
  rpc,
  subscriptionOf,
  type TestOrganisation,
} from './organisations.ts';
import { noAxeProblems } from './setup.ts';
import { makeAPlan, newEmail, signInEmail } from './sign-in-helpers.ts';
import { linkKeyFor, tokenFor } from './support-account.ts';
import {
  accountFor,
  DEVICES,
  namedAnywhere,
  openMore,
  personOn,
  quoted,
  secondPhone,
  signIn,
  signUpFromMore,
  sql,
} from './two-phones.ts';

const o = strings.organisations;
const t = strings.places;
const p = strings.place;
const b = strings.billing;
const SCREENS = '../../docs/screens/5d';
const PLACES = '/organisations/places/';

/** True for the one run that saves the screenshots: 360px, light. */
const shoots = (info: TestInfo, colorScheme: string) =>
  colorScheme === 'light' && info.project.name === 'sign-in-360';

/** Money and dates keep their parts together with special spaces; any space will do here. */
const loose = (words: string) =>
  new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s\u00a0]+/g, '\\s+'));

/** Every screen here: axe, no sideways scroll, and at 200% text nothing cut off or over anything. */
async function looksRight(page: Page) {
  await noAxeProblems(page);
  await noSidewaysScroll(page);
}

async function atTwiceTheText(page: Page) {
  const style = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  expect(await layoutProblems(page)).toEqual([]);
  await noSidewaysScroll(page);
  await style.evaluate((one) => (one as unknown as HTMLElement).remove());
}

/** Opens an organisation's dashboard, signed in with a link like its email's. */
async function openDashboard(page: Page, organisation: TestOrganisation) {
  await page.goto(`${PLACES}#token_hash=${await linkKeyFor(organisation.email)}&type=email`);
  await page.getByRole('button', { name: strings.signIn.finishLink }).click();
  await expect(page.getByRole('heading', { level: 1, name: organisation.name })).toBeVisible();
}

/** Ends someone's free trial in the account, as 30 days passing does. */
const endTrial = (person: string) =>
  sql(
    `update app.trials set ends_at = now() - interval '1 minute' where person_id = ${quoted(person)}`,
  );

/** Someone's own subscription, as saved from Stripe's messages. */
function paysFor(person: string, kind: 'solo' | 'founders' | 'couple') {
  const id = person.replaceAll('-', '');
  sql(`
    insert into app.billing_customers (person_id, customer) values (${quoted(person)}, ${quoted(`cus_${id}`)})
      on conflict (person_id) do nothing;
    delete from app.subscriptions where person_id = ${quoted(person)};
    insert into app.subscriptions (id, person_id, kind, every, status, pence, period_end, charge_day, stripe_at)
    values (${quoted(`sub_${id}_${kind}`)}, ${quoted(person)}, ${quoted(kind)}, 'month', 'active',
      ${kind === 'solo' ? 299 : kind === 'couple' ? 449 : 199}, now() + interval '20 days', 1, 1)`);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`Places for organisations, in ${colorScheme} mode`, () => {
    test.use({ userAgent: DEVICES.androidChrome });

    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      foundersLeft(0);
    });

    test('1. brief 8.7 test 9: places bought and shared; Sam joins with full access until the end date, then is asked to subscribe; the organisation only ever sees a count', async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(240_000);
      const shoot = shoots(info, colorScheme);
      const requests: string[] = [];
      page.context().on('request', (request) => requests.push(request.url()));

      // For organisations: the price, a number that isn't one, and 12 places.
      await page.goto('/organisations/');
      await expect(page.getByRole('heading', { level: 1, name: o.heading })).toBeVisible();
      await expect(page.getByTestId('place-price')).toHaveText(
        loose('£1.50 a person a month, paid once a year: £18.00 for each place.'),
      );
      const choose = page.getByTestId('choose-places');
      await expect(choose.getByLabel(o.placesLabel)).toHaveValue('10');
      await expect(page.getByTestId('places-total')).toHaveText(
        loose('10 places: £180.00 a year.'),
      );
      await looksRight(page);
      if (shoot) {
        await page.screenshot({
          path: `${SCREENS}/for-organisations-360-light.png`,
          fullPage: true,
        });
      }
      await atTwiceTheText(page);
      const youSee = page.getByTestId('what-you-see');
      for (const line of [o.see, o.seeFewer('5'), o.shareWithAll, o.never]) {
        await expect(youSee).toContainText(line);
      }
      await choose.getByLabel(o.placesLabel).fill('9');
      await choose.getByRole('button', { name: o.go }).click();
      await expect(choose).toContainText(o.placesWrong('10', '1,000'));
      await expect(choose.getByLabel(o.placesLabel)).toBeFocused();
      await looksRight(page);
      await choose.getByLabel(o.placesLabel).fill('12');
      await expect(page.getByTestId('places-total')).toHaveText(
        loose('12 places: £216.00 a year.'),
      );
      await choose.getByRole('button', { name: o.go }).click();

      // Its own sign-in, with the number chosen kept, and the email's link.
      await expect(page.getByRole('heading', { level: 1, name: t.signInHeading })).toBeVisible();
      await expect(page.getByText(loose(t.chose('12', '£216.00')))).toBeVisible();
      await looksRight(page);
      if (shoot) await page.screenshot({ path: `${SCREENS}/places-sign-in-360-light.png` });
      const email = newEmail('office');
      await page.getByLabel(t.emailLabel).fill(email);
      await page.getByRole('button', { name: strings.signIn.sendCode }).click();
      await expect(page.getByLabel(strings.signIn.codeLabel)).toBeVisible();
      await looksRight(page);
      const sent = await signInEmail(email, 1, PLACES);
      expect(sent.html).toContain(
        'on the phone or computer you&#39;re signing in on'.replace('&#39;', "'"),
      );
      await page.goto('/organisations/');
      await page.goto(sent.link);
      await page.getByRole('button', { name: strings.signIn.finishLink }).click();

      // Its name, then 12 places, paid for on Stripe's own page.
      const naming = page.getByTestId('name-organisation');
      await expect(naming).toBeVisible();
      await naming.getByRole('button', { name: t.name.save }).click();
      await expect(naming).toContainText(t.name.missing);
      await looksRight(page);
      if (shoot) await page.screenshot({ path: `${SCREENS}/places-name-360-light.png` });
      await naming.getByLabel(t.name.label).fill('Riverside Homes');
      await naming.getByRole('button', { name: t.name.save }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Riverside Homes' })).toBeVisible();
      const get = page.getByTestId('get-places');
      await get.getByLabel(o.placesLabel).fill('12');
      await expect(get.getByTestId('places-total')).toHaveText(
        loose('12 places: £216.00 today, then once a year on the same date until you stop.'),
      );
      await looksRight(page);
      if (shoot)
        await page.screenshot({ path: `${SCREENS}/places-get-360-light.png`, fullPage: true });
      await get.getByRole('button', { name: t.get.go }).click();
      await expect(page.getByRole('heading', { name: 'Test payment page' })).toBeVisible();
      for (const url of requests.filter((one) => !one.startsWith('http://127.0.0.1:4177/'))) {
        expect(url, 'only PrePenny and its Supabase').toMatch(
          /^http:\/\/127\.0\.0\.1:(4173|24321)\//,
        );
      }

      // Stripe is asked for card only, 12 places at £18.00, once a year, and nothing about people.
      const riverside: TestOrganisation = {
        name: 'Riverside Homes',
        email,
        token: '',
        id: sql(`select id from auth.users where email = ${quoted(email)}`),
      };
      const customer = await customerIdOf(riverside);
      const checkout = (await askedOf()).find(
        (one) => one.path === '/v1/checkout/sessions' && one.fields.customer === customer,
      );
      expect(checkout?.fields).toMatchObject({
        mode: 'subscription',
        'allowed_payment_method_types[0]': 'card',
        'line_items[0][price]': 'price_local_place_year',
        'line_items[0][quantity]': '12',
      });
      await page.getByRole('button', { name: 'Pay (test)' }).click();
      await expect(page.getByTestId('places-said')).toHaveText(t.back.paid('12'), {
        timeout: 20_000,
      });
      await expect(page).toHaveURL(new RegExp(`${PLACES}$`));
      const inUse = page.getByTestId('places-in-use');
      await expect(inUse).toContainText(t.use.fewer('5', '12'));
      await expect(page.getByTestId('places-next-payment')).toHaveText(
        loose(
          t.pay.renews(
            '£216.00',
            dayWords(
              sql(
                `select app.utc_exact(period_end) from app.organisations where id = ${quoted(riverside.id)}`,
              ),
            ),
            '12',
          ),
        ),
      );
      await looksRight(page);
      if (shoot) {
        await page.screenshot({
          path: `${SCREENS}/places-dashboard-360-light.png`,
          fullPage: true,
        });
      }
      await atTwiceTheText(page);
      const link = await page.getByTestId('place-link-text').inputValue();
      expect(link).toMatch(/^http:\/\/127\.0\.0\.1:4173\/place\/#[A-Za-z0-9_-]{22}$/);

      // Sam's phone: a plan of his own, and the link.
      const { context, page: phone } = await secondPhone(browser, info, colorScheme);
      await makeAPlan(phone);
      await phone.goto('/');
      await phone.goto(link);
      await expect(phone.getByTestId('place-message')).toHaveText(p.paidFor('Riverside Homes'));
      await expect(phone, "the link's secret leaves the address").toHaveURL(/\/place\/$/);
      const sees = phone.getByTestId('what-they-see');
      for (const line of [p.sees, p.seesFewer('5'), ...p.workOut('5'), ...p.never]) {
        await expect(sees).toContainText(line);
      }
      await looksRight(phone);
      if (shoot) {
        await phone.screenshot({ path: `${SCREENS}/place-link-360-light.png`, fullPage: true });
      }
      await atTwiceTheText(phone);
      await phone.getByRole('link', { name: p.signIn }).click();
      const samsEmail = newEmail('sam');
      await phone.getByRole('textbox', { name: 'Email address' }).fill(samsEmail);
      await phone.getByRole('button', { name: 'Send me a code', exact: true }).click();
      await phone
        .getByRole('textbox', { name: '6-digit code' })
        .fill((await signInEmail(samsEmail)).code);
      await phone.getByRole('button', { name: 'Sign up', exact: true }).click();
      await expect(phone.getByTestId('place-ask')).toBeVisible({ timeout: 30_000 });
      const sam = await personOn(phone);
      endTrial(sam);
      await looksRight(phone);
      await phone.getByRole('button', { name: p.use, exact: true }).click();
      await expect(phone.getByTestId('place-message')).toHaveText(p.mine('Riverside Homes'));
      await expect(phone.getByTestId('place-message')).toBeFocused();
      await looksRight(phone);
      if (shoot) {
        await phone.screenshot({ path: `${SCREENS}/place-taken-360-light.png`, fullPage: true });
      }

      // Full access: his trial is over, and nothing asks him to subscribe.
      await phone.getByRole('link', { name: p.openPlan }).click();
      await expect(phone.getByTestId('balance')).toContainText('£267.54');
      await expect(phone.getByTestId('subscribe-note')).toHaveCount(0);
      await phone.getByRole('button', { name: strings.actions.addPayment, exact: true }).click();
      await expect(phone.getByRole('dialog', { name: strings.addPayment.title })).toBeVisible();
      await phone.keyboard.press('Escape');
      await openMore(phone);
      await expect(phone.getByTestId('subscription-line')).toHaveText(
        b.more.place('Riverside Homes'),
      );
      await phone.goto('/app/subscription/');
      const card = phone.getByTestId('subscription');
      await expect(card).toContainText(b.place.covers('Riverside Homes'));
      await expect(card).toContainText(b.place.sees('Riverside Homes'));
      await expect(card.getByRole('button', { name: b.subscribe, exact: true })).toHaveCount(0);
      await looksRight(phone);
      if (shoot) await phone.screenshot({ path: `${SCREENS}/subscription-place-360-light.png` });

      // Sam is counted in the morning, and the organisation is told only that
      // it's still fewer than 5 (D891), never who.
      const again = async () => {
        await page.goto('/organisations/');
        await page.getByRole('link', { name: o.open }).click();
        await expect(inUse).toBeVisible();
      };
      await again();
      await expect(inUse).toContainText(t.use.fewer('5', '12'));
      expect(countedOf(riverside), 'not the moment Sam joins').toBe('0');
      countNow(riverside);
      expect(countedOf(riverside)).toBe('1');
      await again();
      await expect(inUse).toContainText(t.use.fewer('5', '12'));
      const everything = await page.evaluate(() => document.documentElement.outerHTML);
      expect(everything).not.toContain(samsEmail);
      expect(everything).not.toContain(sam);

      // It stops renewing, so the end date is known: Sam is told, with nothing asked of him.
      await page.getByRole('button', { name: t.pay.stop }).click();
      const stop = page.getByRole('dialog', { name: t.pay.stopTitle });
      await looksRight(page);
      if (shoot) await page.screenshot({ path: `${SCREENS}/places-stop-360-light.png` });
      await stop.getByRole('button', { name: t.pay.stopYes }).click();
      const end = dayWords(
        sql(
          `select app.utc_exact(period_end) from app.organisations where id = ${quoted(riverside.id)}`,
        ),
      );
      await expect(page.getByTestId('places-said')).toHaveText(loose(t.pay.stopped(end)));
      await expect(page.getByTestId('places-payments')).toContainText(loose(t.pay.ends(end)));
      await phone.goto('/app/subscription/');
      await expect(card).toContainText(loose(b.place.ends(end)));

      // The year ends: Sam is asked to subscribe, and his plan is all still there.
      const rows = () =>
        sql(
          `select count(*) from public.accounts r join public.plan_members m on m.plan_id = r.plan_id where m.person_id = ${quoted(sam)} and not r.deleted`,
        );
      const before = rows();
      await sendNew(subscriptionOf(riverside), 'customer.subscription.deleted', 'canceled');
      await expect
        .poll(() =>
          sql(
            `select state from (select app.organisation_json(${quoted(riverside.id)}) ->> 'state' as state) x`,
          ),
        )
        .toBe('ended');
      await phone.goto('/app/');
      const note = phone.getByTestId('subscribe-note');
      await expect(note).toContainText(b.home.placeEnded('Riverside Homes'));
      await expect(phone.getByTestId('balance')).toContainText('£267.54');
      await looksRight(phone);
      if (shoot) {
        await note.scrollIntoViewIfNeeded();
        await phone.screenshot({ path: `${SCREENS}/home-place-ended-360-light.png` });
      }
      await phone.getByRole('button', { name: strings.actions.addPayment, exact: true }).click();
      await expect(phone.getByRole('dialog', { name: b.ask.titles.change })).toBeVisible();
      await phone.keyboard.press('Escape');
      await phone.goto('/app/subscription/');
      await expect(card.getByRole('button', { name: b.subscribe, exact: true })).toBeVisible();
      await looksRight(phone);
      expect(rows(), 'nothing is deleted').toBe(before);
      await again().catch(() => undefined);
      await expect(page.getByTestId('places-ended')).toContainText(loose(t.ended.people));
      await looksRight(page);
      if (shoot) {
        await page.screenshot({ path: `${SCREENS}/places-ended-360-light.png`, fullPage: true });
      }
      await context.close();
    });

    test('2. adding places for exactly the amount shown, fewer from the next renewal, keeping them, stopping and starting renewal, a new link and a new name', async ({
      page,
    }, info) => {
      test.setTimeout(180_000);
      const shoot = shoots(info, colorScheme);
      const harbour = await organisationWith('Harbour Housing', 10);
      await fillPlaces(harbour, 7);
      // 165 days into its year, with 200 to go.
      const now = Math.floor(Date.now() / 1000);
      const start = now - 165 * 86_400;
      const end = now + 200 * 86_400;
      await movePeriod(subscriptionOf(harbour), start, end);
      countNow(harbour);
      const ends = dayWords(end);
      await openDashboard(page, harbour);
      const said = page.getByTestId('places-said');
      const inUse = page.getByTestId('places-in-use');
      const change = page.getByTestId('change-places');
      const box = change.getByLabel(t.change.label);
      const preview = page.getByTestId('change-preview');
      const next = page.getByTestId('places-next-payment');
      await expect(inUse).toContainText('7 of 10 places in use');

      // 5 more: the days left of the year, worked out as Stripe is then asked for.
      await box.fill('15');
      const cost = morePlaces(5, { pence: 1800, start, end }, now);
      expect(cost.pence, 'about 200 of 365 days of £90.00').toBeGreaterThan(4900);
      expect(cost.pence).toBeLessThan(5000);
      await expect(preview).toContainText(
        loose(t.change.more('5', false, formatMoney(cost.pence), cost.days, cost.of)),
      );
      await expect(preview).toContainText(loose(t.change.moreAfter(ends, '15', '£270.00')));
      await looksRight(page);
      if (shoot) {
        await change.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/places-more-360-light.png` });
      }
      await atTwiceTheText(page);
      await change.getByRole('button', { name: t.change.moreGo }).click();
      await page.getByRole('button', { name: 'Pay (test)' }).click();
      await expect(said).toHaveText(t.back.paid('15'), { timeout: 20_000 });
      const customer = await customerIdOf(harbour);
      const asked = (await askedOf()).filter((one) => one.fields.customer === customer);
      const pages = asked.filter((one) => one.path === '/v1/checkout/sessions');
      expect(pages.at(-1)?.fields).toMatchObject({
        mode: 'payment',
        'allowed_payment_method_types[0]': 'card',
      });
      expect(
        Number(pages.at(-1)?.fields['line_items[0][price_data][unit_amount]']) *
          Number(pages.at(-1)?.fields['line_items[0][quantity]']),
        'exactly what the page said',
      ).toBe(cost.pence);
      await expect(inUse).toContainText('7 of 15 places in use');
      await expect(next).toHaveText(loose(t.pay.renews('£270.00', ends, '15')));

      // Fewer, from the next renewal: who keeps a place is said first, and nothing is paid back.
      await fillPlaces(harbour, 5);
      countNow(harbour);
      await page.goto('/organisations/');
      await page.getByRole('link', { name: o.open }).click();
      await expect(inUse).toContainText('12 of 15 places in use');
      await box.fill('9');
      await change.getByRole('button', { name: t.change.go }).click();
      await expect(change).toContainText(o.placesWrong('10', '1,000'));
      await expect(box).toBeFocused();
      await box.fill('10');
      await expect(preview).toContainText(loose(t.change.fewer('15', ends)));
      await expect(preview).toContainText(loose(t.change.fewerAfter(ends, '10', '£180.00')));
      await expect(preview).toContainText(loose(t.change.fewerPeople('12', '10', ends)));
      await looksRight(page);
      if (shoot) {
        await change.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/places-fewer-360-light.png` });
      }
      await change.getByRole('button', { name: t.change.fewerGo('10') }).click();
      await expect(said).toHaveText(loose(t.change.saidFewer(ends, '10')));
      await expect(said).toBeFocused();
      await expect(change).toContainText(loose(t.change.hintNext('15', '10', ends)));
      await expect(next).toHaveText(loose(t.pay.renews('£180.00', ends, '10')));
      await expect(inUse, 'this year, all 15 are still there').toContainText('12 of 15');
      await change.getByRole('button', { name: t.change.go }).click();
      await expect(change).toContainText(loose(t.change.sameNext('10', ends)));

      // Keeping them all after all.
      await box.fill('15');
      await expect(preview).toContainText(t.change.keep('15'));
      await change.getByRole('button', { name: t.change.keepGo('15') }).click();
      await expect(said).toHaveText(t.change.saidKeep('15'));
      await expect(next).toHaveText(loose(t.pay.renews('£270.00', ends, '15')));

      // Stopped, there's nothing to remove, and more would end with the rest.
      await page.getByRole('button', { name: t.pay.stop }).click();
      await page.getByRole('button', { name: t.pay.stopYes }).click();
      await expect(said).toHaveText(loose(t.pay.stopped(ends)));
      await box.fill('10');
      await expect(preview).toContainText(loose(t.change.stopped(ends)));
      await box.fill('16');
      await expect(preview).toContainText(loose(t.change.moreEnds(ends)));
      await page.getByRole('button', { name: t.pay.keep }).click();
      await expect(said).toHaveText(loose(t.pay.kept(ends)));

      // In the year's last days, one more place's share is under 30p: nothing to pay.
      await movePeriod(subscriptionOf(harbour), now - 362 * 86_400, now + 3 * 86_400);
      await page.goto('/organisations/');
      await page.getByRole('link', { name: o.open }).click();
      await box.fill('16');
      await expect(preview).toContainText(t.change.moreFree('1', true));
      await change.getByRole('button', { name: t.change.freeGo }).click();
      await expect(said).toHaveText(t.change.saidMore('16'));
      await expect(inUse).toContainText('12 of 16 places in use');

      // A new link: the old one stops, and nobody loses their place.
      const old = await linkOf(harbour);
      await page.getByRole('button', { name: t.link.replace }).click();
      const replacing = page.getByRole('dialog', { name: t.link.replaceTitle });
      await looksRight(page);
      if (shoot) await page.screenshot({ path: `${SCREENS}/places-replace-link-360-light.png` });
      await replacing.getByRole('button', { name: t.link.replaceYes }).click();
      await expect(said).toHaveText(t.link.replaced);
      const fresh = await linkOf(harbour);
      expect(fresh).not.toBe(old);
      await expect(page.getByTestId('place-link-text')).toHaveValue(fresh);
      const codeOf = (link: string) => new URL(link).hash.slice(1);
      expect((await rpc(null, 'look_at_place', { code: codeOf(old) })).answer).toMatchObject({
        state: 'not-found',
      });
      expect((await rpc(null, 'look_at_place', { code: codeOf(fresh) })).answer).toMatchObject({
        state: 'open',
        organisation: 'Harbour Housing',
      });
      countNow(harbour);
      expect((await dashboardAnswer(harbour)).in_use).toBe(12);

      // A new name, which people see from then on.
      await page.getByRole('button', { name: t.about.change }).click();
      const naming = page.getByRole('dialog', { name: t.about.changeTitle });
      await naming.getByLabel(t.name.label).fill('');
      await naming.getByRole('button', { name: t.name.save }).click();
      await expect(naming).toContainText(t.name.missing);
      await looksRight(page);
      await naming.getByLabel(t.name.label).fill('Harbour Homes');
      await naming.getByRole('button', { name: t.name.save }).click();
      await expect(said).toHaveText(t.about.changed);
      await expect(page.getByRole('heading', { level: 1, name: 'Harbour Homes' })).toBeVisible();
    });

    test("3. a renewal that doesn't go through keeps everyone's place while Stripe tries; ending them; getting some again on the same link; deleting the sign-in", async ({
      page,
    }, info) => {
      test.setTimeout(180_000);
      const shoot = shoots(info, colorScheme);
      const millbrook = await organisationWith('Millbrook Foods', 10);
      const link = await linkOf(millbrook);
      const priya = newEmail('priya');
      const priyaToken = await tokenFor(priya);
      const code = new URL(link).hash.slice(1);
      expect((await rpc(priyaToken, 'take_place', { code })).status).toBe(200);
      const person = sql(`select id from auth.users where email = ${quoted(priya)}`);
      const access = () => sql(`select app.access(${quoted(person)}) ->> 'access'`);
      endTrial(person);
      expect(access()).toBe('place');

      await renew(subscriptionOf(millbrook), true);
      await openDashboard(page, millbrook);
      const pay = page.getByTestId('places-payments');
      await expect(pay).toContainText(loose(t.pay.failed('£180.00')));
      await expect(pay).toContainText(t.pay.failedPeople);
      await expect(page.getByTestId('change-places')).toContainText(t.change.failed);
      expect(access(), 'Priya keeps everything meanwhile').toBe('place');
      await looksRight(page);
      if (shoot) await page.screenshot({ path: `${SCREENS}/places-payment-failed-360-light.png` });
      await atTwiceTheText(page);

      // Its card and invoices are on Stripe's own page, and back.
      await pay.getByRole('button', { name: t.pay.updateCard }).click();
      await expect(page.getByRole('heading', { name: 'Test customer portal' })).toBeVisible();
      await page.getByRole('link', { name: 'Back to PrePenny' }).click();
      await expect(pay).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${PLACES}$`));

      // Ending them now: everyone's place ends, and Stripe stops trying.
      await pay.getByRole('button', { name: t.pay.endNow }).click();
      const ending = page.getByRole('dialog', { name: t.pay.endNowTitle });
      await expect(ending).toContainText(t.pay.endNowIntro);
      await looksRight(page);
      await ending.getByRole('button', { name: t.pay.endNowYes }).click();
      await expect(page.getByTestId('places-said')).toHaveText(t.pay.endedNow);
      await expect(page.getByTestId('places-ended')).toBeVisible();
      expect(access(), 'Priya is asked to subscribe').toBe('ended');
      expect((await rpc(null, 'look_at_place', { code })).answer).toMatchObject({
        state: 'not-found',
      });

      // Places again, on the same link.
      const get = page.getByTestId('get-places');
      await get.getByLabel(o.placesLabel).fill('11');
      await get.getByRole('button', { name: t.get.go }).click();
      await page.getByRole('button', { name: 'Pay (test)' }).click();
      await expect(page.getByTestId('places-said')).toHaveText(t.back.paid('11'), {
        timeout: 20_000,
      });
      expect(await linkOf(millbrook)).toBe(link);
      expect((await rpc(priyaToken, 'take_place', { code })).status, 'Priya joins again').toBe(200);
      expect(access()).toBe('place');

      // While places are going, the sign-in can't be deleted; once they've ended, it can.
      const about = page.getByTestId('about-organisation');
      await expect(about).toContainText(t.about.deleteLater);
      expect((await rpc(millbrook.token, 'delete_organisation')).status).toBe(400);
      await sendNew(subscriptionOf(millbrook), 'customer.subscription.deleted', 'canceled');
      await page.goto('/organisations/');
      await page.getByRole('link', { name: o.open }).click();
      const deleting = page.getByRole('dialog', { name: t.about.deleteTitle });
      const deleteIt = async () => {
        await about.getByRole('button', { name: t.about.delete }).click();
        await deleting.getByRole('button', { name: t.about.deleteYes }).click();
      };
      // Paid on Stripe's page, whose message is late, and the sign-in deleted
      // from another visit: the places are there, and so is the sign-in.
      await holdMessages(await customerIdOf(millbrook), true);
      await get.getByRole('button', { name: t.get.go }).click();
      await expect(page.getByRole('heading', { name: 'Test payment page' })).toBeVisible();
      await payOn(page.url());
      await page.goto(PLACES);
      await deleteIt();
      await expect(page.getByTestId('places-said')).toHaveText(t.back.paid('10'));
      await expect(page.getByTestId('places-in-use')).toBeVisible();
      await holdMessages(await customerIdOf(millbrook), false);
      await sendNew(subscriptionOf(millbrook), 'customer.subscription.deleted', 'canceled');
      await page.reload();
      // A page opened and left unpaid: it's closed, and the sign-in goes.
      await get.getByRole('button', { name: t.get.go }).click();
      await page.getByRole('button', { name: 'Go back without paying' }).click();
      await about.getByRole('button', { name: t.about.delete }).click();
      await looksRight(page);
      await deleting.getByRole('button', { name: t.about.deleteYes }).click();
      await expect(page.getByTestId('places-said')).toHaveText(t.about.deleted);
      await looksRight(page);
      expect(sql(`select count(*) from auth.users where email = ${quoted(millbrook.email)}`)).toBe(
        '0',
      );
      expect(namedAnywhere(millbrook.email), 'nothing names it').toBe('');
    });

    test("4. someone who pays already, is covered by a partner's Couple, or has another place, is told what this one means for them; giving it back; a full link and a replaced one", async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(180_000);
      const shoot = shoots(info, colorScheme);
      const [riverside, harbour] = await Promise.all([
        organisationWith('Riverside Homes', 10),
        organisationWith('Harbour Housing', 10),
      ]);
      const link = await linkOf(riverside);
      await makeAPlan(page);
      const priyasEmail = newEmail('priya');
      await signUpFromMore(page, priyasEmail);
      const priya = await personOn(page);
      const ask = page.getByTestId('place-ask');
      const already = page.getByTestId('place-already');
      const look = async (at = link) => {
        await page.goto('/');
        await page.goto(at);
        await expect(ask).toBeVisible();
      };

      await look();
      await expect(already, 'nothing to say in her free trial').toHaveCount(0);
      paysFor(priya, 'solo');
      await look();
      await expect(already).toHaveText(p.paysSolo);
      await looksRight(page);
      if (shoot) {
        await ask.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENS}/place-pays-solo-360-light.png` });
      }
      paysFor(priya, 'founders');
      await look();
      await expect(already).toHaveText(p.paysFounders);
      paysFor(priya, 'couple');
      await look();
      await expect(already).toHaveText(p.paysCouple);

      // Covered by her partner's Couple: he's in her plan and pays for both.
      sql(`delete from app.subscriptions where person_id = ${quoted(priya)}`);
      const dev = await accountFor(newEmail('dev'));
      sql(`insert into public.people (id) values (${quoted(dev)}) on conflict do nothing;
        insert into public.plan_members (plan_id, person_id, role)
        select m.plan_id, ${quoted(dev)}, 'editor' from public.plan_members m
        where m.person_id = ${quoted(priya)} and m.left_at is null`);
      paysFor(dev, 'couple');
      await look();
      await expect(already).toHaveText(p.covered);
      await looksRight(page);

      // She has a place through Harbour Housing: one at a time, and she chooses.
      sql(`delete from app.subscriptions where person_id = ${quoted(dev)}`);
      endTrial(priya);
      endTrial(dev);
      await look(await linkOf(harbour));
      await ask.getByRole('button', { name: p.use, exact: true }).click();
      await expect(page.getByTestId('place-message')).toHaveText(p.mine('Harbour Housing'));
      await look();
      await expect(page.getByTestId('place-another')).toHaveText(p.another('Harbour Housing'));
      await looksRight(page);
      await ask.getByRole('button', { name: p.swap('Harbour Housing') }).click();
      await expect(page.getByTestId('place-message')).toHaveText(p.mine('Riverside Homes'));
      expect(
        sql(
          `select count(*) from app.organisation_places where person_id = ${quoted(priya)} and ended_at is null`,
        ),
      ).toBe('1');

      // Her place is known to end: subscribing now, she pays nothing until it has.
      const billing = await askBilling(riverside.token, { ask: 'places-stop' });
      expect(billing.status, JSON.stringify(billing.answer)).toBe(200);
      const until = sql(
        `select app.utc_exact(period_end) from app.organisations where id = ${quoted(riverside.id)}`,
      );
      await page.goto('/app/subscription/');
      const card = page.getByTestId('subscription');
      await expect(card).toContainText(loose(b.place.ends(dayWords(until))));
      await card.getByRole('button', { name: b.subscribe, exact: true }).click();
      const sheet = page.getByRole('dialog', { name: b.sheet.title });
      await sheet.getByLabel(b.sheet.day).selectOption('1');
      const asked = Math.floor(Date.now() / 1000);
      const first = firstPayment(asked, Date.parse(until) / 1000, 1);
      await expect(sheet.getByTestId('first-payment')).toContainText(dayWords(first.at));
      await looksRight(page);
      if (shoot)
        await page.screenshot({ path: `${SCREENS}/subscribe-before-place-ends-360-light.png` });
      await sheet.getByRole('button', { name: b.sheet.go }).click();
      await expect(page.getByRole('heading', { name: 'Test payment page' })).toBeVisible();
      const herPage = async () =>
        (await askedOf())
          .filter(
            (one) =>
              one.path === '/v1/checkout/sessions' &&
              one.fields.customer === `cus_${priya.replaceAll('-', '')}`,
          )
          .at(-1)?.fields;
      expect((await herPage())?.['subscription_data[trial_end]']).toBe(String(first.at));
      await page.getByRole('button', { name: 'Go back without paying' }).click();
      // Couple covers her partner from the start, so it doesn't wait for her place.
      await page.goto('/app/subscription/?subscribe=1');
      await sheet.getByRole('radio', { name: b.sheet.couple }).check();
      await sheet.getByLabel(b.sheet.day).selectOption('1');
      await expect(sheet.getByTestId('first-payment')).not.toContainText(dayWords(first.at));
      const couple = await askBilling(await tokenFor(priyasEmail), {
        ask: 'checkout',
        kind: 'couple',
        every: 'month',
        day: 1,
      });
      expect(couple.status, JSON.stringify(couple.answer)).toBe(200);
      expect(await herPage()).toMatchObject({ 'line_items[0][price]': 'price_local_couple_month' });
      expect((await herPage())?.['subscription_data[trial_end]']).toBeUndefined();

      // Giving it back: free for someone else, and her plan is as it was.
      await page.goto('/app/subscription/');
      await card.getByRole('button', { name: b.place.giveBack }).click();
      const back = page.getByRole('dialog', { name: b.place.giveBackTitle });
      await expect(back).toContainText(b.place.giveBackIntro('Riverside Homes'));
      await looksRight(page);
      if (shoot) await page.screenshot({ path: `${SCREENS}/give-place-back-360-light.png` });
      await back.getByRole('button', { name: b.place.giveBackYes }).click();
      await expect(page.getByText(b.place.givenBack)).toBeVisible();
      expect(
        sql(
          `select count(*) from app.organisation_places where organisation_id = ${quoted(riverside.id)} and ended_at is null`,
        ),
      ).toBe('0');

      // All 10 in use: said to someone new, who can still try PrePenny free.
      await fillPlaces(riverside, 10);
      const { context, page: phone } = await secondPhone(browser, info, colorScheme);
      await phone.goto(link);
      await expect(phone.getByTestId('place-message')).toHaveText(p.full('Riverside Homes'));
      await expect(phone.getByText(p.fullTrial)).toBeVisible();
      await looksRight(phone);
      if (shoot) await phone.screenshot({ path: `${SCREENS}/place-full-360-light.png` });
      // The link was replaced: the old one says so.
      expect((await rpc(riverside.token, 'replace_place_link')).status).toBe(200);
      await phone.goto('/');
      await phone.goto(link);
      await expect(phone.getByTestId('place-message')).toHaveText(p.notFound);
      await looksRight(phone);
      await context.close();
    });

    test("5. its sign-in is its own: the app opens nothing for it, a person's address can't be an organisation, and coming back without paying pays nothing", async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(120_000);
      const shoot = shoots(info, colorScheme);
      const harbour = await organisationWith('Harbour Housing', 0);

      // Signing in to the app with it: what it's for, a way to its places, and no plan.
      await signIn(page, harbour.email);
      const gate = page.getByTestId('organisation-account');
      await expect(gate).toContainText(strings.organisationAccount.line, { timeout: 20_000 });
      await looksRight(page);
      if (shoot)
        await page.screenshot({ path: `${SCREENS}/organisation-in-the-app-360-light.png` });
      await page.goto('/app/');
      await expect(gate).toBeVisible();
      await expect(page.getByTestId('balance')).toHaveCount(0);
      expect(
        sql(`select count(*) from public.plan_members where person_id = ${quoted(harbour.id)}`),
      ).toBe('0');

      // Someone's own address on the organisation's page: another one is needed.
      const { context, page: computer } = await secondPhone(browser, info, colorScheme);
      const jess = newEmail('jess');
      const jessToken = await tokenFor(jess);
      expect(
        (await rpc(jessToken, 'start_plan', { plan: randomUUID(), nation: 'england-and-wales' }))
          .status,
      ).toBeLessThan(300);
      await computer.goto(`${PLACES}#token_hash=${await linkKeyFor(jess)}&type=email`);
      await computer.getByRole('button', { name: strings.signIn.finishLink }).click();
      const uses = computer.getByTestId('uses-prepenny');
      await expect(uses).toBeVisible();
      await expect(computer.getByText(t.usesPrepenny.line)).toBeVisible();
      await looksRight(computer);
      if (shoot)
        await computer.screenshot({ path: `${SCREENS}/places-uses-prepenny-360-light.png` });
      await uses.getByRole('button', { name: t.usesPrepenny.other }).click();
      await expect(computer.getByLabel(t.emailLabel)).toBeVisible();

      // Back from Stripe's page without paying: nothing was paid.
      await computer.goto('/organisations/');
      await openDashboard(computer, harbour);
      await computer.getByTestId('get-places').getByRole('button', { name: t.get.go }).click();
      await computer.getByRole('button', { name: 'Go back without paying' }).click();
      await expect(computer.getByTestId('places-said')).toHaveText(t.back.notPaid);

      // Stripe's messages come late: the places are there as soon as the page has been paid.
      await holdMessages(await customerIdOf(harbour), true);
      await computer.getByTestId('get-places').getByRole('button', { name: t.get.go }).click();
      await computer.getByRole('button', { name: 'Pay (test)' }).click();
      await expect(computer.getByTestId('places-said')).toHaveText(t.back.paid('10'), {
        timeout: 20_000,
      });
      const before = sql(`select * from app.organisations where id = ${quoted(harbour.id)}`);
      await holdMessages(await customerIdOf(harbour), false);
      for (const one of await sentTo(await customerIdOf(harbour))) {
        expect((await sendAgain(one.id)).status, one.type).toBe(200);
      }
      expect(
        sql(`select * from app.organisations where id = ${quoted(harbour.id)}`),
        'the late messages change nothing',
      ).toBe(before);
      // The email's link opened in another tab signs in that tab, and only
      // that one: the first still shows where to type a code.
      const waiting = await secondPhone(browser, info, colorScheme);
      const first = waiting.page;
      const office = newEmail('office');
      await first.goto(PLACES);
      await first.getByLabel(t.emailLabel).fill(office);
      await first.getByRole('button', { name: strings.signIn.sendCode }).click();
      const codeBox = first.getByLabel(strings.signIn.codeLabel);
      await expect(codeBox).toBeVisible();
      const second = await waiting.context.newPage();
      await second.goto((await signInEmail(office, 1, PLACES)).link);
      await second.getByRole('button', { name: strings.signIn.finishLink }).click();
      await expect(second.getByTestId('name-organisation')).toBeVisible();
      await first.bringToFront();
      await expect(codeBox).toBeVisible();
      await expect(first.getByText(t.problems.server)).toHaveCount(0);
      await waiting.context.close();
      // The tab's sign-in ends with the tab: a new one asks again.
      const other = await context.newPage();
      await other.goto(PLACES);
      await expect(other.getByLabel(t.emailLabel)).toBeVisible();
      await context.close();
    });

    test('10. fewer than 5 places in use: the organisation is told only that, whatever it opens, and the number from 5 on', async ({
      page,
      browser,
    }, info) => {
      test.setTimeout(180_000);
      const shoot = shoots(info, colorScheme);
      const riverside = await organisationWith('Riverside Homes', 15);
      const inUse = page.getByTestId('places-in-use');
      const box = page.getByTestId('change-places').getByLabel(t.change.label);
      const preview = page.getByTestId('change-preview');

      // Everything PrePenny's server says to this page, as it arrives.
      const said: Promise<unknown>[] = [];
      page.on('response', (response) => {
        if (/\/(rest\/v1\/rpc|functions\/v1)\//.test(response.url())) {
          said.push(response.json());
        }
      });
      /**
       * What it said since the last look: how many it told the page are in
       * use, and every number under 5 in any answer, whatever it's called.
       */
      const told = async () => {
        const answers = (await Promise.all(said.splice(0))) as (Record<string, unknown> | null)[];
        const pages = answers.filter((one) => one?.status === 'organisation');
        expect(pages.length, "the page asked for the organisation's places").toBeGreaterThan(0);
        const numbers = [...JSON.stringify(answers).matchAll(/:(-?\d+(?:\.\d+)?)(?=[,}])/g)];
        return {
          inUse: [...new Set(pages.map((one) => one?.in_use))],
          underFive: numbers.map((one) => Number(one[1])).filter((one) => one >= 0 && one < 5),
        };
      };
      const nothing = { inUse: [null], underFive: [] };
      const again = async () => {
        await page.goto('/organisations/');
        await page.getByRole('link', { name: o.open }).click();
        await expect(inUse).toBeVisible();
      };
      /** Choosing 10 of its 15 places says who keeps one only if more than 10 are in use. */
      const nobodyLoses = async () => {
        await box.fill('10');
        await expect(preview).toContainText(loose(t.change.fewer('15', '').replace(/ \.$/, '')));
        await expect(preview).not.toContainText('in use');
      };

      // 0 in use.
      countNow(riverside);
      expect(countedOf(riverside)).toBe('0');
      await openDashboard(page, riverside);
      await expect(inUse).toContainText('Fewer than 5 of 15 places in use');
      await expect(inUse).toContainText(t.use.never('5'));
      await looksRight(page);
      await atTwiceTheText(page);
      await nobodyLoses();
      const atNone = await inUse.textContent();
      expect(await told()).toEqual(nothing);

      // 4 in use: every word and every answer is the same.
      await fillPlaces(riverside, 4);
      countNow(riverside);
      expect(countedOf(riverside)).toBe('4');
      await again();
      expect(await inUse.textContent()).toBe(atNone);
      await looksRight(page);
      if (shoot) {
        await page.screenshot({
          path: `${SCREENS}/places-fewer-than-5-360-light.png`,
          fullPage: true,
        });
      }
      await atTwiceTheText(page);
      await nobodyLoses();
      await looksRight(page);
      expect(await told()).toEqual(nothing);
      const { context, page: phone } = await secondPhone(browser, info, colorScheme);
      await phone.goto(await linkOf(riverside));
      await expect(phone.getByTestId('place-message')).toHaveText(p.paidFor('Riverside Homes'));
      await expect(phone.getByTestId('what-they-see')).toContainText(p.seesFewer('5'));
      await context.close();

      // The 5th joins: nothing until the morning, then the number.
      await fillPlaces(riverside, 1);
      await again();
      expect(await inUse.textContent()).toBe(atNone);
      expect(await told()).toEqual(nothing);
      countNow(riverside);
      await again();
      await expect(inUse).toContainText('5 of 15 places in use');
      await expect(inUse).not.toContainText('Fewer');
      await looksRight(page);
      await atTwiceTheText(page);
      await nobodyLoses();
      expect(await told()).toEqual({ inUse: [5], underFive: [] });

      // One gives theirs back: the next morning, only "fewer than 5" again.
      sql(`delete from app.organisation_places where id = (
        select id from app.organisation_places where organisation_id = ${quoted(riverside.id)} limit 1)`);
      countNow(riverside);
      await again();
      expect(await inUse.textContent()).toBe(atNone);
      expect(await told()).toEqual(nothing);
    });
  });
}

// As requests, with no screens, so once is enough at each width.

test('6. 25 people opening the link at the same moment, for 10 places: exactly 10 get one', async () => {
  test.setTimeout(120_000);
  const riverside = await organisationWith('Riverside Homes', 10);
  const code = new URL(await linkOf(riverside)).hash.slice(1);
  const people = await Promise.all(
    Array.from({ length: 25 }, (_, n) => tokenFor(newEmail(`crowd-${n}`))),
  );
  const answers = await Promise.all(people.map((token) => rpc(token, 'take_place', { code })));
  expect(answers.filter((one) => one.status === 200)).toHaveLength(10);
  const refused = answers.filter((one) => one.status !== 200);
  expect(refused).toHaveLength(15);
  for (const one of refused) expect(one.answer).toMatchObject({ message: 'full' });
  const taken = () =>
    sql(
      `select count(*) from app.organisation_places where organisation_id = ${quoted(riverside.id)} and ended_at is null`,
    );
  expect(taken()).toBe('10');
  // The same person asking again, many times at once, still has one place.
  const mine = people[answers.findIndex((one) => one.status === 200)] ?? '';
  await Promise.all(Array.from({ length: 5 }, () => rpc(mine, 'take_place', { code })));
  expect(taken()).toBe('10');
  // Everyone taken in at once is still only a number to the organisation, from the next morning.
  expect((await dashboardAnswer(riverside)).in_use).toBeNull();
  countNow(riverside);
  expect((await dashboardAnswer(riverside)).in_use).toBe(10);
});

test("7. a page of Stripe's and the sign-in: nothing paid for is ever deleted, and an unpaid page is closed first", async () => {
  test.setTimeout(120_000);
  const [millbrook, harbour] = await Promise.all([
    organisationWith('Millbrook Foods', 0),
    organisationWith('Harbour Housing', 0),
  ]);
  const go = { ask: 'places-checkout', places: 10, pence: 18_000 };
  const there = (id: string) => sql(`select count(*) from auth.users where id = ${quoted(id)}`);

  // Paid, and Stripe's message isn't here yet: the places come, and the sign-in stays.
  const paid = await askBilling(millbrook.token, go);
  await holdMessages(await customerIdOf(millbrook), true);
  await payOn(paid.answer.url);
  expect((await rpc(millbrook.token, 'delete_organisation')).answer).toMatchObject({
    message: 'page-open',
  });
  expect((await askBilling(millbrook.token, { ask: 'places-close' })).answer).toEqual({
    state: 'paid',
  });
  expect((await rpc(millbrook.token, 'delete_organisation')).answer).toMatchObject({
    message: 'places-going',
  });
  expect(there(millbrook.id)).toBe('1');
  expect(await dashboardAnswer(millbrook)).toMatchObject({ state: 'going', places: 10 });

  // Open and unpaid: closed, so it can't be paid afterwards, and then the sign-in goes.
  const open = await askBilling(harbour.token, go);
  expect((await rpc(harbour.token, 'delete_organisation')).answer).toMatchObject({
    message: 'page-open',
  });
  expect((await askBilling(harbour.token, { ask: 'places-close' })).answer).toEqual({
    state: 'closed',
  });
  const late = await fetch(String(open.answer.url));
  expect(await late.text(), 'the page takes no payment now').toContain('This page has gone.');
  expect((await rpc(harbour.token, 'delete_organisation')).status).toBe(200);
  expect(there(harbour.id)).toBe('0');
});

test('8. fewer places chosen just after adding some stay chosen, and none can be changed as the year turns', async () => {
  test.setTimeout(120_000);
  const riverside = await organisationWith('Riverside Homes', 10);
  // Five more are paid for, and Stripe couldn't be told of them for next year.
  sql(`insert into app.organisation_orders (organisation_id, kind, places, pence, state, session, paid_at)
      values (${quoted(riverside.id)}, 'more', 5, 9000, 'paid', ${quoted(`cs_untold_${riverside.id.replaceAll('-', '')}`)}, now());
    update app.organisations set places = 15 where id = ${quoted(riverside.id)}`);
  expect(await dashboardAnswer(riverside)).toMatchObject({ places: 15, next_places: 15 });
  const fewer = await askBilling(riverside.token, { ask: 'places-fewer', places: 11 });
  expect(fewer.status, JSON.stringify(fewer.answer)).toBe(200);
  // The check every 10 minutes leaves the choice as it is.
  await runBillingJobs();
  expect(await dashboardAnswer(riverside)).toMatchObject({ places: 15, next_places: 11 });
  expect(await placesAt(subscriptionOf(riverside)), 'and so does Stripe').toBe(11);

  // In the last hour of the year, Stripe may have renewed already.
  sql(
    `update app.organisations set period_end = now() + interval '30 minutes' where id = ${quoted(riverside.id)}`,
  );
  expect((await askBilling(riverside.token, { ask: 'places-fewer', places: 10 })).answer).toEqual({
    problem: 'renewing',
  });
  expect(await dashboardAnswer(riverside)).toMatchObject({ next_places: 11 });
});

test("9. nobody but an organisation's own sign-in can see or change its places, and it can't see or change anyone's plan", async () => {
  test.setTimeout(120_000);
  const [riverside, harbour] = await Promise.all([
    organisationWith('Riverside Homes', 10),
    organisationWith('Harbour Housing', 10),
  ]);
  const code = new URL(await linkOf(riverside)).hash.slice(1);
  const samToken = await tokenFor(newEmail('sam'));
  expect(
    (await rpc(samToken, 'start_plan', { plan: randomUUID(), nation: 'england-and-wales' })).status,
  ).toBeLessThan(300);
  expect((await rpc(samToken, 'take_place', { code })).status).toBe(200);
  const before = sql(`select * from app.organisations where id = ${quoted(riverside.id)}`);

  // Harbour Housing sees and changes only its own; Sam and nobody at all, none.
  expect(await dashboardAnswer(harbour)).toMatchObject({ name: 'Harbour Housing' });
  expect((await rpc(samToken, 'organisation')).answer).toMatchObject({ status: 'uses-prepenny' });
  for (const [who, token] of [
    ['Sam', samToken],
    ['nobody', null],
  ] as const) {
    for (const [name, args] of [
      ['name_organisation', { name: 'Taken over' }],
      ['replace_place_link', {}],
      ['delete_organisation', {}],
      ['organisation_facts', {}],
    ] as const) {
      expect((await rpc(token, name, args)).status, `${who}: ${name}`).toBeGreaterThanOrEqual(400);
    }
    for (const ask of [
      'places-add',
      'places-fewer',
      'places-stop',
      'places-keep',
      'places-portal',
      'places-close',
    ]) {
      const answer = await askBilling(token, { ask, places: 12, pence: 3600 });
      expect(answer.status, `${who}: ${ask}`).toBeGreaterThanOrEqual(400);
      expect(answer.answer.url).toBeUndefined();
    }
  }
  expect((await rpc(null, 'organisation')).status).toBeGreaterThanOrEqual(400);
  expect((await rpc(harbour.token, 'replace_place_link')).status).toBe(200);
  expect(sql(`select * from app.organisations where id = ${quoted(riverside.id)}`)).toBe(before);

  // What Riverside Homes can ask for: its own page, with nothing about Sam in it.
  const answer = await dashboardAnswer(riverside);
  expect(Object.keys(answer).sort()).toEqual([
    'code',
    'counted_at',
    'ended_at',
    'ends_at',
    'has_customer',
    'in_use',
    'name',
    'next_places',
    'now',
    'pence',
    'period_end',
    'period_start',
    'places',
    'price',
    'shown_from',
    'state',
    'status',
  ]);
  // Every table people's plans are in: nothing comes back, whatever it asks.
  const tables = sql(
    `select string_agg(c.relname, ' ' order by c.relname) from pg_class c
      join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`,
  ).split(' ');
  expect(tables.length).toBeGreaterThan(20);
  for (const table of tables) {
    const response = await fetch(`${LOCAL_SUPABASE.url}/rest/v1/${table}?select=*&limit=5`, {
      headers: { apikey: LOCAL_SUPABASE.key, Authorization: `Bearer ${riverside.token}` },
    });
    if (response.ok) expect(await response.json(), table).toEqual([]);
    else expect(response.status, table).toBeGreaterThanOrEqual(400);
  }
  // Its own places, and everyone's, aren't there to ask for at all.
  for (const table of ['organisations', 'organisation_places', 'organisation_orders']) {
    const response = await fetch(`${LOCAL_SUPABASE.url}/rest/v1/${table}?select=*`, {
      headers: { apikey: LOCAL_SUPABASE.key, Authorization: `Bearer ${riverside.token}` },
    });
    expect(response.status, table).toBe(404);
  }
  // It can never have a plan, or take a place.
  const plan = await rpc(riverside.token, 'start_plan', {
    plan: randomUUID(),
    nation: 'england-and-wales',
  });
  expect(plan.answer).toMatchObject({ message: 'organisation-account' });
  const own = await rpc(harbour.token, 'take_place', { code });
  expect(own.answer).toMatchObject({ message: 'organisation-account' });
});
