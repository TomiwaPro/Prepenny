// Places for organisations (step 5d, brief 4.17, D877 to D885): everything
// PrePenny asks Stripe for an employer or a housing association.
//
// From an organisation's own sign-in, which the database checks
// (organisation_facts), never a person's:
// - `places-checkout`: Stripe's page for a first year of places, or a new
//   year once the last has ended.
// - `places-add`: Stripe's page for more places until the year's end, at
//   their share of the year's price; under 30p there's nothing to pay.
// - `places-fewer`: how many places from the next renewal. Nothing changes,
//   and nothing is paid back, until then.
// - `places-stop` and `places-keep`: stopping at the year's end, or straight
//   away after a payment that didn't go through, and changing their mind.
// - `places-portal`: Stripe's portal, to update the card and see invoices.
// - `places-look`: back from Stripe's page, how it ended.
// - `places-close`: before the sign-in is deleted, a page of Stripe's still
//   open is closed, unless it was paid first (D885).
//
// Stripe is given the organisation's name and its sign-in email, for its
// invoices, and how many places. Never who has one: it isn't asked for here,
// and the database would refuse to say.

import {
  answer,
  type Call,
  closePage,
  type database,
  factsOf,
  isSession,
  isSubscription,
  keysFrom,
  nowSeconds,
  problem,
  type Rpc,
  reason,
  type Stripe,
  stripe,
} from './calls.ts';
import {
  customerKept,
  morePlaces,
  morePlacesFields,
  NOT_ADDED_WITHIN,
  placesFields,
} from './rules.ts';

/** An order as the database describes it, with the organisation's subscription. */
export interface OrderJob {
  readonly id: string;
  readonly kind: 'first' | 'more';
  readonly state: 'open' | 'paid' | 'done' | 'closed';
  readonly session: string | null;
  readonly subscription: string | null;
  readonly item: string | null;
  /** How many places Stripe is to have for the next renewal. */
  readonly quantity: number;
}

interface OrganisationFacts {
  readonly organisation: string;
  readonly name: string;
  readonly email: string | null;
  readonly customer: string | null;
  readonly own: {
    readonly id: string;
    readonly item: string;
    readonly status: string;
    readonly places: number;
    readonly quantity: number;
    readonly pence: number;
    readonly period_start: number;
    readonly period_end: number;
    readonly ends_at: number | null;
  } | null;
  readonly price: {
    readonly price: string;
    readonly pence: number;
    readonly fewest: number;
    readonly most: number;
  } | null;
  readonly portal: string | null;
  readonly order: OrderJob | null;
  readonly site: string | null;
  readonly now: number;
}

const isWhole = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value);
const isItem = (value: unknown): value is string =>
  typeof value === 'string' && /^si_[A-Za-z0-9_]{1,100}$/.test(value);

/** Stripe's answer about an organisation's subscription, saved at once, tried twice. */
async function save(rpc: Rpc, found: Stripe, settled = false): Promise<boolean> {
  const args = { sub: found.body, stamp: found.at ?? nowSeconds(), settled };
  try {
    await rpc('organisation_subscription', args);
    return true;
  } catch {
    return (await rpc('organisation_subscription', args).catch(() => null)) !== null;
  }
}

/** Tells Stripe how many places to renew, with nothing charged or paid back for it. */
const renewWith = (call: Call, subscription: string, item: string, places: number) =>
  call('POST', `/v1/subscriptions/${subscription}`, {
    'items[0][id]': item,
    'items[0][quantity]': String(places),
    proration_behavior: 'none',
  }).catch(() => null);

/**
 * More places were paid for: Stripe is told the new number for the next
 * renewal. If it can't be now, the 10-minute check does it.
 */
async function settle(call: Call, rpc: Rpc, order: OrderJob | null): Promise<boolean> {
  if (order === null || order.state !== 'paid') return true;
  if (!isSubscription(order.subscription) || !isItem(order.item)) {
    // Nothing going to be renewed: the places are there, and that's all.
    await rpc('organisation_order_ended', { order_id: order.id, how: 'settled' });
    return true;
  }
  const told = await renewWith(call, order.subscription, order.item, order.quantity);
  if (told === null) return false;
  if (!told.ok) {
    // It has ended in Stripe, or never was: there's nothing to renew.
    if (told.status !== 400 && told.status !== 404) return false;
    await rpc('organisation_order_ended', { order_id: order.id, how: 'settled' });
    return true;
  }
  return save(rpc, told, true);
}

/** Stripe's message said more places were paid for: the database has given them, so Stripe is told. */
export async function placesAdded(call: Call, rpc: Rpc, event: Record<string, unknown>) {
  const session = (event.data as { object?: { id?: unknown } } | undefined)?.object?.id;
  if (!isSession(session)) return;
  const order = (await rpc('organisation_order', { session }).catch(() => null)) as OrderJob | null;
  await settle(call, rpc, order).catch(() => false);
}

/** An order whose page Stripe says was paid: the places are given, whichever kind it is. */
async function paid(
  call: Call,
  rpc: Rpc,
  order: OrderJob,
  subscription: string | null,
): Promise<boolean> {
  if (order.kind === 'first') {
    if (subscription === null) return false;
    const found = await call('GET', `/v1/subscriptions/${subscription}`).catch(() => null);
    return found?.ok === true && (await save(rpc, found));
  }
  const ended = (await rpc('organisation_order_ended', { order_id: order.id, how: 'paid' })) as {
    order: OrderJob | null;
  };
  await settle(call, rpc, ended.order).catch(() => false);
  return true;
}

/**
 * Makes sure an order's page can't be paid any more, as only one is ever
 * open: "closed", or "paid" when it was paid first.
 */
async function finish(
  call: Call,
  rpc: Rpc,
  order: OrderJob,
): Promise<'closed' | 'paid' | 'unknown'> {
  // Noted, but no page yet: the request that made it finds it closed, and closes its page.
  const page = isSession(order.session)
    ? await closePage(call, order.session)
    : { status: 'closed' as const, subscription: null };
  if (page.status === 'closed') {
    await rpc('organisation_order_ended', { order_id: order.id, how: 'closed' });
  } else if (page.status === 'paid' && !(await paid(call, rpc, order, page.subscription))) {
    return 'unknown';
  }
  return page.status;
}

/** From the 10-minute check: an order whose page has closed, or that Stripe hasn't been told about. */
export async function orderJob(call: Call, rpc: Rpc, order: OrderJob): Promise<boolean> {
  if (order.state === 'paid') return settle(call, rpc, order);
  return (await finish(call, rpc, order)) !== 'unknown';
}

/** The first few letters of a scrambled text: the same name gives the same ones. */
async function mark(text: string): Promise<string> {
  const scrambled = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(scrambled).slice(0, 8), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/** The organisation's customer in Stripe, made the first time: its name and sign-in email only. */
async function customerFor(
  call: Call,
  rpc: Rpc,
  facts: OrganisationFacts,
): Promise<string | Response> {
  if (facts.customer !== null) return facts.customer;
  const made = await call(
    'POST',
    '/v1/customers',
    {
      name: facts.name,
      ...(facts.email === null ? {} : { email: facts.email }),
      'preferred_locales[0]': 'en-GB',
    },
    `prepenny-organisation-${facts.organisation}-${await mark(`${facts.name} ${facts.email}`)}`,
  ).catch(() => null);
  if (made === null || !made.ok || typeof made.body.id !== 'string') return problem(502, 'stripe');
  const madeId = made.body.id;
  const { use, forget } = await customerKept(madeId, () =>
    rpc('organisation_customer', { organisation: facts.organisation, customer: madeId }),
  );
  if (forget) await call('DELETE', `/v1/customers/${madeId}`).catch(() => null);
  return use ?? problem(503, 'server');
}

/** Notes the order, makes its page at Stripe and notes that too, so a paid page is always known. */
async function openPage(
  call: Call,
  rpc: Rpc,
  facts: OrganisationFacts,
  order: { readonly kind: 'first' | 'more'; readonly places: number; readonly pence: number },
  fieldsFor: (customer: string) => Record<string, string>,
): Promise<Response> {
  const customer = await customerFor(call, rpc, facts);
  if (typeof customer !== 'string') return customer;
  const started = await start(rpc, facts, order);
  if (typeof started !== 'string') return started;
  const close = () =>
    rpc('organisation_order_ended', { order_id: started, how: 'closed' }).catch(() => null);
  const page = await call('POST', '/v1/checkout/sessions', fieldsFor(customer)).catch(() => null);
  if (page === null || !page.ok || typeof page.body.url !== 'string' || !isSession(page.body.id)) {
    await close();
    return problem(502, 'stripe');
  }
  const noted = (await rpc('organisation_order_page', {
    order_id: started,
    session: page.body.id,
  }).catch(() => null)) as { saved?: unknown } | null;
  if (noted?.saved !== true) {
    await closePage(call, page.body.id);
    await close();
    return problem(503, 'server');
  }
  return answer(200, { url: page.body.url });
}

/** Notes an order, or says why it can't be: another page is being made at this very moment. */
async function start(
  rpc: Rpc,
  facts: OrganisationFacts,
  order: { readonly kind: 'first' | 'more'; readonly places: number; readonly pence: number },
): Promise<string | Response> {
  try {
    const made = await rpc('organisation_order_start', {
      organisation: facts.organisation,
      ...order,
    });
    return (made as { order: string }).order;
  } catch (error) {
    return reason(error) === 'page-open' ? problem(409, 'page-open') : problem(503, 'server');
  }
}

/** What an organisation asks for, with its own sign-in. */
export async function forOrganisation(
  request: Request,
  asked: Record<string, unknown>,
  url: string,
  rpc: ReturnType<typeof database>,
): Promise<Response> {
  const facts = await factsOf<OrganisationFacts>(request, url, 'organisation_facts');
  if (facts instanceof Response) return facts;
  const keys = await keysFrom(rpc);
  if (keys === null || facts.site === null || facts.price === null) {
    return problem(503, 'not-set-up');
  }
  const call = stripe(keys);
  const { own, price, now, site } = facts;
  const { places } = asked;

  switch (asked.ask) {
    case 'places-checkout':
    case 'places-add': {
      const first = asked.ask === 'places-checkout';
      // A page open from before is closed first, so nothing is ever paid twice.
      if (facts.order?.state === 'open') {
        const ended = await finish(call, rpc, facts.order);
        if (ended === 'unknown') return problem(502, 'stripe');
        if (ended === 'paid') return problem(409, 'already');
      }
      if (!isWhole(places)) return problem(400, 'bad-choice');
      if (first) {
        if (own !== null) return problem(409, 'already');
        if (places < price.fewest || places > price.most) return problem(400, 'bad-choice');
        const pence = places * price.pence;
        if (asked.pence !== pence) return problem(409, 'price-changed');
        return openPage(call, rpc, facts, { kind: 'first', places, pence }, (customer) =>
          placesFields({ customer, price: price.price, places, site, now }),
        );
      }
      if (own === null) return problem(409, 'no-places');
      if (own.status === 'past_due') return problem(409, 'payment-failed');
      // `places` is how many there'll be: more than now.
      const add = places - own.places;
      if (add < 1 || places > price.most) return problem(400, 'bad-choice');
      if (own.period_end - now < NOT_ADDED_WITHIN) return problem(409, 'renewing');
      const { pence } = morePlaces(
        add,
        { pence: own.pence, start: own.period_start, end: own.period_end },
        now,
      );
      if (asked.pence !== pence) return problem(409, 'price-changed');
      const order = { kind: 'more' as const, places: add, pence };
      if (pence === 0) {
        const started = await start(rpc, facts, order);
        if (typeof started !== 'string') return started;
        const ended = (await rpc('organisation_order_ended', {
          order_id: started,
          how: 'paid',
        })) as { order: OrderJob | null };
        await settle(call, rpc, ended.order).catch(() => false);
        return answer(200, { done: true });
      }
      return openPage(call, rpc, facts, order, (customer) =>
        morePlacesFields({
          customer,
          add,
          pence,
          end: own.period_end,
          email: facts.email,
          site,
          now,
        }),
      );
    }

    case 'places-fewer': {
      if (own === null) return problem(409, 'no-places');
      if (own.status === 'past_due') return problem(409, 'payment-failed');
      if (own.ends_at !== null) return problem(409, 'stopped');
      if (!isWhole(places) || places < Math.min(price.fewest, own.places) || places > own.places) {
        return problem(400, 'bad-choice');
      }
      // As its year turns, Stripe may have renewed already, and what's asked
      // for here would be taken for what was just paid for.
      if (own.period_end - now < NOT_ADDED_WITHIN) return problem(409, 'renewing');
      const changed = await renewWith(call, own.id, own.item, places);
      if (changed === null || !changed.ok) return problem(502, 'stripe');
      // Settled: this is the number for next year, whatever Stripe was still
      // to be told about places added a moment ago.
      return (await save(rpc, changed, true))
        ? answer(200, { done: true })
        : problem(503, 'server');
    }

    case 'places-stop':
    case 'places-keep': {
      if (own === null) return problem(409, 'no-places');
      const stop = asked.ask === 'places-stop';
      // After a payment that didn't go through, stopping is straight away:
      // Stripe then stops trying to take it, as for a person's own (D765).
      const changed =
        stop && own.status === 'past_due'
          ? await call('DELETE', `/v1/subscriptions/${own.id}`).catch(() => null)
          : await call('POST', `/v1/subscriptions/${own.id}`, {
              cancel_at_period_end: String(stop),
            }).catch(() => null);
      if (changed === null || !changed.ok) return problem(502, 'stripe');
      await save(rpc, changed);
      return answer(200, { done: true });
    }

    case 'places-portal': {
      if (facts.customer === null || facts.portal === null) return problem(409, 'no-customer');
      const page = await call('POST', '/v1/billing_portal/sessions', {
        customer: facts.customer,
        configuration: facts.portal,
        return_url: `${site}/organisations/places/?back=portal`,
      }).catch(() => null);
      if (page === null || !page.ok || typeof page.body.url !== 'string') {
        return problem(502, 'stripe');
      }
      return answer(200, { url: page.body.url });
    }

    case 'places-look': {
      const order = facts.order;
      if (order === null || !isSession(order.session)) return answer(200, { state: 'none' });
      if (order.state === 'paid') {
        await settle(call, rpc, order).catch(() => false);
        return answer(200, { state: 'paid' });
      }
      const page = await call('GET', `/v1/checkout/sessions/${order.session}`).catch(() => null);
      if (page === null || !page.ok) return problem(502, 'stripe');
      if (page.body.status === 'open') return answer(200, { state: 'open' });
      const ended = await finish(call, rpc, order);
      return ended === 'unknown' ? problem(502, 'stripe') : answer(200, { state: ended });
    }

    case 'places-close': {
      if (facts.order?.state !== 'open') return answer(200, { state: 'none' });
      const ended = await finish(call, rpc, facts.order);
      return ended === 'unknown' ? problem(502, 'stripe') : answer(200, { state: ended });
    }

    default:
      return problem(400, 'bad-choice');
  }
}
