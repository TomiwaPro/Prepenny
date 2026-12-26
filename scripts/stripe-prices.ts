// Puts PrePenny's prices into Stripe, in test mode, from supabase/prices.json
// (steps 5b, 5c and 5d, brief 4.17, D763, D818, D879): "Prices are settings, not code,
// so they can change without releasing the app." Run by the Database
// workflow on main, which then gives the database what it prints
// (app.set_prices), so the app and the billing function read the same prices
// Stripe charges.
//
// - A product each for Solo, Founders and Couple, and one for a place an
//   organisation buys, found again by its metadata.
// - A price each for monthly and yearly, found again by its lookup key,
//   prepenny_solo_month and so on. When an amount in prices.json changes, a
//   new price takes the lookup key over and new subscribers pay it; everyone
//   already subscribed keeps the price they're on, as Stripe keeps each
//   subscription on its own price (brief 4.17: existing subscribers keep
//   their price for at least 12 months after any rise). A place is £1.50 a
//   month, billed yearly, so its price in Stripe is 12 months' (D879).
// - A payment method setting, "PrePenny: card only": a card, Apple Pay and
//   Google Pay, and nothing else, for adding a card in the portal (D815).
// - The customer portal's settings: update a card, see receipts, change
//   email, change between Solo and Couple, monthly or yearly, and cancel at
//   the end of what's paid for. Founders have settings of their own: their
//   price, monthly or yearly, or Couple, which gives it up (D818). So do
//   organisations: a card, their invoices and what's on them; how many places
//   and stopping are on PrePenny's own page, which says what each does (D883).
// - Stripe's messages to the billing function: invoice.paid, for refer a
//   friend (D822), and checkout.session.completed, for more places (D881),
//   are added to the webhook the owner made in step 5b. If there's
//   no such webhook, or Stripe won't change it, it says so, and README.md,
//   part AD, says how to add it by hand. Nothing else about it changes.
//
// Safe to run again (D781): everything is found again before anything is
// made, products and the portal's settings by their metadata, through every
// page of Stripe's lists, and prices by their lookup key. A run that stopped
// part-way, as on 5 Dec 2026 when Stripe refused the portal's settings after
// the products and prices were made, is finished by the next one, which makes
// nothing twice. Each field sent is checked against Stripe's API reference for
// the pinned version in scripts/stripe-reference.ts.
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
import { CONFIGURABLE_METHODS } from './stripe-reference.ts';

export const PRICES_FILE = join(import.meta.dirname, '..', 'supabase', 'prices.json');

const KINDS: readonly Kind[] = ['solo', 'founders', 'couple'];
const EVERY: readonly Every[] = ['month', 'year'];
/** What Stripe has a product for: each plan, and a place an organisation buys. */
type Product = Kind | 'places';
const PRODUCTS: readonly Product[] = [...KINDS, 'places'];
const NAMES: Record<Product, string> = {
  solo: 'PrePenny Solo',
  founders: 'PrePenny Founders',
  couple: 'PrePenny Couple',
  places: 'PrePenny place for one person',
};
/** The payment method setting's name, by which it's found again: it has no metadata. */
export const CARD_ONLY = 'PrePenny: card only';
/** The only ways to pay: a card, and Apple Pay and Google Pay, which are cards on a phone (D815). */
export const CARD_ONLY_ON = ['card', 'apple_pay', 'google_pay'] as const;
/** The billing function's address, at supabase.co or, from step 5h, PrePenny's own. */
const BILLING_PATH = /^https:\/\/[^/\s]+\/functions\/v1\/billing\/?$/;
/**
 * Stripe's messages the billing function needs: step 5b's three, step 5c's
 * paid invoice, and step 5d's finished page, for more places.
 */
export const MESSAGES = [
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'checkout.session.completed',
] as const;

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

/** The six prices in prices.json, or a plain message saying what's wrong with it. */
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

/** What an organisation pays for each person a month, and the fewest places it can have. */
export interface Places {
  readonly monthPence: number;
  readonly fewest: number;
}

/** The places' price in prices.json, or a plain message saying what's wrong with it. */
export function readPlaces(text: string): Places | string {
  const wrong =
    'supabase/prices.json needs places as an amount in pounds a month and the fewest, such as { "month": "1.50", "fewest": 10 }.';
  let parsed: { places?: { month?: unknown; fewest?: unknown } };
  try {
    parsed = JSON.parse(text);
  } catch {
    return wrong;
  }
  const monthPence = penceOf(parsed?.places?.month);
  const fewest = parsed?.places?.fewest;
  if (monthPence === null || typeof fewest !== 'number' || !Number.isInteger(fewest)) return wrong;
  return fewest >= 1 && fewest <= 1000 ? { monthPence, fewest } : wrong;
}

export const lookupKey = (kind: Product, every: Every) => `prepenny_${kind}_${every}`;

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

/**
 * Every item of one of Stripe's lists. Stripe gives at most 100 at a time,
 * newest first, with has_more while there are others; starting_after the
 * last one gives the next page.
 */
async function everyOne(call: Call, path: string): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  let after: string | null = null;
  for (;;) {
    const page = await call(
      'GET',
      `${path}${path.includes('?') ? '&' : '?'}limit=100${after === null ? '' : `&starting_after=${encodeURIComponent(after)}`}`,
    );
    const items = listOf(page);
    all.push(...items);
    const last = items.at(-1)?.id;
    if (page.has_more !== true || typeof last !== 'string' || last === after) return all;
    after = last;
  }
}

/** Every product, found again by its metadata, made the first time. */
async function products(
  call: Call,
): Promise<{ ids: Record<Product, string>; made: number; kept: number }> {
  const found = await everyOne(call, '/v1/products?active=true');
  const ids = {} as Record<Product, string>;
  let made = 0;
  for (const kind of PRODUCTS) {
    const mine = found.find((one) => metadataOf(one).prepenny === kind);
    if (mine !== undefined && typeof mine.id === 'string') {
      ids[kind] = mine.id;
    } else {
      const one = await call('POST', '/v1/products', {
        name: NAMES[kind],
        'metadata[prepenny]': kind,
      });
      ids[kind] = String(one.id);
      made += 1;
    }
  }
  return { ids, made, kept: PRODUCTS.length - made };
}

/** Each price, kept when Stripe already has it, made new when the amount changed. */
async function stripePrices<P extends { kind: Product; every: Every; pence: number }>(
  call: Call,
  wanted: readonly P[],
  productIds: Record<Product, string>,
): Promise<{ price: P; id: string; made: boolean }[]> {
  const done: { price: P; id: string; made: boolean }[] = [];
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

/**
 * The payment method setting for the portal: a card, Apple Pay and Google
 * Pay, and every other way Stripe has switched on by default switched off
 * (D815). Found again by its name. What Stripe answers is checked, and a
 * way to pay still on is an error, not a warning.
 */
async function cardOnly(call: Call): Promise<{ id: string; made: boolean }> {
  const found = await everyOne(call, '/v1/payment_method_configurations');
  const mine = found.find((one) => one.name === CARD_ONLY && one.active !== false);
  const on: Record<string, string> = { name: CARD_ONLY };
  for (const method of CARD_ONLY_ON) on[`${method}[display_preference][preference]`] = 'on';
  let saved =
    mine !== undefined && typeof mine.id === 'string'
      ? await call('POST', `/v1/payment_method_configurations/${mine.id}`, on)
      : await call('POST', '/v1/payment_method_configurations', on);
  const id = String(saved.id);
  // Every other way to pay that Stripe shows as on: switched off.
  const stillOn = (answer: Record<string, unknown>) =>
    CONFIGURABLE_METHODS.filter((method) => {
      if ((CARD_ONLY_ON as readonly string[]).includes(method)) return false;
      const value = (answer[method] as { display_preference?: { value?: unknown } } | undefined)
        ?.display_preference?.value;
      return value === 'on';
    });
  const off = stillOn(saved);
  if (off.length > 0) {
    const fields: Record<string, string> = {};
    for (const method of off) fields[`${method}[display_preference][preference]`] = 'off';
    saved = await call('POST', `/v1/payment_method_configurations/${id}`, fields);
    const left = stillOn(saved);
    if (left.length > 0) {
      throw new Error(`Stripe kept these ways to pay on in "${CARD_ONLY}": ${left.join(', ')}.`);
    }
  }
  return { id, made: mine === undefined };
}

/** The customer portal's settings for people: everyone's, or founders'. */
function peoplesPortal(
  which: 'portal' | 'founders-portal',
  productIds: Record<Product, string>,
  priceIds: readonly { price: Price; id: string }[],
  paymentMethods: string,
): Record<string, string> {
  // Everyone else: Solo or Couple. A founder: their own price, or Couple,
  // which gives it up (D818). Nobody else can choose the founders' price here.
  const kinds: readonly Kind[] = which === 'portal' ? ['solo', 'couple'] : ['founders', 'couple'];
  const fields: Record<string, string> = {
    'features[invoice_history][enabled]': 'true',
    'features[payment_method_update][enabled]': 'true',
    // A new card in the portal is a card, Apple Pay or Google Pay only (D815).
    'features[payment_method_update][payment_method_configuration]': paymentMethods,
    'features[customer_update][enabled]': 'true',
    'features[customer_update][allowed_updates][0]': 'email',
    // Cancelling stops at the end of what's paid for (D765), with no reason
    // asked. Stripe's reference makes cancellation_reason optional, and a new
    // portal's settings have it off; sent, even switched off, it needs its
    // options too, which Stripe refused on 5 Dec 2026 (D781). So it isn't sent.
    'features[subscription_cancel][enabled]': 'true',
    'features[subscription_cancel][mode]': 'at_period_end',
    'features[subscription_update][enabled]': 'true',
    'features[subscription_update][default_allowed_updates][0]': 'price',
    // A change of plan takes effect with no part-payment either way, so the
    // next payment is the new price, as PrePenny says (D766).
    'features[subscription_update][proration_behavior]': 'none',
    // A change of plan during the free trial, or the free days before a new
    // day of the month (D764), keeps them: nothing is paid until the day
    // PrePenny said. Stripe's own is end_trial, "if you don't set it during
    // creation", which would take the new price at once (D782).
    'features[subscription_update][trial_update_behavior]': 'continue_trial',
    'metadata[prepenny]': which,
  };
  kinds.forEach((kind, k) => {
    fields[`features[subscription_update][products][${k}][product]`] = productIds[kind];
    priceIds
      .filter((one) => one.price.kind === kind)
      .forEach((one, p) => {
        fields[`features[subscription_update][products][${k}][prices][${p}]`] = one.id;
      });
  });
  return fields;
}

/**
 * The portal's settings for organisations (D883): a card, their invoices, and
 * the name, address and email on them. How many places there are, and
 * stopping, stay on PrePenny's own page, which says what each will do.
 */
const organisationsPortal = (paymentMethods: string): Record<string, string> => ({
  'features[invoice_history][enabled]': 'true',
  'features[payment_method_update][enabled]': 'true',
  'features[payment_method_update][payment_method_configuration]': paymentMethods,
  'features[customer_update][enabled]': 'true',
  'features[customer_update][allowed_updates][0]': 'name',
  'features[customer_update][allowed_updates][1]': 'address',
  'features[customer_update][allowed_updates][2]': 'email',
  'features[subscription_cancel][enabled]': 'false',
  'features[subscription_update][enabled]': 'false',
  'metadata[prepenny]': 'organisations-portal',
});

/** One of the customer portal's settings in Stripe, found again by its metadata. */
async function savePortal(
  call: Call,
  fields: Record<string, string>,
): Promise<{ id: string; made: boolean }> {
  const which = fields['metadata[prepenny]'];
  const found = await everyOne(call, '/v1/billing_portal/configurations?active=true');
  const mine = found.find((one) => metadataOf(one).prepenny === which);
  const saved =
    mine !== undefined && typeof mine.id === 'string'
      ? await call('POST', `/v1/billing_portal/configurations/${mine.id}`, fields)
      : await call('POST', '/v1/billing_portal/configurations', fields);
  return { id: String(saved.id), made: mine === undefined };
}

/**
 * Adds each message PrePenny needs to the webhook the owner made in step 5b
 * (README.md, part AC), found by its address, keeping every one it already sends.
 * Says what it did; never stops the run, as README.md, part AD, says how to
 * do it by hand.
 */
async function messages(call: Call): Promise<'added' | 'there' | 'not-found' | 'refused'> {
  let found: Record<string, unknown>[];
  try {
    found = await everyOne(call, '/v1/webhook_endpoints');
  } catch {
    return 'refused';
  }
  const mine = found.filter(
    (one) => typeof one.url === 'string' && BILLING_PATH.test(one.url) && one.status !== 'disabled',
  );
  if (mine.length === 0) return 'not-found';
  let added = false;
  for (const one of mine) {
    const events = Array.isArray(one.enabled_events) ? one.enabled_events.map(String) : [];
    const missing = MESSAGES.filter((event) => !events.includes(event));
    if (events.includes('*') || missing.length === 0) continue;
    const wanted = [...events, ...missing];
    const fields: Record<string, string> = {};
    wanted.forEach((event, n) => {
      fields[`enabled_events[${n}]`] = event;
    });
    try {
      await call('POST', `/v1/webhook_endpoints/${String(one.id)}`, fields);
    } catch {
      return 'refused';
    }
    added = true;
  }
  return added ? 'added' : 'there';
}

export interface Settled {
  readonly prices: readonly { kind: Kind; every: Every; pence: number; price: string }[];
  readonly portal: string;
  readonly foundersPortal: string;
  /** What the database needs for places: its price a month, Stripe's price for a year, and the rest. */
  readonly places: {
    readonly month_pence: number;
    readonly price: string;
    readonly fewest: number;
    readonly portal: string;
  };
  /** Prices made this run, and found again. */
  readonly made: number;
  readonly kept: number;
  /** Products made this run, and found again. */
  readonly productsMade: number;
  readonly productsKept: number;
  /** Whether the portal's settings were made this run, rather than brought up to date. */
  readonly portalMade: boolean;
  /** What happened to the webhook's messages. */
  readonly messages: 'added' | 'there' | 'not-found' | 'refused';
}

/** Makes Stripe's prices and portal match prices.json, and says what the database needs. */
export async function settlePrices(
  call: Call,
  wanted: readonly Price[],
  places: Places,
): Promise<Settled> {
  const product = await products(call);
  const prices = await stripePrices(call, wanted, product.ids);
  const [place] = await stripePrices(
    call,
    [{ kind: 'places' as const, every: 'year' as const, pence: places.monthPence * 12 }],
    product.ids,
  );
  if (place === undefined) throw new Error("Stripe has no price for an organisation's places.");
  const payments = await cardOnly(call);
  const saved = await savePortal(call, peoplesPortal('portal', product.ids, prices, payments.id));
  const founders = await savePortal(
    call,
    peoplesPortal('founders-portal', product.ids, prices, payments.id),
  );
  const organisations = await savePortal(call, organisationsPortal(payments.id));
  const made = [...prices, place].filter((one) => one.made).length;
  return {
    prices: prices.map(({ price, id }) => ({ ...price, price: id })),
    portal: saved.id,
    foundersPortal: founders.id,
    places: {
      month_pence: places.monthPence,
      price: place.id,
      fewest: places.fewest,
      portal: organisations.id,
    },
    made,
    kept: prices.length + 1 - made,
    productsMade: product.made,
    productsKept: product.kept,
    portalMade: saved.made,
    messages: await messages(call),
  };
}

/** The Database workflow's line about Stripe: counts only, never an id or a key. */
export function saidOf(settled: Settled): string {
  const messages = {
    added: 'the messages PrePenny needs were added to the webhook.',
    there: 'the webhook already sends every message PrePenny needs.',
    'not-found':
      'no webhook found for the billing function, so add invoice.paid and checkout.session.completed by hand (README.md, part AD).',
    refused:
      "Stripe didn't let the webhook be changed, so add invoice.paid and checkout.session.completed by hand (README.md, part AD).",
  }[settled.messages];
  return `In Stripe: products, ${settled.productsMade} made and ${settled.productsKept} found again; prices, ${settled.made} made and ${settled.kept} found again; the customer portal's settings ${settled.portalMade ? 'made' : 'brought up to date'}; ${messages}`;
}

if (import.meta.main) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!isTestKey(key)) {
    console.error(
      'STRIPE_SECRET_KEY must be a Stripe test key, starting sk_test_ or rk_test_ (README.md, part AC).',
    );
    process.exit(1);
  }
  const file = readFileSync(PRICES_FILE, 'utf8');
  const wanted = readPrices(file);
  const places = readPlaces(file);
  if (typeof wanted === 'string' || typeof places === 'string') {
    console.error(typeof wanted === 'string' ? wanted : places);
    process.exit(1);
  }
  const api = process.env.STRIPE_API ?? STRIPE_API;
  const settled = await settlePrices(stripeCaller(key, api), wanted, places);
  console.log(
    JSON.stringify({
      prices: settled.prices,
      portal: settled.portal,
      founders_portal: settled.foundersPortal,
      places: settled.places,
      made: settled.made,
      messages: settled.messages,
      said: saidOf(settled),
    }),
  );
}
