// Support's own account in the end-to-end tests (step 4j, D617, D640):
// made once and shared by every test, as there's one support, and signed in
// straight from the local Supabase, with two-step sign-in, for requests
// made as support. Used by e2e/support-tools.spec.ts and e2e/security.spec.ts.

import { mkdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { LOCAL_SUPABASE } from '../lib/sign-in-config.ts';
import { appCode } from './totp.ts';
import { LOCAL_SECRET_KEY, quoted, sql } from './two-phones.ts';

/** Support's own account in these tests: one for every test, as there's one support (D617). */
export const SUPPORT = 'prepenny-support@example.com';

export async function json(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

/** A sign-in token for an address, straight from the local Supabase (no email). */
export async function tokenFor(address: string): Promise<string> {
  const link = await json(
    await fetch(`${LOCAL_SUPABASE.url}/auth/v1/admin/generate_link`, {
      method: 'POST',
      headers: { apikey: LOCAL_SECRET_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'magiclink', email: address }),
    }),
  );
  const verified = await json(
    await fetch(`${LOCAL_SUPABASE.url}/auth/v1/verify`, {
      method: 'POST',
      headers: { apikey: LOCAL_SUPABASE.key, 'Content-Type': 'application/json' },
      // A new account's first link is a sign-up one.
      body: JSON.stringify({ type: link.verification_type, token_hash: link.hashed_token }),
    }),
  );
  return verified.access_token as string;
}

/** Turns on two-step sign-in for an account, as its own phone would, and gives back its key. */
export async function turnOnTwoStep(address: string): Promise<string> {
  const token = await tokenFor(address);
  const auth = {
    apikey: LOCAL_SUPABASE.key,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  const factor = await json(
    await fetch(`${LOCAL_SUPABASE.url}/auth/v1/factors`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ factor_type: 'totp', friendly_name: `app-${Date.now()}` }),
    }),
  );
  const key = (factor.totp as { secret: string }).secret;
  const challenge = await json(
    await fetch(`${LOCAL_SUPABASE.url}/auth/v1/factors/${factor.id}/challenge`, {
      method: 'POST',
      headers: auth,
      body: '{}',
    }),
  );
  const verified = await fetch(`${LOCAL_SUPABASE.url}/auth/v1/factors/${factor.id}/verify`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ challenge_id: challenge.id, code: appCode(key) }),
  });
  expect(verified.ok, 'two-step sign-in is on').toBe(true);
  return key;
}

/** A one-time sign-in key for an address's email link, straight from the local Supabase (no email). */
export async function linkKeyFor(address: string): Promise<string> {
  const link = await json(
    await fetch(`${LOCAL_SUPABASE.url}/auth/v1/admin/generate_link`, {
      method: 'POST',
      headers: { apikey: LOCAL_SECRET_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'magiclink', email: address }),
    }),
  );
  return link.hashed_token as string;
}

/**
 * Support's own account, made once for every test, and the database told
 * it's support, as the Database workflow does from the SUPPORT_EMAIL secret
 * (D640). One test at a time (a folder made atomically is the lock), as a
 * new sign-in link for an address ends the one before: the work given is
 * done while the lock is held.
 */
export async function withSupport<T>(work: () => Promise<T>): Promise<T> {
  const lock = join(tmpdir(), 'prepenny-support-account.lock');
  for (let waited = 0; ; waited += 1) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      // A lock left by a test that stopped part-way is taken after a minute.
      try {
        if (Date.now() - statSync(lock).mtimeMs > 60_000) rmSync(lock, { recursive: true });
      } catch {
        // Gone already.
      }
      if (waited > 600) throw new Error('Support account lock never freed');
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  try {
    // Its first sign-in makes the account and proves its address.
    if (sql(`select count(*) from auth.users where email = ${quoted(SUPPORT)}`) === '0') {
      await tokenFor(SUPPORT);
    }
    expect(sql(`select app.set_support(${quoted(SUPPORT)})`)).toBe('set');
    return await work();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

/** The authenticator app's key for support's account, once it's set up. */
export const supportKey = () =>
  sql(`select f.secret from auth.mfa_factors f join auth.users u on u.id = f.user_id
    where u.email = ${quoted(SUPPORT)} and f.status = 'verified' order by f.created_at limit 1`);

/**
 * A sign-in for support's own account with two-step sign-in passed, as on
 * the dashboard once the authenticator app's code is typed: what support's
 * steps need (D619). Two-step sign-in is turned on first if it isn't yet.
 */
export async function supportToken(): Promise<string> {
  return withSupport(async () => {
    if (supportKey() === '') await turnOnTwoStep(SUPPORT);
    const token = await tokenFor(SUPPORT);
    const factor = sql(`select f.id from auth.mfa_factors f join auth.users u on u.id = f.user_id
      where u.email = ${quoted(SUPPORT)} and f.status = 'verified' order by f.created_at limit 1`);
    const auth = {
      apikey: LOCAL_SUPABASE.key,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
    const challenge = await json(
      await fetch(`${LOCAL_SUPABASE.url}/auth/v1/factors/${factor}/challenge`, {
        method: 'POST',
        headers: auth,
        body: '{}',
      }),
    );
    const verified = await json(
      await fetch(`${LOCAL_SUPABASE.url}/auth/v1/factors/${factor}/verify`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ challenge_id: challenge.id, code: appCode(supportKey()) }),
      }),
    );
    expect(typeof verified.access_token, 'support has passed two-step sign-in').toBe('string');
    return verified.access_token as string;
  });
}
