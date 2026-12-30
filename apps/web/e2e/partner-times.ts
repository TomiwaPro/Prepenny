// Times for the tests of a partner's changes (step 4f, D576). A change's
// time is when it reached the account, by the server's clock, so to give
// each test the same times on any day it runs, the changes it makes are
// placed on a day of its own, tomorrow, at UK times, and the reminders
// function is started at moments on that day (supabase/seed.sql's test
// clock).
//
// The test's day is worked out once, when it asks for its times, and kept
// (D904): a test that runs past midnight keeps the day it started with.

import { expect } from '@playwright/test';
import { quoted, sql } from './two-phones.ts';

/** The date and the hour on a UK clock at a moment (the app's own is in lib/reminders.ts, which the test runner can't load). */
function onAUkClock(moment: number): { date: string; hour: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(moment))
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/**
 * A date as PrePenny says it at `moment`, "Fri 13 Nov", with the year only
 * when it isn't that moment's year in the UK. A notification's words are
 * from when it's sent, so give the moment that one is sent: two days apart
 * can be in different years (D904).
 */
export function sayDay(date: string, moment: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
      .formatToParts(new Date(`${date}T12:00:00Z`))
      .map((part) => [part.type, part.value]),
  ) as Record<string, string>;
  const words = [parts.weekday, parts.day, parts.month];
  if (date.slice(0, 4) !== onAUkClock(moment.getTime()).date.slice(0, 4)) {
    words.push(parts.year ?? '');
  }
  return words.join(' ');
}

/** The server's time now, to place only the changes made after it. */
export const serverNow = () => sql(`select app.utc_exact(now())`);

/** A test's own times, counted from the UK date when it asks for them. */
export function testTimes(now: number = Date.now()) {
  const [year, month, day] = onAUkClock(now).date.split('-').map(Number) as [
    number,
    number,
    number,
  ];

  /**
   * A moment on a UK clock, `days` after today, as UTC: 10am is 10am in
   * winter (GMT) and in summer (BST).
   */
  const uk = (days: number, hour: number, minute = 0, second = 0): Date => {
    const guess = Date.UTC(year, month - 1, day + days, hour, minute, second);
    return new Date(guess - (onAUkClock(guess).hour - hour) * 60 * 60 * 1000);
  };

  return {
    uk,
    /** Days until the next Sunday, never today. */
    daysToSunday: 7 - new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    /**
     * Puts every change this person made after `after`, and not placed yet,
     * at a moment on the test's day, as if it reached the account then.
     * Placed changes are from 9am tomorrow on; new ones are before it.
     */
    placeChanges(person: string, after: string, moment: Date) {
      sql(`update public.edits set saved_at = ${quoted(moment.toISOString())}::timestamptz
        where person_id = ${quoted(person)} and saved_at > ${quoted(after)}::timestamptz
          and saved_at < ${quoted(uk(1, 9).toISOString())}::timestamptz`);
    },
  };
}

/** Waits until a payment of this name is in the person's plan on the server. */
export async function onTheServer(person: string, name: string) {
  await expect
    .poll(() =>
      sql(
        `select count(*) from public.series s join public.plan_members m on m.plan_id = s.plan_id where m.person_id = ${quoted(person)} and m.left_at is null and s.name = ${quoted(name)} and not s.deleted`,
      ),
    )
    .toBe('1');
}
