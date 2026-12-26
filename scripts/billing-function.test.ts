// The rules of PrePenny's billing function (steps 5b and 5c, D760 to D772
// and D818 to D826):
// supabase/functions/billing/rules.ts, which the function runs in Deno and
// the app runs in the browser. No network to Stripe: messages are signed
// here as Stripe signs them.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AFFORD_WITHIN,
  CHECKOUT_TRIAL_AT_LEAST,
  checkoutFields,
  checkSignature,
  customerKept,
  dayChange,
  dayOfMonth,
  daysPence,
  eventOf,
  fingerprintsOf,
  firstOnDay,
  firstPayment,
  formOf,
  freeMonth,
  isPayDay,
  isTestKey,
  isWebhookSecret,
  monthLater,
  morePlaces,
  morePlacesFields,
  placesFields,
  share,
  sharedCard,
  signatureFor,
  stripeTime,
  ukDay,
  weeklyPence,
} from '../supabase/functions/billing/rules.ts';
import { refusal } from './stripe-reference.ts';

const at = (text: string) => Date.parse(text) / 1000;
const SECRET = 'whsec_testsecretfortheseteststhatisntreal';

test('a message signed with the endpoint secret, over exactly what was sent, is from Stripe', async () => {
  const body = '{"id":"evt_1","type":"customer.subscription.updated"}';
  const now = at('2026-12-01T10:00:00Z');
  const header = await signatureFor(body, SECRET, now);
  assert.match(header, /^t=\d+,v1=[0-9a-f]{64}$/);
  assert.equal(await checkSignature(body, header, SECRET, now), 'ok');
  assert.equal(await checkSignature(body, header, SECRET, now + 299), 'ok');
});

test('a message changed by one character, or signed with another secret, is refused', async () => {
  const body = '{"id":"evt_1","type":"customer.subscription.updated"}';
  const now = at('2026-12-01T10:00:00Z');
  const header = await signatureFor(body, SECRET, now);
  assert.equal(
    await checkSignature(body.replace('updated', 'deleted'), header, SECRET, now),
    'wrong',
  );
  assert.equal(await checkSignature(body, header, `${SECRET}x`, now), 'wrong');
  const other = await signatureFor(body, 'whsec_someoneelsessecretaltogether', now);
  assert.equal(await checkSignature(body, other, SECRET, now), 'wrong');
});

test("a message signed more than 5 minutes ago is refused, so an old one can't be sent again", async () => {
  const body = '{"id":"evt_1","type":"invoice.paid"}';
  const signedAt = at('2026-12-01T10:00:00Z');
  const header = await signatureFor(body, SECRET, signedAt);
  assert.equal(await checkSignature(body, header, SECRET, signedAt + 301), 'too-old');
  assert.equal(await checkSignature(body, header, SECRET, signedAt - 301), 'too-old');
});

test("a message without a signature, or with one that isn't Stripe's shape, is refused", async () => {
  const body = '{}';
  const now = at('2026-12-01T10:00:00Z');
  assert.equal(await checkSignature(body, null, SECRET, now), 'missing');
  assert.equal(await checkSignature(body, 'v1=abc', SECRET, now), 'missing');
  assert.equal(await checkSignature(body, `t=${now}`, SECRET, now), 'missing');
  assert.equal(await checkSignature(body, `t=${now},v0=${'a'.repeat(64)}`, SECRET, now), 'missing');
  assert.equal(await checkSignature(body, `t=${now},v1=${'a'.repeat(64)}`, SECRET, now), 'wrong');
  assert.equal(await checkSignature(body, 'x'.repeat(2001), SECRET, now), 'missing');
});

test('any one of several signatures will do, as when Stripe rolls its secret', async () => {
  const body = '{"id":"evt_2","type":"invoice.paid"}';
  const now = at('2026-12-01T10:00:00Z');
  const good = (await signatureFor(body, SECRET, now)).split(',v1=')[1];
  assert.equal(
    await checkSignature(body, `t=${now},v1=${'b'.repeat(64)},v1=${good}`, SECRET, now),
    'ok',
  );
});

test('only a message with an id and a type is read', () => {
  assert.deepEqual(eventOf('{"id":"evt_1","type":"invoice.paid","x":1}'), {
    id: 'evt_1',
    type: 'invoice.paid',
    x: 1,
  });
  assert.equal(eventOf('{"type":"invoice.paid"}'), null);
  assert.equal(eventOf('[1]'), null);
  assert.equal(eventOf('not json'), null);
});

test('test keys only: a live key is never used, so nothing can take real money', () => {
  assert.equal(isTestKey('sk_test_51AbCdEfGhIjKlMnOp'), true);
  assert.equal(isTestKey('rk_test_51AbCdEfGhIjKlMnOp'), true);
  assert.equal(isTestKey('sk_live_51AbCdEfGhIjKlMnOp'), false);
  assert.equal(isTestKey('rk_live_51AbCdEfGhIjKlMnOp'), false);
  assert.equal(isTestKey('pk_test_51AbCdEfGhIjKlMnOp'), false);
  assert.equal(isTestKey(undefined), false);
  assert.equal(isWebhookSecret('whsec_abcdefghij1234567890'), true);
  assert.equal(isWebhookSecret('sk_test_abcdefghij1234567890'), false);
});

test('prices in weeks, to the nearest penny (brief 4.17)', () => {
  assert.equal(weeklyPence(299, 'month'), 69, '£2.99 a month, about 69p a week, as the brief says');
  assert.equal(weeklyPence(2499, 'year'), 48);
  assert.equal(weeklyPence(449, 'month'), 104);
  assert.equal(weeklyPence(3499, 'year'), 67);
  assert.equal(share(1, 1, 2), 1, 'a half penny rounds away from zero (D9)');
  assert.equal(share(0, 5, 7), 0);
});

test('the days of the month someone can choose: 1 to 28, as every month has them', () => {
  assert.equal(isPayDay(1), true);
  assert.equal(isPayDay(28), true);
  assert.equal(isPayDay(29), false);
  assert.equal(isPayDay(0), false);
  assert.equal(isPayDay(1.5), false);
  assert.equal(isPayDay('1'), false);
});

test("the first moment on a chosen day: 9am UTC, or now when it's later on that day", () => {
  assert.equal(firstOnDay(at('2026-12-01T08:00:00Z'), 1), at('2026-12-01T09:00:00Z'));
  assert.equal(firstOnDay(at('2026-12-01T14:30:00Z'), 1), at('2026-12-01T14:30:00Z'));
  assert.equal(firstOnDay(at('2026-12-02T08:00:00Z'), 1), at('2027-01-01T09:00:00Z'));
  assert.equal(firstOnDay(at('2026-12-31T23:00:00Z'), 28), at('2027-01-28T09:00:00Z'));
  assert.equal(firstOnDay(at('2027-01-30T09:00:00Z'), 15), at('2027-02-15T09:00:00Z'));
});

test('subscribing in the free trial: nothing until the chosen day on or after the trial ends', () => {
  // Trial ends Thu 24 Dec 2026 at 3pm; paid on the 1st: first payment Fri 1 Jan 2027.
  const now = at('2026-12-01T10:00:00Z');
  const first = firstPayment(now, at('2026-12-24T15:00:00Z'), 1);
  assert.deepEqual(first, { how: 'free-until', at: at('2027-01-01T09:00:00Z') });
  const fields = checkoutFields({
    customer: 'cus_a',
    price: 'price_a',
    site: 'https://prepenny.co.uk',
    first,
    now,
  });
  assert.equal(fields['subscription_data[trial_end]'], String(at('2027-01-01T09:00:00Z')));
  assert.equal(fields['subscription_data[billing_cycle_anchor]'], undefined);
  assert.equal(fields.mode, 'subscription');
  assert.equal(fields.customer, 'cus_a');
  assert.equal(fields['line_items[0][price]'], 'price_a');
  assert.equal(fields.success_url, 'https://prepenny.co.uk/app/subscription/?back=paid');
  assert.equal(fields.cancel_url, 'https://prepenny.co.uk/app/subscription/?back=not-paid');
  // Nothing about the plan goes to Stripe: only these fields.
  assert.deepEqual(Object.keys(fields).sort(), [
    'allowed_payment_method_types[0]',
    'cancel_url',
    'customer',
    'expires_at',
    'line_items[0][price]',
    'line_items[0][quantity]',
    'locale',
    'mode',
    'subscription_data[trial_end]',
    'success_url',
    'wallet_options[link][display]',
  ]);
});

test('Checkout offers a card only, with Apple Pay and Google Pay, whatever the plan or day (D815)', () => {
  const trialEnds = at('2026-12-24T15:00:00Z');
  const cases = [
    // In the trial, more than 48 hours ahead: a trial.
    { now: at('2026-12-01T10:00:00Z'), trial: trialEnds, day: 1 },
    // In the trial, less than 48 hours ahead: an anchor.
    { now: at('2026-12-23T10:00:00Z'), trial: trialEnds, day: 24 },
    // After the trial, today: paid now.
    { now: at('2027-01-05T10:00:00Z'), trial: trialEnds, day: 5 },
    // After the trial, another day: a part now.
    { now: at('2027-01-05T10:00:00Z'), trial: null, day: 20 },
  ];
  for (const { now, trial, day } of cases) {
    for (const price of ['price_solo', 'price_couple', 'price_founders']) {
      const fields = checkoutFields({
        customer: 'cus_a',
        price,
        site: 'https://prepenny.co.uk',
        first: firstPayment(now, trial, day),
        now,
      });
      // Exactly one kind of payment, a card: Apple Pay and Google Pay are
      // cards on a phone, so they stay; Klarna, Revolut Pay, Amazon Pay and
      // Link can't appear whatever Stripe's dashboard says.
      const kinds = Object.entries(fields).filter(([key]) =>
        key.startsWith('allowed_payment_method_types'),
      );
      assert.deepEqual(kinds, [['allowed_payment_method_types[0]', 'card']]);
      assert.equal(fields['wallet_options[link][display]'], 'never');
      // Never the older list, which Stripe refuses on this version.
      assert.ok(Object.keys(fields).every((key) => !key.startsWith('payment_method_types')));
      assert.ok(
        Object.keys(fields).every((key) => !key.startsWith('excluded_payment_method_types')),
      );
      // Open for 31 minutes: Stripe's least is 30 (D819).
      assert.equal(fields.expires_at, String(now + 31 * 60));
      // And Stripe's reference takes every field as sent.
      assert.equal(refusal('POST', '/v1/checkout/sessions', Object.entries(fields), now), null);
    }
  }
  // The stand-in refuses the older way, as Stripe does on this version.
  assert.equal(
    refusal('POST', '/v1/checkout/sessions', [
      ['mode', 'subscription'],
      ['payment_method_types[0]', 'card'],
    ]),
    'Received unknown parameter: payment_method_types',
  );
  assert.equal(
    refusal('POST', '/v1/checkout/sessions', [
      ['mode', 'subscription'],
      ['allowed_payment_method_types[0]', 'klarna_later'],
    ]),
    'Invalid allowed_payment_method_types[0]: must be one of ' +
      'acss_debit, affirm, afterpay_clearpay, alipay, alma, amazon_pay, au_becs_debit, bacs_debit, ' +
      'bancontact, billie, bizum, blik, boleto, card, cashapp, crypto, customer_balance, eps, fpx, ' +
      'giropay, grabpay, ideal, kakao_pay, klarna, konbini, kr_card, link, mb_way, mobilepay, ' +
      'multibanco, naver_pay, nz_bank_account, oxxo, p24, pay_by_bank, payco, paynow, paypal, ' +
      'paypay, payto, pix, promptpay, revolut_pay, samsung_pay, satispay, scalapay, sepa_debit, ' +
      'sequra, sofort, sunbit, swish, twint, upi, us_bank_account, wechat_pay, wero, zip',
  );
});

test("a first payment less than 48 hours away starts with its days free, as Checkout's trial can't", () => {
  const now = at('2026-12-23T10:00:00Z');
  const first = firstPayment(now, at('2026-12-24T15:00:00Z'), 24);
  assert.deepEqual(first, { how: 'free-until', at: at('2026-12-24T15:00:00Z') });
  assert.ok(first.at - now < CHECKOUT_TRIAL_AT_LEAST);
  const fields = checkoutFields({
    customer: 'cus_a',
    price: 'price_a',
    site: 'https://x.test',
    first,
    now,
  });
  assert.equal(fields['subscription_data[trial_end]'], undefined);
  assert.equal(fields['subscription_data[billing_cycle_anchor]'], String(first.at));
  assert.equal(fields['subscription_data[proration_behavior]'], 'none');
});

test('after the trial: the chosen day today is paid in full now; another day, a part now', () => {
  const now = at('2027-01-05T10:00:00Z');
  const today = firstPayment(now, at('2026-12-24T15:00:00Z'), 5);
  assert.deepEqual(today, { how: 'today', at: now });
  const fields = checkoutFields({
    customer: 'cus_a',
    price: 'price_a',
    site: 'https://x.test',
    first: today,
    now,
  });
  assert.equal(fields['subscription_data[billing_cycle_anchor]'], undefined);
  assert.equal(fields['subscription_data[trial_end]'], undefined);

  const later = firstPayment(now, null, 20);
  assert.deepEqual(later, { how: 'part-now', at: at('2027-01-20T09:00:00Z') });
  const part = checkoutFields({
    customer: 'cus_a',
    price: 'price_a',
    site: 'https://x.test',
    first: later,
    now,
  });
  assert.equal(part['subscription_data[billing_cycle_anchor]'], String(at('2027-01-20T09:00:00Z')));
  assert.equal(part['subscription_data[proration_behavior]'], 'create_prorations');
});

test("changing the day: the days between are added to the new day's payment, never free", () => {
  // Solo monthly, paid to Tue 15 Dec 2026; moving to the 1st: next payment Fri 1 Jan 2027.
  const change = dayChange(
    {
      status: 'active',
      every: 'month',
      pence: 299,
      periodEnd: at('2026-12-15T09:00:00Z'),
      endsAt: null,
      trialEnd: null,
      extraPence: 0,
    },
    1,
    at('2026-12-05T12:00:00Z'),
    null,
  );
  assert.deepEqual(change, {
    ok: true,
    from: at('2026-12-15T09:00:00Z'),
    to: at('2027-01-01T09:00:00Z'),
    days: 17,
    // 17 days of £2.99 × 12 a year: £35.88 × 17 ÷ 365 = £1.671..., so £1.67.
    extraPence: 167,
  });
  assert.equal(daysPence(2499, 'year', 17), 116, '17 days of £24.99 a year');
});

test('changing the day in the free days moves the first payment and adds nothing', () => {
  const change = dayChange(
    {
      status: 'trialing',
      every: 'month',
      pence: 299,
      periodEnd: at('2027-01-01T09:00:00Z'),
      endsAt: null,
      trialEnd: at('2027-01-01T09:00:00Z'),
      extraPence: 0,
    },
    27,
    at('2026-12-05T12:00:00Z'),
    at('2026-12-24T15:00:00Z'),
  );
  assert.deepEqual(change, {
    ok: true,
    from: at('2027-01-01T09:00:00Z'),
    to: at('2026-12-27T09:00:00Z'),
    days: 0,
    extraPence: 0,
  });
});

test('in the free days after the trial has ended, changing the day adds the days: never free months', () => {
  // The trial ended on Tue 1 Dec; the first payment is Mon 28 Dec. On Sun 27
  // Dec, moving to the 26th: Tue 26 Jan 2027, with its 29 days added, £2.85,
  // never another free month; and again on Mon 25 Jan, it counts on from there.
  const sub = {
    status: 'trialing',
    every: 'month' as const,
    pence: 299,
    periodEnd: at('2026-12-28T09:00:00Z'),
    endsAt: null,
    trialEnd: at('2026-12-28T09:00:00Z'),
    extraPence: 0,
  };
  const change = dayChange(sub, 26, at('2026-12-27T12:00:00Z'), at('2026-12-01T09:00:00Z'));
  assert.deepEqual(change, {
    ok: true,
    from: at('2026-12-28T09:00:00Z'),
    to: at('2027-01-26T09:00:00Z'),
    days: 29,
    extraPence: 285,
  });
  const again = dayChange(
    {
      ...sub,
      periodEnd: at('2027-01-26T09:00:00Z'),
      trialEnd: at('2027-01-26T09:00:00Z'),
      extraPence: 285,
    },
    24,
    at('2027-01-25T12:00:00Z'),
    at('2026-12-01T09:00:00Z'),
  );
  assert.equal(again.ok && again.to, at('2027-02-24T09:00:00Z'));
  assert.equal(again.ok && again.extraPence, daysPence(299, 'month', 29));
});

test('changed twice before paying: it counts on from the day already chosen, never earlier', () => {
  // After moving to the 1st, Stripe shows free days until Fri 1 Jan 2027, with
  // £1.67 still to pay for 15 Dec to 1 Jan. Moving again to the 10th: Sun 10
  // Jan, 9 more days, never Thu 10 Dec, which is paid for already.
  const change = dayChange(
    {
      status: 'trialing',
      every: 'month',
      pence: 299,
      periodEnd: at('2027-01-01T09:00:00Z'),
      endsAt: null,
      trialEnd: at('2027-01-01T09:00:00Z'),
      extraPence: 167,
    },
    10,
    at('2026-12-06T12:00:00Z'),
    null,
  );
  assert.deepEqual(change, {
    ok: true,
    from: at('2027-01-01T09:00:00Z'),
    to: at('2027-01-10T09:00:00Z'),
    days: 9,
    extraPence: 88,
  });
});

test("the day can't change when it's the same, cancelled, or a payment failed", () => {
  const sub = {
    status: 'active',
    every: 'month' as const,
    pence: 299,
    periodEnd: at('2026-12-15T09:00:00Z'),
    endsAt: null,
    trialEnd: null,
    extraPence: 0,
  };
  const now = at('2026-12-05T12:00:00Z');
  assert.deepEqual(dayChange(sub, 15, now, null), { ok: false, why: 'same-day' });
  assert.deepEqual(dayChange({ ...sub, endsAt: sub.periodEnd }, 1, now, null), {
    ok: false,
    why: 'cancelled',
  });
  assert.deepEqual(dayChange({ ...sub, status: 'past_due' }, 1, now, null), {
    ok: false,
    why: 'payment-failed',
  });
  assert.deepEqual(dayChange({ ...sub, status: 'canceled' }, 1, now, null), {
    ok: false,
    why: 'not-going',
  });
});

test("Stripe's fields go in its form encoding, and its time comes from its Date header", () => {
  assert.equal(
    formOf({ 'line_items[0][price]': 'price_a', mode: 'subscription' }),
    'line_items%5B0%5D%5Bprice%5D=price_a&mode=subscription',
  );
  assert.equal(stripeTime('Tue, 01 Dec 2026 10:00:00 GMT'), at('2026-12-01T10:00:00Z'));
  assert.equal(stripeTime(null), null);
  assert.equal(stripeTime('soon'), null);
  assert.equal(dayOfMonth(at('2027-01-01T09:00:00Z')), 1);
});

// ---------------------------------------------------------------------------
// A free month (D820, D821, D823).

test('a free month moves the next payment a month later, on the same day, at the same time', () => {
  assert.equal(monthLater(at('2027-01-01T09:00:00Z')), at('2027-02-01T09:00:00Z'));
  assert.equal(monthLater(at('2027-12-15T09:00:00Z')), at('2028-01-15T09:00:00Z'));
  assert.equal(monthLater(at('2027-02-28T09:00:00Z')), at('2027-03-28T09:00:00Z'));
  // A day from before step 5b's 1 to 28: the month's last day when it's shorter.
  assert.equal(monthLater(at('2027-01-31T09:00:00Z')), at('2027-02-28T09:00:00Z'));
  assert.equal(monthLater(at('2028-01-31T09:00:00Z')), at('2028-02-29T09:00:00Z'));
});

test("Priya can't afford it this month: her £2.99 on Fri 1 Jan moves to Mon 1 Feb", () => {
  const now = at('2026-12-20T12:00:00Z');
  const priya = {
    status: 'active',
    periodStart: at('2026-12-01T09:00:00Z'),
    periodEnd: at('2027-01-01T09:00:00Z'),
    trialEnd: null,
    endsAt: null,
  };
  assert.deepEqual(freeMonth(priya, now, AFFORD_WITHIN), {
    ok: true,
    how: 'move',
    from: at('2027-01-01T09:00:00Z'),
    to: at('2027-02-01T09:00:00Z'),
  });
  // In her free days (a trial, or after a new day of the month): the payment they end with.
  assert.deepEqual(
    freeMonth({ ...priya, status: 'trialing', trialEnd: priya.periodEnd }, now, AFFORD_WITHIN),
    { ok: true, how: 'move', from: at('2027-01-01T09:00:00Z'), to: at('2027-02-01T09:00:00Z') },
  );
  // A yearly payment 40 days away: not this month, so not yet (D821).
  const yearly = { ...priya, periodEnd: at('2027-01-29T09:00:00Z') };
  assert.deepEqual(freeMonth(yearly, now, AFFORD_WITHIN), { ok: false, why: 'not-now' });
  assert.equal(AFFORD_WITHIN, 31 * 86_400);
  // From a friend or support, at any time.
  assert.deepEqual(freeMonth(yearly, now, null), {
    ok: true,
    how: 'move',
    from: at('2027-01-29T09:00:00Z'),
    to: at('2027-02-28T09:00:00Z'),
  });
});

test("after a payment that didn't go through, that payment is let go of; the next stays put", () => {
  const now = at('2027-01-03T12:00:00Z');
  const failed = {
    status: 'past_due',
    periodStart: at('2027-01-01T09:00:00Z'),
    periodEnd: at('2027-02-01T09:00:00Z'),
    trialEnd: null,
    endsAt: null,
  };
  assert.deepEqual(freeMonth(failed, now, AFFORD_WITHIN), {
    ok: true,
    how: 'let-go',
    from: at('2027-01-01T09:00:00Z'),
    to: at('2027-02-01T09:00:00Z'),
  });
});

test('never a free month on a subscription that stops anyway, or one that has ended', () => {
  const now = at('2026-12-20T12:00:00Z');
  const going = {
    status: 'active',
    periodStart: at('2026-12-01T09:00:00Z'),
    periodEnd: at('2027-01-01T09:00:00Z'),
    trialEnd: null,
    endsAt: null,
  };
  const no = { ok: false, why: 'not-now' };
  assert.deepEqual(freeMonth({ ...going, endsAt: going.periodEnd }, now, AFFORD_WITHIN), no);
  assert.deepEqual(freeMonth({ ...going, endsAt: going.periodEnd }, now, null), no);
  assert.deepEqual(freeMonth({ ...going, status: 'canceled' }, now, null), no);
  assert.deepEqual(freeMonth({ ...going, status: 'incomplete' }, now, null), no);
  assert.deepEqual(freeMonth({ ...going, periodEnd: now - 60 }, now, null), no);
});

test("a free month asks Stripe only for what its reference allows: the day moves, nothing's paid in between", () => {
  const now = at('2026-12-20T12:00:00Z');
  const fields = { trial_end: String(at('2027-02-01T09:00:00Z')), proration_behavior: 'none' };
  assert.equal(refusal('POST', '/v1/subscriptions/sub_1', Object.entries(fields), now), null);
  assert.equal(
    refusal(
      'GET',
      '/v1/invoices',
      Object.entries({ subscription: 'sub_1', status: 'open', limit: '100' }),
      now,
    ),
    null,
  );
  assert.equal(refusal('POST', '/v1/invoices/in_1/void', [], now), null);
  assert.equal(refusal('GET', '/v1/subscriptions/sub_1', [], now), null);
  assert.equal(refusal('POST', '/v1/checkout/sessions/cs_1/expire', [], now), null);
  assert.equal(refusal('GET', '/v1/checkout/sessions/cs_1', [], now), null);
  assert.equal(
    refusal(
      'GET',
      '/v1/customers/cus_1/payment_methods',
      Object.entries({ type: 'card', limit: '100' }),
      now,
    ),
    null,
  );
  assert.equal(
    refusal('GET', '/v1/charges', Object.entries({ customer: 'cus_1', limit: '100' }), now),
    null,
  );
});

test("Stripe's card fingerprints, from saved cards and from payments, and nothing else about a card", () => {
  const saved = {
    object: 'list',
    data: [
      { id: 'pm_1', card: { brand: 'visa', last4: '4242', fingerprint: 'fpA' } },
      { id: 'pm_2', card: { brand: 'visa', fingerprint: '' } },
      { id: 'pm_3', type: 'card' },
    ],
  };
  const paid = {
    object: 'list',
    data: [{ id: 'ch_1', payment_method_details: { card: { fingerprint: 'fpB', last4: '0005' } } }],
  };
  assert.deepEqual(fingerprintsOf(saved), ['fpA']);
  assert.deepEqual(fingerprintsOf(paid), ['fpB']);
  assert.deepEqual(fingerprintsOf(null), []);
  assert.deepEqual(fingerprintsOf({ data: 'no' }), []);
});

test('refer a friend: the same card on both sides gives neither a month (D823)', () => {
  assert.equal(sharedCard(['fpA', 'fpB'], ['fpC', 'fpB']), true);
  assert.equal(sharedCard(['fpA'], ['fpC']), false);
  assert.equal(sharedCard([], ['fpC']), false);
  assert.equal(sharedCard(['fpA'], []), false);
});

// Places for organisations (step 5d, D879 to D881).

/** Riverside Homes' year: 10 places at £18.00, from 1 Jan 2027 to 1 Jan 2028. */
const RIVERSIDE = {
  pence: 1800,
  start: Date.UTC(2027, 0, 1, 14, 30) / 1000,
  end: Date.UTC(2028, 0, 1, 14, 30) / 1000,
};

test('more places part-way cost their share of the year for the days left, today included (D881)', () => {
  const at = (month: number, day: number, hour = 12) => Date.UTC(2027, month, day, hour) / 1000;
  // The example in DECISIONS.md: 5 more on 15 Jun 2027 are 200 of 365 days.
  // 5 x £18.00 = £90.00; £90.00 x 200 / 365 = £49.315, so £49.32.
  assert.deepEqual(morePlaces(5, RIVERSIDE, at(5, 15)), { pence: 4932, days: 200, of: 365 });
  // On the first day, the whole year: £90.00. On the last, one day: 25p, so nothing.
  assert.deepEqual(morePlaces(5, RIVERSIDE, at(0, 1, 15)), { pence: 9000, days: 365, of: 365 });
  assert.deepEqual(morePlaces(5, RIVERSIDE, at(11, 31)), { pence: 0, days: 1, of: 365 });
  // Under 30p a card can't pay: 1 place for 6 days is 29.6p, which rounds to 30p; for 5 days, 25p.
  assert.equal(morePlaces(1, RIVERSIDE, at(11, 26)).pence, 30);
  assert.equal(morePlaces(1, RIVERSIDE, at(11, 27)).pence, 0);
  // The renewal's own day, before its time: nothing left to pay for.
  assert.deepEqual(morePlaces(5, RIVERSIDE, RIVERSIDE.end - 7200), {
    pence: 0,
    days: 0,
    of: 365,
  });
  // UK dates, so half past midnight on 15 June in the UK is the 15th, though it's the 14th in UTC.
  assert.equal(morePlaces(5, RIVERSIDE, at(5, 14, 23) + 1800).days, 200);
  assert.equal(ukDay(at(5, 14, 23) + 1800), ukDay(at(5, 15)));
  // A year with 29 Feb 2028 in it has 366 days.
  const leap = { ...RIVERSIDE, start: RIVERSIDE.end, end: Date.UTC(2029, 0, 1, 14, 30) / 1000 };
  assert.equal(morePlaces(1, leap, Date.UTC(2028, 6, 1) / 1000).of, 366);
  // Added one at a time or together, within a penny a place.
  const together = morePlaces(5, RIVERSIDE, at(5, 15)).pence;
  const apart = 5 * morePlaces(1, RIVERSIDE, at(5, 15)).pence;
  assert.ok(Math.abs(together - apart) <= 5, `${together} and ${apart}`);
});

test("an organisation's page for a year: its number of places, by card only, yearly (D879)", () => {
  const now = Math.floor(Date.now() / 1000);
  const fields = placesFields({
    customer: 'cus_riverside',
    price: 'price_place',
    places: 10,
    site: 'https://prepenny.co.uk',
    now,
  });
  assert.equal(refusal('POST', '/v1/checkout/sessions', Object.entries(fields)), null);
  assert.deepEqual(fields, {
    mode: 'subscription',
    customer: 'cus_riverside',
    'line_items[0][price]': 'price_place',
    'line_items[0][quantity]': '10',
    success_url: 'https://prepenny.co.uk/organisations/places/?back=paid',
    cancel_url: 'https://prepenny.co.uk/organisations/places/?back=not-paid',
    locale: 'en-GB',
    'allowed_payment_method_types[0]': 'card',
    'wallet_options[link][display]': 'never',
    expires_at: String(now + 31 * 60),
  });
});

test("the page for more places: one payment, exactly the price shown, saying what it's for (D881)", () => {
  const now = Math.floor(Date.now() / 1000);
  const input = {
    customer: 'cus_riverside',
    add: 5,
    pence: 4932,
    end: RIVERSIDE.end,
    email: 'office@example.com',
    site: 'https://prepenny.co.uk',
    now,
  };
  const fields = morePlacesFields(input);
  assert.equal(refusal('POST', '/v1/checkout/sessions', Object.entries(fields)), null);
  assert.equal(fields.mode, 'payment');
  assert.equal(fields['line_items[0][price_data][unit_amount]'], '4932');
  assert.equal(fields['line_items[0][quantity]'], '1');
  assert.equal(
    fields['line_items[0][price_data][product_data][name]'],
    'PrePenny: 5 more places, until 1 Jan 2028',
  );
  assert.equal(fields['payment_intent_data[receipt_email]'], 'office@example.com');
  assert.equal(fields['allowed_payment_method_types[0]'], 'card');
  assert.equal(
    morePlacesFields({ ...input, add: 1 })['payment_intent_data[description]'],
    'PrePenny: 1 more place, until 1 Jan 2028',
  );
  // Stripe refuses a payment's own fields on a subscription's page, as its reference says.
  assert.match(
    String(
      refusal('POST', '/v1/checkout/sessions', [
        ...Object.entries({ ...fields, mode: 'subscription' }),
      ]),
    ),
    /payment_intent_data in payment mode/,
  );
});

test("an organisation's customer is never forgotten in Stripe when PrePenny may have kept it (D885)", async () => {
  const answers = (kept: (string | null)[]) => async () => {
    const customer = kept.shift() ?? null;
    if (customer === null) throw new Error('no answer');
    return { customer };
  };
  const use = (kept: (string | null)[]) => customerKept('cus_new', answers(kept));
  assert.deepEqual(await use(['cus_new']), { use: 'cus_new', forget: false });
  // Kept, but the answer was lost: asked once more, and never forgotten.
  assert.deepEqual(await use([null, 'cus_new']), { use: 'cus_new', forget: false });
  assert.deepEqual(await use([null, null]), { use: null, forget: false });
  // Another was kept at the same moment: that one is used, and this one goes.
  assert.deepEqual(await use(['cus_other']), { use: 'cus_other', forget: true });
});
