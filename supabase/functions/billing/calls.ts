// What the billing function's two halves share (index.ts for a person's own
// subscription, places.ts for organisations' places): its answers, its calls
// to the database and to Stripe, and closing a Checkout page. Test mode
// only (D760), and nothing is written to the log.

import {
  formOf,
  isTestKey,
  isWebhookSecret,
  STRIPE_API,
  STRIPE_VERSION,
  stripeTime,
} from './rules.ts';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, apikey, content-type, x-client-info, x-prepenny-version',
  'Access-Control-Max-Age': '86400',
};

/** How long a call to Stripe or the database may take. */
export const ANSWER_WITHIN_MS = 15_000;
/** The largest request read: Stripe's messages are well under this. */
export const MOST_BYTES = 512 * 1024;

export function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export const problem = (status: number, code: string) => answer(status, { problem: code });

/** The project's secret key: one of the new keys if there are any, or the older service key. */
export function secretKey(): string | null {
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

export const nowSeconds = () => Math.floor(Date.now() / 1000);

export interface Keys {
  readonly secretKey: string;
  readonly webhookSecret: string;
  readonly api: string;
}

/**
 * The database's steps, with Supabase's own secret key. A step it refuses
 * throws its reason, such as "founders-full", for the phone to be told.
 */
export function database(url: string, key: string) {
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
export async function keysFrom(rpc: ReturnType<typeof database>): Promise<Keys | null> {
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

export interface Stripe {
  readonly ok: boolean;
  readonly status: number;
  readonly body: Record<string, unknown>;
  readonly at: number | null;
}

export type Call = ReturnType<typeof stripe>;
export type Rpc = ReturnType<typeof database>;

export const reason = (error: unknown) => (error instanceof Error ? error.message : 'database');

/** One request to Stripe's API, in test mode, with the pinned version. */
export function stripe(keys: Keys) {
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

export const isCustomer = (value: unknown): value is string =>
  typeof value === 'string' && /^cus_[A-Za-z0-9_]{1,100}$/.test(value);
export const isSession = (value: unknown): value is string =>
  typeof value === 'string' && /^cs_[A-Za-z0-9_]{1,200}$/.test(value);
export const isSubscription = (value: unknown): value is string =>
  typeof value === 'string' && /^sub_[A-Za-z0-9_]{1,100}$/.test(value);

/** The subscription a Checkout page made, as its id, whether or not Stripe expanded it. */
export function subscriptionOf(page: Record<string, unknown>): string | null {
  const sub = page.subscription;
  const id = typeof sub === 'object' && sub !== null ? (sub as { id?: unknown }).id : sub;
  return isSubscription(id) ? id : null;
}

/**
 * Closes a Checkout page, so a founders' place isn't held by two (D819).
 * Answers "paid" with its subscription when it was paid first.
 */
export async function closePage(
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

/**
 * Someone's facts, from a step of the database asked with their own sign-in,
 * so the database decides who's asking and checks their version: a person's
 * (billing_facts), or an organisation's (organisation_facts).
 */
export async function factsOf<Facts>(
  request: Request,
  url: string,
  step: 'billing_facts' | 'organisation_facts',
): Promise<Facts | Response> {
  const authorization = request.headers.get('authorization');
  const apikey = request.headers.get('apikey');
  if (authorization === null || apikey === null) return problem(401, 'not-allowed');
  const response = await fetch(`${url}/rest/v1/rpc/${step}`, {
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
  return body as Facts;
}
