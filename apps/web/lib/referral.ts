// Refer a friend (step 5c, brief 4.17, D822, D823).
//
// Each person has a code of 8 letters and numbers, made the first time they
// open Refer a friend. Their link is the app's address with the code after a
// "#", like an invite link (lib/sharing.ts), so it's never sent to the site:
// https://prepenny.co.uk/app/#friend=7K3QX9PA. The phone that opens it keeps
// the code until someone is signed in, then hands it to the account once.
// Signing out clears it with everything else (data/forget.ts).
//
// The rules that stop it being gamed are all on the server (D823): the free
// months come only after the friend's first real payment, never for one's
// own code or another address or card of one's own, and 12 a year at most.

import { signedInClient } from './account.ts';
import { siteOrigin } from './site.ts';

/** Where a friend's code from a link waits on this phone until someone signs in. */
export const FRIEND_KEY = 'prepenny-friend-code';

const LETTERS = /^[2-9A-HJ-NP-Z]{8}$/;

/** A code as typed or linked: letters and numbers only, in capitals. */
export function cleanCode(typed: string): string {
  return typed.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/** Whether it has the shape of a code: 8 of the letters and numbers codes use. */
export function looksLikeCode(code: string): boolean {
  return LETTERS.test(code);
}

/** The person's link, to send to a friend. On the live app it's always prepenny.co.uk (lib/site.ts). */
export function friendLink(code: string, origin: string = siteOrigin()): string {
  return `${origin}/app/#friend=${code}`;
}

/** The code in an address's "#friend=…", or null. */
export function codeFromHash(hash: string): string | null {
  const found = /^#friend=([A-Za-z0-9-]{1,20})$/.exec(hash);
  if (found === null) return null;
  const code = cleanCode(found[1] ?? '');
  return looksLikeCode(code) ? code : null;
}

export function keepFriendCode(code: string): void {
  try {
    localStorage.setItem(FRIEND_KEY, code);
  } catch {
    // A browser that keeps nothing: the code can still be typed on Refer a friend.
  }
}

export function keptFriendCode(): string | null {
  try {
    const kept = localStorage.getItem(FRIEND_KEY);
    return kept !== null && looksLikeCode(kept) ? kept : null;
  } catch {
    return null;
  }
}

export function forgetFriendCode(): void {
  try {
    localStorage.removeItem(FRIEND_KEY);
  } catch {
    // Nothing kept to forget.
  }
}

export type ReferProblem =
  | 'friend-code-unknown'
  | 'friend-code-own'
  | 'friend-code-already'
  | 'friend-code-too-late'
  | 'offline'
  | 'other';

export type Referred<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: ReferProblem };

const REFUSALS = new Set<string>([
  'friend-code-unknown',
  'friend-code-own',
  'friend-code-already',
  'friend-code-too-late',
]);

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

async function call<T>(name: string, args: Record<string, unknown>): Promise<Referred<T>> {
  if (offline()) return { ok: false, problem: 'offline' };
  try {
    const client = await signedInClient();
    if (client === null) return { ok: false, problem: 'other' };
    const { data, error } = await client.rpc(name, args);
    if (error !== null) {
      const message = (error as { message?: unknown }).message;
      return {
        ok: false,
        problem:
          typeof message === 'string' && REFUSALS.has(message)
            ? (message as ReferProblem)
            : offline()
              ? 'offline'
              : 'other',
      };
    }
    return { ok: true, value: data as T };
  } catch {
    return { ok: false, problem: offline() ? 'offline' : 'other' };
  }
}

/** The person's own code, made the first time it's asked for. */
export async function myFriendCode(): Promise<Referred<string>> {
  const done = await call<{ code?: unknown }>('referral_code', {});
  if (!done.ok) return done;
  const code = typeof done.value?.code === 'string' ? done.value.code : '';
  return looksLikeCode(code) ? { ok: true, value: code } : { ok: false, problem: 'other' };
}

/** Keeps a friend's code on the account: once, before the first subscription, never their own. */
export async function saveFriendCode(code: string): Promise<Referred<true>> {
  const done = await call<unknown>('use_friend_code', { code });
  return done.ok ? { ok: true, value: true } : done;
}

/** Whether a refusal is final, so a kept code from a link is let go rather than tried again. */
export function finalProblem(problem: ReferProblem): boolean {
  return problem !== 'offline' && problem !== 'other';
}
