// Putting PrePenny's prices into Stripe (steps 5b, 5c and 5d, D763, D815,
// D818, D822, D879, D883): scripts/stripe-prices.ts,
// against a stand-in for Stripe's API on this computer. No network to Stripe.
// The stand-in refuses every request Stripe's API reference refuses, in
// Stripe's words (scripts/stripe-reference.ts, D781), and lists in pages of at
// most 100, newest first, as Stripe does.

import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import {
  CARD_ONLY,
  lookupKey,
  PRICES_FILE,
  penceOf,
  readPlaces,
  readPrices,
  settlePrices,
  stripeCaller,
} from './stripe-prices.ts';
import { CONFIGURABLE_METHODS, refusal } from './stripe-reference.ts';

/**
 * The ways to pay a new payment method setting has on, in this stand-in, as
 * a UK account's might: a card and the phone wallets, and some PrePenny
 * doesn't take (D815).
 */
const ON_BY_DEFAULT = ['card', 'apple_pay', 'google_pay', 'link', 'klarna', 'revolut_pay'];

interface Made {
  id: string;
  [field: string]: unknown;
}

/** Stripe's API as far as the script uses it, kept in memory. */
class FakeStripe {
  products: Made[] = [];
  prices: Made[] = [];
  portals: Made[] = [];
  /** Payment method settings, each way to pay with its display_preference, as Stripe answers. */
  methods: Made[] = [];
  webhooks: Made[] = [];
  /** Ways to pay this stand-in won't switch off, to test that it's noticed. */
  stuckOn: string[] = [];
  requests: {
    method: string;
    path: string;
    key: string | undefined;
    version: string | undefined;
    fields: Record<string, string>;
    status: number;
  }[] = [];
  /** The next request to this method and path is refused with this message, once. */
  refuseNext: { route: string; message: string } | null = null;
  private count = 0;
  private server: Server | null = null;
  address = '';

  /** The fields of every request to this method and path that Stripe took. */
  sent(method: string, path: string) {
    return this.requests
      .filter((r) => r.method === method && r.path === path && r.status === 200)
      .map((r) => r.fields);
  }

  /** A list as Stripe gives it: newest first, in pages, with has_more. */
  private page(all: Made[], url: URL): [number, unknown] {
    const newest = [...all].reverse();
    const after = url.searchParams.get('starting_after');
    const from = after === null ? 0 : newest.findIndex((one) => one.id === after) + 1;
    if (after !== null && from === 0) {
      return [400, { error: { message: `No such object: '${after}'` } }];
    }
    const limit = Number(url.searchParams.get('limit') ?? '10');
    const data = newest.slice(from, from + limit);
    return [200, { object: 'list', data, has_more: from + limit < newest.length }];
  }

  async start() {
    this.server = createServer((request, response) => {
      void this.answer(request).then(([status, body]) => {
        response.writeHead(status, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(body));
      });
    });
    await new Promise<void>((done) => this.server?.listen(0, '127.0.0.1', done));
    const where = this.server.address();
    this.address = `http://127.0.0.1:${typeof where === 'object' && where !== null ? where.port : 0}`;
  }

  stop() {
    this.server?.close();
  }

  private id(prefix: string) {
    this.count += 1;
    return `${prefix}_${this.count}`;
  }

  private async answer(request: IncomingMessage): Promise<[number, unknown]> {
    let text = '';
    for await (const chunk of request) text += chunk;
    const url = new URL(request.url ?? '/', 'http://stripe.test');
    const method = request.method ?? '';
    const entries = [...new URLSearchParams(method === 'GET' ? url.search : text)];
    const fields = Object.fromEntries(entries);
    const said = this.said(method, url.pathname, entries, request);
    this.requests.push({
      method,
      path: url.pathname,
      key: request.headers.authorization,
      version: request.headers['stripe-version'] as string | undefined,
      fields,
      status: said?.[0] ?? 200,
    });
    if (said !== null) return said;
    return this.done(method, url, fields);
  }

  /** Stripe's refusal of this request, as Stripe checks: the key, then the fields. */
  private said(
    method: string,
    path: string,
    entries: [string, string][],
    request: IncomingMessage,
  ): [number, unknown] | null {
    if (request.headers.authorization !== 'Bearer sk_test_stripeprices1234') {
      return [401, { error: { message: 'Invalid API Key provided' } }];
    }
    const wrong = refusal(method, path, entries);
    if (wrong !== null) return [400, { error: { type: 'invalid_request_error', message: wrong } }];
    if (this.refuseNext !== null && this.refuseNext.route === `${method} ${path}`) {
      const { message } = this.refuseNext;
      this.refuseNext = null;
      return [400, { error: { type: 'invalid_request_error', message } }];
    }
    return null;
  }

  private done(method: string, url: URL, fields: Record<string, string>): [number, unknown] {
    const route = `${method} ${url.pathname}`;
    const metadata = Object.fromEntries(
      Object.entries(fields)
        .filter(([k]) => k.startsWith('metadata['))
        .map(([k, v]) => [k.slice(9, -1), v]),
    );
    const active = url.searchParams.get('active');
    const asked = (one: Made) => active === null || String(one.active) === active;
    if (route === 'GET /v1/products') return this.page(this.products.filter(asked), url);
    if (route === 'POST /v1/products') {
      const made = { id: this.id('prod'), name: fields.name, active: true, metadata };
      this.products.push(made);
      return [200, made];
    }
    if (route === 'GET /v1/prices') {
      const keys = url.searchParams.getAll('lookup_keys[]');
      return this.page(
        this.prices.filter((p) => asked(p) && keys.includes(String(p.lookup_key))),
        url,
      );
    }
    if (route === 'POST /v1/prices') {
      if (fields.transfer_lookup_key === 'true') {
        for (const old of this.prices) {
          if (old.lookup_key === fields.lookup_key) old.lookup_key = null;
        }
      }
      const made = {
        id: this.id('price'),
        product: fields.product,
        currency: fields.currency,
        unit_amount: Number(fields.unit_amount),
        recurring: { interval: fields['recurring[interval]'], interval_count: 1 },
        lookup_key: fields.lookup_key,
        active: true,
      };
      this.prices.push(made);
      return [200, made];
    }
    if (route === 'GET /v1/billing_portal/configurations') {
      return this.page(this.portals.filter(asked), url);
    }
    if (route === 'POST /v1/billing_portal/configurations') {
      const made = { id: this.id('bpc'), fields, metadata, active: true };
      this.portals.push(made);
      return [200, made];
    }
    const found = this.portals.find(
      (p) => `POST /v1/billing_portal/configurations/${p.id}` === route,
    );
    if (found !== undefined) {
      Object.assign(found, { fields, metadata });
      return [200, found];
    }
    if (route === 'GET /v1/payment_method_configurations') return this.page(this.methods, url);
    const setting =
      route === 'POST /v1/payment_method_configurations'
        ? (() => {
            const made: Made = { id: this.id('pmc'), active: true, name: null };
            for (const one of CONFIGURABLE_METHODS) {
              const on = ON_BY_DEFAULT.includes(one);
              made[one] = {
                available: true,
                display_preference: { preference: 'none', value: on ? 'on' : 'off' },
              };
            }
            this.methods.push(made);
            return made;
          })()
        : this.methods.find((m) => `POST /v1/payment_method_configurations/${m.id}` === route);
    if (setting !== undefined) {
      if (fields.name !== undefined) setting.name = fields.name;
      for (const [name, value] of Object.entries(fields)) {
        const way = /^([a-z_]+)\[display_preference\]\[preference\]$/.exec(name)?.[1];
        if (way === undefined) continue;
        const kept = this.stuckOn.includes(way) && value === 'off';
        setting[way] = {
          available: true,
          display_preference: { preference: value, value: kept ? 'on' : value },
        };
      }
      return [200, setting];
    }
    if (route === 'GET /v1/webhook_endpoints') return this.page(this.webhooks, url);
    const hook = this.webhooks.find((w) => `POST /v1/webhook_endpoints/${w.id}` === route);
    if (hook !== undefined) {
      hook.enabled_events = Object.entries(fields)
        .filter(([k]) => k.startsWith('enabled_events['))
        .map(([, v]) => v);
      return [200, hook];
    }
    return [404, { error: { message: `No such object: ${url.pathname}` } }];
  }
}

const stripe = new FakeStripe();
before(() => stripe.start());
after(() => stripe.stop());

/** A Stripe sandbox of its own, empty to start with, for one test. */
async function freshStripe<T>(use: (sandbox: FakeStripe) => Promise<T>): Promise<T> {
  const sandbox = new FakeStripe();
  await sandbox.start();
  try {
    return await use(sandbox);
  } finally {
    sandbox.stop();
  }
}

const KEY = 'sk_test_stripeprices1234';
const PORTAL = '/v1/billing_portal/configurations';
const METHODS = '/v1/payment_method_configurations';
/** The webhook step 5b's README had the owner make, at a made-up project's address. */
const BILLING = 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/billing';
const STEP_5B_MESSAGES = [
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
];
/** What Stripe answered the Database workflow on main, 5 Dec 2026. */
const REFUSED_ON_MAIN =
  'Missing required param: features[subscription_cancel][cancellation_reason][options].';

const PRICES = [
  { kind: 'solo', every: 'month', pence: 299 },
  { kind: 'solo', every: 'year', pence: 2499 },
  { kind: 'founders', every: 'month', pence: 199 },
  { kind: 'founders', every: 'year', pence: 1499 },
  { kind: 'couple', every: 'month', pence: 449 },
  { kind: 'couple', every: 'year', pence: 3499 },
] as const;

/** £1.50 a person a month, at least 10 (brief 4.17). */
const PLACES = { monthPence: 150, fewest: 10 };

/**
 * Every field of one of the portal's settings, as Stripe's reference for
 * 2026-11-18.endive requires them and PrePenny needs them (D765, D766, D781,
 * D782, D815, D818): one place for each, nothing else. Prices in the order
 * of PRICES: Solo's, Founders', then Couple's.
 */
function portalFields(
  sandbox: FakeStripe,
  prices: readonly { price: string }[],
  which: 'portal' | 'founders-portal' = 'portal',
) {
  const product = (kind: string) =>
    sandbox.products.find(
      (p) => p.metadata && (p.metadata as Record<string, string>).prepenny === kind,
    )?.id;
  const [first, firstPrices] =
    which === 'portal' ? ['solo', [0, 1]] : (['founders', [2, 3]] as const);
  return {
    'features[invoice_history][enabled]': 'true',
    'features[payment_method_update][enabled]': 'true',
    'features[payment_method_update][payment_method_configuration]': sandbox.methods[0]?.id,
    'features[customer_update][enabled]': 'true',
    'features[customer_update][allowed_updates][0]': 'email',
    'features[subscription_cancel][enabled]': 'true',
    'features[subscription_cancel][mode]': 'at_period_end',
    'features[subscription_update][enabled]': 'true',
    'features[subscription_update][default_allowed_updates][0]': 'price',
    'features[subscription_update][proration_behavior]': 'none',
    'features[subscription_update][trial_update_behavior]': 'continue_trial',
    'features[subscription_update][products][0][product]': product(first),
    'features[subscription_update][products][0][prices][0]': prices[firstPrices[0]]?.price,
    'features[subscription_update][products][0][prices][1]': prices[firstPrices[1]]?.price,
    'features[subscription_update][products][1][product]': product('couple'),
    'features[subscription_update][products][1][prices][0]': prices[4]?.price,
    'features[subscription_update][products][1][prices][1]': prices[5]?.price,
    'metadata[prepenny]': which,
  };
}

/** The ways to pay a payment method setting has on, as Stripe answers. */
const onIn = (setting: Made | undefined) =>
  CONFIGURABLE_METHODS.filter(
    (one) =>
      (setting?.[one] as { display_preference?: { value?: string } } | undefined)
        ?.display_preference?.value === 'on',
  );

test("prices.json has the brief's prices, in pounds, read as whole pence", () => {
  assert.deepEqual(readPrices(readFileSync(PRICES_FILE, 'utf8')), PRICES);
  assert.equal(penceOf('2.99'), 299);
  assert.equal(penceOf('24.99'), 2499);
  assert.equal(penceOf('2.9'), null);
  assert.equal(penceOf('£2.99'), null);
  assert.equal(penceOf('0.00'), null);
  assert.equal(penceOf(2.99), null);
  assert.match(String(readPrices('{"solo":{"month":"2.99"}}')), /solo year/);
  assert.match(
    String(readPrices('{"solo":{"month":"2.99","year":"24.99"}}')),
    /founders month/,
    "the founders' prices are needed too",
  );
  assert.match(String(readPrices('not json')), /isn't written as JSON/);
});

test("the stand-in refuses what Stripe refused on main, in Stripe's words (D781)", async () => {
  const call = stripeCaller(KEY, stripe.address);
  // The portal's settings as step 5b sent them: a reason for cancelling,
  // switched off, with no options.
  const asBefore = {
    'features[invoice_history][enabled]': 'true',
    'features[subscription_cancel][enabled]': 'true',
    'features[subscription_cancel][cancellation_reason][enabled]': 'false',
    'metadata[prepenny]': 'portal',
  };
  await assert.rejects(call('POST', PORTAL, asBefore), {
    message: `Stripe answered 400 to POST ${PORTAL}: ${REFUSED_ON_MAIN}`,
  });
  // With its options, Stripe's reference takes it; on an update, options are optional.
  const withOptions = {
    ...asBefore,
    'features[subscription_cancel][cancellation_reason][options][0]': 'other',
  };
  assert.equal(refusal('POST', PORTAL, Object.entries(withOptions)), null);
  assert.equal(refusal('POST', `${PORTAL}/bpc_1`, Object.entries(asBefore)), null);
  // Anything else the reference doesn't allow is refused too.
  const others: [string, Record<string, string>, RegExp][] = [
    [PORTAL, {}, /Missing required param: features\./],
    [
      PORTAL,
      { 'features[invoice_history][on]': 'true' },
      /unknown parameter: features\[invoice_history\]\[on\]/,
    ],
    [
      PORTAL,
      {
        'features[subscription_update][enabled]': 'true',
        'features[subscription_update][trial_update_behavior]': 'keep',
      },
      /must be one of continue_trial, end_trial/,
    ],
    ['/v1/products', { 'metadata[prepenny]': 'solo' }, /Missing required param: name\./],
    [
      '/v1/prices',
      { product: 'prod_1', currency: 'gbp', 'recurring[every]': 'month' },
      /unknown parameter: recurring\[every\]/,
    ],
  ];
  for (const [path, fields, said] of others) {
    assert.match(String(refusal('POST', path, Object.entries(fields))), said);
  }
  assert.equal(stripe.portals.length, 0, 'nothing refused was saved');
});

test("the first run makes the four products, all seven prices and the three portals' settings", async () => {
  const call = stripeCaller(KEY, stripe.address);
  const settled = await settlePrices(call, PRICES, PLACES);
  assert.equal(settled.made, 7);
  assert.equal(settled.kept, 0);
  assert.equal(settled.productsMade, 4);
  assert.equal(settled.portalMade, true);
  assert.equal(stripe.products.length, 4);
  assert.deepEqual(
    stripe.products.map((p) => p.name),
    ['PrePenny Solo', 'PrePenny Founders', 'PrePenny Couple', 'PrePenny place for one person'],
  );
  assert.deepEqual(
    settled.prices.map(({ kind, every, pence }) => ({ kind, every, pence })),
    PRICES,
  );
  for (const one of settled.prices) {
    const price = stripe.prices.find((p) => p.id === one.price);
    assert.equal(price?.lookup_key, lookupKey(one.kind, one.every));
    assert.equal(price?.currency, 'gbp');
    assert.deepEqual(price?.recurring, { interval: one.every, interval_count: 1 });
  }
  assert.match(settled.portal, /^bpc_/);
  assert.match(settled.foundersPortal, /^bpc_/);
  assert.notEqual(settled.portal, settled.foundersPortal);
  // Every request names the pinned API version and the test key, nothing else.
  assert.ok(stripe.requests.every((r) => r.version === '2026-11-18.endive'));
  assert.ok(stripe.requests.every((r) => r.key === `Bearer ${KEY}`));
});

test("a place's price is £1.50 a month, billed £18.00 a year, from prices.json (D879)", async () => {
  assert.deepEqual(readPlaces(readFileSync(PRICES_FILE, 'utf8')), PLACES);
  for (const wrong of [
    'not json',
    '{}',
    '{"places":{"month":"1.5","fewest":10}}',
    '{"places":{"month":"1.50"}}',
    '{"places":{"month":"1.50","fewest":2.5}}',
    '{"places":{"month":"1.50","fewest":0}}',
  ]) {
    assert.match(String(readPlaces(wrong)), /needs places as an amount in pounds a month/);
  }
  const price = stripe.prices.find((p) => p.lookup_key === 'prepenny_places_year');
  assert.equal(price?.unit_amount, 1800);
  assert.equal(price?.currency, 'gbp');
  assert.deepEqual(price?.recurring, { interval: 'year', interval_count: 1 });
  await freshStripe(async (sandbox) => {
    const call = stripeCaller(KEY, sandbox.address);
    const first = await settlePrices(call, PRICES, PLACES);
    const found = sandbox.prices.find((p) => p.lookup_key === 'prepenny_places_year');
    assert.deepEqual(first.places, {
      month_pence: 150,
      price: found?.id,
      fewest: 10,
      portal: sandbox.portals[2]?.id,
    });
    // A new price is for new organisations: the old one stays for those already on it.
    const dearer = await settlePrices(call, PRICES, { monthPence: 175, fewest: 10 });
    assert.equal(dearer.made, 1);
    assert.equal(sandbox.prices.find((p) => p.id === dearer.places.price)?.unit_amount, 2100);
    assert.equal(found?.active, true);
  });
});

test("in Stripe's portal, an organisation changes its card and what's on its invoices only (D883)", () => {
  assert.deepEqual(stripe.sent('POST', PORTAL)[2], {
    'features[invoice_history][enabled]': 'true',
    'features[payment_method_update][enabled]': 'true',
    'features[payment_method_update][payment_method_configuration]': stripe.methods[0]?.id,
    'features[customer_update][enabled]': 'true',
    'features[customer_update][allowed_updates][0]': 'name',
    'features[customer_update][allowed_updates][1]': 'address',
    'features[customer_update][allowed_updates][2]': 'email',
    'features[subscription_cancel][enabled]': 'false',
    'features[subscription_update][enabled]': 'false',
    'metadata[prepenny]': 'organisations-portal',
  });
});

test("the portal's settings are exactly what Stripe requires and PrePenny needs (D781, D782)", () => {
  const sent = stripe.sent('POST', PORTAL);
  assert.equal(sent.length, 3);
  const prices = stripe.prices.map((p) => ({ price: p.id }));
  assert.deepEqual(sent[0], portalFields(stripe, prices));
  assert.deepEqual(sent[1], portalFields(stripe, prices, 'founders-portal'));
  const fields = sent[0] ?? {};
  assert.equal(
    fields['features[subscription_update][proration_behavior]'],
    'none',
    'a change of plan has no part-payment, so the next payment is the new price',
  );
  assert.equal(
    fields['features[subscription_update][trial_update_behavior]'],
    'continue_trial',
    'a change of plan in the free trial or free days pays nothing until the day PrePenny said',
  );
  assert.ok(
    Object.keys(fields).every((name) => !name.includes('cancellation_reason')),
    'no reason for cancelling is asked, so none is sent',
  );
});

test("only founders can choose the founders' price in the portal; they can move to Couple (D818)", () => {
  const [everyone, founders] = stripe.sent('POST', PORTAL);
  const founderPrices = stripe.prices
    .filter((p) => String(p.lookup_key).startsWith('prepenny_founders_'))
    .map((p) => p.id);
  assert.equal(founderPrices.length, 2);
  const offered = (fields: Record<string, string> | undefined) =>
    Object.entries(fields ?? {})
      .filter(([k]) => /\[prices\]\[\d+\]$/.test(k))
      .map(([, v]) => v);
  assert.ok(offered(everyone).every((id) => !founderPrices.includes(id)));
  assert.deepEqual(offered(founders).slice(0, 2), founderPrices);
  assert.equal(offered(founders).length, 4, "the founders' price, monthly or yearly, or Couple");
  assert.equal(founders?.['metadata[prepenny]'], 'founders-portal');
});

test('a new card in the portal is a card, Apple Pay or Google Pay, and nothing else (D815)', () => {
  assert.equal(stripe.methods.length, 1);
  const setting = stripe.methods[0];
  assert.equal(setting?.name, CARD_ONLY);
  assert.deepEqual(onIn(setting), ['apple_pay', 'card', 'google_pay']);
  // Made with those three on, then everything else Stripe had on switched off.
  const [made, offs] = [
    stripe.sent('POST', METHODS),
    stripe.sent('POST', `${METHODS}/${setting?.id}`),
  ];
  assert.deepEqual(made[0], {
    name: CARD_ONLY,
    'card[display_preference][preference]': 'on',
    'apple_pay[display_preference][preference]': 'on',
    'google_pay[display_preference][preference]': 'on',
  });
  assert.deepEqual(offs[0], {
    'klarna[display_preference][preference]': 'off',
    'link[display_preference][preference]': 'off',
    'revolut_pay[display_preference][preference]': 'off',
  });
  for (const fields of stripe.sent('POST', PORTAL)) {
    assert.equal(
      fields['features[payment_method_update][payment_method_configuration]'],
      setting?.id,
    );
  }
});

test("a way to pay Stripe won't switch off stops the run, saying which (D815)", async () => {
  await freshStripe(async (sandbox) => {
    sandbox.stuckOn = ['klarna'];
    await assert.rejects(settlePrices(stripeCaller(KEY, sandbox.address), PRICES, PLACES), {
      message: `Stripe kept these ways to pay on in "${CARD_ONLY}": klarna.`,
    });
    assert.equal(sandbox.portals.length, 0, 'no portal is given a setting that takes Klarna');
  });
});

test("the messages PrePenny needs are added to the billing function's webhook, keeping its others (D822, D881)", async () => {
  await freshStripe(async (sandbox) => {
    sandbox.webhooks.push(
      {
        id: 'we_other',
        url: 'https://example.com/hooks',
        status: 'enabled',
        enabled_events: ['charge.succeeded'],
      },
      { id: 'we_billing', url: BILLING, status: 'enabled', enabled_events: [...STEP_5B_MESSAGES] },
    );
    const call = stripeCaller(KEY, sandbox.address);
    const first = await settlePrices(call, PRICES, PLACES);
    assert.equal(first.messages, 'added');
    assert.deepEqual(sandbox.webhooks[1]?.enabled_events, [
      ...STEP_5B_MESSAGES,
      'invoice.paid',
      'checkout.session.completed',
    ]);
    assert.deepEqual(sandbox.webhooks[0]?.enabled_events, ['charge.succeeded'], 'others untouched');
    assert.equal(sandbox.sent('POST', '/v1/webhook_endpoints/we_other').length, 0);
    const again = await settlePrices(call, PRICES, PLACES);
    assert.equal(again.messages, 'there');
    assert.equal(sandbox.sent('POST', '/v1/webhook_endpoints/we_billing').length, 1);
    assert.equal(sandbox.methods.length, 1, 'the card-only setting is found again by its name');
  });
  // As on main after step 5c: only the new one is missing.
  await freshStripe(async (sandbox) => {
    const since5c = ['charge.refunded', ...STEP_5B_MESSAGES, 'invoice.paid'];
    sandbox.webhooks.push(
      { id: 'we_billing', url: BILLING, status: 'enabled', enabled_events: since5c },
      { id: 'we_all', url: BILLING, status: 'enabled', enabled_events: ['*'] },
    );
    const settled = await settlePrices(stripeCaller(KEY, sandbox.address), PRICES, PLACES);
    assert.equal(settled.messages, 'added');
    assert.deepEqual(sandbox.webhooks[0]?.enabled_events, [
      ...since5c,
      'checkout.session.completed',
    ]);
    assert.deepEqual(
      sandbox.webhooks[1]?.enabled_events,
      ['*'],
      'one that sends all is left alone',
    );
  });
  await freshStripe(async (sandbox) => {
    const settled = await settlePrices(stripeCaller(KEY, sandbox.address), PRICES, PLACES);
    assert.equal(settled.messages, 'not-found');
  });
  await freshStripe(async (sandbox) => {
    sandbox.webhooks.push({
      id: 'we_billing',
      url: BILLING,
      status: 'enabled',
      enabled_events: [...STEP_5B_MESSAGES],
    });
    sandbox.refuseNext = { route: 'POST /v1/webhook_endpoints/we_billing', message: 'Not allowed' };
    const settled = await settlePrices(stripeCaller(KEY, sandbox.address), PRICES, PLACES);
    assert.equal(settled.messages, 'refused', "the prices are still settled; it's said plainly");
    assert.equal(settled.made, 7);
  });
});

test('a second run with the same prices makes nothing new', async () => {
  const call = stripeCaller(KEY, stripe.address);
  const before = stripe.prices.length;
  const settled = await settlePrices(call, PRICES, PLACES);
  assert.equal(settled.made, 0);
  assert.equal(settled.kept, 7);
  assert.equal(settled.productsMade, 0);
  assert.equal(settled.productsKept, 4);
  assert.equal(settled.portalMade, false);
  assert.equal(stripe.prices.length, before);
  assert.equal(stripe.products.length, 4);
  assert.equal(stripe.portals.length, 3, 'the same portal settings are updated, not made again');
  assert.equal(stripe.methods.length, 1, 'and the same card-only setting');
  // The update sends the same settings, every one, as Stripe's reference allows.
  const updated = stripe.sent('POST', `${PORTAL}/${settled.portal}`);
  assert.equal(updated.length, 1);
  assert.deepEqual(updated[0], stripe.sent('POST', PORTAL)[0]);
  const foundersUpdated = stripe.sent('POST', `${PORTAL}/${settled.foundersPortal}`);
  assert.deepEqual(foundersUpdated[0], stripe.sent('POST', PORTAL)[1]);
});

test('a new price takes the lookup key over; the old one stays for whoever pays it', async () => {
  const call = stripeCaller(KEY, stripe.address);
  const old = stripe.prices.find((p) => p.lookup_key === 'prepenny_solo_month');
  const settled = await settlePrices(
    call,
    [{ kind: 'solo', every: 'month', pence: 349 }, ...PRICES.slice(1)],
    PLACES,
  );
  assert.equal(settled.made, 1);
  const now = stripe.prices.find((p) => p.lookup_key === 'prepenny_solo_month');
  assert.equal(now?.unit_amount, 349);
  assert.notEqual(now?.id, old?.id);
  assert.equal(old?.active, true, 'the old price is still there for subscribers already on it');
  assert.equal(settled.prices[0]?.price, now?.id);
  // The portal offers the new price in its place.
  const updated = stripe.sent('POST', `${PORTAL}/${settled.portal}`).at(-1);
  assert.equal(updated?.['features[subscription_update][products][0][prices][0]'], now?.id);
  assert.ok(!Object.values(updated ?? {}).includes(String(old?.id)));
});

test('after a run Stripe stopped at the portal, as on main, the next makes nothing twice (D781)', async () => {
  await freshStripe(async (sandbox) => {
    const call = stripeCaller(KEY, sandbox.address);
    sandbox.refuseNext = { route: `POST ${PORTAL}`, message: REFUSED_ON_MAIN };
    await assert.rejects(settlePrices(call, PRICES, PLACES), {
      message: new RegExp(`400 to POST ${PORTAL}`),
    });
    // What the failed run left in the sandbox: the products, the prices and the card-only setting.
    assert.equal(sandbox.products.length, 4);
    assert.equal(sandbox.prices.length, 7);
    assert.equal(sandbox.methods.length, 1);
    assert.equal(sandbox.portals.length, 0);
    const made = sandbox.requests.length;

    const settled = await settlePrices(call, PRICES, PLACES);
    assert.equal(settled.productsMade, 0);
    assert.equal(settled.productsKept, 4);
    assert.equal(settled.made, 0);
    assert.equal(settled.kept, 7);
    assert.equal(settled.portalMade, true);
    assert.equal(sandbox.products.length, 4, 'no product made twice');
    assert.equal(sandbox.prices.length, 7, 'no price made twice');
    assert.equal(sandbox.methods.length, 1, 'no card-only setting made twice');
    assert.equal(sandbox.portals.length, 3);
    const asked = sandbox.requests.slice(made).map((r) => `${r.method} ${r.path}`);
    assert.ok(!asked.includes('POST /v1/products'));
    assert.ok(!asked.includes('POST /v1/prices'));
    assert.ok(!asked.includes(`POST ${METHODS}`));
    assert.deepEqual(
      [...settled.prices, settled.places].map((one) => one.price),
      sandbox.prices.map((p) => p.id),
      'the prices the failed run made are the ones the database is given',
    );
    assert.deepEqual(sandbox.sent('POST', PORTAL)[0], portalFields(sandbox, settled.prices));
  });
});

test("products and the portal's settings are found again past Stripe's first 100", async () => {
  await freshStripe(async (sandbox) => {
    const call = stripeCaller(KEY, sandbox.address);
    await settlePrices(call, PRICES, PLACES);
    // 150 other products and 120 other portal settings, all newer, so
    // PrePenny's are on the second page of each list.
    for (let n = 0; n < 150; n += 1) {
      sandbox.products.push({
        id: `prod_other${n}`,
        name: `Other ${n}`,
        active: true,
        metadata: {},
      });
    }
    for (let n = 0; n < 120; n += 1) {
      sandbox.portals.push({ id: `bpc_other${n}`, active: true, metadata: {} });
    }
    const settled = await settlePrices(call, PRICES, PLACES);
    assert.equal(settled.productsMade, 0);
    assert.equal(settled.portalMade, false);
    assert.equal(sandbox.products.length, 154);
    assert.equal(sandbox.portals.length, 123);
    const pages = sandbox.requests.filter((r) => r.method === 'GET' && r.fields.starting_after);
    assert.ok(pages.some((r) => r.path === '/v1/products'));
    assert.ok(pages.some((r) => r.path === PORTAL));
  });
});

test('a live key is refused before Stripe is asked anything', () => {
  const before = stripe.requests.length;
  assert.throws(
    () =>
      execFileSync(process.execPath, ['scripts/stripe-prices.ts'], {
        env: {
          ...process.env,
          STRIPE_SECRET_KEY: 'sk_live_51abcdefghijklmn',
          STRIPE_API: stripe.address,
        },
        stdio: 'pipe',
      }),
    /must be a Stripe test key/,
  );
  assert.equal(stripe.requests.length, before);
});

test('run as the Database workflow runs it, it prints what the database needs and no key', async () => {
  await freshStripe(async (sandbox) => {
    const run = () =>
      promisify(execFile)(process.execPath, ['scripts/stripe-prices.ts'], {
        env: { ...process.env, STRIPE_SECRET_KEY: KEY, STRIPE_API: sandbox.address },
        encoding: 'utf8',
      });
    // As on main on 5 Dec 2026: Stripe refuses the portal's settings, and the
    // step fails with Stripe's words.
    sandbox.refuseNext = { route: `POST ${PORTAL}`, message: REFUSED_ON_MAIN };
    await assert.rejects(run(), (failed: { stderr: string; stdout: string }) => {
      assert.match(failed.stderr, /Missing required param/);
      assert.equal(failed.stdout, '');
      return true;
    });
    // The next run, after this fix is merged.
    const { stdout } = await run();
    const result = JSON.parse(stdout) as {
      prices: unknown[];
      portal: string;
      founders_portal: string;
      places: { month_pence: number; price: string; fewest: number; portal: string };
      messages: string;
      said: string;
    };
    assert.equal(result.prices.length, 6);
    assert.match(result.portal, /^bpc_/);
    assert.match(result.founders_portal, /^bpc_/);
    assert.equal(result.places.month_pence, 150);
    assert.equal(result.places.fewest, 10);
    assert.match(result.places.price, /^price_/);
    assert.match(result.places.portal, /^bpc_/);
    assert.equal(result.messages, 'not-found');
    assert.equal(
      result.said,
      "In Stripe: products, 0 made and 4 found again; prices, 0 made and 7 found again; the customer portal's settings made; no webhook found for the billing function, so add invoice.paid and checkout.session.completed by hand (README.md, part AD).",
    );
    assert.doesNotMatch(stdout, /sk_test/);
    assert.doesNotMatch(
      result.said,
      /prod_|price_|bpc_|pmc_|we_/,
      'the line people read has no ids',
    );
    // Any run after that.
    const again = JSON.parse((await run()).stdout) as { said: string };
    assert.equal(
      again.said,
      "In Stripe: products, 0 made and 4 found again; prices, 0 made and 7 found again; the customer portal's settings brought up to date; no webhook found for the billing function, so add invoice.paid and checkout.session.completed by hand (README.md, part AD).",
    );
  });
});
