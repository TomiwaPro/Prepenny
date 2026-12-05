// A stand-in for Stripe, for the end-to-end tests only (step 5b, D770): no
// network to Stripe is ever needed. Run by Playwright before the tests
// (playwright.config.ts), on port 4177 of the building computer, where the
// local Supabase's billing function reaches it as host.docker.internal
// (supabase/seed.sql), with the made-up key the seed gives it.
//
// - As Stripe's API, as far as the billing function uses it: customers,
//   Checkout pages, the customer portal, subscriptions changed, invoice
//   items, and customers forgotten.
// - In place of Stripe's own Checkout page and portal: a plain test page,
//   "Pay (test)" or "Go back without paying". Paying makes a subscription,
//   and, as Stripe does, sends the billing function a signed message about
//   it, then goes back to PrePenny's page. Every change through the API
//   sends its message too.
// - For the tests: what it was asked (GET /_test/asked), its subscriptions
//   (GET /_test/subscription/:id), and each message sent again, exactly as
//   it was (POST /_test/send-again), or a new one (POST /_test/send).
//
// Its messages are signed with the local webhook secret, as Stripe signs
// them, so the billing function checks them exactly as it checks Stripe's.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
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
};

type Fields = Record<string, string>;

interface Subscription {
  id: string;
  customer: string;
  price: string;
  status: string;
  periodStart: number;
  periodEnd: number;
  anchor: number;
  trialEnd: number | null;
  cancelAtPeriodEnd: boolean;
  endedAt: number | null;
}

const customers = new Map<string, { email: string | null; forgotten: boolean }>();
/** Invoice items still to be billed, each with its customer. */
const items = new Map<string, { customer: string; amount: number }>();
const sessions = new Map<string, { customer: string; fields: Fields }>();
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

/** Sends the billing function a signed message, as Stripe does. */
async function send(type: string, sub: Subscription): Promise<string> {
  const event = {
    id: next('evt'),
    object: 'event',
    type,
    created: now(),
    livemode: false,
    data: { object: asStripe(sub) },
  };
  const body = JSON.stringify(event);
  sent.push({ id: event.id, body });
  await deliver(body);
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
    customers.set(id, { email: fields.email ?? null, forgotten: false });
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
    sessions.set(id, { customer: fields.customer ?? '', fields });
    answer({ id, object: 'checkout.session', url: `${FAKE_STRIPE}/pay/${id}` });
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
    await send('customer.subscription.updated', sub);
    answer(asStripe(sub));
    return;
  }
  json(response, 404, { error: { message: `No such route: ${request.method} ${url.pathname}` } });
}

/** Paying on the stand-in page: the subscription Stripe would make from the Checkout fields. */
async function pay(id: string): Promise<string | null> {
  const found = sessions.get(id);
  if (found === undefined) return null;
  const { fields } = found;
  const price = fields['line_items[0][price]'] ?? '';
  const interval = PRICES[price]?.interval ?? 'month';
  const at = now();
  const trialEnd = fields['subscription_data[trial_end]'];
  const anchor = fields['subscription_data[billing_cycle_anchor]'];
  const sub: Subscription = {
    id: next('sub'),
    customer: found.customer,
    price,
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
  sessions.delete(id);
  await send('customer.subscription.created', sub);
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
    if (found === undefined) {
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
): Promise<{ id: string; email: string; forgotten: boolean } | null> {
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
