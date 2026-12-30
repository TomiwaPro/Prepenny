'use client';

// Signing in to the support dashboard (step 4j, D641, D642), at its own
// address, admin.prepenny.co.uk. Support's account is its own (D640) and
// never needs the app: the dashboard has its own sign-in, by a 6-digit code
// by email, and its own two-step sign-in, with Supabase Auth as the app has.
//
// Nothing from the dashboard is kept on the computer (D642): the sign-in is
// kept for this tab only (lib/tab-sign-in.ts), so closing the tab signs out
// here, and the dashboard keeps no plan, no offline helper and nothing
// else. Nothing here writes an email address, a code or anything about
// money to the console or anywhere else (CLAUDE.md).

import { type Done, problemOf, tabSignIn } from './tab-sign-in.ts';

export { type Done, problemOf, type SignInProblem, type Who } from './tab-sign-in.ts';

/** The dashboard's own sign-in. The email's link opens the dashboard, never the app (supabase/templates). */
const signIn = tabSignIn({ key: 'prepenny-support-sign-in', page: '/' });

/** Who's signed in to the dashboard in this tab, kept up to date. */
export const useSupportSignIn = signIn.useWho;
/** Supabase's client for the dashboard: every support step goes through it. */
export const supportClient = signIn.client;
export const checkSupportSignIn = signIn.check;
export const sendSupportCode = signIn.sendCode;
export const checkSupportCode = signIn.checkCode;
export const checkSupportLink = signIn.checkLink;
export const signOutOfSupport = signIn.signOut;

// ---------------------------------------------------------------------------
// Two-step sign-in, the dashboard's own.

export interface SupportTwoStep {
  /** An authenticator app is set up. */
  readonly on: boolean;
  /** This sign-in has passed its code. */
  readonly passed: boolean;
}

export async function supportTwoStep(): Promise<Done<SupportTwoStep>> {
  try {
    const { data, error } = await (await supportClient()).auth.mfa.getAuthenticatorAssuranceLevel();
    if (error !== null) return { ok: false, problem: problemOf(error) };
    return {
      ok: true,
      value: { on: data.nextLevel === 'aal2', passed: data.currentLevel === 'aal2' },
    };
  } catch (error) {
    return { ok: false, problem: problemOf(error) };
  }
}

/** Checks a code from the authenticator app, for this sign-in. */
export async function passSupportSecondStep(code: string): Promise<Done> {
  try {
    const made = await supportClient();
    const { data: factors, error: listError } = await made.auth.mfa.listFactors();
    if (listError !== null) return { ok: false, problem: problemOf(listError) };
    const id = factors.totp.find((one) => one.status === 'verified')?.id;
    if (id === undefined) return { ok: false, problem: { kind: 'server' } };
    const { error } = await made.auth.mfa.challengeAndVerify({ factorId: id, code });
    if (error !== null) return { ok: false, problem: problemOf(error) };
    return { ok: true, value: true };
  } catch (error) {
    return { ok: false, problem: problemOf(error) };
  }
}

export interface NewSupportApp {
  readonly factorId: string;
  /** The picture to scan, as Supabase draws it. */
  readonly qrCode: string;
  /** The key to type into the app by hand, in groups of 4. */
  readonly key: string;
}

/** Starts setting up the authenticator app: nothing changes until its first code is typed. */
export async function startSupportTwoStep(): Promise<Done<NewSupportApp>> {
  try {
    const made = await supportClient();
    const { data: factors } = await made.auth.mfa.listFactors();
    for (const old of factors?.all ?? []) {
      if (old.status !== 'verified') await made.auth.mfa.unenroll({ factorId: old.id });
    }
    const { data, error } = await made.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'PrePenny support',
      issuer: 'PrePenny support',
    });
    if (error !== null) return { ok: false, problem: problemOf(error) };
    return {
      ok: true,
      value: {
        factorId: data.id,
        qrCode: data.totp.qr_code,
        key: data.totp.secret.replace(/(.{4})/g, '$1 ').trim(),
      },
    };
  } catch (error) {
    return { ok: false, problem: problemOf(error) };
  }
}

/** Turns two-step sign-in on with the app's first code; this sign-in has then passed it. */
export async function finishSupportTwoStep(factorId: string, code: string): Promise<Done> {
  try {
    const { error } = await (await supportClient()).auth.mfa.challengeAndVerify({
      factorId,
      code,
    });
    if (error !== null) return { ok: false, problem: problemOf(error) };
    return { ok: true, value: true };
  } catch (error) {
    return { ok: false, problem: problemOf(error) };
  }
}
