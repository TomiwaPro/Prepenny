// Step 5c on the phone (D818 to D828): a friend's code and link, whether the
// founders' price is offered, and what "Can't afford it this month" would do.
// The rules that stop any of it being gamed are on the server, and are tested
// there (supabase/tests/database/55-founders-referrals-free-months.test.sql);
// these are what the phone shows and keeps.

import { afterEach, describe, expect, it } from 'vitest';
import {
  affordNow,
  type Billing,
  billingOf,
  foundersOffered,
  offeredPrices,
} from '../../lib/billing.ts';
import {
  cleanCode,
  codeFromHash,
  FRIEND_KEY,
  finalProblem,
  forgetFriendCode,
  friendLink,
  keepFriendCode,
  keptFriendCode,
  looksLikeCode,
} from '../../lib/referral.ts';

const PRICES = [
  { kind: 'solo', every: 'month', pence: 299 },
  { kind: 'solo', every: 'year', pence: 2499 },
  { kind: 'couple', every: 'month', pence: 449 },
  { kind: 'couple', every: 'year', pence: 3499 },
  { kind: 'founders', every: 'month', pence: 199 },
  { kind: 'founders', every: 'year', pence: 1499 },
];

/** The server's answer for someone in their free trial, with these changes. */
function billing(changes: Record<string, unknown> = {}): Billing {
  const found = billingOf({
    access: 'trial',
    ends_at: '2027-01-04T09:00:00Z',
    trial_ends_at: '2027-01-04T09:00:00Z',
    own: null,
    prices: PRICES,
    founders: { in_all: 500, left: 3, mine: null },
    free_months: null,
    ...changes,
  });
  if (found === null) throw new Error('not an answer');
  return found;
}

/** Someone paying £2.99 on the 1st, whose next payment is on Fri 1 Jan 2027. */
function paying(own: Record<string, unknown> = {}, changes: Record<string, unknown> = {}) {
  return billing({
    access: 'own',
    own: {
      kind: 'solo',
      every: 'month',
      status: 'active',
      pence: 299,
      period_start: '2026-12-01T09:00:00Z',
      period_end: '2027-01-01T09:00:00Z',
      ends_at: null,
      trial_end: null,
      charge_day: 1,
      extra_pence: 0,
      ...own,
    },
    ...changes,
  });
}

const at = (moment: string) => Date.parse(moment);
const seconds = (moment: string) => Date.parse(moment) / 1000;

describe("a friend's code (D822)", () => {
  it('is 8 letters and numbers, leaving out 0, O, 1 and I, which look alike', () => {
    expect(looksLikeCode('7K3QX9PA')).toBe(true);
    expect(looksLikeCode('23456789')).toBe(true);
    for (const code of [
      '7K3QX9P0',
      '7K3QX9PO',
      '7K3QX9P1',
      '7K3QX9PI',
      '7K3QX9P',
      '7K3QX9PAB',
      '',
    ]) {
      expect(looksLikeCode(code), code).toBe(false);
    }
    // Small letters are made capitals first, by cleanCode.
    expect(looksLikeCode('7k3qx9pa')).toBe(false);
  });

  it('as typed: spaces, dashes and small letters are tidied away', () => {
    expect(cleanCode(' 7k3q-x9pa ')).toBe('7K3QX9PA');
    expect(cleanCode('7K3Q X9PA')).toBe('7K3QX9PA');
    expect(cleanCode('')).toBe('');
  });

  it("is sent after a '#', so it never reaches the website (D828)", () => {
    expect(friendLink('7K3QX9PA', 'https://prepenny.co.uk')).toBe(
      'https://prepenny.co.uk/app/#friend=7K3QX9PA',
    );
  });

  it("is read from a link's '#friend=' only when it has a code's shape", () => {
    expect(codeFromHash('#friend=7K3QX9PA')).toBe('7K3QX9PA');
    expect(codeFromHash('#friend=7k3qx9pa')).toBe('7K3QX9PA');
    expect(codeFromHash('#friend=7K3Q-X9PA')).toBe('7K3QX9PA');
    for (const hash of [
      '',
      '#',
      '#friend=',
      '#friend=7K3QX9P0',
      '#friend=7K3QX9PA&more=1',
      '#invite=7K3QX9PA',
      '#friend=<script>',
      `#friend=${'A'.repeat(21)}`,
    ]) {
      expect(codeFromHash(hash), hash).toBeNull();
    }
  });

  it("a refusal is final, so a link's code isn't tried again, but being offline isn't", () => {
    expect(finalProblem('friend-code-own')).toBe(true);
    expect(finalProblem('friend-code-unknown')).toBe(true);
    expect(finalProblem('friend-code-already')).toBe(true);
    expect(finalProblem('friend-code-too-late')).toBe(true);
    expect(finalProblem('offline')).toBe(false);
    expect(finalProblem('other')).toBe(false);
  });
});

describe("a friend's code kept on the phone until someone signs in (D828)", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'localStorage');
  });

  function phoneStore() {
    const items = new Map<string, string>();
    const store = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        items.set(key, value);
      },
      removeItem: (key: string) => {
        items.delete(key);
      },
    };
    Reflect.set(globalThis, 'localStorage', store);
    return items;
  }

  it('is kept, read back and forgotten', () => {
    const items = phoneStore();
    expect(keptFriendCode()).toBeNull();
    keepFriendCode('7K3QX9PA');
    expect(items.get(FRIEND_KEY)).toBe('7K3QX9PA');
    expect(keptFriendCode()).toBe('7K3QX9PA');
    forgetFriendCode();
    expect(keptFriendCode()).toBeNull();
    expect(items.has(FRIEND_KEY)).toBe(false);
  });

  it("anything else kept under its name isn't taken for a code", () => {
    const items = phoneStore();
    items.set(FRIEND_KEY, 'not a code');
    expect(keptFriendCode()).toBeNull();
  });

  it('a browser that keeps nothing loses nothing else: the code can still be typed', () => {
    Reflect.set(globalThis, 'localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => keepFriendCode('7K3QX9PA')).not.toThrow();
    expect(keptFriendCode()).toBeNull();
    expect(() => forgetFriendCode()).not.toThrow();
  });
});

describe("the founders' price on the subscribe sheet (D818, D819)", () => {
  it('is offered while places are left, in place of Solo at its own price', () => {
    const now = billing();
    expect(now.founders).toEqual({ inAll: 500, left: 3, mine: null });
    expect(foundersOffered(now)).toBe(true);
    expect(offeredPrices(now).filter((one) => one.kind === 'founders')).toHaveLength(2);
  });

  it('has gone once no places are left, by itself', () => {
    const gone = billing({ founders: { in_all: 500, left: 0, mine: null } });
    expect(foundersOffered(gone)).toBe(false);
    expect(offeredPrices(gone).map((one) => one.kind)).toEqual([
      'solo',
      'solo',
      'couple',
      'couple',
    ]);
  });

  it("stays offered to someone whose place is held while Stripe's page is open, even as the last", () => {
    expect(foundersOffered(billing({ founders: { in_all: 500, left: 0, mine: 'held' } }))).toBe(
      true,
    );
  });

  it('is never offered again to someone who has had a place, even with places left', () => {
    expect(foundersOffered(billing({ founders: { in_all: 500, left: 40, mine: 'taken' } }))).toBe(
      false,
    );
    expect(foundersOffered(billing({ founders: { in_all: 500, left: 40, mine: 'lost' } }))).toBe(
      false,
    );
  });

  it("isn't offered when the server has no founders' prices", () => {
    const none = billing({ prices: PRICES.filter((one) => one.kind !== 'founders') });
    expect(foundersOffered(none)).toBe(false);
  });

  it("an answer that isn't one gives no places, never a made-up count", () => {
    expect(billing({ founders: null }).founders).toEqual({ inAll: 500, left: 0, mine: null });
    expect(billing({ founders: { in_all: 500, left: -2, mine: 'mine' } }).founders).toEqual({
      inAll: 500,
      left: 0,
      mine: null,
    });
    expect(billing({ founders: { in_all: 500, left: 2.5 } }).founders.left).toBe(0);
  });
});

describe('free months as the phone reads them (D820 to D824)', () => {
  it('each count and the newest month given', () => {
    const months = billing({
      free_months: {
        afford_used: 1,
        afford_in_all: 3,
        afford_next_at: null,
        friend_used: 2,
        friend_in_all: 12,
        waiting: 1,
        friends_waiting: 3,
        from_a_friend: 'given',
        last: { why: 'support', how: 'move', moved_to: '2027-02-05T09:00:00Z', access_until: null },
        limit_at: null,
      },
    }).freeMonths;
    expect(months).toEqual({
      affordUsed: 1,
      affordInAll: 3,
      affordNextAt: null,
      friendUsed: 2,
      friendInAll: 12,
      waiting: 1,
      friendsWaiting: 3,
      fromAFriend: 'given',
      last: { why: 'support', how: 'move', movedTo: '2027-02-05T09:00:00Z', accessUntil: null },
      limitAt: null,
    });
  });

  it('with nothing from the server: none used, 3 and 12 in all, and nothing given', () => {
    const months = billing().freeMonths;
    expect(months.affordUsed).toBe(0);
    expect(months.affordInAll).toBe(3);
    expect(months.friendInAll).toBe(12);
    expect(months.last).toBeNull();
    expect(months.fromAFriend).toBeNull();
  });

  it("a month given for a reason it doesn't know is left out", () => {
    const months = billing({ free_months: { last: { why: 'gift', how: 'move' } } }).freeMonths;
    expect(months.last).toBeNull();
  });
});

describe('"Can\'t afford it this month" (D821)', () => {
  it('moves a payment due within 31 days to the same day a month later', () => {
    const now = affordNow(paying(), at('2026-12-06T10:00:00Z'));
    expect(now).toEqual({
      ok: true,
      month: {
        ok: true,
        how: 'move',
        from: seconds('2027-01-01T09:00:00Z'),
        to: seconds('2027-02-01T09:00:00Z'),
      },
      left: 3,
    });
  });

  it('says how many are left after some are used', () => {
    const now = affordNow(
      paying({}, { free_months: { afford_used: 2, afford_in_all: 3 } }),
      at('2026-12-06T10:00:00Z'),
    );
    expect(now.ok && now.left).toBe(1);
  });

  it('once all 3 are used, says so rather than offering a 4th', () => {
    expect(
      affordNow(
        paying({}, { free_months: { afford_used: 3, afford_in_all: 3 } }),
        at('2026-12-06T10:00:00Z'),
      ),
    ).toEqual({ ok: false, why: 'used-up' });
  });

  it("isn't there while the next payment is more than 31 days away", () => {
    expect(
      affordNow(paying({ period_end: '2027-01-08T09:00:00Z' }), at('2026-12-06T10:00:00Z')),
    ).toEqual({ ok: false, why: 'not-now' });
  });

  it("after a payment that didn't go through, lets that payment go", () => {
    const now = affordNow(paying({ status: 'past_due' }), at('2026-12-06T10:00:00Z'));
    expect(now.ok && now.month.how).toBe('let-go');
    expect(now.ok && now.month.to).toBe(seconds('2027-01-01T09:00:00Z'));
  });

  it("isn't there on a subscription that's been cancelled, as it stops anyway", () => {
    expect(
      affordNow(paying({ ends_at: '2027-01-01T09:00:00Z' }), at('2026-12-06T10:00:00Z')),
    ).toEqual({ ok: false, why: 'not-now' });
  });

  it("isn't there for someone a partner's Couple covers, or in a free trial: only for whoever pays (D826)", () => {
    expect(
      affordNow(billing({ access: 'partner', payer: 'Jess' }), at('2026-12-06T10:00:00Z')),
    ).toEqual({
      ok: false,
      why: 'not-now',
    });
    expect(affordNow(billing(), at('2026-12-06T10:00:00Z'))).toEqual({ ok: false, why: 'not-now' });
  });

  it('in the free trial after subscribing, moves the first payment', () => {
    const now = affordNow(
      paying({
        status: 'trialing',
        period_end: '2027-01-04T09:00:00Z',
        trial_end: '2027-01-04T09:00:00Z',
      }),
      at('2026-12-06T10:00:00Z'),
    );
    expect(now.ok && now.month).toEqual({
      ok: true,
      how: 'move',
      from: seconds('2027-01-04T09:00:00Z'),
      to: seconds('2027-02-04T09:00:00Z'),
    });
  });
});
