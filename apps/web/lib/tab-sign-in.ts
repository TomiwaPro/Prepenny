'use client';

// A sign-in of its own, for one browser tab only: the support dashboard's
// (step 4j, D641, D642, lib/support-client.ts) and an organisation's
// (step 5d, D877, lib/organisation-client.ts). It's by a 6-digit code by
// email, with the email's link as a backup, with Supabase Auth as the app
// has, but it never touches the app's own sign-in or plan: each has its own
// client and its own place in the tab's store (sessionStorage), which the
// browser empties when the tab closes.
//
// Nothing here writes an email address, a code or anything about money to
// the console or anywhere else (CLAUDE.md).

import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { signInConfig } from './sign-in-config.ts';
import { fetchWithTimeLimit } from './time-limit.ts';
import { appVersion } from './version.ts';

export type Who =
  | { readonly status: 'off' }
  | { readonly status: 'checking' }
  | { readonly status: 'signed-out' }
  | { readonly status: 'signed-in'; readonly id: string };

/** Why something didn't work, for the words on the page. */
export type SignInProblem =
  | { readonly kind: 'offline' }
  | { readonly kind: 'server' }
  | { readonly kind: 'off' }
  | { readonly kind: 'wait'; readonly seconds: number }
  | { readonly kind: 'too-many-emails' }
  | { readonly kind: 'too-many-tries' }
  /** A code that's wrong or has run out, or a link used already. */
  | { readonly kind: 'code-refused' }
  | { readonly kind: 'email-refused' }
  /** The authenticator app's code doesn't match. */
  | { readonly kind: 'app-code-wrong' };

export type Done<T = true> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: SignInProblem };

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const WAIT = /after (\d+) seconds?/i;

export function problemOf(error: unknown): SignInProblem {
  if (error === null || typeof error !== 'object') {
    return offline() ? { kind: 'offline' } : { kind: 'server' };
  }
  const { code, status, message, name } = error as {
    code?: unknown;
    status?: unknown;
    message?: unknown;
    name?: unknown;
  };
  if (name === 'AuthRetryableFetchError' || status === 0 || code === undefined) {
    return offline() ? { kind: 'offline' } : { kind: 'server' };
  }
  switch (code) {
    case 'over_email_send_rate_limit': {
      const seconds = typeof message === 'string' ? WAIT.exec(message)?.[1] : undefined;
      return seconds === undefined
        ? { kind: 'too-many-emails' }
        : { kind: 'wait', seconds: Number(seconds) };
    }
    case 'over_request_rate_limit':
      return { kind: 'too-many-tries' };
    case 'otp_expired':
    case 'otp_disabled':
      return { kind: 'code-refused' };
    case 'mfa_verification_failed':
    case 'mfa_challenge_expired':
    case 'invalid_credentials':
      return { kind: 'app-code-wrong' };
    case 'email_address_invalid':
    case 'email_address_not_authorized':
    case 'validation_failed':
      return { kind: 'email-refused' };
    case 'signup_disabled':
    case 'email_provider_disabled':
      return { kind: 'off' };
    default:
      return offline() ? { kind: 'offline' } : { kind: 'server' };
  }
}

/** This tab's own store, which a browser empties when the tab closes. */
const tabStore = {
  getItem(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      // A browser that keeps nothing: the sign-in lasts until the page closes.
    }
  },
  removeItem(key: string): void {
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Nothing was kept.
    }
  },
};

const whoOf = (session: Session | null): Who =>
  session === null ? { status: 'signed-out' } : { status: 'signed-in', id: session.user.id };

const serverWho: Who = { status: 'checking' };

export interface TabSignIn {
  /** Who's signed in in this tab, kept up to date. */
  readonly useWho: () => Who;
  /** Supabase's client for this sign-in, made once, when it's first needed. */
  readonly client: () => Promise<SupabaseClient>;
  /** Checks the sign-in this tab keeps, if any, when the page opens. */
  readonly check: () => Promise<void>;
  /** Emails a 6-digit code. Its link opens `page`. */
  readonly sendCode: (email: string) => Promise<Done>;
  /** Signs in with the code from the email. */
  readonly checkCode: (email: string, code: string) => Promise<Done>;
  /** Signs in with the email's link: its one-time key, from after the "#". */
  readonly checkLink: (tokenHash: string) => Promise<Done>;
  /** Signs out here: the sign-in this tab keeps ends. */
  readonly signOut: () => Promise<void>;
}

/** One sign-in: `key` is where this tab keeps it, and `page` what the email's link opens. */
export function tabSignIn({
  key,
  page,
}: {
  readonly key: string;
  readonly page: string;
}): TabSignIn {
  let who: Who | null = null;
  const listeners = new Set<() => void>();

  function setWho(next: Who) {
    if (
      who !== null &&
      who.status === next.status &&
      (who.status !== 'signed-in' || (next.status === 'signed-in' && who.id === next.id))
    ) {
      return;
    }
    who = next;
    for (const listener of listeners) listener();
  }

  function currentWho(): Who {
    who ??=
      signInConfig() === null
        ? { status: 'off' }
        : tabStore.getItem(key) === null
          ? { status: 'signed-out' }
          : { status: 'checking' };
    return who;
  }

  let made: Promise<SupabaseClient> | null = null;

  function client(): Promise<SupabaseClient> {
    const config = signInConfig();
    if (config === null) return Promise.reject(new Error('off'));
    made ??= import('@supabase/supabase-js').then(({ createClient }) => {
      // Supabase's library tells every open tab with the same key when one
      // signs in or out, but the sign-in itself is in one tab only: a tab left
      // on "Type your code" while the email's link was opened in another
      // would think it was signed in, with nothing to show for it. So each
      // page has a key of its own, kept under the usual name in its tab.
      const own = `${key}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const usual = (name: string) => name.replace(own, key);
      const one = createClient(config.url, config.key, {
        // The database answers only the version it is (lib/version.ts), and
        // every request has a time limit (D404), as in the app.
        global: {
          headers: { 'x-prepenny-version': appVersion().database },
          fetch: fetchWithTimeLimit(),
        },
        auth: {
          storage: {
            getItem: (name: string) => tabStore.getItem(usual(name)),
            setItem: (name: string, value: string) => tabStore.setItem(usual(name), value),
            removeItem: (name: string) => tabStore.removeItem(usual(name)),
          },
          storageKey: own,
          persistSession: true,
          autoRefreshToken: true,
          // The page reads the email's link itself.
          detectSessionInUrl: false,
        },
      });
      one.auth.onAuthStateChange((_event, session) => setWho(whoOf(session)));
      return one;
    });
    return made;
  }

  const verify = async (ask: Parameters<SupabaseClient['auth']['verifyOtp']>[0]): Promise<Done> => {
    try {
      const { data, error } = await (await client()).auth.verifyOtp(ask);
      if (error !== null) return { ok: false, problem: problemOf(error) };
      setWho(whoOf(data.session));
      return { ok: true, value: true };
    } catch (error) {
      return { ok: false, problem: problemOf(error) };
    }
  };

  return {
    useWho: () =>
      useSyncExternalStore(
        (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        currentWho,
        () => serverWho,
      ),
    client,
    async check() {
      if (signInConfig() === null) {
        setWho({ status: 'off' });
        return;
      }
      if (tabStore.getItem(key) === null) {
        setWho({ status: 'signed-out' });
        return;
      }
      try {
        const { data } = await (await client()).auth.getSession();
        setWho(whoOf(data.session));
      } catch {
        setWho({ status: 'signed-out' });
      }
    },
    async sendCode(email) {
      try {
        const { error } = await (await client()).auth.signInWithOtp({
          email,
          options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}${page}` },
        });
        if (error !== null) return { ok: false, problem: problemOf(error) };
        return { ok: true, value: true };
      } catch (error) {
        return { ok: false, problem: problemOf(error) };
      }
    },
    checkCode: (email, code) => verify({ email, token: code, type: 'email' }),
    checkLink: (tokenHash) => verify({ token_hash: tokenHash, type: 'email' }),
    async signOut() {
      try {
        await (await client()).auth.signOut({ scope: 'local' });
      } catch {
        // It's gone from this tab whatever Supabase says.
      }
      tabStore.removeItem(key);
      setWho({ status: 'signed-out' });
    },
  };
}
