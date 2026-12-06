// Founders' places in the end-to-end tests (step 5c, D790). The whole local
// database shares the 500 places, so every test that subscribes says how many
// are left when it starts. GitHub runs one test at a time in each part
// (--workers=1, .github/workflows/end-to-end.yml), so one test's places never
// change under another's feet.

import { expect } from '@playwright/test';
import { LOCAL_SUPABASE } from '../lib/sign-in-config.ts';
import { sql } from './two-phones.ts';

/**
 * Leaves exactly this many founders' places, with the rest taken by nobody,
 * as a deleted account's are (they never come back, D790). Places held for
 * an open Stripe page in earlier tests are let go first.
 */
export function foundersLeft(left: number): void {
  sql(`
    delete from app.founders_places where person_id is null or state = 'held';
    insert into app.founders_places (place, state, taken_at)
    select n, 'taken', now() from generate_series(1, 500) n
    where not exists (select 1 from app.founders_places f where f.place = n)
    order by n
    limit greatest(0, 500 - ${Number(left)} - (select count(*) from app.founders_places));
  `);
  expect(placesLeft(), "founders' places left").toBe(left);
}

/** How many founders' places are left, as the subscribe sheet says. */
export function placesLeft(): number {
  return Number(sql(`select app.founders_json(null) ->> 'left'`));
}

/**
 * Starts the billing function's jobs, as the database does: free months to
 * give and founders' places to check. Locally the database never starts them
 * by itself (supabase/seed.sql), so nothing runs between a test's steps.
 */
export async function runBillingJobs(): Promise<number> {
  const response = await fetch(`${LOCAL_SUPABASE.url}/functions/v1/billing`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-prepenny-tick': sql('select tick from app.billing_settings where one'),
    },
    body: JSON.stringify({ jobs: true }),
  });
  const answer = (await response.json()) as { done?: unknown };
  expect(response.status, JSON.stringify(answer)).toBe(200);
  return Number(answer.done ?? 0);
}
