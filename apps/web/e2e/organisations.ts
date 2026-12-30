// An organisation with places, for the end-to-end tests (step 5d): signed in
// straight from the local Supabase, and paying on the stand-in for Stripe's
// page (e2e/fake-stripe.ts), so a test that isn't about buying starts with
// places paid for.

import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { placeLink } from '../lib/place-link.ts';
import { LOCAL_SUPABASE } from '../lib/sign-in-config.ts';
import { customerOf } from './fake-stripe.ts';
import { tokenFor } from './support-account.ts';
import { quoted, sql } from './two-phones.ts';

export interface TestOrganisation {
  readonly name: string;
  readonly email: string;
  readonly token: string;
  readonly id: string;
}

/** The database's own version, which every request says (step 3e). Asked for once. */
let version: string | undefined;
const VERSION = () => {
  version ??= sql('select app.database_version()');
  return version;
};

/** A request as someone signed in, or as nobody: the status and the answer. */
export async function rpc(
  token: string | null,
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ status: number; answer: unknown }> {
  const response = await fetch(`${LOCAL_SUPABASE.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: LOCAL_SUPABASE.key,
      ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
      'Content-Type': 'application/json',
      'x-prepenny-version': VERSION(),
    },
    body: JSON.stringify(args),
  });
  const said = await response.text();
  return { status: response.status, answer: said === '' ? null : JSON.parse(said) };
}

/** Asks the billing function, as the pages do. */
export async function askBilling(
  token: string | null,
  body: Record<string, unknown>,
): Promise<{ status: number; answer: Record<string, unknown> }> {
  const response = await fetch(`${LOCAL_SUPABASE.url}/functions/v1/billing`, {
    method: 'POST',
    headers: {
      apikey: LOCAL_SUPABASE.key,
      ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
      'Content-Type': 'application/json',
      'x-prepenny-version': VERSION(),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, answer: (await response.json()) as Record<string, unknown> };
}

/** "Pay (test)" on the stand-in's page, without opening it. */
export async function payOn(url: unknown): Promise<void> {
  const paid = await fetch(`${String(url)}/pay`, { method: 'POST', redirect: 'manual' });
  expect(paid.status, 'the test payment page takes the payment').toBeGreaterThanOrEqual(300);
  expect(paid.status).toBeLessThan(400);
}

/** The organisation as its own dashboard reads it. */
export async function dashboardAnswer(
  organisation: TestOrganisation,
): Promise<Record<string, unknown>> {
  const { status, answer } = await rpc(organisation.token, 'organisation');
  expect(status).toBe(200);
  return answer as Record<string, unknown>;
}

/** A named organisation, with this many places paid for (0 for none yet). */
export async function organisationWith(name: string, places: number): Promise<TestOrganisation> {
  const email = `office-${randomUUID().slice(0, 12)}@example.com`;
  const token = await tokenFor(email);
  const named = await rpc(token, 'name_organisation', { name });
  expect(named.status, JSON.stringify(named.answer)).toBe(200);
  const id = sql(`select id from auth.users where email = ${quoted(email)}`);
  const made = { name, email, token, id };
  if (places > 0) {
    const asked = await askBilling(token, {
      ask: 'places-checkout',
      places,
      pence: places * 1800,
    });
    expect(asked.status, JSON.stringify(asked.answer)).toBe(200);
    await payOn(asked.answer.url);
    await expect
      .poll(async () => (await dashboardAnswer(made)).state, { message: 'the places are there' })
      .toBe('going');
  }
  return made;
}

/** Its link, as shared with everyone. */
export async function linkOf(organisation: TestOrganisation): Promise<string> {
  return placeLink(String((await dashboardAnswer(organisation)).code), 'http://127.0.0.1:4173');
}

/** Its subscription at the stand-in for Stripe. */
export const subscriptionOf = (organisation: TestOrganisation) =>
  sql(`select subscription from app.organisations where id = ${quoted(organisation.id)}`);

/** Its customer at the stand-in for Stripe. */
export async function customerIdOf(organisation: TestOrganisation): Promise<string> {
  const customer = await customerOf(organisation.email);
  expect(customer, 'Stripe knows the organisation').not.toBeNull();
  return customer?.id ?? '';
}

/** Counts an organisation's places in use, as if it's just gone 6am the next day (D876). */
export const countNow = (organisation: TestOrganisation) =>
  sql(`update app.organisations set counted_at = now() - interval '1 day' where id = ${quoted(organisation.id)};
    select app.organisations_upkeep()`);

/** How many the database counted last, which the organisation may not be told (D891). */
export const countedOf = (organisation: TestOrganisation) =>
  sql(`select counted from app.organisations where id = ${quoted(organisation.id)}`);

/** This many new people, each in a place of the organisation, without a phone each. */
export async function fillPlaces(organisation: TestOrganisation, people: number): Promise<void> {
  sql(`
    with people as (
      insert into auth.users (id, email, email_confirmed_at)
      select gen_random_uuid(), 'filler-' || gen_random_uuid() || '@example.com', now()
      from generate_series(1, ${Number(people)}) returning id),
    known as (insert into public.people (id) select id from people returning id)
    insert into app.organisation_places (organisation_id, person_id)
    select ${quoted(organisation.id)}, id from known`);
}
