// PrePenny's billing function (steps 5b and 5c, brief 4.17, D760 to D772
// and D818 to D826): the only part of PrePenny that talks to Stripe. Payments happen on Stripe's own
// Checkout page and customer portal; no Stripe script runs on any PrePenny
// screen, and PrePenny never sees a card.
//
// - From a signed-in phone, with the person's own sign-in: `checkout` (a
//   Checkout page for Solo, Couple or Founders, monthly or yearly, paid on a
//   chosen day of the month; for Founders, one of the 500 places is held
//   while the page is open), `portal` (Stripe's customer portal, to update a
//   card, see receipts or change plan), `cancel` and `keep` (cancelling at
//   the end of what's paid for, and changing their mind), `day` (a new day
//   of the month, with what it adds to the next payment; with `preview`,
//   only what it would do), and `afford` ("Can't afford it this month": the
//   next payment a month later, or a payment that didn't go through let go
//   of). The database decides who's asking (billing_facts), as for every
//   step the phone takes.
// - From Stripe: a message about a subscription, with Stripe's signature,
//   checked here with the endpoint's secret before the database hears it
//   (stripe_event), which keeps each message by its id so the same one twice
//   changes nothing (brief 8.7 test 8).
// - From the database: `jobs`: forgetting a deleted account's Stripe
//   customer, which ends its subscription in Stripe straight away (D769);
//   asking Stripe how a founders' Checkout page ended, to give its place back
//   or keep it (D819); and giving a free month from a friend or support
//   (D820), after checking a friend and the person who referred them didn't
//   pay with the same card (D823). Stripe says only whether two cards are the
//   same, by its fingerprints; nothing about a card is kept or sent on.
//
// Test mode only (D760): a key that isn't a test key is refused, and so is a
// message from live mode. Nothing about a plan ever goes to Stripe: a
// customer is made with the sign-in email only, for receipts, and a
// subscription names only its price. Nothing is written to the log.
//
// The rules are in ./rules.ts, tested with Node (scripts/billing-function.test.ts).

import {
  AFFORD_WITHIN,
  checkoutFields,
  checkSignature,
  dayChange,
  eventOf,
  type FreeMonth,
  fingerprintsOf,
  firstPayment,
  formOf,
  freeMonth,
  isEvery,
  isKind,
  isPayDay,
  isTestKey,
  isWebhookSecret,
  STRIPE_API,
  STRIPE_VERSION,
  sharedCard,
  stripeTime,
} from './rules.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, apikey, content-type, x-client-info, x-prepenny-version',
  'Access-Control-Max-Age': '86400',
};

/** How long a call to Stripe or the database may take. */
const ANSWER_WITHIN_MS = 15_000;
/** The largest request read: Stripe's messages are well under this. */
const MOST_BYTES = 512 * 1024;

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const problem = (status: number, code: string) => answer(status, { problem: code });

/** The project's secret key: one of the new keys if there are any, or the older service key. */
function secretKey(): string | null {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys !== undefined && keys !== '') {
    try {
      const parsed = JSON.parse(keys) as Record<string, unknown>;
      const first = parsed.default ?? Object.values(parsed)[0];
      if (typeof first === 'string' && first !== '') return first;
    } catch {
      // Not as expected: the older key below.
    }
  }
  const older = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  return older === undefined || older === '' ? null : older;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

interface Keys {
  readonly secretKey: string;
  readonly webhookSecret: string;
  readonly api: string;
}

/**
 * The database's steps, with Supabase's own secret key. A step it refuses
 * throws its reason, such as "founders-full", for the phone to be told.
 */
function database(url: string, key: string) {
  const headers: Record<string, string> = {
    apikey: key,
    ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }),
    'Content-Type': 'application/json',
  };
  return async (name: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const message = (body as { message?: unknown } | null)?.message;
      throw new Error(
        typeof message === 'string' && /^[a-z][a-z-]{1,40}$/.test(message) ? message : 'database',
      );
    }
    return body;
  };
}

/** Stripe's test keys from the Vault, or null when they aren't set yet. */
async function keysFrom(rpc: ReturnType<typeof database>): Promise<Keys | null> {
  const found = (await rpc('billing_keys')) as {
    secret_key?: unknown;
    webhook_secret?: unknown;
    api?: unknown;
  } | null;
  if (found === null || !isTestKey(found.secret_key) || !isWebhookSecret(found.webhook_secret)) {
    return null;
  }
  const api =
    typeof found.api === 'string' && /^http:\/\/[a-z0-9.-]+:\d{2,5}$/.test(found.api)
      ? found.api
      : STRIPE_API;
  return { secretKey: found.secret_key, webhookSecret: found.webhook_secret, api };
}

interface Stripe {
  readonly ok: boolean;
  readonly status: number;
  readonly body: Record<string, unknown>;
  readonly at: number | null;
}

type Call = ReturnType<typeof stripe>;
type Rpc = ReturnType<typeof database>;

const reason = (error: unknown) => (error instanceof Error ? error.message : 'database');

/** One request to Stripe's API, in test mode, with the pinned version. */
function stripe(keys: Keys) {
  return async (
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    fields: Record<string, string> = {},
    idempotency?: string,
  ): Promise<Stripe> => {
    const response = await fetch(`${keys.api}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${keys.secretKey}`,
        'Stripe-Version': STRIPE_VERSION,
        ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...(idempotency === undefined ? {} : { 'Idempotency-Key': idempotency }),
      },
      ...(method === 'POST' ? { body: formOf(fields) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
    });
    const body = ((await response.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    return {
      ok: response.ok,
      status: response.status,
      body,
      at: stripeTime(response.headers.get('date')),
    };
  };
}

// ---------------------------------------------------------------------------
// Stripe's messages.

async function fromStripe(request: Request, rpc: ReturnType<typeof database>): Promise<Response> {
  const body = await request.text();
  if (body.length > MOST_BYTES) return problem(400, 'too-big');
  const keys = await keysFrom(rpc);
  if (keys === null) return problem(503, 'not-set-up');
  const signature = await checkSignature(
    body,
    request.headers.get('stripe-signature'),
    keys.webhookSecret,
    nowSeconds(),
  );
  if (signature !== 'ok') return problem(400, `signature-${signature}`);
  const event = eventOf(body);
  if (event === null) return problem(400, 'bad-event');
  try {
    const result = (await rpc('stripe_event', { event })) as { result?: unknown } | null;
    return answer(200, { received: true, result: result?.result ?? null });
  } catch {
    // Stripe sends it again later.
    return problem(503, 'server');
  }
}

// ---------------------------------------------------------------------------
// The database's own work.

interface MonthJob {
  readonly id: string;
  readonly why: string;
  readonly state: 'waiting' | 'giving';
  readonly how: 'move' | 'let-go' | null;
  readonly moved_from: number | null;
  readonly moved_to: number | null;
  readonly target: {
    readonly id: string;
    readonly status: string;
    readonly period_start: number | null;
    readonly period_end: number | null;
    readonly ends_at: number | null;
    readonly trial_end: number | null;
  } | null;
  /** For a month from a friend: the friend's Stripe customer, then the referrer's. */
  readonly compare: readonly (string | null)[] | null;
}

interface Job {
  readonly id: number;
  readonly job: string;
  readonly customer: string | null;
  readonly place: number | null;
  readonly session: string | null;
  readonly free_month: MonthJob | null;
}

const isCustomer = (value: unknown): value is string =>
  typeof value === 'string' && /^cus_[A-Za-z0-9_]{1,100}$/.test(value);
const isSession = (value: unknown): value is string =>
  typeof value === 'string' && /^cs_[A-Za-z0-9_]{1,200}$/.test(value);
const isSubscription = (value: unknown): value is string =>
  typeof value === 'string' && /^sub_[A-Za-z0-9_]{1,100}$/.test(value);

/** The subscription a Checkout page made, as its id, whether or not Stripe expanded it. */
function subscriptionOf(page: Record<string, unknown>): string | null {
  const sub = page.subscription;
  const id = typeof sub === 'object' && sub !== null ? (sub as { id?: unknown }).id : sub;
  return isSubscription(id) ? id : null;
}

/**
 * Closes a Checkout page, so a founders' place isn't held by two (D819).
 * Answers "paid" with its subscription when it was paid first.
 */
async function closePage(
  call: Call,
  session: string,
): Promise<{
  readonly status: 'closed' | 'paid' | 'unknown';
  readonly subscription: string | null;
}> {
  const closed = await call('POST', `/v1/checkout/sessions/${session}/expire`).catch(() => null);
  if (closed?.ok) return { status: 'closed', subscription: null };
  const found = await call('GET', `/v1/checkout/sessions/${session}`).catch(() => null);
  if (!found?.ok) return { status: 'unknown', subscription: null };
  if (found.body.status === 'expired') return { status: 'closed', subscription: null };
  if (found.body.status === 'complete') {
    return { status: 'paid', subscription: subscriptionOf(found.body) };
  }
  return { status: 'unknown', subscription: null };
}

/** A founders' place whose Checkout page has closed: given back, or kept for its subscription (D819). */
async function checkPlace(call: Call, rpc: Rpc, job: Job): Promise<boolean> {
  if (job.place === null || !isSession(job.session)) {
    await rpc('billing_job_done', { job_id: job.id, done: true });
    return true;
  }
  const found = await call('GET', `/v1/checkout/sessions/${job.session}`).catch(() => null);
  if (!found?.ok) {
    await rpc('billing_job_done', { job_id: job.id, done: false });
    return false;
  }
  let status = found.body.status;
  // Still open past its time: closed now, so the place can go to someone else.
  if (status === 'open') {
    const closed = await closePage(call, job.session);
    status =
      closed.status === 'closed' ? 'expired' : closed.status === 'paid' ? 'complete' : 'open';
  }
  await rpc('billing_place_checked', {
    place: job.place,
    session: job.session,
    status: typeof status === 'string' ? status : 'open',
    subscription: subscriptionOf(found.body),
  });
  return true;
}

/** Every card a customer has saved or paid with, by Stripe's fingerprints, or null if Stripe couldn't say. */
async function cardsOf(call: Call, customer: string): Promise<string[] | null> {
  const saved = await call(
    'GET',
    `/v1/customers/${customer}/payment_methods?type=card&limit=100`,
  ).catch(() => null);
  const paid = await call('GET', `/v1/charges?customer=${customer}&limit=100`).catch(() => null);
  if (!saved?.ok || !paid?.ok) return null;
  return [...fingerprintsOf(saved.body), ...fingerprintsOf(paid.body)];
}

/**
 * Gives a free month in Stripe (D820), as noted first in the database, and
 * says how it went: "given", with Stripe's answer saved; "failed" when
 * Stripe said no; or "unknown" when Stripe couldn't be reached, so it stays
 * noted as being given and the next tick asks again, exactly the same.
 */
async function giveMonth(
  call: Call,
  rpc: Rpc,
  month: string,
  subscription: string,
  plan: Extract<FreeMonth, { ok: true }>,
): Promise<'given' | 'failed' | 'unknown'> {
  let answered: Stripe | null;
  if (plan.how === 'move') {
    // As a new day of the month does (D764): free days to the new date,
    // which becomes the day it's paid on, with nothing added or taken back.
    // The same key each time, so asking twice moves it once.
    answered = await call(
      'POST',
      `/v1/subscriptions/${subscription}`,
      { trial_end: String(plan.to), proration_behavior: 'none' },
      `prepenny-free-month-${month}`,
    ).catch(() => null);
  } else {
    // The payment that didn't go through is voided: it can't be taken now,
    // and the subscription is as its last payment left it (Stripe: "Voided
    // invoices don't affect subscription status ... Stripe determines the
    // status from the most recent non-voided invoice").
    const open = await call(
      'GET',
      `/v1/invoices?subscription=${subscription}&status=open&limit=100`,
    ).catch(() => null);
    if (open === null) return 'unknown';
    if (!open.ok) return 'failed';
    const ids = (Array.isArray(open.body.data) ? (open.body.data as { id?: unknown }[]) : [])
      .map((one) => one.id)
      .filter((id): id is string => typeof id === 'string' && /^in_[A-Za-z0-9_]{1,100}$/.test(id));
    for (const id of ids) {
      const voided = await call('POST', `/v1/invoices/${id}/void`).catch(() => null);
      if (voided === null) return 'unknown';
      if (!voided.ok) return 'failed';
    }
    answered = await call('GET', `/v1/subscriptions/${subscription}`).catch(() => null);
    // The payment was let go of; Stripe's message about the subscription comes anyway.
    if (answered === null || !answered.ok) {
      await rpc('billing_free_month_done', { free_month: month, result: 'given' });
      return 'given';
    }
  }
  if (answered === null) return 'unknown';
  if (!answered.ok || typeof answered.body.id !== 'string') return 'failed';
  await rpc('billing_free_month_done', {
    free_month: month,
    result: 'given',
    sub: answered.body,
    stamp: answered.at ?? nowSeconds(),
  });
  return 'given';
}

/** A free month from a friend or support, or one left part-way (D820, D823). */
async function monthJob(call: Call, rpc: Rpc, job: Job): Promise<boolean> {
  const month = job.free_month;
  if (month === null) {
    // Given or refused already: nothing to do.
    await rpc('billing_job_done', { job_id: job.id, done: true });
    return true;
  }
  const done = (result: string) => rpc('billing_free_month_done', { free_month: month.id, result });
  const target = month.target;
  if (target === null) {
    await done('waiting');
    return true;
  }
  // A friend and the person who referred them paid with the same card: neither month.
  const [friend, referrer] = month.compare ?? [];
  if (isCustomer(friend) && isCustomer(referrer)) {
    const friendCards = await cardsOf(call, friend);
    const referrerCards = await cardsOf(call, referrer);
    if (friendCards === null || referrerCards === null) {
      await done('failed');
      return false;
    }
    if (sharedCard(friendCards, referrerCards)) {
      await done('refused');
      return true;
    }
  }
  let plan: Extract<FreeMonth, { ok: true }>;
  if (
    month.state === 'giving' &&
    month.how !== null &&
    month.moved_from !== null &&
    month.moved_to !== null
  ) {
    plan = { ok: true, how: month.how, from: month.moved_from, to: month.moved_to };
  } else {
    const worked = freeMonth(
      {
        status: target.status,
        periodStart: target.period_start,
        periodEnd: target.period_end,
        trialEnd: target.trial_end,
        endsAt: target.ends_at,
      },
      nowSeconds(),
      null,
    );
    if (!worked.ok) {
      await done('waiting');
      return true;
    }
    const started = (await rpc('billing_free_month_start', {
      free_month: month.id,
      subscription: target.id,
      how: worked.how,
      moved_from: worked.from,
      moved_to: worked.to,
    })) as { started?: unknown };
    if (started.started !== true) return false;
    plan = worked;
  }
  const given = await giveMonth(call, rpc, month.id, target.id, plan);
  if (given === 'failed') await done('failed');
  return given === 'given';
}

async function jobs(rpc: ReturnType<typeof database>, tick: string | null): Promise<Response> {
  // Only the database starts this, with its own tick: billing_jobs refuses any other.
  if (tick === null || !/^[0-9a-f]{64}$/.test(tick)) return problem(401, 'not-allowed');
  let waiting: Job[];
  try {
    waiting = (await rpc('billing_jobs', { tick })) as typeof waiting;
  } catch {
    return problem(401, 'not-allowed');
  }
  if (waiting.length === 0) return answer(200, { done: 0 });
  const keys = await keysFrom(rpc);
  if (keys === null) return problem(503, 'not-set-up');
  const call = stripe(keys);
  let done = 0;
  for (const job of waiting) {
    try {
      if (job.job === 'founders-place') {
        if (await checkPlace(call, rpc, job)) done += 1;
        continue;
      }
      if (job.job === 'free-month') {
        if (await monthJob(call, rpc, job)) done += 1;
        continue;
      }
      if (job.job !== 'forget-customer' || !isCustomer(job.customer)) continue;
      // Forgetting a customer in Stripe ends their subscriptions there at once.
      // One Stripe has forgotten already answers 404: done just the same.
      const forgotten = await call('DELETE', `/v1/customers/${job.customer}`).catch(() => null);
      const ok = forgotten !== null && (forgotten.ok || forgotten.status === 404);
      await rpc('billing_job_done', { job_id: job.id, done: ok });
      if (ok) done += 1;
    } catch {
      // One job that couldn't be done waits for the next tick; the rest go on.
    }
  }
  return answer(200, { done });
}

// ---------------------------------------------------------------------------
// The person's own requests, from their phone.

interface Facts {
  readonly person: string;
  readonly email: string | null;
  readonly customer: string | null;
  readonly trial_ends_at: string | null;
  readonly own: {
    readonly id: string;
    readonly kind: string;
    readonly every: string;
    readonly status: string;
    readonly pence: number;
    readonly period_start: number | null;
    readonly period_end: number | null;
    readonly ends_at: number | null;
    readonly trial_end: number | null;
    readonly extra_pence: number;
  } | null;
  readonly prices: readonly { kind: string; every: string; pence: number; price: string }[];
  readonly portal: string | null;
  readonly founders_portal: string | null;
  /** The person's founders' place, if they've had one (D819). */
  readonly place: {
    readonly place: number;
    readonly state: 'held' | 'taken';
    readonly session: string | null;
    readonly lost: boolean;
  } | null;
  readonly site: string | null;
  readonly now: number;
}

/** The person's facts, asked as the person, so the database checks their sign-in and version. */
async function factsOf(request: Request, url: string): Promise<Facts | Response> {
  const authorization = request.headers.get('authorization');
  const apikey = request.headers.get('apikey');
  if (authorization === null || apikey === null) return problem(401, 'not-allowed');
  const response = await fetch(`${url}/rest/v1/rpc/billing_facts`, {
    method: 'POST',
    headers: {
      apikey,
      Authorization: authorization,
      'Content-Type': 'application/json',
      'x-prepenny-version': request.headers.get('x-prepenny-version') ?? '',
    },
    body: '{}',
    signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
  });
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const message = body?.message;
    if (message === 'update-needed' || message === 'server-behind') return problem(409, message);
    return problem(response.status === 503 ? 503 : 401, 'not-allowed');
  }
  return body as unknown as Facts;
}

const seconds = (text: string | null): number | null => {
  if (text === null) return null;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
};

/**
 * The subscription Stripe answered with, saved at once, so the phone shows it
 * straight away; tried twice. Stripe's message about the same change comes
 * too, so a save that can't be made is only a little later on the phone.
 */
async function saveAnswer(
  rpc: ReturnType<typeof database>,
  sub: Record<string, unknown>,
  at: number | null,
  extraPence?: number,
) {
  const args = { sub, stamp: at ?? nowSeconds(), extra_pence: extraPence ?? null };
  try {
    await rpc('billing_subscription', args);
  } catch {
    await rpc('billing_subscription', args).catch(() => null);
  }
}

/** Removes what a new day added, still waiting in Stripe for the next payment. */
async function forgetExtras(call: ReturnType<typeof stripe>, customer: string) {
  const waiting = await call(
    'GET',
    `/v1/invoiceitems?customer=${customer}&pending=true&limit=100`,
  ).catch(() => null);
  const items = Array.isArray(waiting?.body.data) ? (waiting.body.data as { id?: unknown }[]) : [];
  for (const item of items) {
    if (typeof item.id === 'string' && /^ii_[A-Za-z0-9_]{1,100}$/.test(item.id)) {
      await call('DELETE', `/v1/invoiceitems/${item.id}`).catch(() => null);
    }
  }
}

async function forPerson(
  request: Request,
  asked: Record<string, unknown>,
  url: string,
  rpc: ReturnType<typeof database>,
): Promise<Response> {
  const facts = await factsOf(request, url);
  if (facts instanceof Response) return facts;
  const keys = await keysFrom(rpc);
  if (keys === null || facts.site === null) return problem(503, 'not-set-up');
  const call = stripe(keys);
  const now = facts.now;
  const own = facts.own;

  switch (asked.ask) {
    case 'checkout': {
      if (own !== null) return problem(409, 'already');
      if (!isKind(asked.kind) || !isEvery(asked.every) || !isPayDay(asked.day)) {
        return problem(400, 'bad-choice');
      }
      const founders = asked.kind === 'founders';
      const price = facts.prices.find(
        (one) => one.kind === asked.kind && one.every === asked.every,
      );
      if (price === undefined)
        return problem(founders ? 409 : 503, founders ? 'founders-full' : 'not-set-up');
      const place = facts.place;
      if (founders && place !== null && (place.lost || place.state === 'taken')) {
        return problem(409, 'founders-gone');
      }
      const first = firstPayment(now, seconds(facts.trial_ends_at), asked.day);
      // A place held for an earlier founders' page: that page is closed
      // first, so only one page can ever be paid for each place (D819).
      if (place !== null && place.state === 'held' && isSession(place.session)) {
        const closed = await closePage(call, place.session);
        if (closed.status === 'paid') {
          await rpc('billing_place_checked', {
            place: place.place,
            session: place.session,
            status: 'complete',
            subscription: closed.subscription,
          }).catch(() => null);
          return problem(409, 'already');
        }
        if (closed.status === 'unknown') return problem(502, 'stripe');
        // Another plan chosen: the place goes back for someone else.
        if (!founders) {
          await rpc('billing_release_place', { person: facts.person, session: place.session });
        }
      }
      // One of the 500, held while the page is open (D819).
      if (founders) {
        try {
          await rpc('billing_hold_place', { person: facts.person });
        } catch (error) {
          const why = reason(error);
          if (why === 'founders-full' || why === 'founders-gone') return problem(409, why);
          return problem(503, 'server');
        }
      }
      const letGo = async () => {
        if (founders)
          await rpc('billing_release_place', { person: facts.person }).catch(() => null);
      };
      let customer = facts.customer;
      if (customer === null) {
        // Only the sign-in email, for Stripe's receipts: nothing about the
        // plan, and nothing PrePenny could be found by. The same person
        // asking twice at once gets the same customer from Stripe.
        const made = await call(
          'POST',
          '/v1/customers',
          {
            ...(facts.email === null ? {} : { email: facts.email }),
            'preferred_locales[0]': 'en-GB',
          },
          `prepenny-customer-${facts.person}`,
        );
        if (!made.ok || typeof made.body.id !== 'string') {
          await letGo();
          return problem(502, 'stripe');
        }
        const madeId = made.body.id;
        let kept: unknown = null;
        try {
          kept = (
            (await rpc('billing_customer', { person: facts.person, customer: madeId })) as {
              customer?: unknown;
            }
          ).customer;
        } catch {
          kept = null;
        }
        // A customer PrePenny couldn't note, or one made beside another at
        // the same moment, is forgotten in Stripe at once, so nothing of the
        // person's is left there that deleting their account wouldn't reach.
        if (kept !== madeId) await call('DELETE', `/v1/customers/${madeId}`).catch(() => null);
        if (typeof kept !== 'string') {
          await letGo();
          return problem(503, 'server');
        }
        customer = kept;
      }
      const page = await call(
        'POST',
        '/v1/checkout/sessions',
        checkoutFields({ customer, price: price.price, site: facts.site, first, now }),
      ).catch(() => null);
      if (page === null || !page.ok || typeof page.body.url !== 'string') {
        await letGo();
        return problem(502, 'stripe');
      }
      if (founders) {
        // The page's id, kept with the place, to ask Stripe how it ended. A
        // place that can't be noted isn't held by a page nobody can check.
        const session = page.body.id;
        const noted = isSession(session)
          ? await rpc('billing_place_session', { person: facts.person, session }).catch(() => null)
          : null;
        if ((noted as { saved?: unknown } | null)?.saved !== true) {
          if (isSession(session)) await closePage(call, session);
          await letGo();
          return problem(503, 'server');
        }
      }
      return answer(200, { url: page.body.url });
    }

    case 'portal': {
      if (facts.customer === null) return problem(409, 'no-customer');
      const page = await call('POST', '/v1/billing_portal/sessions', {
        customer: facts.customer,
        return_url: `${facts.site}/app/subscription/?back=portal`,
        // A founder's own settings: their price, or Couple, which gives it up (D818).
        ...(own?.kind === 'founders' && facts.founders_portal !== null
          ? { configuration: facts.founders_portal }
          : facts.portal === null
            ? {}
            : { configuration: facts.portal }),
      });
      if (!page.ok || typeof page.body.url !== 'string') return problem(502, 'stripe');
      return answer(200, { url: page.body.url });
    }

    case 'cancel': {
      if (own === null) return problem(409, 'no-subscription');
      // After a payment that didn't go through, it stops now: Stripe then
      // stops trying to take it ("upon subscription cancellation, Stripe stops
      // automatic collection of all finalized invoices for the customer").
      // Otherwise it stops at the end of what's paid for.
      const changed =
        own.status === 'past_due'
          ? await call('DELETE', `/v1/subscriptions/${own.id}`)
          : await call('POST', `/v1/subscriptions/${own.id}`, { cancel_at_period_end: 'true' });
      if (!changed.ok || typeof changed.body.id !== 'string') return problem(502, 'stripe');
      // What a new day would have added is never charged now: Stripe would
      // otherwise keep it, to bill on another invoice some day (D764).
      if (own.extra_pence > 0 && facts.customer !== null) {
        await forgetExtras(call, facts.customer);
      }
      await saveAnswer(rpc, changed.body, changed.at, 0);
      return answer(200, { done: true, now: own.status === 'past_due' });
    }

    case 'keep': {
      if (own === null) return problem(409, 'no-subscription');
      const changed = await call('POST', `/v1/subscriptions/${own.id}`, {
        cancel_at_period_end: 'false',
      });
      if (!changed.ok || typeof changed.body.id !== 'string') return problem(502, 'stripe');
      await saveAnswer(rpc, changed.body, changed.at);
      return answer(200, { done: true });
    }

    case 'day': {
      if (own === null) return problem(409, 'no-subscription');
      if (!isPayDay(asked.day)) return problem(400, 'bad-choice');
      if (!isEvery(own.every)) return problem(503, 'server');
      const change = dayChange(
        {
          status: own.status,
          every: own.every,
          pence: own.pence,
          periodEnd: own.period_end,
          endsAt: own.ends_at,
          trialEnd: own.trial_end,
          extraPence: own.extra_pence,
        },
        asked.day,
        now,
        seconds(facts.trial_ends_at),
      );
      if (!change.ok) return problem(409, change.why);
      if (asked.preview === true) return answer(200, { change });
      // The payment moves first, then the days in between go on to it. If
      // they can't, the payment moves back, so nobody is charged for days
      // they weren't given, and nothing is half done.
      const moved = await call('POST', `/v1/subscriptions/${own.id}`, {
        trial_end: String(change.to),
        proration_behavior: 'none',
      });
      if (!moved.ok || typeof moved.body.id !== 'string') return problem(502, 'stripe');
      if (change.extraPence > 0) {
        const extra =
          facts.customer === null
            ? null
            : await call('POST', '/v1/invoiceitems', {
                customer: facts.customer,
                subscription: own.id,
                amount: String(change.extraPence),
                currency: 'gbp',
                description: `${change.days} days to your new payment day`,
              }).catch(() => null);
        if (!extra?.ok) {
          const back = await call('POST', `/v1/subscriptions/${own.id}`, {
            trial_end: String(change.from),
            proration_behavior: 'none',
          }).catch(() => null);
          if (back?.ok) await saveAnswer(rpc, back.body, back.at, own.extra_pence);
          return problem(502, 'stripe');
        }
      }
      // What an earlier change of day added, still to be paid, goes on with it.
      await saveAnswer(rpc, moved.body, moved.at, own.extra_pence + change.extraPence);
      return answer(200, { done: true, change });
    }

    case 'afford': {
      // "Can't afford it this month" (D821): no question asked.
      if (own === null) return problem(409, 'afford-not-now');
      const plan = freeMonth(
        {
          status: own.status,
          periodStart: own.period_start,
          periodEnd: own.period_end,
          trialEnd: own.trial_end,
          endsAt: own.ends_at,
        },
        now,
        AFFORD_WITHIN,
      );
      if (!plan.ok) return problem(409, 'afford-not-now');
      let month: string;
      try {
        // Noted first, with exactly what Stripe will be asked: two taps at
        // once can't make a fourth, and a second try asks the same.
        month = (
          (await rpc('billing_afford', {
            person: facts.person,
            subscription: own.id,
            how: plan.how,
            moved_from: plan.from,
            moved_to: plan.to,
          })) as { free_month: string }
        ).free_month;
      } catch (error) {
        const why = reason(error);
        if (why === 'afford-used-up' || why === 'afford-not-now') return problem(409, why);
        return problem(503, 'server');
      }
      const given = await giveMonth(call, rpc, month, own.id, plan);
      if (given === 'failed') {
        await rpc('billing_free_month_done', { free_month: month, result: 'failed' }).catch(
          () => null,
        );
        return problem(502, 'stripe');
      }
      // Not heard back from Stripe: the next tick asks again, exactly the same.
      if (given === 'unknown') return problem(502, 'stripe');
      return answer(200, { done: true, how: plan.how, from: plan.from, to: plan.to });
    }

    default:
      return problem(400, 'bad-choice');
  }
}

// ---------------------------------------------------------------------------

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return problem(405, 'server');
  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  if (url === undefined || key === null) return problem(503, 'server');
  const rpc = database(url, key);
  if (Number(request.headers.get('content-length') ?? '0') > MOST_BYTES) {
    return problem(400, 'too-big');
  }
  try {
    if (request.headers.has('stripe-signature')) return await fromStripe(request, rpc);
    const text = await request.text();
    if (text.length > 2000) return problem(400, 'bad-choice');
    let asked: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return problem(400, 'bad-choice');
      }
      asked = parsed as Record<string, unknown>;
    } catch {
      return problem(400, 'bad-choice');
    }
    if (asked.jobs === true) return await jobs(rpc, request.headers.get('x-prepenny-tick'));
    return await forPerson(request, asked, url, rpc);
  } catch {
    return problem(503, 'server');
  }
});
