// Putting PrePenny's prices into Stripe (step 5b, D763): scripts/stripe-prices.ts,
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
  lookupKey,
  PRICES_FILE,
  penceOf,
  readPrices,
  settlePrices,
  stripeCaller,
} from './stripe-prices.ts';
import { refusal } from './stripe-reference.ts';

interface Made {
  id: string;
  [field: string]: unknown;
}

/** Stripe's API as far as the script uses it, kept in memory. */
class FakeStripe {
  products: Made[] = [];
  prices: Made[] = [];
  portals: Made[] = [];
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
/** What Stripe answered the Database workflow on main, 2 Dec 2026. */
const REFUSED_ON_MAIN =
  'Missing required param: features[subscription_cancel][cancellation_reason][options].';

const PRICES = [
  { kind: 'solo', every: 'month', pence: 299 },
  { kind: 'solo', every: 'year', pence: 2499 },
  { kind: 'couple', every: 'month', pence: 449 },
  { kind: 'couple', every: 'year', pence: 3499 },
] as const;

/**
 * Every field of the portal's settings, as Stripe's reference for
 * 2026-11-18.endive requires them and PrePenny needs them (D765, D766, D781,
 * D782): one place for each, nothing else.
 */
function portalFields(sandbox: FakeStripe, prices: readonly { price: string }[]) {
  const product = (kind: string) =>
    sandbox.products.find(
      (p) => p.metadata && (p.metadata as Record<string, string>).prepenny === kind,
    )?.id;
  return {
    'features[invoice_history][enabled]': 'true',
    'features[payment_method_update][enabled]': 'true',
    'features[customer_update][enabled]': 'true',
    'features[customer_update][allowed_updates][0]': 'email',
    'features[subscription_cancel][enabled]': 'true',
    'features[subscription_cancel][mode]': 'at_period_end',
    'features[subscription_update][enabled]': 'true',
    'features[subscription_update][default_allowed_updates][0]': 'price',
    'features[subscription_update][proration_behavior]': 'none',
    'features[subscription_update][trial_update_behavior]': 'continue_trial',
    'features[subscription_update][products][0][product]': product('solo'),
    'features[subscription_update][products][0][prices][0]': prices[0]?.price,
    'features[subscription_update][products][0][prices][1]': prices[1]?.price,
    'features[subscription_update][products][1][product]': product('couple'),
    'features[subscription_update][products][1][prices][0]': prices[2]?.price,
    'features[subscription_update][products][1][prices][1]': prices[3]?.price,
    'metadata[prepenny]': 'portal',
  };
}

test("prices.json has the brief's prices, in pounds, read as whole pence", () => {
  assert.deepEqual(readPrices(readFileSync(PRICES_FILE, 'utf8')), PRICES);
  assert.equal(penceOf('2.99'), 299);
  assert.equal(penceOf('24.99'), 2499);
  assert.equal(penceOf('2.9'), null);
  assert.equal(penceOf('£2.99'), null);
  assert.equal(penceOf('0.00'), null);
  assert.equal(penceOf(2.99), null);
  assert.match(String(readPrices('{"solo":{"month":"2.99"}}')), /solo year/);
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

test("the first run makes both products, all four prices and the portal's settings", async () => {
  const call = stripeCaller(KEY, stripe.address);
  const settled = await settlePrices(call, PRICES);
  assert.equal(settled.made, 4);
  assert.equal(settled.kept, 0);
  assert.equal(settled.productsMade, 2);
  assert.equal(settled.portalMade, true);
  assert.equal(stripe.products.length, 2);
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
  // Every request names the pinned API version and the test key, nothing else.
  assert.ok(stripe.requests.every((r) => r.version === '2026-11-18.endive'));
  assert.ok(stripe.requests.every((r) => r.key === `Bearer ${KEY}`));
});

test("the portal's settings are exactly what Stripe requires and PrePenny needs (D781, D782)", () => {
  const sent = stripe.sent('POST', PORTAL);
  assert.equal(sent.length, 1);
  const prices = stripe.prices.map((p) => ({ price: p.id }));
  assert.deepEqual(sent[0], portalFields(stripe, prices));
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

test('a second run with the same prices makes nothing new', async () => {
  const call = stripeCaller(KEY, stripe.address);
  const before = stripe.prices.length;
  const settled = await settlePrices(call, PRICES);
  assert.equal(settled.made, 0);
  assert.equal(settled.kept, 4);
  assert.equal(settled.productsMade, 0);
  assert.equal(settled.productsKept, 2);
  assert.equal(settled.portalMade, false);
  assert.equal(stripe.prices.length, before);
  assert.equal(stripe.products.length, 2);
  assert.equal(stripe.portals.length, 1, 'the same portal settings are updated, not made again');
  // The update sends the same settings, every one, as Stripe's reference allows.
  const updated = stripe.sent('POST', `${PORTAL}/${settled.portal}`);
  assert.equal(updated.length, 1);
  assert.deepEqual(updated[0], stripe.sent('POST', PORTAL)[0]);
});

test('a new price takes the lookup key over; the old one stays for whoever pays it', async () => {
  const call = stripeCaller(KEY, stripe.address);
  const old = stripe.prices.find((p) => p.lookup_key === 'prepenny_solo_month');
  const settled = await settlePrices(call, [
    { kind: 'solo', every: 'month', pence: 349 },
    ...PRICES.slice(1),
  ]);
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
    await assert.rejects(settlePrices(call, PRICES), {
      message: new RegExp(`400 to POST ${PORTAL}`),
    });
    // What the failed run left in the sandbox: both products and all four prices.
    assert.equal(sandbox.products.length, 2);
    assert.equal(sandbox.prices.length, 4);
    assert.equal(sandbox.portals.length, 0);
    const made = sandbox.requests.length;

    const settled = await settlePrices(call, PRICES);
    assert.equal(settled.productsMade, 0);
    assert.equal(settled.productsKept, 2);
    assert.equal(settled.made, 0);
    assert.equal(settled.kept, 4);
    assert.equal(settled.portalMade, true);
    assert.equal(sandbox.products.length, 2, 'no product made twice');
    assert.equal(sandbox.prices.length, 4, 'no price made twice');
    assert.equal(sandbox.portals.length, 1);
    const asked = sandbox.requests.slice(made).map((r) => `${r.method} ${r.path}`);
    assert.ok(!asked.includes('POST /v1/products'));
    assert.ok(!asked.includes('POST /v1/prices'));
    assert.deepEqual(
      settled.prices.map((one) => one.price),
      sandbox.prices.map((p) => p.id),
      'the prices the failed run made are the ones the database is given',
    );
    assert.deepEqual(sandbox.sent('POST', PORTAL)[0], portalFields(sandbox, settled.prices));
  });
});

test("products and the portal's settings are found again past Stripe's first 100", async () => {
  await freshStripe(async (sandbox) => {
    const call = stripeCaller(KEY, sandbox.address);
    await settlePrices(call, PRICES);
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
    const settled = await settlePrices(call, PRICES);
    assert.equal(settled.productsMade, 0);
    assert.equal(settled.portalMade, false);
    assert.equal(sandbox.products.length, 152);
    assert.equal(sandbox.portals.length, 121);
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
    // As on main on 2 Dec 2026: Stripe refuses the portal's settings, and the
    // step fails with Stripe's words.
    sandbox.refuseNext = { route: `POST ${PORTAL}`, message: REFUSED_ON_MAIN };
    await assert.rejects(run(), (failed: { stderr: string; stdout: string }) => {
      assert.match(failed.stderr, /Missing required param/);
      assert.equal(failed.stdout, '');
      return true;
    });
    // The next run, after this fix is merged.
    const { stdout } = await run();
    const result = JSON.parse(stdout) as { prices: unknown[]; portal: string; said: string };
    assert.equal(result.prices.length, 4);
    assert.match(result.portal, /^bpc_/);
    assert.equal(
      result.said,
      "In Stripe: products, 0 made and 2 found again; prices, 0 made and 4 found again; the customer portal's settings made.",
    );
    assert.doesNotMatch(stdout, /sk_test/);
    assert.doesNotMatch(result.said, /prod_|price_|bpc_/, 'the line people read has no ids');
    // Any run after that.
    const again = JSON.parse((await run()).stdout) as { said: string };
    assert.equal(
      again.said,
      "In Stripe: products, 0 made and 2 found again; prices, 0 made and 4 found again; the customer portal's settings brought up to date.",
    );
  });
});
