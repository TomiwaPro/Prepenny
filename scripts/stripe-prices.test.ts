// Putting PrePenny's prices into Stripe (step 5b, D763): scripts/stripe-prices.ts,
// against a stand-in for Stripe's API on this computer. No network to Stripe.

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
  }[] = [];
  private count = 0;
  private server: Server | null = null;
  address = '';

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
    const fields = Object.fromEntries(new URLSearchParams(text));
    const url = new URL(request.url ?? '/', 'http://stripe.test');
    this.requests.push({
      method: request.method ?? '',
      path: url.pathname,
      key: request.headers.authorization,
      version: request.headers['stripe-version'] as string | undefined,
    });
    if (request.headers.authorization !== 'Bearer sk_test_stripeprices1234') {
      return [401, { error: { message: 'Invalid API Key provided' } }];
    }
    const metadata = (fieldsOf: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(fieldsOf)
          .filter(([k]) => k.startsWith('metadata['))
          .map(([k, v]) => [k.slice(9, -1), v]),
      );
    if (request.method === 'GET' && url.pathname === '/v1/products') {
      return [200, { data: this.products.filter((p) => p.active) }];
    }
    if (request.method === 'POST' && url.pathname === '/v1/products') {
      const made = {
        id: this.id('prod'),
        name: fields.name,
        active: true,
        metadata: metadata(fields),
      };
      this.products.push(made);
      return [200, made];
    }
    if (request.method === 'GET' && url.pathname === '/v1/prices') {
      const key = url.searchParams.get('lookup_keys[]');
      return [200, { data: this.prices.filter((p) => p.active && p.lookup_key === key) }];
    }
    if (request.method === 'POST' && url.pathname === '/v1/prices') {
      if (fields.transfer_lookup_key === 'true') {
        for (const old of this.prices)
          if (old.lookup_key === fields.lookup_key) old.lookup_key = null;
      }
      const made = {
        id: this.id('price'),
        product: fields.product,
        currency: fields.currency,
        unit_amount: Number(fields.unit_amount),
        recurring: { interval: fields['recurring[interval]'] },
        lookup_key: fields.lookup_key,
        active: true,
      };
      this.prices.push(made);
      return [200, made];
    }
    if (request.method === 'GET' && url.pathname === '/v1/billing_portal/configurations') {
      return [200, { data: this.portals }];
    }
    if (request.method === 'POST' && url.pathname.startsWith('/v1/billing_portal/configurations')) {
      const id = url.pathname.split('/')[4];
      const found = this.portals.find((p) => p.id === id);
      if (found !== undefined) {
        Object.assign(found, { fields, metadata: metadata(fields) });
        return [200, found];
      }
      const made = { id: this.id('bpc'), fields, metadata: metadata(fields), active: true };
      this.portals.push(made);
      return [200, made];
    }
    return [404, { error: { message: 'No such route' } }];
  }
}

const stripe = new FakeStripe();
before(() => stripe.start());
after(() => stripe.stop());

const PRICES = [
  { kind: 'solo', every: 'month', pence: 299 },
  { kind: 'solo', every: 'year', pence: 2499 },
  { kind: 'couple', every: 'month', pence: 449 },
  { kind: 'couple', every: 'year', pence: 3499 },
] as const;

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

test("the first run makes both products, all four prices and the portal's settings", async () => {
  const call = stripeCaller('sk_test_stripeprices1234', stripe.address);
  const settled = await settlePrices(call, PRICES);
  assert.equal(settled.made, 4);
  assert.equal(stripe.products.length, 2);
  assert.deepEqual(
    settled.prices.map(({ kind, every, pence }) => ({ kind, every, pence })),
    PRICES,
  );
  for (const one of settled.prices) {
    const price = stripe.prices.find((p) => p.id === one.price);
    assert.equal(price?.lookup_key, lookupKey(one.kind, one.every));
    assert.equal(price?.currency, 'gbp');
    assert.deepEqual(price?.recurring, { interval: one.every });
  }
  assert.match(settled.portal, /^bpc_/);
  const fields = stripe.portals[0]?.fields as Record<string, string>;
  assert.equal(fields['features[subscription_cancel][mode]'], 'at_period_end');
  assert.equal(
    fields['features[subscription_update][proration_behavior]'],
    'none',
    'a change of plan has no part-payment, so the next payment is the new price',
  );
  assert.equal(fields['features[payment_method_update][enabled]'], 'true');
  assert.equal(
    fields['features[subscription_update][products][0][prices][1]'],
    settled.prices[1]?.price,
  );
  // Every request names the pinned API version and the test key, nothing else.
  assert.ok(stripe.requests.every((r) => r.version === '2026-11-18.endive'));
});

test('a second run with the same prices makes nothing new', async () => {
  const call = stripeCaller('sk_test_stripeprices1234', stripe.address);
  const before = stripe.prices.length;
  const settled = await settlePrices(call, PRICES);
  assert.equal(settled.made, 0);
  assert.equal(stripe.prices.length, before);
  assert.equal(stripe.products.length, 2);
  assert.equal(stripe.portals.length, 1, 'the same portal settings are updated, not made again');
});

test('a new price takes the lookup key over; the old one stays for whoever pays it', async () => {
  const call = stripeCaller('sk_test_stripeprices1234', stripe.address);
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
  const { stdout } = await promisify(execFile)(process.execPath, ['scripts/stripe-prices.ts'], {
    env: {
      ...process.env,
      STRIPE_SECRET_KEY: 'sk_test_stripeprices1234',
      STRIPE_API: stripe.address,
    },
    encoding: 'utf8',
  });
  const result = JSON.parse(stdout) as { prices: unknown[]; portal: string };
  assert.equal(result.prices.length, 4);
  assert.match(result.portal, /^bpc_/);
  assert.doesNotMatch(stdout, /sk_test/);
});
