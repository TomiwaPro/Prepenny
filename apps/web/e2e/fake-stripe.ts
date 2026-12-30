// A stand-in for Stripe, for the end-to-end tests only (steps 5b to 5d,
// D770): no network to Stripe is ever needed. Run by Playwright before the tests
// (playwright.config.ts), on port 4177 of the building computer, where the
// local Supabase's billing function reaches it as host.docker.internal
// (supabase/seed.sql), with the made-up key the seed gives it.
//
// - As Stripe's API, as far as the billing function uses it: customers,
//   Checkout pages (open, paid or expired), the customer portal,
//   subscriptions read and changed, invoice items, invoices (paid, failed
//   and voided), cards by Stripe's fingerprints, and customers forgotten.
//   A request Stripe's reference refuses is refused here too, in Stripe's
//   words (scripts/stripe-reference.ts, D781).
// - In place of Stripe's own Checkout page and portal: a plain test page,
//   "Pay (test)" or "Go back without paying". Paying makes a subscription,
//   and, as Stripe does, sends the billing function a signed message about
//   it, then goes back to PrePenny's page. Every change through the API
//   sends its message too.
// - For the tests: what it was asked (GET /_test/asked), its subscriptions
//   (GET /_test/subscription/:id), and each message sent again, exactly as
//   it was (POST /_test/send-again), or a new one (POST /_test/send); a
//   payment taken or failed (POST /_test/renew), a Checkout page reaching
//   its time (POST /_test/expire-page), and a customer's card
//   (POST /_test/card), to pay two accounts with the same one; and a
//   customer's messages kept back (POST /_test/hold), as when they're late.
//
// Its messages are signed with the local webhook secret, as Stripe signs
// them, so the billing function checks them exactly as it checks Stripe's.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { refusal } from '../../../scripts/stripe-reference.ts';
import { signatureFor } from '../../../supabase/functions/billing/rules.ts';

export const FAKE_STRIPE_PORT = 4177;
export const FAKE_STRIPE = `http://127.0.0.1:${FAKE_STRIPE_PORT}`;
const KEY = 'sk_test_localonly0000000000';
const WEBHOOK_SECRET = 'whsec_localonly0000000000';
const BILLING_FUNCTION = 'http://127.0.0.1:24321/functions/v1/billing';

/** The local prices, as seed.sql gives them. */
const PRICES: Record<string, { pence: number; interval: 'month' | 'year'; lookup: string }> = {
  price_local_solo_month: { pence: 299, interval: 'month', lookup: 'prepenny_solo_month' },
  price_local_solo_year: { pence: 2499, interval: 'year', lookup: 'prepenny_solo_year' },
  price_local_couple_month: { pence: 449, interval: 'month', lookup: 'prepenny_couple_month' },
  price_local_couple_year: { pence: 3499, interval: 'year', lookup: 'prepenny_couple_year' },
  price_local_founders_month: { pence: 199, interval: 'month', lookup: 'prepenny_founders_month' },
  // An organisation's place, for a year (step 5d).
  price_local_place_year: { pence: 1800, interval: 'year', lookup: 'prepenny_places_year' },
  price_local_founders_year: { pence: 1499, interval: 'year', lookup: 'prepenny_founders_year' },
};

type Fields = Record<string, string>;

interface Subscription {
  id: string;
  customer: string;
  price: string;
  /** 1 for a person's own; for an organisation, how many places. */
  quantity: number;
  status: string;
  periodStart: number;
  periodEnd: number;
  anchor: number;
  trialEnd: number | null;
  cancelAtPeriodEnd: boolean;
  endedAt: number | null;
}

const customers = new Map<
  string,
  {
    email: string | null;
    name: string | null;
    forgotten: boolean;
    card: string | null;
    paidWith: string[];
  }
>();
/** Customers whose messages are kept back, as when Stripe's are late. */
const held = new Set<string>();
/** Invoice items still to be billed, each with its customer. */
const items = new Map<string, { customer: string; amount: number }>();
const sessions = new Map<
  string,
  {
    customer: string;
    fields: Fields;
    status: 'open' | 'complete' | 'expired';
    subscription: string | null;
  }
>();
interface Invoice {
  id: string;
  customer: string;
  subscription: string;
  status: 'open' | 'paid' | 'void';
  amount: number;
}
const invoices = new Map<string, Invoice>();
const subscriptions = new Map<string, Subscription>();
const sent: { id: string; body: string }[] = [];
const asked: { method: string; path: string; fields: Fields; key: string | null }[] = [];
let count = 0;
const idempotent = new Map<string, unknown>();

const next = (prefix: string) => {
  count += 1;
  return `${prefix}_fake${Date.now().toString(36)}${count}`;
};
const now = () => Math.floor(Date.now() / 1000);

/** A month on, or a year on, from a moment, on the same day of the month. */
function after(from: number, interval: 'month' | 'year'): number {
  const date = new Date(from * 1000);
  if (interval === 'year') date.setUTCFullYear(date.getUTCFullYear() + 1);
  else date.setUTCMonth(date.getUTCMonth() + 1);
  return Math.floor(date.getTime() / 1000);
}

/** A subscription as Stripe's API (2026-11-18.endive) describes it. */
function asStripe(sub: Subscription): Record<string, unknown> {
  const price = PRICES[sub.price];
  return {
    id: sub.id,
    object: 'subscription',
    customer: sub.customer,
    status: sub.status,
    cancel_at_period_end: sub.cancelAtPeriodEnd,
    cancel_at: sub.cancelAtPeriodEnd ? sub.periodEnd : null,
    canceled_at: null,
    ended_at: sub.endedAt,
    trial_end: sub.trialEnd,
    billing_cycle_anchor: sub.anchor,
    livemode: false,
    // Stripe holds the card; it's mentioned here as it can be, and never kept.
    default_payment_method: 'pm_card_visa_never_kept',
    items: {
      data: [
        {
          id: `si_${sub.id.slice(4)}`,
          quantity: sub.quantity,
          current_period_start: sub.periodStart,
          current_period_end: sub.periodEnd,
          price: {
            id: sub.price,
            lookup_key: price?.lookup ?? null,
            unit_amount: price?.pence ?? null,
            currency: 'gbp',
            recurring: { interval: price?.interval ?? 'month' },
          },
        },
      ],
    },
  };
}

/** An invoice as Stripe's API (2026-11-18.endive) describes it. */
function invoiceAsStripe(invoice: Invoice): Record<string, unknown> {
  return {
    id: invoice.id,
    object: 'invoice',
    customer: invoice.customer,
    status: invoice.status,
    amount_due: invoice.amount,
    amount_paid: invoice.status === 'paid' ? invoice.amount : 0,
    currency: 'gbp',
    livemode: false,
    parent: {
      type: 'subscription_details',
      subscription_details: { subscription: invoice.subscription },
    },
  };
}

/**
 * A payment on a subscription, as Stripe takes it: paid with the customer's
 * card, then the invoice.paid message; or, failing, left open.
 */
async function bill(sub: Subscription, amount: number, paid: boolean): Promise<Invoice> {
  const invoice: Invoice = {
    id: next('in'),
    customer: sub.customer,
    subscription: sub.id,
    status: paid ? 'paid' : 'open',
    amount,
  };
  invoices.set(invoice.id, invoice);
  const customer = customers.get(sub.customer);
  if (paid && amount > 0 && customer?.card) customer.paidWith.push(customer.card);
  if (paid) await sendObject('invoice.paid', invoiceAsStripe(invoice));
  return invoice;
}

/** Sends the billing function a signed message, as Stripe does. */
async function send(type: string, sub: Subscription): Promise<string> {
  return sendObject(type, asStripe(sub));
}

async function sendObject(type: string, object: Record<string, unknown>): Promise<string> {
  const event = {
    id: next('evt'),
    object: 'event',
    type,
    created: now(),
    livemode: false,
    data: { object },
  };
  const body = JSON.stringify(event);
  sent.push({ id: event.id, body });
  if (!held.has(String(object.customer))) await deliver(body);
  return event.id;
}

async function deliver(body: string): Promise<{ status: number; answer: unknown }> {
  const response = await fetch(BILLING_FUNCTION, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Stripe-Signature': await signatureFor(body, WEBHOOK_SECRET, now()),
    },
    body,
  });
  return { status: response.status, answer: await response.json().catch(() => null) };
}

async function read(request: IncomingMessage): Promise<string> {
  let text = '';
  for await (const chunk of request) text += chunk;
  return text;
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

function page(response: ServerResponse, title: string, inner: string) {
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end(
    `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head><body><main><h1>${title}</h1>${inner}</main></body></html>`,
  );
}

const htmlText = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

async function api(request: IncomingMessage, response: ServerResponse, url: URL) {
  const text = await read(request);
  const fields = Object.fromEntries(new URLSearchParams(text));
  const key = request.headers.authorization?.replace(/^Bearer /, '') ?? null;
  asked.push({ method: request.method ?? '', path: url.pathname, fields, key });
  if (key !== KEY) {
    json(response, 401, { error: { message: 'Invalid API Key provided' } });
    return;
  }
  // What Stripe's reference refuses, refused here in Stripe's words. Requests
  // step 5b made before the reference was written aren't listed in it yet.
  const wrong = refusal(
    request.method ?? '',
    url.pathname,
    request.method === 'GET' ? url.searchParams.entries() : new URLSearchParams(text).entries(),
  );
  if (wrong !== null && !wrong.startsWith('Unrecognized request URL')) {
    json(response, 400, { error: { type: 'invalid_request_error', message: wrong } });
    return;
  }
  const again = request.headers['idempotency-key'];
  if (typeof again === 'string' && idempotent.has(again)) {
    json(response, 200, idempotent.get(again));
    return;
  }
  const answer = (body: unknown) => {
    if (typeof again === 'string') idempotent.set(again, body);
    json(response, 200, body);
  };
  const parts = url.pathname.split('/').filter((one) => one !== '');
  if (request.method === 'POST' && url.pathname === '/v1/customers') {
    const id = next('cus');
    customers.set(id, {
      email: fields.email ?? null,
      name: fields.name ?? null,
      forgotten: false,
      card: null,
      paidWith: [],
    });
    answer({ id, object: 'customer', email: fields.email ?? null });
    return;
  }
  if (request.method === 'DELETE' && parts[1] === 'customers' && parts[2] !== undefined) {
    const found = customers.get(parts[2]);
    if (found === undefined || found.forgotten) {
      json(response, 404, { error: { code: 'resource_missing' } });
      return;
    }
    found.forgotten = true;
    for (const sub of subscriptions.values()) {
      if (sub.customer === parts[2] && sub.endedAt === null) {
        sub.status = 'canceled';
        sub.endedAt = now();
        await send('customer.subscription.deleted', sub);
      }
    }
    answer({ id: parts[2], object: 'customer', deleted: true });
    return;
  }
  if (request.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
    const id = next('cs');
    sessions.set(id, {
      customer: fields.customer ?? '',
      fields,
      status: 'open',
      subscription: null,
    });
    answer({ id, object: 'checkout.session', status: 'open', url: `${FAKE_STRIPE}/pay/${id}` });
    return;
  }
  if (parts[1] === 'checkout' && parts[2] === 'sessions' && parts[3] !== undefined) {
    const found = sessions.get(parts[3]);
    if (found === undefined) {
      json(response, 404, { error: { code: 'resource_missing' } });
      return;
    }
    if (request.method === 'POST' && parts[4] === 'expire') {
      if (found.status !== 'open') {
        json(response, 400, {
          error: { message: `Only Checkout Sessions with a status in ["open"] can be expired.` },
        });
        return;
      }
      found.status = 'expired';
    }
    answer({
      id: parts[3],
      object: 'checkout.session',
      status: found.status,
      payment_status: found.status === 'complete' ? 'paid' : 'unpaid',
      subscription: found.subscription,
      url: found.status === 'open' ? `${FAKE_STRIPE}/pay/${parts[3]}` : null,
    });
    return;
  }
  if (request.method === 'GET' && parts[1] === 'subscriptions' && parts[2] !== undefined) {
    const sub = subscriptions.get(parts[2]);
    if (sub === undefined) {
      json(response, 404, { error: { code: 'resource_missing' } });
      return;
    }
    answer(asStripe(sub));
    return;
  }
  if (request.method === 'GET' && url.pathname === '/v1/invoices') {
    const subscription = url.searchParams.get('subscription');
    const status = url.searchParams.get('status');
    answer({
      object: 'list',
      has_more: false,
      data: [...invoices.values()]
        .filter(
          (one) => one.subscription === subscription && (status === null || one.status === status),
        )
        .map(invoiceAsStripe),
    });
    return;
  }
  if (request.method === 'POST' && parts[1] === 'invoices' && parts[3] === 'void') {
    const invoice = invoices.get(parts[2] ?? '');
    if (invoice === undefined || invoice.status !== 'open') {
      json(response, 400, { error: { message: 'You can only void an open invoice.' } });
      return;
    }
    invoice.status = 'void';
    // As Stripe: "Voided invoices don't affect subscription status ... Stripe
    // determines the status from the most recent non-voided invoice."
    const sub = subscriptions.get(invoice.subscription);
    const stillOpen = [...invoices.values()].some(
      (one) => one.subscription === invoice.subscription && one.status === 'open',
    );
    if (sub !== undefined && sub.status === 'past_due' && !stillOpen) {
      sub.status = 'active';
      await send('customer.subscription.updated', sub);
    }
    answer(invoiceAsStripe(invoice));
    return;
  }
  if (request.method === 'GET' && parts[1] === 'customers' && parts[3] === 'payment_methods') {
    const found = customers.get(parts[2] ?? '');
    answer({
      object: 'list',
      has_more: false,
      data:
        found?.card === null || found === undefined
          ? []
          : [
              {
                id: `pm_${parts[2]}`,
                object: 'payment_method',
                type: 'card',
                card: { fingerprint: found.card },
              },
            ],
    });
    return;
  }
  if (request.method === 'GET' && url.pathname === '/v1/charges') {
    const found = customers.get(url.searchParams.get('customer') ?? '');
    answer({
      object: 'list',
      has_more: false,
      data: (found?.paidWith ?? []).map((fingerprint, n) => ({
        id: `ch_${n}`,
        object: 'charge',
        payment_method_details: { type: 'card', card: { fingerprint } },
      })),
    });
    return;
  }
  if (request.method === 'POST' && url.pathname === '/v1/billing_portal/sessions') {
    answer({
      id: next('bps'),
      url: `${FAKE_STRIPE}/portal?back=${encodeURIComponent(fields.return_url ?? '')}`,
    });
    return;
  }
  if (request.method === 'POST' && url.pathname === '/v1/invoiceitems') {
    const id = next('ii');
    items.set(id, { customer: fields.customer ?? '', amount: Number(fields.amount) });
    answer({ id, object: 'invoiceitem', amount: Number(fields.amount) });
    return;
  }
  if (request.method === 'GET' && url.pathname === '/v1/invoiceitems') {
    const customer = url.searchParams.get('customer');
    answer({
      object: 'list',
      data: [...items.entries()]
        .filter(([, item]) => item.customer === customer)
        .map(([id, item]) => ({ id, object: 'invoiceitem', amount: item.amount })),
    });
    return;
  }
  if (request.method === 'DELETE' && parts[1] === 'invoiceitems' && parts[2] !== undefined) {
    const found = items.delete(parts[2]);
    json(response, found ? 200 : 404, found ? { id: parts[2], deleted: true } : { error: {} });
    return;
  }
  if (request.method === 'DELETE' && parts[1] === 'subscriptions' && parts[2] !== undefined) {
    const sub = subscriptions.get(parts[2]);
    if (sub === undefined) {
      json(response, 404, { error: { code: 'resource_missing' } });
      return;
    }
    sub.status = 'canceled';
    sub.endedAt = now();
    await send('customer.subscription.deleted', sub);
    answer(asStripe(sub));
    return;
  }
  if (request.method === 'POST' && parts[1] === 'subscriptions' && parts[2] !== undefined) {
    const sub = subscriptions.get(parts[2]);
    if (sub === undefined) {
      json(response, 404, { error: { code: 'resource_missing' } });
      return;
    }
    if (fields.cancel_at_period_end !== undefined) {
      sub.cancelAtPeriodEnd = fields.cancel_at_period_end === 'true';
    }
    if (fields.trial_end !== undefined) {
      // As Stripe does: free days from now to the new day, which becomes the anchor.
      sub.trialEnd = Number(fields.trial_end);
      sub.status = 'trialing';
      sub.periodStart = now();
      sub.periodEnd = sub.trialEnd;
      sub.anchor = sub.trialEnd;
    }
    if (fields['items[0][quantity]'] !== undefined) {
      if (fields['items[0][id]'] !== `si_${sub.id.slice(4)}`) {
        json(response, 400, { error: { message: 'No such subscription item' } });
        return;
      }
      sub.quantity = Number(fields['items[0][quantity]']);
    }
    await send('customer.subscription.updated', sub);
    answer(asStripe(sub));
    return;
  }
  json(response, 404, { error: { message: `No such route: ${request.method} ${url.pathname}` } });
}

/** Paying on the stand-in page: the subscription Stripe would make from the Checkout fields. */
async function pay(id: string): Promise<string | null> {
  const found = sessions.get(id);
  if (found === undefined || found.status !== 'open') return null;
  const { fields } = found;
  // The card paid with, as Stripe fingerprints it: each customer's own,
  // unless a test gave two the same (POST /_test/card).
  const customer = customers.get(found.customer);
  if (customer !== undefined && customer.card === null) customer.card = `fp_${found.customer}`;
  /** Stripe's message that a page is finished, with whether it was paid. */
  const completed = () =>
    sendObject('checkout.session.completed', {
      id,
      object: 'checkout.session',
      customer: found.customer,
      mode: fields.mode,
      status: 'complete',
      payment_status: 'paid',
      subscription: found.subscription,
      livemode: false,
    });
  // One payment, for an organisation's extra places: no subscription is made.
  if (fields.mode === 'payment') {
    found.status = 'complete';
    if (customer?.card) customer.paidWith.push(customer.card);
    await completed();
    return fields.success_url ?? null;
  }
  const price = fields['line_items[0][price]'] ?? '';
  const quantity = Number(fields['line_items[0][quantity]'] ?? '1');
  const interval = PRICES[price]?.interval ?? 'month';
  const at = now();
  const trialEnd = fields['subscription_data[trial_end]'];
  const anchor = fields['subscription_data[billing_cycle_anchor]'];
  const sub: Subscription = {
    id: next('sub'),
    customer: found.customer,
    price,
    quantity,
    status: trialEnd === undefined ? 'active' : 'trialing',
    periodStart: at,
    periodEnd:
      trialEnd !== undefined
        ? Number(trialEnd)
        : anchor !== undefined
          ? Number(anchor)
          : after(at, interval),
    anchor: trialEnd !== undefined ? Number(trialEnd) : anchor !== undefined ? Number(anchor) : at,
    trialEnd: trialEnd === undefined ? null : Number(trialEnd),
    cancelAtPeriodEnd: false,
    endedAt: null,
  };
  subscriptions.set(sub.id, sub);
  found.status = 'complete';
  found.subscription = sub.id;
  await send('customer.subscription.created', sub);
  // The first invoice, as Stripe makes it: £0 for free days, a part for the
  // days to the chosen day, or the whole price today.
  const whole = (PRICES[price]?.pence ?? 0) * quantity;
  const amount =
    trialEnd !== undefined || fields['subscription_data[proration_behavior]'] === 'none'
      ? 0
      : anchor !== undefined
        ? Math.max(1, Math.round((whole * (Number(anchor) - at)) / (after(at, interval) - at)))
        : whole;
  await bill(sub, amount, true);
  await completed();
  return fields.success_url ?? null;
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? '/', FAKE_STRIPE);
  const parts = url.pathname.split('/').filter((one) => one !== '');
  if (url.pathname === '/_ready') {
    json(response, 200, { ready: true });
    return;
  }
  if (parts[0] === 'v1') {
    await api(request, response, url);
    return;
  }
  // The stand-in for Stripe's Checkout page.
  if (parts[0] === 'pay' && parts[1] !== undefined && request.method === 'GET') {
    const found = sessions.get(parts[1]);
    if (found === undefined || found.status !== 'open') {
      page(response, 'Test payment page', '<p>This page has gone.</p>');
      return;
    }
    page(
      response,
      'Test payment page',
      `<p>A stand-in for Stripe's page, for PrePenny's tests only.</p>
       <form method="post" action="/pay/${parts[1]}/pay"><button type="submit">Pay (test)</button></form>
       <form method="post" action="/pay/${parts[1]}/back"><button type="submit">Go back without paying</button></form>`,
    );
    return;
  }
  if (parts[0] === 'pay' && parts[1] !== undefined && parts[2] === 'pay') {
    const back = await pay(parts[1]);
    response.writeHead(303, { Location: back ?? '/' });
    response.end();
    return;
  }
  if (parts[0] === 'pay' && parts[1] !== undefined && parts[2] === 'back') {
    const found = sessions.get(parts[1]);
    response.writeHead(303, { Location: found?.fields.cancel_url ?? '/' });
    response.end();
    return;
  }
  // The stand-in for Stripe's customer portal.
  if (parts[0] === 'portal') {
    const back = url.searchParams.get('back') ?? '/';
    page(
      response,
      'Test customer portal',
      `<p>A stand-in for Stripe's portal, for PrePenny's tests only.</p><p><a href="${htmlText(back)}">Back to PrePenny</a></p>`,
    );
    return;
  }
  // For the tests.
  if (url.pathname === '/_test/items') {
    const customer = url.searchParams.get('customer');
    json(
      response,
      200,
      [...items.values()].filter((item) => item.customer === customer).map((item) => item.amount),
    );
    return;
  }
  if (url.pathname === '/_test/asked') {
    json(response, 200, asked);
    return;
  }
  if (parts[0] === '_test' && parts[1] === 'subscription' && parts[2] !== undefined) {
    const sub = subscriptions.get(parts[2]);
    json(response, sub === undefined ? 404 : 200, sub === undefined ? null : asStripe(sub));
    return;
  }
  if (url.pathname === '/_test/customer') {
    const email = url.searchParams.get('email');
    const found = [...customers.entries()].find(([, one]) => one.email === email);
    json(response, 200, found === undefined ? null : { id: found[0], ...found[1] });
    return;
  }
  if (url.pathname === '/_test/send-again' && request.method === 'POST') {
    const { id } = JSON.parse(await read(request)) as { id: string };
    const found = sent.find((one) => one.id === id);
    json(
      response,
      found === undefined ? 404 : 200,
      found === undefined ? null : await deliver(found.body),
    );
    return;
  }
  if (url.pathname === '/_test/sent') {
    const customer = url.searchParams.get('customer');
    json(
      response,
      200,
      sent
        .map((one) => ({ id: one.id, event: JSON.parse(one.body) as Record<string, unknown> }))
        .filter(
          (one) =>
            customer === null ||
            (one.event.data as { object: { customer: string } }).object.customer === customer,
        )
        .map((one) => ({ id: one.id, type: one.event.type })),
    );
    return;
  }
  if (url.pathname === '/_test/renew' && request.method === 'POST') {
    // The next payment, taken or failing, as Stripe does on the day.
    const { subscription, fail } = JSON.parse(await read(request)) as {
      subscription: string;
      fail?: boolean;
    };
    const sub = subscriptions.get(subscription);
    if (sub === undefined) {
      json(response, 404, null);
      return;
    }
    const interval = PRICES[sub.price]?.interval ?? 'month';
    sub.periodStart = sub.periodEnd;
    sub.periodEnd = after(sub.periodEnd, interval);
    sub.trialEnd = null;
    sub.status = fail === true ? 'past_due' : 'active';
    const invoice = await bill(sub, (PRICES[sub.price]?.pence ?? 0) * sub.quantity, fail !== true);
    await send('customer.subscription.updated', sub);
    json(response, 200, { invoice: invoice.id, subscription: asStripe(sub) });
    return;
  }
  if (url.pathname === '/_test/period' && request.method === 'POST') {
    // The year or month a subscription is in, as if it had started then.
    const { subscription, start, end } = JSON.parse(await read(request)) as {
      subscription: string;
      start: number;
      end: number;
    };
    const sub = subscriptions.get(subscription);
    if (sub === undefined) {
      json(response, 404, null);
      return;
    }
    sub.periodStart = start;
    sub.periodEnd = end;
    await send('customer.subscription.updated', sub);
    json(response, 200, { subscription: asStripe(sub) });
    return;
  }
  if (url.pathname === '/_test/expire-page' && request.method === 'POST') {
    const { session } = JSON.parse(await read(request)) as { session: string };
    const found = sessions.get(session);
    if (found?.status === 'open') found.status = 'expired';
    json(response, found === undefined ? 404 : 200, { status: found?.status ?? null });
    return;
  }
  if (url.pathname === '/_test/hold' && request.method === 'POST') {
    const { customer, hold } = JSON.parse(await read(request)) as {
      customer: string;
      hold: boolean;
    };
    if (hold) held.add(customer);
    else held.delete(customer);
    json(response, 200, { held: hold });
    return;
  }
  if (url.pathname === '/_test/card' && request.method === 'POST') {
    const { customer, fingerprint } = JSON.parse(await read(request)) as {
      customer: string;
      fingerprint: string;
    };
    const found = customers.get(customer);
    if (found !== undefined) found.card = fingerprint;
    json(response, found === undefined ? 404 : 200, { card: found?.card ?? null });
    return;
  }
  if (url.pathname === '/_test/invoices') {
    const subscription = url.searchParams.get('subscription');
    json(
      response,
      200,
      [...invoices.values()]
        .filter((one) => one.subscription === subscription)
        .map(invoiceAsStripe),
    );
    return;
  }
  if (url.pathname === '/_test/send' && request.method === 'POST') {
    const { subscription, type, status } = JSON.parse(await read(request)) as {
      subscription: string;
      type: string;
      status?: string;
    };
    const sub = subscriptions.get(subscription);
    if (sub === undefined) {
      json(response, 404, null);
      return;
    }
    if (status !== undefined) sub.status = status;
    if (status === 'canceled') sub.endedAt = now();
    json(response, 200, { id: await send(type, sub) });
    return;
  }
  json(response, 404, { error: 'not found' });
}

if (import.meta.main) {
  createServer((request, response) => {
    handle(request, response).catch(() => {
      if (!response.headersSent) json(response, 500, { error: 'stand-in failed' });
    });
  }).listen(FAKE_STRIPE_PORT, '0.0.0.0');
}

// ---------------------------------------------------------------------------
// For the tests.

export async function askedOf(): Promise<
  { method: string; path: string; fields: Fields; key: string | null }[]
> {
  return (await fetch(`${FAKE_STRIPE}/_test/asked`)).json() as never;
}

export async function customerOf(
  email: string,
): Promise<{ id: string; email: string; name: string | null; forgotten: boolean } | null> {
  return (
    await fetch(`${FAKE_STRIPE}/_test/customer?email=${encodeURIComponent(email)}`)
  ).json() as never;
}

export async function sentTo(customer: string): Promise<{ id: string; type: string }[]> {
  return (
    await fetch(`${FAKE_STRIPE}/_test/sent?customer=${encodeURIComponent(customer)}`)
  ).json() as never;
}

/** Sends a message again, exactly as it was: what the billing function answered. */
export async function sendAgain(
  id: string,
): Promise<{ status: number; answer: { result?: string } }> {
  return (
    await fetch(`${FAKE_STRIPE}/_test/send-again`, { method: 'POST', body: JSON.stringify({ id }) })
  ).json() as never;
}

/** Sends a new message about a subscription, as Stripe does when it changes by itself. */
export async function sendNew(
  subscription: string,
  type: string,
  status?: string,
): Promise<string> {
  const answer = (await (
    await fetch(`${FAKE_STRIPE}/_test/send`, {
      method: 'POST',
      body: JSON.stringify({ subscription, type, status }),
    })
  ).json()) as { id: string };
  return answer.id;
}

/** What's still waiting to be billed for a customer, in pence. */
export async function itemsOf(customer: string): Promise<number[]> {
  return (
    await fetch(`${FAKE_STRIPE}/_test/items?customer=${encodeURIComponent(customer)}`)
  ).json() as never;
}

/** The next payment on a subscription, taken, or failing as when a card is declined. */
export async function renew(
  subscription: string,
  fail = false,
): Promise<{ invoice: string; subscription: Record<string, unknown> }> {
  return (
    await fetch(`${FAKE_STRIPE}/_test/renew`, {
      method: 'POST',
      body: JSON.stringify({ subscription, fail }),
    })
  ).json() as never;
}

/** How many places a subscription renews with, as Stripe has it (step 5d). */
export async function placesAt(subscription: string): Promise<number | undefined> {
  const found = (await (
    await fetch(`${FAKE_STRIPE}/_test/subscription/${encodeURIComponent(subscription)}`)
  ).json()) as { items: { data: { quantity: number }[] } } | null;
  return found?.items.data[0]?.quantity;
}

/** Moves the year or month a subscription is in, as if it had started then (seconds, step 5d). */
export async function movePeriod(subscription: string, start: number, end: number): Promise<void> {
  const moved = await fetch(`${FAKE_STRIPE}/_test/period`, {
    method: 'POST',
    body: JSON.stringify({ subscription, start, end }),
  });
  if (!moved.ok) throw new Error('No such subscription at the stand-in for Stripe.');
}

/** A Checkout page reaching its time, closing unpaid, as Stripe closes it. */
export async function expirePage(session: string): Promise<void> {
  await fetch(`${FAKE_STRIPE}/_test/expire-page`, {
    method: 'POST',
    body: JSON.stringify({ session }),
  });
}

/** Keeps a customer's messages back, as when Stripe's are late, or lets them go again. */
export async function holdMessages(customer: string, hold: boolean): Promise<void> {
  await fetch(`${FAKE_STRIPE}/_test/hold`, {
    method: 'POST',
    body: JSON.stringify({ customer, hold }),
  });
}

/** Gives a customer a card, by Stripe's fingerprint: two the same, for the same card. */
export async function giveCard(customer: string, fingerprint: string): Promise<void> {
  await fetch(`${FAKE_STRIPE}/_test/card`, {
    method: 'POST',
    body: JSON.stringify({ customer, fingerprint }),
  });
}

/** A subscription's invoices, as Stripe has them. */
export async function invoicesOf(
  subscription: string,
): Promise<{ id: string; status: string; amount_paid: number }[]> {
  return (
    await fetch(`${FAKE_STRIPE}/_test/invoices?subscription=${encodeURIComponent(subscription)}`)
  ).json() as never;
}
