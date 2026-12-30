// Subscriptions on the phone (step 5b, D760 to D772): what the account says,
// when a change asks to subscribe, and the words, prices in weeks included.

import type { RecordWrite } from '@prepenny/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type Billing,
  billingOf,
  daysLeft,
  firstPaymentWords,
  fromPrice,
  limitOf,
  needsSubscription,
  priceWords,
  ukDate,
} from '../../lib/billing.ts';

/** Dates keep their parts together with non-breaking spaces; plain spaces here, for reading. */
const plain = (text: string) => text.replaceAll(' ', ' ');

const PRICES = [
  { kind: 'solo', every: 'month', pence: 299 },
  { kind: 'solo', every: 'year', pence: 2499 },
  { kind: 'couple', every: 'month', pence: 449 },
  { kind: 'couple', every: 'year', pence: 3499 },
] as const;

const server = (over: Record<string, unknown> = {}) => ({
  access: 'trial',
  ends_at: '2026-12-31T10:00:00.000000Z',
  payer: null,
  trial_ends_at: '2026-12-31T10:00:00.000000Z',
  own: null,
  paying_twice: false,
  had_one: false,
  partner_pays: null,
  prices: PRICES,
  ...over,
});

const billing = (over: Record<string, unknown> = {}) => billingOf(server(over)) as Billing;
const at = (text: string) => Date.parse(text);

describe('What the account says', () => {
  it('is read field by field, and anything else is no answer at all', () => {
    expect(billing().access).toBe('trial');
    expect(billing().prices).toEqual(PRICES);
    expect(billingOf(null)).toBeNull();
    expect(billingOf({ access: 'everything' })).toBeNull();
    expect(billingOf('trial')).toBeNull();
    const own = billing({
      access: 'own',
      own: {
        kind: 'solo',
        every: 'month',
        status: 'active',
        pence: 299,
        charge_day: 1,
        extra_pence: 0,
      },
    }).own;
    expect(own).toMatchObject({
      kind: 'solo',
      every: 'month',
      status: 'active',
      pence: 299,
      chargeDay: 1,
    });
  });

  it('keeps only prices it can read', () => {
    const read = billing({
      prices: [...PRICES, { kind: 'family', every: 'month', pence: 1 }, { kind: 'solo' }],
    });
    expect(read.prices).toEqual(PRICES);
  });
});

describe('When a change asks to subscribe (D762)', () => {
  const now = at('2026-12-01T12:00:00Z');
  const signedIn = (b: Billing | null) =>
    limitOf({ billing: b, signedIn: true, isExample: false, now, phoneEndsAt: null });

  it("never on Sam's example, and never before the account has said", () => {
    expect(
      limitOf({
        billing: billing({ access: 'ended' }),
        signedIn: true,
        isExample: true,
        now,
        phoneEndsAt: null,
      }),
    ).toBeNull();
    expect(signedIn(null)).toBeNull();
  });

  it('in the trial, nothing asks; once it has ended, changes ask', () => {
    expect(signedIn(billing())).toBeNull();
    expect(signedIn(billing({ access: 'ended' }))).toEqual({ why: 'trial-ended', signedIn: true });
  });

  it('a trial that ends while the phone has no signal is counted on the phone', () => {
    expect(signedIn(billing({ ends_at: '2026-12-01T11:59:00.000000Z' }))).toEqual({
      why: 'trial-ended',
      signedIn: true,
    });
  });

  it('after a subscription it says the subscription has ended, not the trial', () => {
    expect(signedIn(billing({ access: 'ended', had_one: true }))).toEqual({
      why: 'ended',
      signedIn: true,
    });
    expect(signedIn(billing({ access: 'own', ends_at: '2026-11-30T09:00:00.000000Z' }))).toEqual({
      why: 'ended',
      signedIn: true,
    });
    expect(signedIn(billing({ access: 'own', ends_at: '2027-01-01T09:00:00.000000Z' }))).toBeNull();
    expect(signedIn(billing({ access: 'partner', ends_at: null }))).toBeNull();
    expect(
      signedIn(billing({ access: 'grace', ends_at: '2027-01-01T09:00:00.000000Z' })),
    ).toBeNull();
  });

  it('with no account, the trial on this phone counts', () => {
    const phone = (phoneEndsAt: string | null) =>
      limitOf({ billing: null, signedIn: false, isExample: false, now, phoneEndsAt });
    expect(phone(null)).toBeNull();
    expect(phone('2026-12-20T09:00:00.000Z')).toBeNull();
    expect(phone('2026-11-30T09:00:00.000Z')).toEqual({
      why: 'phone-trial-ended',
      signedIn: false,
    });
  });

  it('ticks, balance updates and spends still save; anything else in a change asks (brief 8.7 test 7)', () => {
    const tick = {
      kind: 'tick',
      seriesId: 'rent',
      originalDate: '2026-12-01',
      value: null,
    } as RecordWrite;
    const balance = { kind: 'balance-update', id: 'b', value: null } as RecordWrite;
    const spend = { kind: 'spend', id: 's', value: null } as RecordWrite;
    const change = {
      kind: 'change',
      seriesId: 'rent',
      originalDate: '2026-12-01',
      value: null,
    } as RecordWrite;
    const series = { kind: 'series', id: 'rent', value: null } as RecordWrite;
    expect(needsSubscription([tick])).toBe(false);
    expect(needsSubscription([balance, tick, tick])).toBe(false);
    expect(needsSubscription([spend])).toBe(false);
    expect(needsSubscription([change])).toBe(true);
    expect(needsSubscription([series])).toBe(true);
    expect(needsSubscription([tick, change])).toBe(true);
    for (const kind of [
      'account',
      'debt',
      'budget',
      'goal',
      'pay-profile',
      'pay-week',
      'pay-adjustment',
      'settings',
    ]) {
      expect(needsSubscription([{ kind, id: 'x', value: null } as RecordWrite]), kind).toBe(true);
    }
  });
});

describe('The words', () => {
  // A date's words depend on the year the phone is in (formatDay), so the
  // phone's clock is set, and they're the same on any day this runs (D905).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: at('2026-12-01T12:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('prices say what they are in weeks too, with no VAT words (brief 4.17, D753)', () => {
    expect(priceWords(PRICES[0])).toBe('£2.99 a month, about 69p a week');
    expect(priceWords(PRICES[1])).toBe('£24.99 a year, about 48p a week');
    expect(priceWords(PRICES[2])).toBe('£4.49 a month, about £1.04 a week');
    expect(priceWords(PRICES[3])).toBe('£34.99 a year, about 67p a week');
    for (const price of PRICES) expect(priceWords(price)).not.toMatch(/VAT/);
  });

  it('"Subscribe from" names the lowest monthly price', () => {
    expect(fromPrice(PRICES)).toEqual(PRICES[0]);
    expect(fromPrice([PRICES[1], PRICES[3]])).toEqual(PRICES[1]);
    expect(fromPrice([])).toBeNull();
  });

  it('a payment at 9am UTC is always on that UK date, summer or winter', () => {
    expect(ukDate('2027-01-01T09:00:00Z')).toBe('2027-01-01');
    expect(ukDate('2027-06-01T09:00:00Z')).toBe('2027-06-01');
    expect(ukDate('2027-03-28T23:30:00Z')).toBe('2027-03-29');
  });

  it('days left count today as a day, and the last day says it ends today', () => {
    expect(daysLeft('2026-12-31T10:00:00Z', at('2026-12-01T12:00:00Z'))).toBe(29);
    expect(daysLeft('2026-12-01T20:00:00Z', at('2026-12-01T12:00:00Z'))).toBe(0);
  });

  it('subscribing in the trial says nothing is paid until it ends', () => {
    expect(
      plain(
        firstPaymentWords(PRICES[0], 1, '2026-12-24T15:00:00.000000Z', at('2026-12-01T12:00:00Z')),
      ),
    ).toBe('No payment until Fri 1 Jan 2027. Then £2.99 on the 1st of each month.');
    expect(
      plain(
        firstPaymentWords(PRICES[1], 27, '2026-12-24T15:00:00.000000Z', at('2026-12-01T12:00:00Z')),
      ),
    ).toBe('No payment until Sun 27 Dec. Then £24.99 on that day each year.');
  });

  it('after the trial, a part now and the full price on the day, as Stripe charges it', () => {
    expect(plain(firstPaymentWords(PRICES[0], 20, null, at('2027-01-05T12:00:00Z')))).toBe(
      'Today, a part payment for the days until Wed 20 Jan 2027. Stripe shows it before you pay. Then £2.99 on the 20th of each month.',
    );
    expect(plain(firstPaymentWords(PRICES[0], 5, null, at('2027-01-05T12:00:00Z')))).toBe(
      '£2.99 today, then on the 5th of each month.',
    );
  });

  it("the year shows only when it isn't this year's, on New Year's Eve and New Year's Day", () => {
    const words = () =>
      plain(firstPaymentWords(PRICES[0], 1, '2027-01-31T10:00:00Z', Date.now()));
    vi.setSystemTime(at('2026-12-31T12:00:00Z'));
    expect(words()).toMatch(/^No payment until Mon 1 Feb 2027\. /);
    vi.setSystemTime(at('2027-01-01T12:00:00Z'));
    expect(words()).toMatch(/^No payment until Mon 1 Feb\. /);
  });
});
