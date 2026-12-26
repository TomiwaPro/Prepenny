'use client';

// Subscriptions on the phone (steps 5b to 5d, brief 4.17, D760 to D772,
// D818 to D826, D880).
//
// - What the account says: the server sends the person's subscription with
//   every look at the account (hello), and the phone keeps the last one in
//   the browser's small store, so it knows with no signal too. Signing out
//   forgets it with everything else.
// - When the trial ends without paying (brief 8.7 test 7, D762): nothing is
//   deleted, and ticks, balance updates and what was spent still save.
//   Every other change asks to subscribe, here before anything is saved,
//   and on the server too. Sam's example never asks.
// - A plan on a phone with no account has its free trial on that phone: 30
//   days from when PrePenny first showed it, by the phone's clock (D761). Subscribing needs an
//   account, so it asks to sign up first.
// - Payments happen on Stripe's own pages: the billing function gives the
//   phone the page's address, and the phone goes there. No Stripe script
//   runs on any PrePenny screen.
// - Founders' places and free months (D818 to D824): how many places are
//   left, and whether "Can't afford it this month" is there now, worked out
//   with the same rules as the billing function's.
// - A place through an employer or housing association (step 5d, D880):
//   everything works until it ends. Only the person's own phone knows.
//
// Nothing about money is written to the console or anywhere else.

import type { RecordWrite } from '@prepenny/engine';
import { useSyncExternalStore } from 'react';
import {
  AFFORD_WITHIN,
  type Every,
  type FirstPayment,
  type FreeMonth,
  firstPayment,
  freeMonth,
  type Kind,
  weeklyPence,
} from '../../../supabase/functions/billing/rules.ts';
import { strings } from '../strings/en-GB.ts';
import { signedInClient } from './account.ts';
import { formatDay } from './dates.ts';
import { formatMoney } from './money.ts';
import { localToday } from './today.ts';
import { appVersion } from './version.ts';

export type { Every, Kind };

const t = strings.billing;

// ---------------------------------------------------------------------------
// What the account says.

export type Access = 'trial' | 'own' | 'partner' | 'place' | 'grace' | 'ended';

export interface Price {
  readonly kind: Kind;
  readonly every: Every;
  readonly pence: number;
}

export interface OwnSubscription {
  readonly kind: Kind | null;
  readonly every: Every | null;
  readonly status: string;
  readonly pence: number | null;
  readonly periodStart: string | null;
  readonly periodEnd: string | null;
  readonly endsAt: string | null;
  readonly trialEnd: string | null;
  readonly chargeDay: number | null;
  readonly extraPence: number;
}

/** The founders' places (D819): how many there are, how many are left, and this person's. */
export interface Founders {
  readonly inAll: number;
  readonly left: number;
  readonly mine: 'held' | 'taken' | 'lost' | null;
}

/** A free month given in the last 31 days (D820), to say what it did. */
export interface GivenMonth {
  readonly why: 'afford' | 'support' | 'friend' | 'referrer';
  readonly how: 'move' | 'let-go' | null;
  readonly movedTo: string | null;
  readonly accessUntil: string | null;
}

/** Free months (D820 to D824): what's used, what's waiting, and the newest given. */
export interface FreeMonths {
  readonly affordUsed: number;
  readonly affordInAll: number;
  /** When "Can't afford it this month" is free again, once all 3 are used. */
  readonly affordNextAt: string | null;
  readonly friendUsed: number;
  readonly friendInAll: number;
  /** Months from friends or support waiting for a subscription to go on. */
  readonly waiting: number;
  /** Friends who came with this person's code and haven't paid yet. */
  readonly friendsWaiting: number;
  /** Whether this person came with a friend's code, and where that's got to. */
  readonly fromAFriend: 'waiting' | 'given' | 'refused' | null;
  readonly last: GivenMonth | null;
  /** A month from a friend the 12 a year stopped, in the last 31 days. */
  readonly limitAt: string | null;
}

/** A place through an organisation (step 5d, D880): the person's own, now or in the last 30 days. */
export interface OrganisationPlace {
  readonly organisation: string;
  readonly ended: boolean;
  /** It's known to end at `until`; otherwise it carries on if the organisation renews it. */
  readonly ends: boolean;
  readonly until: string | null;
}

export interface Billing {
  readonly access: Access;
  /** When what the person has now ends, if it does: the trial, or a subscription that's cancelled. */
  readonly endsAt: string | null;
  /** Who pays, for someone a partner's Couple subscription covers. */
  readonly payer: string | null;
  readonly trialEndsAt: string | null;
  readonly own: OwnSubscription | null;
  readonly payingTwice: boolean;
  readonly hadOne: boolean;
  readonly prices: readonly Price[];
  readonly founders: Founders;
  readonly freeMonths: FreeMonths;
  readonly place: OrganisationPlace | null;
}

const NO_FOUNDERS: Founders = { inAll: 500, left: 0, mine: null };
const NO_MONTHS: FreeMonths = {
  affordUsed: 0,
  affordInAll: 3,
  affordNextAt: null,
  friendUsed: 0,
  friendInAll: 12,
  waiting: 0,
  friendsWaiting: 0,
  fromAFriend: null,
  last: null,
  limitAt: null,
};

const ACCESS = new Set<Access>(['trial', 'own', 'partner', 'place', 'grace', 'ended']);
const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);
const whole = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
const kindOf = (value: unknown): Kind | null =>
  value === 'solo' || value === 'couple' || value === 'founders' ? value : null;
const oneOf = <T extends string>(value: unknown, all: readonly T[]): T | null =>
  all.includes(value as T) ? (value as T) : null;
const count = (value: unknown, fallback: number) => {
  const found = whole(value);
  return found === null || found < 0 ? fallback : found;
};

function foundersOf(raw: unknown): Founders {
  if (raw === null || typeof raw !== 'object') return NO_FOUNDERS;
  const f = raw as Record<string, unknown>;
  return {
    inAll: count(f.in_all, 500),
    left: count(f.left, 0),
    mine: oneOf(f.mine, ['held', 'taken', 'lost'] as const),
  };
}

function freeMonthsOf(raw: unknown): FreeMonths {
  if (raw === null || typeof raw !== 'object') return NO_MONTHS;
  const m = raw as Record<string, unknown>;
  const l = m.last as Record<string, unknown> | null | undefined;
  const why = oneOf(l?.why, ['afford', 'support', 'friend', 'referrer'] as const);
  return {
    affordUsed: count(m.afford_used, 0),
    affordInAll: count(m.afford_in_all, 3),
    affordNextAt: text(m.afford_next_at),
    friendUsed: count(m.friend_used, 0),
    friendInAll: count(m.friend_in_all, 12),
    waiting: count(m.waiting, 0),
    friendsWaiting: count(m.friends_waiting, 0),
    fromAFriend: oneOf(m.from_a_friend, ['waiting', 'given', 'refused'] as const),
    last:
      l === null || l === undefined || why === null
        ? null
        : {
            why,
            how: oneOf(l.how, ['move', 'let-go'] as const),
            movedTo: text(l.moved_to),
            accessUntil: text(l.access_until),
          },
    limitAt: text(m.limit_at),
  };
}

function placeOf(raw: unknown): OrganisationPlace | null {
  if (raw === null || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const organisation = text(p.organisation);
  return organisation === null
    ? null
    : { organisation, ended: p.ended === true, ends: p.ends === true, until: text(p.until) };
}

const everyOf = (value: unknown): Every | null =>
  value === 'month' || value === 'year' ? value : null;

/** The server's answer, checked field by field, or null when it isn't one. */
export function billingOf(raw: unknown): Billing | null {
  if (raw === null || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  if (!ACCESS.has(b.access as Access)) return null;
  const o = b.own as Record<string, unknown> | null | undefined;
  const own =
    o === null || o === undefined || typeof o !== 'object'
      ? null
      : {
          kind: kindOf(o.kind),
          every: everyOf(o.every),
          status: text(o.status) ?? 'active',
          pence: whole(o.pence),
          periodStart: text(o.period_start),
          periodEnd: text(o.period_end),
          endsAt: text(o.ends_at),
          trialEnd: text(o.trial_end),
          chargeDay: whole(o.charge_day),
          extraPence: whole(o.extra_pence) ?? 0,
        };
  const prices = Array.isArray(b.prices)
    ? (b.prices as Record<string, unknown>[]).flatMap((one) => {
        const kind = kindOf(one?.kind);
        const every = everyOf(one?.every);
        const pence = whole(one?.pence);
        return kind === null || every === null || pence === null || pence <= 0
          ? []
          : [{ kind, every, pence }];
      })
    : [];
  return {
    access: b.access as Access,
    endsAt: text(b.ends_at),
    payer: text(b.payer),
    trialEndsAt: text(b.trial_ends_at),
    own,
    payingTwice: b.paying_twice === true,
    hadOne: b.had_one === true,
    prices,
    founders: foundersOf(b.founders),
    freeMonths: freeMonthsOf(b.free_months),
    place: placeOf(b.organisation_place),
  };
}

// ---------------------------------------------------------------------------
// Founders' places and free months (D818 to D824).

/** Whether the founders' price is offered to this person: places left, and never had one. */
export function foundersOffered(billing: Billing): boolean {
  const { left, mine } = billing.founders;
  return (
    (left > 0 || mine === 'held') &&
    mine !== 'taken' &&
    mine !== 'lost' &&
    billing.prices.some((one) => one.kind === 'founders')
  );
}

/** The prices this person can subscribe at: the founders' only while they're offered (D818). */
export function offeredPrices(billing: Billing | null): readonly Price[] {
  if (billing === null) return [];
  const founders = foundersOffered(billing);
  return billing.prices.filter((one) => one.kind !== 'founders' || founders);
}

const secondsOf = (moment: string | null) =>
  moment === null || !Number.isFinite(Date.parse(moment))
    ? null
    : Math.floor(Date.parse(moment) / 1000);

/**
 * "Can't afford it this month" (D821): what it would do now, by the same
 * rules as the billing function, or why it isn't there. Only for the
 * person who pays, on a subscription that carries on, with the next
 * payment within 31 days, and with one of their 3 left.
 */
export type AffordNow =
  | { readonly ok: true; readonly month: Extract<FreeMonth, { ok: true }>; readonly left: number }
  | { readonly ok: false; readonly why: 'used-up' | 'not-now' };

export function affordNow(billing: Billing, now: number): AffordNow {
  const own = billing.own;
  if (billing.access !== 'own' || own === null) return { ok: false, why: 'not-now' };
  const month = freeMonth(
    {
      status: own.status,
      periodStart: secondsOf(own.periodStart),
      periodEnd: secondsOf(own.periodEnd),
      trialEnd: secondsOf(own.trialEnd),
      endsAt: secondsOf(own.endsAt),
    },
    Math.floor(now / 1000),
    AFFORD_WITHIN,
  );
  if (!month.ok) return { ok: false, why: 'not-now' };
  const { affordUsed, affordInAll } = billing.freeMonths;
  if (affordUsed >= affordInAll) return { ok: false, why: 'used-up' };
  return { ok: true, month, left: affordInAll - affordUsed };
}

const KEY = 'prepenny-billing';
const listeners = new Set<() => void>();
let kept: { readonly raw: string | null; readonly billing: Billing | null } = {
  raw: null,
  billing: null,
};
/** In a browser that keeps nothing, the account's last answer, in memory only. */
let inMemory: Billing | null = null;
let storeWorks = true;

function readKept(): Billing | null {
  if (!storeWorks) return inMemory;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // A browser that keeps nothing: what the account said is kept in memory instead.
    storeWorks = false;
    return inMemory;
  }
  if (raw !== kept.raw) {
    let parsed: unknown = null;
    try {
      parsed = raw === null ? null : JSON.parse(raw);
    } catch {
      parsed = null;
    }
    kept = { raw, billing: billingOf(parsed) };
  }
  return kept.billing;
}

/** What the account said in its last look (data/sync.ts), kept for when there's no signal. */
export function setBilling(raw: unknown): void {
  const billing = billingOf(raw);
  if (billing === null) return;
  const next = JSON.stringify(raw);
  try {
    if (localStorage.getItem(KEY) === next) return;
    localStorage.setItem(KEY, next);
  } catch {
    storeWorks = false;
    inMemory = billing;
  }
  for (const listener of listeners) listener();
}

export function billingNow(): Billing | null {
  return readKept();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** The person's subscription as the account last said, kept up to date. */
export function useBilling(): Billing | null {
  return useSyncExternalStore(subscribe, readKept, () => null);
}

// ---------------------------------------------------------------------------
// The free trial on a phone with no account (D761).

const TRIAL_KEY = 'prepenny-trial';
export const TRIAL_DAYS = 30;
const DAY_MS = 86_400_000;

/** The moment PrePenny first showed this phone's own plan, noted once, by the phone's clock. */
export function notePhoneTrial(now: number = Date.now()): void {
  try {
    if (localStorage.getItem(TRIAL_KEY) === null) localStorage.setItem(TRIAL_KEY, String(now));
  } catch {
    // Nothing kept: no trial is counted, so nothing is asked.
  }
}

/** When the free trial on this phone ends, as a time, or null when it hasn't started. */
export function phoneTrialEndsAt(): string | null {
  try {
    const first = Number(localStorage.getItem(TRIAL_KEY));
    if (!Number.isSafeInteger(first) || first <= 0) return null;
    return new Date(first + TRIAL_DAYS * DAY_MS).toISOString();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// When a change needs a subscription (D762).

export type Limit =
  /** The account's trial has ended, or its subscription, or its place through an organisation. */
  | { readonly why: 'trial-ended' | 'ended' | 'place-ended'; readonly signedIn: true }
  /** The trial on this phone, with no account, has ended. */
  | { readonly why: 'phone-trial-ended'; readonly signedIn: false };

const past = (moment: string | null, now: number) =>
  moment !== null && Number.isFinite(Date.parse(moment)) && Date.parse(moment) <= now;

/**
 * Whether changes other than ticks, balance updates and spends ask to
 * subscribe: never on the example, never before the account has said, and
 * otherwise as the account last said, counting time passed since with no signal.
 */
export function limitOf(input: {
  readonly billing: Billing | null;
  readonly signedIn: boolean;
  readonly isExample: boolean;
  readonly now: number;
  readonly phoneEndsAt: string | null;
}): Limit | null {
  const { billing, now } = input;
  if (input.isExample) return null;
  if (input.signedIn) {
    if (billing === null) return null;
    if (billing.access === 'ended') {
      return {
        why:
          billing.place?.ended === true ? 'place-ended' : billing.hadOne ? 'ended' : 'trial-ended',
        signedIn: true,
      };
    }
    if (billing.access === 'trial' && past(billing.endsAt, now)) {
      return { why: 'trial-ended', signedIn: true };
    }
    if (billing.access === 'place' && past(billing.endsAt, now)) {
      return { why: 'place-ended', signedIn: true };
    }
    if (billing.access !== 'trial' && past(billing.endsAt, now)) {
      return { why: 'ended', signedIn: true };
    }
    return null;
  }
  if (past(input.phoneEndsAt, now)) return { why: 'phone-trial-ended', signedIn: false };
  return null;
}

/** What still saves without a subscription: ticks, balance updates and spends (brief 8.7 test 7). */
const ALWAYS_SAVES = new Set<RecordWrite['kind']>(['tick', 'balance-update', 'spend']);

export function needsSubscription(writes: readonly RecordWrite[]): boolean {
  return writes.some((write) => !ALWAYS_SAVES.has(write.kind));
}

// ---------------------------------------------------------------------------
// Asking to subscribe, from any screen.

export type AskReason = keyof typeof strings.billing.ask.titles;

let asking: AskReason | null = null;
const askListeners = new Set<() => void>();

export function askToSubscribe(reason: AskReason): void {
  asking = reason;
  for (const listener of askListeners) listener();
}

export function stopAsking(): void {
  asking = null;
  for (const listener of askListeners) listener();
}

export function useAsking(): AskReason | null {
  return useSyncExternalStore(
    (listener) => {
      askListeners.add(listener);
      return () => askListeners.delete(listener);
    },
    () => asking,
    () => null,
  );
}

// ---------------------------------------------------------------------------
// Words.

/** "69p", or "£1.04" from £1 up. */
export function weekWords(pence: number): string {
  return pence < 100 ? t.pence(pence) : formatMoney(pence);
}

/** "£2.99 a month, about 69p a week" (brief 4.17). */
export function priceWords(price: Price): string {
  return t.price(
    formatMoney(price.pence),
    price.every,
    weekWords(weeklyPence(price.pence, price.every)),
  );
}

/** The lowest price offered, for "Subscribe from £1.99 a month, about 46p a week". */
export function fromPrice(prices: readonly Price[]): Price | null {
  const monthly = prices.filter((one) => one.every === 'month');
  const all = monthly.length > 0 ? monthly : prices;
  return all.reduce<Price | null>(
    (lowest, one) => (lowest === null || one.pence < lowest.pence ? one : lowest),
    null,
  );
}

/** A moment as the UK calendar date it falls on: payments are at 9am UTC, always that UK day. */
export function ukDate(moment: string | number): string {
  const ms = typeof moment === 'number' ? moment * 1000 : Date.parse(moment);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

export const dayWords = (moment: string | number) => formatDay(ukDate(moment), localToday());

/** Days left until a moment, counting today: "24 days left", and 0 on the last day. */
export function daysLeft(moment: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(moment) - now) / 86_400_000) - 1);
}

/**
 * When the first payment can be, for someone subscribing now: after the free
 * trial (D814), and, for their own subscription, after a place that's known
 * to end (step 5d, D880), so nothing is paid for days they already have. A
 * Couple covers a partner from the start, so it doesn't wait for a place.
 * The billing function works it out the same way.
 */
export function freeUntil(billing: Billing, kind: Kind): string | null {
  const { trialEndsAt, place } = billing;
  const placeEnds =
    kind !== 'couple' && place !== null && !place.ended && place.ends ? place.until : null;
  if (placeEnds === null) return trialEndsAt;
  if (trialEndsAt === null) return placeEnds;
  return Date.parse(placeEnds) > Date.parse(trialEndsAt) ? placeEnds : trialEndsAt;
}

/** What happens if someone subscribes now, in words (D764), from the same rules as the server's. */
export function firstPaymentWords(
  price: Price,
  day: number,
  /** When the first payment can be (freeUntil). */
  free: string | null,
  now: number,
): string {
  const first: FirstPayment = firstPayment(
    Math.floor(now / 1000),
    free === null ? null : Math.floor(Date.parse(free) / 1000),
    day,
  );
  const money = formatMoney(price.pence);
  const nth = t.nth(day);
  const date = dayWords(first.at);
  if (first.how === 'free-until') {
    return price.every === 'month'
      ? t.sheet.freeUntil(date, money, nth)
      : t.sheet.freeUntilYear(date, money);
  }
  if (first.how === 'today') {
    return price.every === 'month' ? t.sheet.today(money, nth) : t.sheet.todayYear(money);
  }
  return price.every === 'month'
    ? t.sheet.partNow(date, money, nth)
    : t.sheet.partNowYear(date, money);
}

// ---------------------------------------------------------------------------
// The billing function.

export type Problem = keyof typeof strings.billing.problems;

export type Done<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: Problem };

const KNOWN = new Set<string>(Object.keys(strings.billing.problems));

export const problemWords = (problem: Problem) => strings.billing.problems[problem];

/** Asks the billing function, as the person signed in on this phone. */
export async function askBilling<T>(body: Record<string, unknown>): Promise<Done<T>> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, problem: 'offline' };
  }
  try {
    const client = await signedInClient();
    if (client === null) return { ok: false, problem: 'not-allowed' };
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
      return {
        ok: false,
        problem: typeof code === 'string' && KNOWN.has(code) ? (code as Problem) : 'other',
      };
    }
    return { ok: true, value: data as T };
  } catch {
    return {
      ok: false,
      problem: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'other',
    };
  }
}

export interface DayChangeAnswer {
  readonly from: number;
  readonly to: number;
  readonly days: number;
  readonly extraPence: number;
}

/** Goes to a page on Stripe's own site: Checkout or the customer portal. */
export function goTo(url: string): void {
  window.location.assign(url);
}
