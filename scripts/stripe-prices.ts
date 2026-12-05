// Puts PrePenny's prices into Stripe, in test mode, from supabase/prices.json
// (step 5b, brief 4.17, D763): "Prices are settings, not code, so they can
// change without releasing the app." Run by the Database workflow on main,
// which then gives the database what it prints (app.set_prices), so the app
// and the billing function read the same prices Stripe charges.
//
// - A product each for Solo and Couple, found again by its metadata.
// - A price each for monthly and yearly, found again by its lookup key,
//   prepenny_solo_month and so on. When an amount in prices.json changes, a
//   new price takes the lookup key over and new subscribers pay it; everyone
//   already subscribed keeps the price they're on, as Stripe keeps each
//   subscription on its own price (brief 4.17: existing subscribers keep
//   their price for at least 12 months after any rise).
// - The customer portal's settings: update a card, see receipts, change
//   email, change between Solo and Couple, monthly or yearly, and cancel at
//   the end of what's paid for.
//
// Test mode only (D760): a key that isn't a test key is refused before
// anything is asked. Nothing is printed but the result, which holds no key.
//
// Usage: STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-prices.ts
// (STRIPE_API, for the tests only, is a stand-in for Stripe's address.)

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Every,
  isTestKey,
  type Kind,
  STRIPE_API,
  STRIPE_VERSION,
} from '../supabase/functions/billing/rules.ts';

export const PRICES_FILE = join(import.meta.dirname, '..', 'supabase', 'prices.json');

const KINDS: readonly Kind[] = ['solo', 'couple'];
const EVERY: readonly Every[] = ['month', 'year'];
const NAMES: Record<Kind, string> = { solo: 'PrePenny Solo', couple: 'PrePenny Couple' };

export interface Price {
  readonly kind: Kind;
  readonly every: Every;
  readonly pence: number;
}

/** "2.99" as 299: whole pence, never floating point (CLAUDE.md). */
export function penceOf(text: unknown): number | null {
  if (typeof text !== 'string') return null;
  const found = /^(\d{1,3})\.(\d{2})$/.exec(text);
  if (found === null) return null;
  const pence = Number(found[1]) * 100 + Number(found[2]);
  return pence > 0 ? pence : null;
}

/** The four prices in prices.json, or a plain message saying what's wrong with it. */
export function readPrices(text: string): readonly Price[] | string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return "supabase/prices.json isn't written as JSON. Compare it with the example in README.md.";
  }
  const prices: Price[] = [];
  for (const kind of KINDS) {
    for (const every of EVERY) {
      const pence = penceOf((parsed as Record<string, Record<string, unknown>>)?.[kind]?.[every]);
      if (pence === null) {
        return `supabase/prices.json needs ${kind} ${every} as an amount in pounds, such as "2.99".`;
      }
      prices.push({ kind, every, pence });
    }
  }
  return prices;
}

export const lookupKey = (kind: Kind, every: Every) => `prepenny_${kind}_${every}`;

type Call = (
  method: 'GET' | 'POST',
  path: string,
  fields?: Record<string, string>,
) => Promise<Record<string, unknown>>;

export function stripeCaller(key: string, api: string): Call {
  return async (method, path, fields = {}) => {
    const response = await fetch(`${api}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        'Stripe-Version': STRIPE_VERSION,
        ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      },
      ...(method === 'POST' ? { body: new URLSearchParams(fields).toString() } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const error = body.error as { message?: unknown } | undefined;
      throw new Error(
        `Stripe answered ${response.status} to ${method} ${path.split('?')[0]}: ${
          typeof error?.message === 'string' ? error.message : 'no message'
        }`,
      );
    }
    return body;
  };
}

const listOf = (body: Record<string, unknown>) =>
  Array.isArray(body.data) ? (body.data as Record<string, unknown>[]) : [];
const metadataOf = (one: Record<string, unknown>) =>
  (one.metadata ?? {}) as Record<string, unknown>;

/** Solo's and Couple's products, made the first time. */
async function products(call: Call): Promise<Record<Kind, string>> {
  const found = listOf(await call('GET', '/v1/products?active=true&limit=100'));
  const ids = {} as Record<Kind, string>;
  for (const kind of KINDS) {
    const mine = found.find((one) => metadataOf(one).prepenny === kind);
    if (mine !== undefined && typeof mine.id === 'string') {
      ids[kind] = mine.id;
    } else {
      const made = await call('POST', '/v1/products', {
        name: NAMES[kind],
        'metadata[prepenny]': kind,
      });
      ids[kind] = String(made.id);
    }
  }
  return ids;
}

/** Each price, kept when Stripe already has it, made new when the amount changed. */
async function stripePrices(
  call: Call,
  wanted: readonly Price[],
  productIds: Record<Kind, string>,
): Promise<{ price: Price; id: string; made: boolean }[]> {
  const done: { price: Price; id: string; made: boolean }[] = [];
  for (const price of wanted) {
    const key = lookupKey(price.kind, price.every);
    const found = listOf(
      await call('GET', `/v1/prices?active=true&limit=1&lookup_keys[]=${encodeURIComponent(key)}`),
    )[0];
    const recurring = (found?.recurring ?? {}) as Record<string, unknown>;
    if (
      found !== undefined &&
      typeof found.id === 'string' &&
      found.unit_amount === price.pence &&
      found.currency === 'gbp' &&
      recurring.interval === price.every &&
      found.product === productIds[price.kind]
    ) {
      done.push({ price, id: found.id, made: false });
      continue;
    }
    const made = await call('POST', '/v1/prices', {
      product: productIds[price.kind],
      currency: 'gbp',
      unit_amount: String(price.pence),
      'recurring[interval]': price.every,
      lookup_key: key,
      transfer_lookup_key: 'true',
      nickname: `${NAMES[price.kind]}, every ${price.every}`,
    });
    done.push({ price, id: String(made.id), made: true });
  }
  return done;
}

/** The customer portal's settings, kept up to date with the prices. */
async function portal(
  call: Call,
  productIds: Record<Kind, string>,
  priceIds: readonly { price: Price; id: string }[],
): Promise<string> {
  const fields: Record<string, string> = {
    'features[invoice_history][enabled]': 'true',
    'features[payment_method_update][enabled]': 'true',
    'features[customer_update][enabled]': 'true',
    'features[customer_update][allowed_updates][0]': 'email',
    'features[subscription_cancel][enabled]': 'true',
    'features[subscription_cancel][mode]': 'at_period_end',
    'features[subscription_cancel][cancellation_reason][enabled]': 'false',
    'features[subscription_update][enabled]': 'true',
    'features[subscription_update][default_allowed_updates][0]': 'price',
    // A change of plan takes effect with no part-payment either way, so the
    // next payment is the new price, as PrePenny says (D766).
    'features[subscription_update][proration_behavior]': 'none',
    'metadata[prepenny]': 'portal',
  };
  KINDS.forEach((kind, k) => {
    fields[`features[subscription_update][products][${k}][product]`] = productIds[kind];
    priceIds
      .filter((one) => one.price.kind === kind)
      .forEach((one, p) => {
        fields[`features[subscription_update][products][${k}][prices][${p}]`] = one.id;
      });
  });
  const found = listOf(
    await call('GET', '/v1/billing_portal/configurations?active=true&limit=100'),
  );
  const mine = found.find((one) => metadataOf(one).prepenny === 'portal');
  const saved =
    mine !== undefined && typeof mine.id === 'string'
      ? await call('POST', `/v1/billing_portal/configurations/${mine.id}`, fields)
      : await call('POST', '/v1/billing_portal/configurations', fields);
  return String(saved.id);
}

export interface Settled {
  readonly prices: readonly { kind: Kind; every: Every; pence: number; price: string }[];
  readonly portal: string;
  readonly made: number;
}

/** Makes Stripe's prices and portal match prices.json, and says what the database needs. */
export async function settlePrices(call: Call, wanted: readonly Price[]): Promise<Settled> {
  const productIds = await products(call);
  const prices = await stripePrices(call, wanted, productIds);
  const portalId = await portal(call, productIds, prices);
  return {
    prices: prices.map(({ price, id }) => ({ ...price, price: id })),
    portal: portalId,
    made: prices.filter((one) => one.made).length,
  };
}

if (import.meta.main) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!isTestKey(key)) {
    console.error(
      'STRIPE_SECRET_KEY must be a Stripe test key, starting sk_test_ or rk_test_ (README.md, part AC).',
    );
    process.exit(1);
  }
  const wanted = readPrices(readFileSync(PRICES_FILE, 'utf8'));
  if (typeof wanted === 'string') {
    console.error(wanted);
    process.exit(1);
  }
  const api = process.env.STRIPE_API ?? STRIPE_API;
  const settled = await settlePrices(stripeCaller(key, api), wanted);
  console.log(
    JSON.stringify({ prices: settled.prices, portal: settled.portal, made: settled.made }),
  );
}
