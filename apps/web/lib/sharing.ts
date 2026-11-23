'use client';

// Shared plans (brief 4.14, step 3f): invites by link or email, asking to
// join, "Allow" and "Don't allow", who's in the plan, sharing accounts and
// claiming pay. The database decides what each step may do
// (supabase/migrations, step 3f): this file only asks, and turns its short
// refusal codes into problems the screens put in words.
//
// Nothing here writes an email address, an invite link's secret or anything
// about money to the console or anywhere else (CLAUDE.md).

import type { Nation } from '@prepenny/engine';
import { signedInClient } from './account.ts';
import { newId, timeNow } from './ids.ts';
import { siteOrigin } from './site.ts';

export type Role = 'editor' | 'viewer';

/** What an invite is now, for the person who opened its link. */
export type InviteState =
  | 'open'
  | 'waiting'
  /** Allowed, waiting for the asker's phone to bring their plan in (D426). */
  | 'allowed'
  | 'joined'
  | 'not-allowed'
  | 'used'
  | 'ran-out'
  | 'cancelled'
  | 'not-found'
  | 'yours'
  | 'member'
  | 'has-a-plan'
  | 'full';

const STATES: readonly InviteState[] = [
  'open',
  'waiting',
  'allowed',
  'joined',
  'not-allowed',
  'used',
  'ran-out',
  'cancelled',
  'not-found',
  'yours',
  'member',
  'has-a-plan',
  'full',
];

/** Why something didn't work, as a code the screens turn into words. */
export type SharingProblem =
  | { readonly kind: 'offline' }
  | { readonly kind: 'server' }
  | { readonly kind: 'needs-name' }
  | { readonly kind: 'bad-email' }
  | { readonly kind: 'too-many-emails' }
  | { readonly kind: 'full' }
  | { readonly kind: 'view-only' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'not-waiting' }
  | { readonly kind: 'ran-out' }
  | { readonly kind: 'has-a-plan' }
  | { readonly kind: 'not-pay' }
  | { readonly kind: 'pay-has-details' }
  /** The inviter's plan changed its bank holidays since the person was told (D426). */
  | { readonly kind: 'nation-changed' }
  /** Something in the person's plan couldn't be moved, so nothing was: they're still in their own (D426). */
  | { readonly kind: 'could-not-move' }
  /** The invite can't be asked with: what it is now. */
  | { readonly kind: 'invite'; readonly state: InviteState }
  /** Money moves between these accounts and other private ones: share them too, or neither. */
  | { readonly kind: 'share-together'; readonly ids: readonly string[] }
  /** These payments are kept as "From Jess" in a shared account (D16). */
  | { readonly kind: 'share-has-halves'; readonly ids: readonly string[] }
  /** Step 3g: someone else shared it, so only they make it private (D462). */
  | { readonly kind: 'not-yours' }
  /** The other person has things of their own on it: these, of those this person can see (D462). */
  | { readonly kind: 'partner-things'; readonly ids: readonly string[] }
  /** A card the other person has a budget of their own on (step 4m, D673). */
  | { readonly kind: 'partner-budget' }
  /** A shared goal is kept in the account. */
  | { readonly kind: 'goal-here'; readonly ids: readonly string[] }
  /** Money moves between the account and these shared ones. */
  | { readonly kind: 'move-together'; readonly ids: readonly string[] }
  /** A goal kept in a private account can't be shared. */
  | { readonly kind: 'goal-in-private-account' }
  /** Something the change changed has been changed again since, so it can't be undone (D457). */
  | { readonly kind: 'changed-since' }
  | { readonly kind: 'undone-already' }
  | { readonly kind: 'cant-undo' }
  /** This person can only view, so the server refused it (D51). */
  | { readonly kind: 'not-allowed' }
  /** Nobody else is in the plan, so there's nothing to leave (D468). */
  | { readonly kind: 'alone' };

export type Done<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: SharingProblem };

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

function idsIn(details: unknown): string[] {
  try {
    const parsed = JSON.parse(typeof details === 'string' ? details : '[]') as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((one): one is string => typeof one === 'string')
      : [];
  } catch {
    return [];
  }
}

/** A refusal from PrePenny's database, as a problem. Only its code is read, never what it holds. */
export function problemOf(error: unknown): SharingProblem {
  if (error === null || typeof error !== 'object') {
    return offline() ? { kind: 'offline' } : { kind: 'server' };
  }
  const { message, details } = error as { message?: unknown; details?: unknown };
  switch (message) {
    case 'needs-name':
    case 'bad-email':
    case 'too-many-emails':
    case 'full':
    case 'view-only':
    case 'not-found':
    case 'not-waiting':
    case 'ran-out':
    case 'has-a-plan':
    case 'not-pay':
    case 'pay-has-details':
    case 'nation-changed':
    case 'not-yours':
    case 'goal-in-private-account':
    case 'changed-since':
    case 'undone-already':
    case 'cant-undo':
    case 'not-allowed':
    case 'alone':
    case 'partner-budget':
      return { kind: message };
    case 'share-together':
    case 'share-has-halves':
    case 'partner-things':
    case 'goal-here':
    case 'move-together':
      return { kind: message, ids: idsIn(details) };
    case 'bad-record':
    case 'family-broken':
      return { kind: 'could-not-move' };
    default:
      if (typeof message === 'string' && (STATES as readonly string[]).includes(message)) {
        return { kind: 'invite', state: message as InviteState };
      }
      return offline() ? { kind: 'offline' } : { kind: 'server' };
  }
}

/** Calls one of PrePenny's own steps on the server, signed in. */
async function call<T>(name: string, args: Record<string, unknown>): Promise<Done<T>> {
  try {
    const client = await signedInClient();
    if (client === null) return { ok: false, problem: { kind: 'server' } };
    const { data, error } = await client.rpc(name, args);
    if (error !== null) return { ok: false, problem: problemOf(error) };
    return { ok: true, value: data as T };
  } catch (error) {
    return { ok: false, problem: problemOf(error) };
  }
}

// ---------------------------------------------------------------------------
// The invite link.

/** Where an invite link's secret waits while its person signs in, on this phone only. */
export const JOIN_KEY = 'prepenny-join';

/**
 * The invite link: PrePenny's join page, with the secret after a "#", so it's
 * never sent to the site. On the live app it's always prepenny.co.uk, even
 * when the phone has the old address open (lib/site.ts).
 */
export function inviteLink(token: string, origin: string = siteOrigin()): string {
  return `${origin}/join/#${token}`;
}

/** "Finish joining" on any screen: the join page for the invite with this id, after a "#". */
export function finishJoiningLink(invite: string): string {
  return `/join/#invite=${invite}`;
}

/** The invite's id from "#invite=…", when the join page is opened to finish joining. */
export function inviteIdFrom(hash: string): string | null {
  const found = /^#?invite=([0-9a-f-]{36})$/.exec(hash.trim());
  return found?.[1] ?? null;
}

/** The secret from a link opened on this page, or one kept while signing in. */
export function tokenFrom(hash: string): string | null {
  const found = hash.replace(/^#/, '').trim();
  return /^[A-Za-z0-9_-]{20,100}$/.test(found) ? found : null;
}

export function keepToken(token: string): void {
  try {
    localStorage.setItem(JOIN_KEY, token);
  } catch {
    // A private window may keep nothing: the person opens the link again after signing in.
  }
}

export function keptToken(): string | null {
  try {
    return tokenFrom(localStorage.getItem(JOIN_KEY) ?? '');
  } catch {
    return null;
  }
}

export function forgetToken(): void {
  try {
    localStorage.removeItem(JOIN_KEY);
  } catch {
    // Nothing kept.
  }
}

// ---------------------------------------------------------------------------
// The steps.

export interface MadeInvite {
  readonly invite: string;
  readonly role: Role;
  /** The link's secret, for a link only: an email carries the link itself. */
  readonly token: string | null;
  readonly expiresAt: string;
}

export async function makeInvite(
  planId: string,
  role: Role,
  nickname: string,
  email: string | null,
): Promise<Done<MadeInvite>> {
  const answer = await call<{
    invite: string;
    role: Role;
    token: string | null;
    expires_at: string;
  }>('make_invite', { plan: planId, role, nickname, email });
  if (!answer.ok) return answer;
  return {
    ok: true,
    value: {
      invite: answer.value.invite,
      role: answer.value.role,
      token: answer.value.token,
      expiresAt: answer.value.expires_at,
    },
  };
}

export function cancelInvite(invite: string): Promise<Done<unknown>> {
  return call('cancel_invite', { invite });
}

export interface InviteLook {
  readonly state: InviteState;
  readonly role: Role;
  /** The name of the person who made the plan, when the invite is for this person. */
  readonly inviter: string | null;
  readonly expiresAt: string | null;
  /** The invite's own id, given only to the person who asked with it. */
  readonly invite: string | null;
  /** The person has a plan of their own, alone in it, which comes with them (D426). */
  readonly brings: boolean;
  /**
   * Only once the inviter has let them in, with a plan that comes: the bank
   * holidays of both plans, the inviter's and theirs. Before that, nothing
   * about the inviter's plan itself (D439).
   */
  readonly holidays: { readonly nation: Nation; readonly ownNation: Nation } | null;
}

const NATION_NAMES: readonly unknown[] = ['england-and-wales', 'scotland', 'northern-ireland'];

/** What the server says about an invite, as the join page reads it. */
export function lookOf(value: {
  state?: unknown;
  role?: unknown;
  inviter?: unknown;
  expires_at?: unknown;
  invite?: unknown;
  brings?: unknown;
  nation?: unknown;
  own_nation?: unknown;
}): InviteLook {
  const state = (STATES as readonly unknown[]).includes(value.state)
    ? (value.state as InviteState)
    : 'not-found';
  return {
    state,
    role: value.role === 'viewer' ? 'viewer' : 'editor',
    inviter: typeof value.inviter === 'string' ? value.inviter : null,
    expiresAt: typeof value.expires_at === 'string' ? value.expires_at : null,
    invite: typeof value.invite === 'string' ? value.invite : null,
    brings: value.brings === true,
    holidays:
      state === 'allowed' &&
      value.brings === true &&
      NATION_NAMES.includes(value.nation) &&
      NATION_NAMES.includes(value.own_nation)
        ? { nation: value.nation as Nation, ownNation: value.own_nation as Nation }
        : null,
  };
}

export async function lookAtInvite(token: string): Promise<Done<InviteLook>> {
  const answer = await call<Record<string, unknown>>('look_at_invite', { token });
  return answer.ok ? { ok: true, value: lookOf(answer.value) } : answer;
}

/** The invite this person asked with, by its id: for "Finish joining", where the link isn't to hand. */
export async function lookAtMyInvite(invite: string): Promise<Done<InviteLook>> {
  const answer = await call<Record<string, unknown>>('look_at_my_invite', { invite });
  return answer.ok ? { ok: true, value: lookOf(answer.value) } : answer;
}

/**
 * "Join and bring my plan" (D426): once allowed, the server makes this
 * person a member and moves their own plan in, private to them, in one step.
 * `nation` is the inviter's plan's bank holidays, as the person was shown.
 */
export function joinWithMyPlan(invite: string, nation: Nation): Promise<Done<unknown>> {
  return call('join_with_my_plan', { invite, nation, edit: newId(), made_at: timeNow() });
}

/** Someone let into a plan, whose phone still has to bring their plan in: "Finish joining". */
export interface Joining {
  readonly invite: string;
  readonly inviter: string;
}

export function joiningOf(value: unknown): Joining[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((one: Record<string, unknown>) =>
    typeof one?.invite === 'string' && typeof one.inviter === 'string'
      ? [{ invite: one.invite, inviter: one.inviter }]
      : [],
  );
}

export async function askToJoin(token: string, nickname: string): Promise<Done<InviteLook>> {
  const answer = await call<Record<string, unknown>>('ask_to_join', { token, nickname });
  return answer.ok ? { ok: true, value: lookOf(answer.value) } : answer;
}

export function answerJoin(invite: string, allow: boolean): Promise<Done<unknown>> {
  return call('answer_join', { invite, allow });
}

/** Someone who asked to join this person's plan, for "Jess wants to join your plan". */
export interface JoinRequest {
  readonly invite: string;
  readonly plan: string;
  readonly role: Role;
  readonly nickname: string;
  /** The email address they signed in with, so the owner knows who it is. */
  readonly email: string;
  readonly askedAt: string;
}

export function requestsOf(value: unknown): JoinRequest[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((one: Record<string, unknown>) =>
    typeof one?.invite === 'string' &&
    typeof one.plan === 'string' &&
    typeof one.nickname === 'string' &&
    typeof one.email === 'string' &&
    typeof one.asked_at === 'string'
      ? [
          {
            invite: one.invite,
            plan: one.plan,
            role: one.role === 'viewer' ? ('viewer' as const) : ('editor' as const),
            nickname: one.nickname,
            email: one.email,
            askedAt: one.asked_at,
          },
        ]
      : [],
  );
}

export interface Member {
  readonly person: string;
  readonly role: 'owner' | Role;
  readonly nickname: string;
}

export interface Sharing {
  readonly members: readonly Member[];
  readonly maxMembers: number;
  readonly myName: string;
  /** The owner's invite still open or waiting, or the last one. */
  readonly invite: {
    readonly id: string;
    readonly role: Role;
    readonly email: string | null;
    readonly state: InviteState;
    readonly expiresAt: string;
    /** Who was allowed in, while their phone brings their plan (D426). */
    readonly asker: string | null;
  } | null;
  readonly requests: readonly JoinRequest[];
}

export async function sharingOf(planId: string): Promise<Done<Sharing>> {
  const answer = await call<{
    members: { person: string; role: Member['role']; nickname: string }[];
    max_members: number;
    my_name: string;
    invite: {
      id: string;
      role: Role;
      email: string | null;
      state: InviteState;
      expires_at: string;
      asker?: string | null;
    } | null;
    requests: unknown;
  }>('sharing', { plan: planId });
  if (!answer.ok) return answer;
  const value = answer.value;
  return {
    ok: true,
    value: {
      members: value.members,
      maxMembers: value.max_members,
      myName: value.my_name ?? '',
      invite:
        value.invite === null
          ? null
          : {
              id: value.invite.id,
              role: value.invite.role,
              email: value.invite.email,
              state: value.invite.state,
              expiresAt: value.invite.expires_at,
              asker: typeof value.invite.asker === 'string' ? value.invite.asker : null,
            },
      requests: requestsOf(value.requests),
    },
  };
}

/** "Share these accounts": the server's own step (PLAN.md item 26). */
export function shareAccounts(planId: string, accounts: readonly string[]): Promise<Done<unknown>> {
  return call('share_accounts', {
    plan: planId,
    accounts,
    edit: newId(),
    made_at: timeNow(),
  });
}

/** "This is my pay" (D418): shared pay someone else added becomes this person's, for its whole family. */
export function claimPay(planId: string, familyId: string): Promise<Done<unknown>> {
  return call('claim_pay', { plan: planId, family: familyId, edit: newId(), made_at: timeNow() });
}

// ---------------------------------------------------------------------------
// Step 3g: Activity, undo, roles, and who sees what.

/** The plan's changes this person may see, newest first, 50 at a time (D456). */
export function planActivity(
  planId: string,
  olderThan: string | null = null,
): Promise<Done<unknown>> {
  return call('plan_activity', { plan: planId, older_than: olderThan });
}

/** "Undo this change" in Activity: one of this person's own changes, undone as a new one (D457). */
export function undoChange(planId: string, undone: string): Promise<Done<unknown>> {
  return call('undo_change', { plan: planId, undone, edit: newId(), made_at: timeNow() });
}

/** "Change what Tom can do": the plan's owner only (D461). */
export function changeRole(planId: string, person: string, role: Role): Promise<Done<unknown>> {
  return call('change_role', { plan: planId, person, role });
}

/** "Make it private": a shared account, debt or goal this person shared (D462). */
export function makePrivate(
  planId: string,
  what: 'account' | 'debt' | 'goal',
  record: string,
): Promise<Done<unknown>> {
  return call('make_private', { plan: planId, what, record, edit: newId(), made_at: timeNow() });
}

/** "Share it": a debt or savings goal of this person's own (D463). */
export function shareRecord(
  planId: string,
  what: 'debt' | 'goal',
  record: string,
): Promise<Done<unknown>> {
  return call('share_record', { plan: planId, what, record, edit: newId(), made_at: timeNow() });
}

/** A payment's History in its sheet: every change to it, for as long as the plan exists (D469). */
export function paymentHistory(
  planId: string,
  familyId: string,
  originalDate: string,
): Promise<Done<unknown>> {
  return call('payment_history', { plan: planId, family: familyId, original_date: originalDate });
}

/** What leaving gave back: the leaver's new plan, and whether the copy came with it. */
export interface Left {
  readonly plan: string;
  readonly copied: boolean;
}

/**
 * "Leave this plan" (D468): this person's own things go into a new plan of
 * their own, with the id made here as every plan's is, and a copy of the
 * shared accounts if they chose one.
 */
export async function leavePlan(planId: string, keepCopy: boolean): Promise<Done<Left>> {
  const answer = await call<Record<string, unknown>>('leave_plan', {
    plan: planId,
    keep_copy: keepCopy,
    new_plan: newId(),
    edit: newId(),
    made_at: timeNow(),
  });
  if (!answer.ok) return answer;
  const plan = answer.value?.plan;
  return typeof plan === 'string'
    ? { ok: true, value: { plan, copied: answer.value?.copied === true } }
    : { ok: false, problem: { kind: 'server' } };
}
