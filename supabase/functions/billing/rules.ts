// The rules of PrePenny's billing function (step 5b, brief 4.17, D760 to
// D772), with nothing of Deno or the browser in them, so the function runs
// them in Deno, the app runs the same ones to say what will happen before
// anyone pays (apps/web/lib/billing.ts), and Node tests them
// (scripts/billing-function.test.ts) with no network to Stripe.
//
// Stripe's own published API text was read for these on 1 Dec 2026, from
// its npm package (stripe 23.2.0, API version 2026-11-18.endive), as the
// building computer couldn't reach docs.stripe.com:
// - Checkout's subscription_data.trial_end "Has to be at least 48 hours in
//   the future."; subscription_data.billing_cycle_anchor is "A future
//   timestamp to anchor the subscription's billing cycle for new
//   subscriptions."; and proration_behavior "Determines how to handle
//   prorations resulting from the billing_cycle_anchor. If no value is
//   passed, the default is create_prorations."
// - Updating a subscription's trial_end: "The billing_cycle_anchor will be
//   updated to the trial_end value."
// - A webhook's signature: the header "t=<seconds>,v1=<signature>", an HMAC
//   with SHA-256 of "<seconds>.<the message as sent>" with the endpoint's
//   secret, and messages older than 300 seconds refused.

/** The version of Stripe's API every request names, so its answers keep their shape. */
export const STRIPE_VERSION = '2026-11-18.endive';
export const STRIPE_API = 'https://api.stripe.com';
/** How old a message from Stripe may be, as Stripe's own libraries allow. */
export const SIGNATURE_TOLERANCE = 300;
/** Checkout refuses a trial ending sooner than this, so a sooner first payment is an anchor instead. */
export const CHECKOUT_TRIAL_AT_LEAST = 48 * 3600 + 3600;
/** The days of the month someone can choose to pay on: every month has them all (D764). */
export const FIRST_DAY = 1;
export const LAST_DAY = 28;
/** Payments are taken at 9am UTC on the day: 9am in winter, 10am in summer in the UK (D764). */
export const PAY_HOUR_UTC = 9;
/**
 * How long Stripe's Checkout page stays open: a little over its least, 30
 * minutes, so a founders' place is held no longer than it needs (D819).
 */
export const CHECKOUT_OPEN_FOR = 31 * 60;

const DAY = 86_400;

/** Founders is Solo at the founders' price, for one person (D818). */
export type Kind = 'solo' | 'couple' | 'founders';
export type Every = 'month' | 'year';

export const isKind = (value: unknown): value is Kind =>
  value === 'solo' || value === 'couple' || value === 'founders';
export const isEvery = (value: unknown): value is Every => value === 'month' || value === 'year';
export const isPayDay = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= FIRST_DAY && value <= LAST_DAY;

/** A Stripe key from test mode only (D760): a live key is never used, so nothing can take real money. */
export const isTestKey = (key: unknown): key is string =>
  typeof key === 'string' && /^(sk|rk)_test_[A-Za-z0-9]{10,250}$/.test(key);

export const isWebhookSecret = (secret: unknown): secret is string =>
  typeof secret === 'string' && /^whsec_[A-Za-z0-9+/=]{10,250}$/.test(secret);

// ---------------------------------------------------------------------------
// Money: whole pence, rounded to the nearest penny, halves away from zero (D9).

/** a × b ÷ c, to the nearest penny, for amounts that are never below zero. */
export function share(pence: number, times: number, of: number): number {
  if (of <= 0) return 0;
  return Math.floor((2 * pence * times + of) / (2 * of));
}

/** A price in weeks (brief 4.17): £2.99 a month is about 69p a week, £24.99 a year about 48p. */
export function weeklyPence(pence: number, every: Every): number {
  return every === 'month' ? share(pence, 12, 52) : share(pence, 1, 52);
}

// ---------------------------------------------------------------------------
// Dates, in seconds since 1970 as Stripe has them, and days of the month in UTC.

export const dayOfMonth = (seconds: number) => new Date(seconds * 1000).getUTCDate();

/** 9am UTC on a day: year, month 0 to 11, and day. */
function payMoment(year: number, month: number, day: number): number {
  return Date.UTC(year, month, day, PAY_HOUR_UTC) / 1000;
}

/**
 * The first moment, at or after `from`, that's on the chosen day of the
 * month: 9am UTC on it, or `from` itself when `from` is later on that day.
 */
export function firstOnDay(from: number, day: number): number {
  const at = new Date(from * 1000);
  const year = at.getUTCFullYear();
  const month = at.getUTCMonth();
  if (at.getUTCDate() === day) return Math.max(from, payMoment(year, month, day));
  const thisMonth = payMoment(year, month, day);
  return thisMonth > from ? thisMonth : payMoment(year, month + 1, day);
}

const sameDay = (a: number, b: number) =>
  new Date(a * 1000).toISOString().slice(0, 10) === new Date(b * 1000).toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// Subscribing (D764).

/**
 * When the first payment is, for someone subscribing now, and what's paid
 * before it:
 * - `free-until`: during their free trial, nothing until the chosen day on
 *   or after the trial's end, then the full price;
 * - `today`: the trial is over and today is the chosen day: the full price now;
 * - `part-now`: the trial is over: a part of the price now, for the days
 *   until the chosen day, worked out by Stripe and shown on its page, then
 *   the full price on that day.
 */
export interface FirstPayment {
  readonly how: 'free-until' | 'today' | 'part-now';
  /** The first full payment, in seconds. */
  readonly at: number;
}

export function firstPayment(now: number, trialEndsAt: number | null, day: number): FirstPayment {
  if (trialEndsAt !== null && trialEndsAt > now) {
    return { how: 'free-until', at: firstOnDay(trialEndsAt, day) };
  }
  const at = firstOnDay(now, day);
  return sameDay(at, now) ? { how: 'today', at: now } : { how: 'part-now', at };
}

/** Stripe's fields for a Checkout page, in Stripe's own form names. */
export function checkoutFields(input: {
  readonly customer: string;
  readonly price: string;
  readonly site: string;
  readonly first: FirstPayment;
  readonly now: number;
}): Record<string, string> {
  const fields: Record<string, string> = {
    mode: 'subscription',
    customer: input.customer,
    'line_items[0][price]': input.price,
    'line_items[0][quantity]': '1',
    success_url: `${input.site}/app/subscription/?back=paid`,
    cancel_url: `${input.site}/app/subscription/?back=not-paid`,
    locale: 'en-GB',
    // A card only, with Apple Pay and Google Pay, which are cards on a phone:
    // never "pay later" credit, Link or any other way, whatever Stripe's
    // dashboard says (D815).
    'allowed_payment_method_types[0]': 'card',
    'wallet_options[link][display]': 'never',
    expires_at: String(input.now + CHECKOUT_OPEN_FOR),
  };
  const { first, now } = input;
  if (first.how === 'free-until') {
    // Checkout takes a trial only 48 hours or more ahead; a sooner first
    // payment starts the subscription with its days free instead.
    if (first.at - now >= CHECKOUT_TRIAL_AT_LEAST) {
      fields['subscription_data[trial_end]'] = String(first.at);
    } else {
      fields['subscription_data[billing_cycle_anchor]'] = String(first.at);
      fields['subscription_data[proration_behavior]'] = 'none';
    }
  } else if (first.how === 'part-now') {
    fields['subscription_data[billing_cycle_anchor]'] = String(first.at);
    fields['subscription_data[proration_behavior]'] = 'create_prorations';
  }
  return fields;
}

// ---------------------------------------------------------------------------
// Changing the day of the month someone pays on (D764).

export interface OwnSubscription {
  readonly status: string;
  readonly every: Every;
  readonly pence: number;
  readonly periodEnd: number | null;
  readonly endsAt: number | null;
  readonly trialEnd: number | null;
  /**
   * What an earlier change of day added to the next payment, still to be
   * paid. Stripe shows a subscription whose day changed as in free days
   * until the new day, but those days are paid for by this.
   */
  readonly extraPence: number;
}

export type DayChange =
  | {
      readonly ok: true;
      /** The next payment, before and after. */
      readonly from: number;
      readonly to: number;
      /** The days between them, and what they add to the new day's payment. */
      readonly days: number;
      readonly extraPence: number;
    }
  | { readonly ok: false; readonly why: 'same-day' | 'cancelled' | 'payment-failed' | 'not-going' };

/** What a number of days costs: their share of a year's price (D764). */
export function daysPence(pence: number, every: Every, days: number): number {
  return every === 'month' ? share(pence * 12, days, 365) : share(pence, days, 365);
}

/**
 * Moving the next payment to the chosen day. What's paid for so far stays
 * paid for. During the free trial, the first payment moves to the chosen day
 * on or after the trial's end, and nothing is added. Otherwise it moves to
 * the first chosen day on or after the end of what's paid for, or of the
 * free days the trial ended with, and the days in between are added to that
 * payment, at their share of a year's price: never a refund, and never free
 * days, however often the day changes. Changed a second time before that
 * payment, it counts on from the day already chosen, so the days added
 * before are never added again or lost.
 */
export function dayChange(
  sub: OwnSubscription,
  day: number,
  now: number,
  trialEndsAt: number | null,
): DayChange {
  if (sub.endsAt !== null) return { ok: false, why: 'cancelled' };
  if (sub.status === 'past_due') return { ok: false, why: 'payment-failed' };
  const inTrial = trialEndsAt !== null && trialEndsAt > now;
  if (inTrial && sub.status === 'trialing' && sub.extraPence === 0 && sub.trialEnd !== null) {
    if (dayOfMonth(sub.trialEnd) === day) return { ok: false, why: 'same-day' };
    return {
      ok: true,
      from: sub.trialEnd,
      to: firstOnDay(trialEndsAt, day),
      days: 0,
      extraPence: 0,
    };
  }
  // Paid for, or free, up to the next payment: it counts on from there.
  const going = sub.status === 'active' || sub.status === 'trialing';
  if (!going || sub.periodEnd === null) return { ok: false, why: 'not-going' };
  if (dayOfMonth(sub.periodEnd) === day) return { ok: false, why: 'same-day' };
  const to = firstOnDay(sub.periodEnd, day);
  const days = Math.round((to - sub.periodEnd) / DAY);
  return {
    ok: true,
    from: sub.periodEnd,
    to,
    days,
    extraPence: daysPence(sub.pence, sub.every, days),
  };
}

// ---------------------------------------------------------------------------
// A free month (D820), from "Can't afford it this month" (D821), a friend
// (D822) or support (D824).

/** "Can't afford it this month" is there when the next payment is this close (D821). */
export const AFFORD_WITHIN = 31 * DAY;

/**
 * The same moment a month later, on the same day of the month, or on the
 * month's last day when it's shorter: 31 Jan becomes 28 Feb. Payment days
 * are 1 to 28 (D764), so this only matters for a subscription from before.
 */
export function monthLater(seconds: number): number {
  const at = new Date(seconds * 1000);
  const year = at.getUTCFullYear();
  const month = at.getUTCMonth() + 1;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return (
    Date.UTC(
      year,
      month,
      Math.min(at.getUTCDate(), last),
      at.getUTCHours(),
      at.getUTCMinutes(),
      at.getUTCSeconds(),
    ) / 1000
  );
}

/** What a free month needs to know about the subscription it goes on. */
export interface FreeMonthTarget {
  readonly status: string;
  readonly periodStart: number | null;
  readonly periodEnd: number | null;
  readonly trialEnd: number | null;
  readonly endsAt: number | null;
}

export type FreeMonth =
  | {
      readonly ok: true;
      /**
       * `move`: the next payment moves a month later, on the same day, and
       * nothing is taken in between. `let-go`: after a payment that didn't go
       * through, that payment is let go of, and the next is when it was going
       * to be.
       */
      readonly how: 'move' | 'let-go';
      /** The payment moved or let go of, and when the next one is now. */
      readonly from: number;
      readonly to: number;
    }
  | { readonly ok: false; readonly why: 'not-now' };

/**
 * What a free month does to a subscription (D820). `within` is how close
 * the next payment must be, for "Can't afford it this month" (D821); null
 * for a month from a friend or support, which can go on at any time.
 * Never on one that's been cancelled: it stops anyway.
 */
export function freeMonth(sub: FreeMonthTarget, now: number, within: number | null): FreeMonth {
  if (sub.endsAt !== null) return { ok: false, why: 'not-now' };
  if (sub.status === 'past_due') {
    if (sub.periodStart === null || sub.periodEnd === null || sub.periodEnd <= sub.periodStart) {
      return { ok: false, why: 'not-now' };
    }
    return { ok: true, how: 'let-go', from: sub.periodStart, to: sub.periodEnd };
  }
  if (sub.status !== 'active' && sub.status !== 'trialing') return { ok: false, why: 'not-now' };
  const next = sub.periodEnd ?? sub.trialEnd;
  if (next === null || next <= now) return { ok: false, why: 'not-now' };
  if (within !== null && next - now > within) return { ok: false, why: 'not-now' };
  return { ok: true, how: 'move', from: next, to: monthLater(next) };
}

/**
 * Stripe's fingerprints of the cards in a list it answered with: a
 * customer's saved cards (`card.fingerprint`) or their payments
 * (`payment_method_details.card.fingerprint`). A fingerprint is the same for
 * the same card number, whoever saved it, and says nothing about the card.
 */
export function fingerprintsOf(list: unknown): string[] {
  const data = (list as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const found: string[] = [];
  for (const one of data as Record<string, unknown>[]) {
    const card =
      (one?.card as { fingerprint?: unknown } | undefined) ??
      ((one?.payment_method_details as { card?: unknown } | undefined)?.card as
        | { fingerprint?: unknown }
        | undefined);
    if (typeof card?.fingerprint === 'string' && card.fingerprint !== '') {
      found.push(card.fingerprint);
    }
  }
  return found;
}

/** Whether a friend and the person who referred them paid with the same card (D823). */
export function sharedCard(friend: readonly string[], referrer: readonly string[]): boolean {
  const theirs = new Set(referrer);
  return friend.some((one) => theirs.has(one));
}

// ---------------------------------------------------------------------------
// Places for organisations (step 5d, D879 to D883).

/** The least Stripe takes on a card, in pence: under it there's nothing to pay (D881). */
export const LEAST_PAYMENT = 30;
/**
 * More places can't be added this close to the renewal, so Stripe's page has
 * always closed before the new year is paid for (D881).
 */
export const NOT_ADDED_WITHIN = 3600;

/** A moment's date in the UK, as a count of days, so two of them can be taken apart. */
export function ukDay(seconds: number): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date(seconds * 1000));
  const part = (type: string) => Number(parts.find((one) => one.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day')) / (DAY * 1000);
}

/** A date as Stripe's page names it: "1 Jan 2028". */
export const ukDate = (seconds: number): string =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
    .format(new Date(seconds * 1000))
    .replace('Sept', 'Sep');

/** A year of places. */
export interface PlacesYear {
  /** What each place costs a year, in pence. */
  readonly pence: number;
  readonly start: number;
  readonly end: number;
}

/**
 * What more places cost part-way through the year (D881): their share of the
 * year's price for the days left, today included. 5 places from 15 Jun 2027
 * to 1 Jan 2028, at £18.00 a year each, are 200 of 365 days: £49.32. Under
 * 30p, which a card can't pay, there's nothing to pay.
 */
export function morePlaces(
  add: number,
  year: PlacesYear,
  now: number,
): { readonly pence: number; readonly days: number; readonly of: number } {
  const of = Math.max(1, ukDay(year.end) - ukDay(year.start));
  const days = Math.min(of, Math.max(0, ukDay(year.end) - ukDay(now)));
  const pence = share(add * year.pence, days, of);
  return { pence: pence < LEAST_PAYMENT ? 0 : pence, days, of };
}

const placesPage = (input: {
  readonly customer: string;
  readonly site: string;
  readonly now: number;
}): Record<string, string> => ({
  customer: input.customer,
  success_url: `${input.site}/organisations/places/?back=paid`,
  cancel_url: `${input.site}/organisations/places/?back=not-paid`,
  locale: 'en-GB',
  // A card only, as for a person's own subscription (D815).
  'allowed_payment_method_types[0]': 'card',
  'wallet_options[link][display]': 'never',
  expires_at: String(input.now + CHECKOUT_OPEN_FOR),
});

/** Stripe's fields for the page an organisation pays for its first year on. */
export function placesFields(input: {
  readonly customer: string;
  readonly price: string;
  readonly places: number;
  readonly site: string;
  readonly now: number;
}): Record<string, string> {
  return {
    mode: 'subscription',
    ...placesPage(input),
    'line_items[0][price]': input.price,
    'line_items[0][quantity]': String(input.places),
  };
}

/**
 * Stripe's fields for the page more places are paid for on: one payment, at
 * exactly the price the dashboard showed, saying what it's for. Stripe
 * emails a receipt for it, as it does an invoice for each year.
 */
export function morePlacesFields(input: {
  readonly customer: string;
  readonly add: number;
  readonly pence: number;
  readonly end: number;
  readonly email: string | null;
  readonly site: string;
  readonly now: number;
}): Record<string, string> {
  const what = `PrePenny: ${input.add} more ${input.add === 1 ? 'place' : 'places'}, until ${ukDate(input.end)}`;
  return {
    mode: 'payment',
    ...placesPage(input),
    'line_items[0][price_data][currency]': 'gbp',
    'line_items[0][price_data][product_data][name]': what,
    'line_items[0][price_data][unit_amount]': String(input.pence),
    'line_items[0][quantity]': '1',
    'payment_intent_data[description]': what,
    ...(input.email === null ? {} : { 'payment_intent_data[receipt_email]': input.email }),
  };
}

// ---------------------------------------------------------------------------
// Talking to Stripe.

/** Fields in Stripe's form encoding. */
export function formOf(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

/** Stripe's own time of an answer, from its Date header, in seconds, or null. */
export function stripeTime(dateHeader: string | null): number | null {
  if (dateHeader === null) return null;
  const ms = Date.parse(dateHeader);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

// ---------------------------------------------------------------------------
// Messages from Stripe: the signature (brief 8.7 test 8, D767).

const encoder = new TextEncoder();

async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text)));
  return Array.from(signed, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The same in time whatever they hold, so how long it takes tells nothing. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let differ = 0;
  for (let i = 0; i < a.length; i += 1) differ |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return differ === 0;
}

/** A Stripe-Signature header for a message, as Stripe makes it: for the tests and the stand-in. */
export async function signatureFor(body: string, secret: string, at: number): Promise<string> {
  return `t=${at},v1=${await hmacHex(secret, `${at}.${body}`)}`;
}

export type Signature = 'ok' | 'missing' | 'wrong' | 'too-old';

/**
 * Checks a message is from Stripe: signed with this endpoint's secret, over
 * exactly the words received, and sent within the last 300 seconds.
 */
export async function checkSignature(
  body: string,
  header: string | null,
  secret: string,
  now: number,
): Promise<Signature> {
  if (header === null || header.length > 2000) return 'missing';
  let at: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [name, value] = part.split('=', 2);
    if (name === 't' && value !== undefined && /^\d{1,12}$/.test(value)) at = Number(value);
    if (name === 'v1' && value !== undefined && /^[0-9a-f]{64}$/.test(value))
      signatures.push(value);
  }
  if (at === null || signatures.length === 0) return 'missing';
  const expected = await hmacHex(secret, `${at}.${body}`);
  if (!signatures.some((one) => sameText(one, expected))) return 'wrong';
  if (Math.abs(now - at) > SIGNATURE_TOLERANCE) return 'too-old';
  return 'ok';
}

/** The parts of a message the database needs, or null when it isn't one. */
export function eventOf(body: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const event = parsed as Record<string, unknown>;
    return typeof event.id === 'string' && typeof event.type === 'string' ? event : null;
  } catch {
    return null;
  }
}

/**
 * Which of Stripe's customers to use, once PrePenny has been asked to keep
 * the one just made, and whether to forget that one (D885). With no answer
 * it's asked once more: it may be kept all the same, so it's never forgotten
 * without knowing another was. Trying again gets the same one from Stripe,
 * or finds it kept.
 */
export async function customerKept(
  made: string,
  keep: () => Promise<unknown>,
): Promise<{ readonly use: string | null; readonly forget: boolean }> {
  const ask = () => keep().catch(() => null) as Promise<{ customer?: unknown } | null>;
  const kept = ((await ask()) ?? (await ask()))?.customer;
  return typeof kept === 'string'
    ? { use: kept, forget: kept !== made }
    : { use: null, forget: false };
}
