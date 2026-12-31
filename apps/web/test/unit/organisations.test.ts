// Places for organisations on the phone and on the organisation's own page
// (step 5d, D875 to D891): what a place costs, the link, what the server's
// answers mean, and what a place means for someone's own subscription. The
// rules themselves are on the server, and are tested there
// (supabase/tests/database/59-organisations.test.sql and
// scripts/billing-function.test.ts).

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { placesWrong } from '../../components/PlacesBox.tsx';
import { moreLine } from '../../components/SubscriptionParts.tsx';
import {
  type Billing,
  billingOf,
  firstPaymentWords,
  freeUntil,
  limitOf,
} from '../../lib/billing.ts';
import { dashboardOf, organisationWords } from '../../lib/organisation-client.ts';
import {
  forgetPlaceCode,
  keepPlaceCode,
  keptPlaceCode,
  PLACE_KEY,
  placeCodeFrom,
  placeLink,
  placeLookOf,
} from '../../lib/place-link.ts';
import { countWords, placePriceOf, placesTyped, yearWords } from '../../lib/place-price.ts';
import { strings } from '../../strings/en-GB.ts';

const now = Date.parse('2027-06-15T09:00:00Z');
const PRICE = { month_pence: 150, year_pence: 1800, fewest: 10, most: 1000, shown_from: 5 };

/** The server's answer for someone with a place, their trial long over. */
function billing(changes: Record<string, unknown> = {}): Billing {
  const found = billingOf({
    access: 'place',
    ends_at: null,
    trial_ends_at: '2027-01-31T09:00:00Z',
    own: null,
    prices: [
      { kind: 'solo', every: 'month', pence: 299 },
      { kind: 'couple', every: 'month', pence: 449 },
    ],
    founders: { in_all: 500, left: 0, mine: null },
    free_months: null,
    organisation_place: {
      organisation: 'Riverside Homes',
      ended: false,
      ends: false,
      until: '2028-01-01T14:30:00Z',
    },
    ...changes,
  });
  if (found === null) throw new Error('not an answer');
  return found;
}

const limit = (one: Billing) =>
  limitOf({ billing: one, signedIn: true, isExample: false, now, phoneEndsAt: null });

describe('what places cost (D879)', () => {
  it('£1.50 a person a month is £18.00 a place a year: 10 for £180.00, 25 for £450.00', () => {
    expect(placePriceOf(PRICE)).toEqual({
      monthPence: 150,
      yearPence: 1800,
      fewest: 10,
      most: 1000,
      shownFrom: 5,
    });
    expect(yearWords(10, 1800)).toBe('£180.00');
    expect(yearWords(25, 1800)).toBe('£450.00');
    expect(yearWords(1000, 1800)).toBe('£18,000.00');
    expect(countWords(1000)).toBe('1,000');
  });

  it("isn't on sale without a whole price, so nothing can be guessed", () => {
    for (const wrong of [null, {}, { ...PRICE, year_pence: 0 }, { ...PRICE, fewest: 1.5 }]) {
      expect(placePriceOf(wrong)).toBeNull();
    }
  });

  it('takes a whole number from the fewest to the most, and says so for anything else', () => {
    expect(placesTyped('10', 10, 1000)).toBe(10);
    expect(placesTyped(' 1,000 ', 10, 1000)).toBe(1000);
    for (const wrong of ['9', '1001', '', 'ten', '12.5', '-12', '1e3']) {
      expect(placesTyped(wrong, 10, 1000), wrong).toBeNull();
    }
    expect(placesWrong(10, 1000)).toBe('Type a number from 10 to 1,000, for example 25.');
  });
});

describe('the link (D878)', () => {
  const code = 'aB3_xY-9kLmN0pQrStUvWx';
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'localStorage');
  });

  it("has its secret after a #, so it's never sent to the site", () => {
    const link = placeLink(code, 'https://prepenny.co.uk');
    expect(link).toBe(`https://prepenny.co.uk/place/#${code}`);
    expect(new URL(link).pathname).toBe('/place/');
    expect(placeCodeFrom(new URL(link).hash)).toBe(code);
    for (const wrong of [
      '',
      '#',
      '#short',
      '#aB3_xY-9kLmN0pQrStUv<x>',
      '#two words here and more',
    ]) {
      expect(placeCodeFrom(wrong), wrong).toBeNull();
    }
  });

  it('is kept while its person signs in, then forgotten', () => {
    const items = new Map<string, string>();
    Reflect.set(globalThis, 'localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    });
    keepPlaceCode(code);
    expect(items.get(PLACE_KEY)).toBe(code);
    expect(keptPlaceCode()).toBe(code);
    forgetPlaceCode();
    expect(items.size).toBe(0);
    // A private window that keeps nothing: no link kept, and nothing breaks.
    Reflect.deleteProperty(globalThis, 'localStorage');
    keepPlaceCode(code);
    expect(keptPlaceCode()).toBeNull();
  });

  it("reads what the server says about it, and nothing that isn't an answer", () => {
    expect(
      placeLookOf({
        state: 'open',
        organisation: 'Riverside Homes',
        shown_from: 5,
        until: '2028-01-01T14:30:00Z',
        another: null,
        pays: 'solo',
        covered: false,
      }),
    ).toMatchObject({
      state: 'open',
      organisation: 'Riverside Homes',
      shownFrom: 5,
      pays: 'solo',
    });
    // Only a plain yes says it won't carry on.
    const look = { state: 'open', organisation: 'Riverside Homes', shown_from: 5 };
    expect(placeLookOf({ ...look, ends: true })?.ends).toBe(true);
    expect(placeLookOf(look)?.ends).toBe(false);
    expect(
      placeLookOf({ ...look, shown_from: undefined }),
      'what they see is always said',
    ).toBeNull();
    expect(placeLookOf({ state: 'not-found' })?.state).toBe('not-found');
    expect(placeLookOf({ state: 'something-new' })).toBeNull();
    expect(placeLookOf(null)).toBeNull();
  });
});

describe("the organisation's own page (D876)", () => {
  const answer = {
    status: 'organisation',
    name: 'Riverside Homes',
    code: 'aB3_xY-9kLmN0pQrStUvWx',
    state: 'going',
    places: 10,
    in_use: 7,
    shown_from: 5,
    counted_at: '2027-06-15T05:00:00Z',
    next_places: 10,
    pence: 1800,
    period_start: '2027-01-01T14:30:00Z',
    period_end: '2028-01-01T14:30:00Z',
    ends_at: null,
    ended_at: null,
    has_customer: true,
    price: PRICE,
    now: '2027-06-15T09:00:00Z',
  };

  it('is counts only: a name or an address sent by mistake is never read', () => {
    const read = dashboardOf({ ...answer, people: ['sam@example.com'], last_joined: 'today' });
    expect(read).toMatchObject({ kind: 'organisation', organisation: { places: 10, inUse: 7 } });
    expect(JSON.stringify(read)).not.toMatch(/sam@example|today|people|joined/);
  });

  it('says how many are in use only from 5, whatever the answer holds (D891)', () => {
    const inUse = (in_use: unknown) => {
      const read = dashboardOf({ ...answer, in_use });
      return read?.kind === 'organisation' ? read.organisation.inUse : 'unread';
    };
    expect(inUse(null)).toBeNull();
    expect(inUse(undefined)).toBeNull();
    for (const under of [0, 1, 2, 3, 4]) expect(inUse(under)).toBeNull();
    expect(inUse(5)).toBe(5);
    expect(dashboardOf({ ...answer, shown_from: undefined }), 'never shown by mistake').toBeNull();
    expect(strings.places.use.fewer('5', '10')).toBe('Fewer than 5 of 10 places in use');
  });

  it("the help article says the database's own setting", () => {
    const migration = readFileSync(
      new URL('../../../../supabase/migrations/20261226100000_organisations.sql', import.meta.url),
      'utf8',
    );
    const from = /shown_from integer not null default (\d+)/.exec(migration)?.[1];
    expect(from).toBe('5');
    const article = readFileSync(
      new URL(
        '../../../../content/help/14-a-place-through-work-or-your-landlord.md',
        import.meta.url,
      ),
      'utf8',
    );
    expect(article).toContain(`they see only that it's fewer than ${from}.`);
    // What can still be worked out is said in the same words on the link's page.
    for (const line of strings.place.workOut(from ?? '')) expect(article).toContain(`- ${line}\n`);
  });

  it("says a sign-in without an organisation, someone's own, and an answer that isn't one", () => {
    expect(dashboardOf({ status: 'none', price: PRICE })).toMatchObject({ kind: 'none' });
    expect(dashboardOf({ status: 'uses-prepenny' })).toEqual({ kind: 'uses-prepenny' });
    expect(dashboardOf({ ...answer, state: 'new' })).toBeNull();
    expect(dashboardOf('no')).toBeNull();
  });

  it('has words for every problem the server and the billing function can give', () => {
    for (const problem of Object.keys(strings.places.problems)) {
      expect(organisationWords(problem as keyof typeof strings.places.problems)).toMatch(/\.$/);
    }
    expect(organisationWords('bad-name')).toBe(strings.places.name.missing);
  });
});

describe('a place, for the person who has it (D880)', () => {
  // The phone's clock is set, as a date's words have the year only when it
  // isn't this year's: the same on any day this runs (D905).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('covers them with no end while the organisation carries on, and More says so', () => {
    const covered = billing();
    expect(covered.place).toEqual({
      organisation: 'Riverside Homes',
      ended: false,
      ends: false,
      until: '2028-01-01T14:30:00Z',
    });
    expect(limit(covered)).toBeNull();
    expect(moreLine(covered, null, null, now)).toBe('Your place through Riverside Homes');
  });

  it('known to end, says when, and then asks them to subscribe', () => {
    const place = {
      organisation: 'Riverside Homes',
      ended: false,
      ends: true,
      until: '2028-01-01T14:30:00Z',
    };
    const ending = billing({ organisation_place: place, ends_at: place.until });
    expect(limit(ending)).toBeNull();
    expect(moreLine(ending, null, null, now)?.replace(/\s/g, ' ')).toBe(
      'Your place ends on Sat 1 Jan 2028',
    );
    // A phone that hasn't heard yet knows by itself once the date passes.
    const later = Date.parse('2028-01-01T14:31:00Z');
    expect(
      limitOf({ billing: ending, signedIn: true, isExample: false, now: later, phoneEndsAt: null }),
    ).toEqual({ why: 'place-ended', signedIn: true });
    const ended = billing({ access: 'ended', organisation_place: { ...place, ended: true } });
    expect(limit(ended)).toEqual({ why: 'place-ended', signedIn: true });
    expect(moreLine(ended, limit(ended), null, now)).toBe('Your place has ended');
  });

  it("subscribing before a place's end pays nothing until then, but Couple, which covers a partner, doesn't wait", () => {
    const ending = billing({
      ends_at: '2028-01-01T14:30:00Z',
      organisation_place: {
        organisation: 'Riverside Homes',
        ended: false,
        ends: true,
        until: '2028-01-01T14:30:00Z',
      },
    });
    expect(freeUntil(ending, 'solo')).toBe('2028-01-01T14:30:00Z');
    expect(freeUntil(ending, 'founders')).toBe('2028-01-01T14:30:00Z');
    expect(freeUntil(ending, 'couple')).toBe('2027-01-31T09:00:00Z');
    // The first payment is on the day they choose, once the place has ended:
    // on the 5th, Wed 5 Jan 2028; on the 1st, the day it ends itself.
    const first = (day: number) =>
      firstPaymentWords(
        { kind: 'solo', every: 'month', pence: 299 },
        day,
        freeUntil(ending, 'solo'),
        now,
      ).replace(/\s/g, ' ');
    expect(first(5)).toBe('No payment until Wed 5 Jan 2028. Then £2.99 on the 5th of each month.');
    expect(first(1)).toBe('No payment until Sat 1 Jan 2028. Then £2.99 on the 1st of each month.');
    // A longer free trial still counts, and a place that carries on has no end to wait for.
    const trial = { ...ending, trialEndsAt: '2028-02-10T09:00:00Z' };
    expect(freeUntil(trial, 'solo')).toBe('2028-02-10T09:00:00Z');
    expect(freeUntil(billing(), 'solo')).toBe('2027-01-31T09:00:00Z');
  });

  it("an answer without a place, or half of one, says there's none", () => {
    expect(billing({ access: 'trial', organisation_place: null }).place).toBeNull();
    expect(billing({ organisation_place: { organisation: '' } }).place).toBeNull();
  });
});
