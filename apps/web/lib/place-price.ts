// What a place for an organisation costs (step 5d, D879): PrePenny's own
// settings, from the database, never written in the app. Asked for without
// signing in, by the For organisations page, so nothing of Supabase's own
// code is loaded there for one question.

import { formatMoney } from './money.ts';
import { signInConfig } from './sign-in-config.ts';
import { fetchWithTimeLimit } from './time-limit.ts';
import { appVersion } from './version.ts';

export interface PlacePrice {
  /** One person a month, for the words: the payment itself is for a year. */
  readonly monthPence: number;
  /** One place for a year. */
  readonly yearPence: number;
  readonly fewest: number;
  readonly most: number;
  /** How many places must be in use before an organisation is told the number (D891). */
  readonly shownFrom: number;
}

const whole = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;

/** The server's answer, checked field by field, or null when places aren't on sale. */
export function placePriceOf(raw: unknown): PlacePrice | null {
  if (raw === null || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const monthPence = whole(p.month_pence);
  const yearPence = whole(p.year_pence);
  const fewest = whole(p.fewest);
  const most = whole(p.most);
  const shownFrom = whole(p.shown_from);
  if (monthPence === null || yearPence === null) return null;
  if (fewest === null || most === null || shownFrom === null) return null;
  return { monthPence, yearPence, fewest, most, shownFrom };
}

export type FoundPrice =
  | { readonly kind: 'found'; readonly price: PlacePrice }
  | { readonly kind: 'not-on-sale' }
  | { readonly kind: 'failed'; readonly offline: boolean };

/** Asks the database what a place costs now. */
export async function findPlacePrice(): Promise<FoundPrice> {
  const config = signInConfig();
  if (config === null) return { kind: 'not-on-sale' };
  const failed = (): FoundPrice => ({
    kind: 'failed',
    offline: typeof navigator !== 'undefined' && navigator.onLine === false,
  });
  try {
    const answer = await fetchWithTimeLimit()(`${config.url}/rest/v1/rpc/place_price`, {
      method: 'POST',
      headers: {
        apikey: config.key,
        'content-type': 'application/json',
        'x-prepenny-version': appVersion().database,
      },
      body: '{}',
    });
    if (!answer.ok) return failed();
    const price = placePriceOf(await answer.json());
    return price === null ? { kind: 'not-on-sale' } : { kind: 'found', price };
  } catch {
    return failed();
  }
}

/** "1,000": how many places, in words. */
export const countWords = (count: number): string => count.toLocaleString('en-GB');

/** "£216.00": what that many places cost for a year. */
export const yearWords = (places: number, yearPence: number): string =>
  formatMoney(places * yearPence);

/** The number typed, or null when it isn't a whole number from the fewest to the most. */
export function placesTyped(typed: string, fewest: number, most: number): number | null {
  const clean = typed.trim().replace(/,/g, '');
  if (!/^\d{1,7}$/.test(clean)) return null;
  const places = Number(clean);
  return places >= fewest && places <= most ? places : null;
}
