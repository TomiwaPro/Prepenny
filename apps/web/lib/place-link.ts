'use client';

// The link an organisation shares (step 5d, D878), and the steps of someone
// who opens it: what it says, taking a place, and giving it back.
//
// The link is PrePenny's place page with a secret after a "#", like an
// invite link (lib/sharing.ts), so it's never sent to the site or written in
// a log. The phone keeps it while its person signs in, and lets it go once
// they have their place. The database decides who may have one, and never
// lets more people in than there are places: this file only asks.

import { anyClient, signedInClient } from './account.ts';
import { signInConfig } from './sign-in-config.ts';
import { siteOrigin } from './site.ts';

/** Where a place link's secret waits while its person signs in, on this phone only. */
export const PLACE_KEY = 'prepenny-place';

const CODE = /^[A-Za-z0-9_-]{20,100}$/;

/** The link to share. On the live app it's always prepenny.co.uk (lib/site.ts). */
export const placeLink = (code: string, origin: string = siteOrigin()): string =>
  `${origin}/place/#${code}`;

/** The secret from a link opened on this page, or null. */
export function placeCodeFrom(hash: string): string | null {
  const found = hash.replace(/^#/, '').trim();
  return CODE.test(found) ? found : null;
}

export function keepPlaceCode(code: string): void {
  try {
    localStorage.setItem(PLACE_KEY, code);
  } catch {
    // A private window may keep nothing: the person opens the link again after signing in.
  }
}

export function keptPlaceCode(): string | null {
  try {
    return placeCodeFrom(localStorage.getItem(PLACE_KEY) ?? '');
  } catch {
    return null;
  }
}

export function forgetPlaceCode(): void {
  try {
    localStorage.removeItem(PLACE_KEY);
  } catch {
    // Nothing kept.
  }
}

const STATES = ['open', 'full', 'mine', 'another', 'not-found', 'organisation-account'] as const;
export type PlaceState = (typeof STATES)[number];

/** What a link says now, for the person who opened it. */
export interface PlaceLook {
  readonly state: PlaceState;
  readonly organisation: string;
  /** How many places must be in use before the organisation is told the number (D891). */
  readonly shownFrom: number;
  readonly until: string | null;
  /** It won't last past that date, even if the organisation renews. */
  readonly ends: boolean;
  /** The other organisation they have a place through already. */
  readonly another: string | null;
  /** Their own subscription, if they pay for one. */
  readonly pays: 'solo' | 'couple' | 'founders' | null;
  /** A partner's Couple subscription covers them. */
  readonly covered: boolean;
}

export type PlaceProblem =
  | 'offline'
  | 'server'
  | 'not-found'
  | 'full'
  | 'another'
  | 'organisation-account';

export type PlaceDone<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: PlaceProblem };

const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

/** The server's answer, checked field by field, or null when it isn't one. */
export function placeLookOf(raw: unknown): PlaceLook | null {
  if (raw === null || typeof raw !== 'object') return null;
  const look = raw as Record<string, unknown>;
  const state = STATES.find((one) => one === look.state);
  if (state === undefined) return null;
  const organisation = text(look.organisation);
  const shownFrom = typeof look.shown_from === 'number' ? look.shown_from : null;
  if (
    (organisation === null || shownFrom === null) &&
    state !== 'not-found' &&
    state !== 'organisation-account'
  ) {
    return null;
  }
  const pays = look.pays;
  return {
    state,
    organisation: organisation ?? '',
    shownFrom: shownFrom ?? 0,
    until: text(look.until),
    ends: look.ends === true,
    another: text(look.another),
    pays: pays === 'solo' || pays === 'couple' || pays === 'founders' ? pays : null,
    covered: look.covered === true,
  };
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** A refusal from PrePenny's database, as a problem. Only its code is read. */
export function placeProblemOf(error: unknown): PlaceProblem {
  const message = (error as { message?: unknown } | null)?.message;
  switch (message) {
    case 'not-found':
    case 'full':
    case 'another':
    case 'organisation-account':
      return message;
    default:
      return offline() ? 'offline' : 'server';
  }
}

/** What the link says, for anyone who has it; signed in, for them alone. */
export async function lookAtPlace(code: string): Promise<PlaceDone<PlaceLook>> {
  if (signInConfig() === null) return { ok: false, problem: 'server' };
  try {
    const { data, error } = await (await anyClient()).rpc('look_at_place', { code });
    if (error !== null) return { ok: false, problem: placeProblemOf(error) };
    const look = placeLookOf(data);
    return look === null ? { ok: false, problem: 'server' } : { ok: true, value: look };
  } catch (error) {
    return { ok: false, problem: placeProblemOf(error) };
  }
}

async function ask(name: string, args: Record<string, unknown>): Promise<PlaceDone<true>> {
  try {
    const client = await signedInClient();
    if (client === null) return { ok: false, problem: 'server' };
    const { error } = await client.rpc(name, args);
    if (error !== null) return { ok: false, problem: placeProblemOf(error) };
    return { ok: true, value: true };
  } catch (error) {
    return { ok: false, problem: placeProblemOf(error) };
  }
}

/** "Use my place"; `swap` gives back one from another organisation for it. */
export const takePlace = (code: string, swap: boolean) => ask('take_place', { code, swap });

/** "Give my place back": it's free for someone else at once. */
export const givePlaceBack = () => ask('give_place_back', {});
