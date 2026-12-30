'use client';

// An organisation's own page (step 5d, D876 to D883): its sign-in, and what
// it can ask. The sign-in is its own (D877), for this tab only
// (lib/tab-sign-in.ts), and never the app's, so nobody's plan is ever read,
// claimed or changed here, and signing in or out here leaves the app on this
// phone as it is.
//
// The database says how many places are in use, never who has one, and
// answers only about the organisation signed in. Payments are on Stripe's
// own pages, through the billing function, as for a person's subscription.
// Nothing here writes a name, an address or an amount to the console.

import type { SupabaseClient } from '@supabase/supabase-js';
import { strings } from '../strings/en-GB.ts';
import { type PlacePrice, placePriceOf } from './place-price.ts';
import { tabSignIn } from './tab-sign-in.ts';
import { appVersion } from './version.ts';

/** Where the organisation's own page is: the sign-in email's link opens it too (supabase/templates). */
export const PLACES_PAGE = '/organisations/places/';

const signIn = tabSignIn({ key: 'prepenny-organisation-sign-in', page: PLACES_PAGE });

/** Who's signed in for an organisation in this tab, kept up to date. */
export const useOrganisationSignIn = signIn.useWho;
export const checkOrganisationSignIn = signIn.check;
export const sendOrganisationCode = signIn.sendCode;
export const checkOrganisationCode = signIn.checkCode;
export const checkOrganisationLink = signIn.checkLink;
export const signOutOfOrganisation = signIn.signOut;

// ---------------------------------------------------------------------------
// What the database says.

export interface Organisation {
  readonly name: string;
  /** The link's secret. */
  readonly code: string;
  readonly state: 'none' | 'going' | 'payment-failed' | 'ended';
  readonly places: number;
  /**
   * How many places are in use, as counted at 6am. Never who. Null while
   * fewer than `shownFrom` are: the database doesn't say how many (D891).
   */
  readonly inUse: number | null;
  readonly shownFrom: number;
  readonly countedAt: string | null;
  /** How many places renew. */
  readonly nextPlaces: number;
  /** One place for a year, at the price this organisation pays. */
  readonly pence: number;
  readonly periodStart: string | null;
  readonly periodEnd: string | null;
  /** When the places end, once they won't renew. */
  readonly endsAt: string | null;
  readonly endedAt: string | null;
  readonly hasCustomer: boolean;
  readonly price: PlacePrice | null;
  /** The server's own time, in seconds, so what more places cost is worked out by its day. */
  readonly now: number;
}

export type Dashboard =
  | { readonly kind: 'organisation'; readonly organisation: Organisation }
  | { readonly kind: 'none'; readonly price: PlacePrice | null }
  | { readonly kind: 'uses-prepenny' };

export type OrganisationProblem = keyof typeof strings.places.problems | 'bad-name' | 'bad-choice';

export type Done<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: OrganisationProblem };

const KNOWN = new Set<string>([...Object.keys(strings.places.problems), 'bad-name', 'bad-choice']);

/** A problem in words. A bad name or number is said beside its own box. */
export const organisationWords = (problem: OrganisationProblem): string =>
  problem === 'bad-name'
    ? strings.places.name.missing
    : problem === 'bad-choice'
      ? strings.places.problems.other
      : strings.places.problems[problem];

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);
const whole = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;

/** The server's answer, checked field by field, or null when it isn't one. */
export function dashboardOf(raw: unknown): Dashboard | null {
  if (raw === null || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (d.status === 'uses-prepenny') return { kind: 'uses-prepenny' };
  if (d.status === 'none') return { kind: 'none', price: placePriceOf(d.price) };
  const name = text(d.name);
  const code = text(d.code);
  const state = (['none', 'going', 'payment-failed', 'ended'] as const).find(
    (one) => one === d.state,
  );
  const inUse = whole(d.in_use);
  const shownFrom = whole(d.shown_from);
  if (d.status !== 'organisation' || name === null || code === null || state === undefined) {
    return null;
  }
  if (shownFrom < 1) return null;
  const now = Date.parse(text(d.now) ?? '');
  return {
    kind: 'organisation',
    organisation: {
      name,
      code,
      state,
      places: whole(d.places),
      inUse: inUse >= shownFrom ? inUse : null,
      shownFrom,
      countedAt: text(d.counted_at),
      nextPlaces: whole(d.next_places),
      pence: whole(d.pence),
      periodStart: text(d.period_start),
      periodEnd: text(d.period_end),
      endsAt: text(d.ends_at),
      endedAt: text(d.ended_at),
      hasCustomer: d.has_customer === true,
      price: placePriceOf(d.price),
      now: Math.floor((Number.isFinite(now) ? now : Date.now()) / 1000),
    },
  };
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

function problemFrom(code: unknown, otherwise: 'server' | 'other'): OrganisationProblem {
  if (code === 'server-behind') return 'update-needed';
  if (typeof code === 'string' && KNOWN.has(code)) return code as OrganisationProblem;
  return offline() ? 'offline' : otherwise;
}

async function rpc<T>(
  name: string,
  args: Record<string, unknown>,
  read: (data: unknown) => T | null,
): Promise<Done<T>> {
  if (offline()) return { ok: false, problem: 'offline' };
  try {
    const client: SupabaseClient = await signIn.client();
    const { data, error } = await client.rpc(name, args);
    if (error !== null) {
      return {
        ok: false,
        problem: problemFrom((error as { message?: unknown }).message, 'server'),
      };
    }
    const value = read(data);
    return value === null ? { ok: false, problem: 'server' } : { ok: true, value };
  } catch {
    return { ok: false, problem: offline() ? 'offline' : 'server' };
  }
}

/** The organisation signed in, as its page shows it. */
export const readDashboard = () => rpc('organisation', {}, dashboardOf);

/** Names the organisation: what people see when they open its link. */
export const nameOrganisation = (name: string) => rpc('name_organisation', { name }, dashboardOf);

/** "Replace the link": the old one stops at once. */
export const replaceLink = () => rpc('replace_place_link', {}, dashboardOf);

const deleteNow = () => rpc('delete_organisation', {}, () => 'deleted' as const);

/**
 * Deletes this sign-in and everything of the organisation's, once no places
 * are going. A page of Stripe's still open is closed first, so it can't be
 * paid afterwards. If it was paid already, nothing is deleted: "paid" (D885).
 */
export async function deleteOrganisation(): Promise<Done<'deleted' | 'paid'>> {
  const asked = await deleteNow();
  if (asked.ok || asked.problem !== 'page-open') return asked;
  const closed = await askPlaces({ ask: 'places-close' });
  if (!closed.ok) return closed;
  return closed.value.state === 'paid' ? { ok: true, value: 'paid' } : deleteNow();
}

// ---------------------------------------------------------------------------
// The billing function.

export type PlacesAsk =
  | { readonly ask: 'places-checkout'; readonly places: number; readonly pence: number }
  | { readonly ask: 'places-add'; readonly places: number; readonly pence: number }
  | { readonly ask: 'places-fewer'; readonly places: number }
  | { readonly ask: 'places-stop' }
  | { readonly ask: 'places-keep' }
  | { readonly ask: 'places-portal' }
  | { readonly ask: 'places-look' }
  | { readonly ask: 'places-close' };

export interface PlacesAnswer {
  /** Stripe's page to go to, when there's something to pay or change there. */
  readonly url?: string;
  readonly done?: boolean;
  /** For `places-look` and `places-close`: how Stripe's page ended. */
  readonly state?: 'none' | 'paid' | 'open' | 'closed';
}

/** Asks the billing function, as the organisation signed in in this tab. */
export async function askPlaces(body: PlacesAsk): Promise<Done<PlacesAnswer>> {
  if (offline()) return { ok: false, problem: 'offline' };
  try {
    const client = await signIn.client();
    const { data, error } = await client.functions.invoke('billing', {
      body,
      headers: { 'x-prepenny-version': appVersion().database },
    });
    if (error !== null && error !== undefined) {
      const context = (error as { context?: unknown }).context;
      let code: unknown = null;
      if (context instanceof Response) {
        code = ((await context.json().catch(() => ({}))) as { problem?: unknown }).problem;
      }
      return { ok: false, problem: problemFrom(code, 'other') };
    }
    return { ok: true, value: (data ?? {}) as PlacesAnswer };
  } catch {
    return { ok: false, problem: offline() ? 'offline' : 'other' };
  }
}
