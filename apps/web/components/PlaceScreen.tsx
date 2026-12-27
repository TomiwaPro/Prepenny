'use client';

// The page an organisation's link opens (step 5d, D878, D880), at /place/#…
//
// What it says first is who has paid, until when, and what they can and
// can't see: only how many places are in use, and only once a few are, never
// who, and what that could still tell them, before anything is asked. Then "Sign up or sign in", or "Use my place" for someone signed in.
// The link's secret comes after a "#", is taken out of the address at once,
// and waits on this phone while its person signs in.
//
// Someone who has PrePenny another way already is told so, in words only
// they see: their own subscription, a partner's Couple, or a place through
// another organisation. Nothing of theirs is ever cancelled for them.

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { lookAgainNow } from '../data/sync.ts';
import { checkSignIn, useAccount } from '../lib/account.ts';
import { dayWords } from '../lib/billing.ts';
import {
  forgetPlaceCode,
  keepPlaceCode,
  keptPlaceCode,
  lookAtPlace,
  type PlaceLook,
  type PlaceProblem,
  placeCodeFrom,
  takePlace,
} from '../lib/place-link.ts';
import { countWords } from '../lib/place-price.ts';
import { signInConfig } from '../lib/sign-in-config.ts';
import { strings } from '../strings/en-GB.ts';
import { Problem } from './Fields.tsx';
import formStyles from './Form.module.css';
import { OrganisationFrame } from './OrganisationFrame.tsx';
import styles from './Organisations.module.css';
import screenStyles from './Screens.module.css';
import signInStyles from './SignInScreen.module.css';

const t = strings.place;

type Seen =
  | { readonly kind: 'looking' }
  | { readonly kind: 'no-link' }
  | { readonly kind: 'failed'; readonly problem: PlaceProblem }
  | { readonly kind: 'looked'; readonly look: PlaceLook };

/** What the organisation can and can't see, before anything is asked. */
function WhatTheySee({ look }: { readonly look: PlaceLook }) {
  const id = useId();
  const from = countWords(look.shownFrom);
  return (
    <section
      className={screenStyles.card}
      aria-labelledby={`${id}-sees`}
      data-testid="what-they-see"
    >
      <h2 id={`${id}-sees`} className={screenStyles.cardTitle}>
        {t.seesHeading(look.organisation)}
      </h2>
      <p className={screenStyles.line}>{t.sees}</p>
      <p className={screenStyles.line}>{t.seesFewer(from)}</p>
      <div className={styles.workOut}>
        <h3 className={styles.neverHeading}>{t.workOutHeading}</h3>
        <ul className={styles.points}>
          {t.workOut(from).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <div className={styles.never}>
        <h3 className={styles.neverHeading}>{t.neverHeading}</h3>
        <ul className={styles.points}>
          {t.never.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <p className={screenStyles.line}>{t.yours}</p>
    </section>
  );
}

export function PlaceScreen() {
  const account = useAccount();
  const [code, setCode] = useState<string | null>(null);
  const [seen, setSeen] = useState<Seen>({ kind: 'looking' });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [justTaken, setJustTaken] = useState(false);
  const message = useRef<HTMLParagraphElement>(null);
  const off = signInConfig() === null;
  const status = account.status;

  useEffect(() => {
    void checkSignIn();
  }, []);

  // The link's secret: from the address, kept while signing in, and taken out
  // of the address, so it isn't left in the browser's history.
  useEffect(() => {
    const fromLink = placeCodeFrom(window.location.hash);
    if (fromLink !== null) {
      keepPlaceCode(fromLink);
      window.history.replaceState(null, '', '/place/');
    }
    const found = fromLink ?? keptPlaceCode();
    if (found === null) setSeen({ kind: 'no-link' });
    else setCode(found);
  }, []);

  const look = useCallback(async () => {
    if (code === null) return;
    const answer = await lookAtPlace(code);
    if (!answer.ok) {
      setSeen((now) => (now.kind === 'looked' ? now : { kind: 'failed', problem: answer.problem }));
      return;
    }
    setSeen({ kind: 'looked', look: answer.value });
    // Nothing more to wait for: the link isn't needed after signing in again.
    if (answer.value.state === 'mine' || answer.value.state === 'not-found') forgetPlaceCode();
  }, [code]);

  // Looked at signed out and signed in: only then does it know what they have.
  useEffect(() => {
    if (code !== null && (status === 'signed-in' || status === 'signed-out')) void look();
  }, [code, status, look]);

  useEffect(() => {
    if (justTaken) message.current?.focus();
  }, [justTaken]);

  const found = seen.kind === 'looked' ? seen.look : null;

  async function use(swap: boolean) {
    if (busy || code === null) return;
    setBusy(true);
    setProblem(null);
    const taken = await takePlace(code, swap);
    // What the account can do now, so every screen knows at once.
    if (taken.ok) await lookAgainNow();
    await look();
    setBusy(false);
    if (taken.ok) setJustTaken(true);
    // "Full", "not-found" and "another" are what the page now says itself.
    else if (taken.problem === 'offline') setProblem(strings.signIn.offline);
    else if (taken.problem === 'server') setProblem(t.couldNotLoad);
  }

  /** What someone signed in has already, said to them alone. */
  function already(look: PlaceLook): string | null {
    if (look.pays === 'solo') return t.paysSolo;
    if (look.pays === 'founders') return t.paysFounders;
    if (look.pays === 'couple') return t.paysCouple;
    return look.covered ? t.covered : null;
  }

  const openPlan = (
    <Link className={`${formStyles.main} ${signInStyles.linkButton}`} href="/app/">
      {t.openPlan}
    </Link>
  );
  /** For a link that can't be used now: PrePenny works without one. */
  const without = (
    <div className={screenStyles.actions}>
      <a className={`${formStyles.outlined} ${signInStyles.linkButton}`} href="/">
        {t.openPlan}
      </a>
    </div>
  );

  function body() {
    if (off) {
      return (
        <section className={screenStyles.card}>
          <p className={screenStyles.line}>{t.off}</p>
        </section>
      );
    }
    if (seen.kind === 'no-link' || found?.state === 'not-found') {
      return (
        <section className={screenStyles.card}>
          <p className={screenStyles.line} data-testid="place-message">
            {seen.kind === 'no-link' ? t.noLink : t.notFound}
          </p>
          {without}
        </section>
      );
    }
    if (seen.kind === 'failed') {
      return (
        <section className={screenStyles.card}>
          <p className={screenStyles.line} role="alert">
            {seen.problem === 'offline' ? strings.signIn.offline : t.couldNotLoad}
          </p>
          <div className={screenStyles.actions}>
            <button type="button" className={formStyles.outlined} onClick={() => void look()}>
              {t.tryAgain}
            </button>
          </div>
        </section>
      );
    }
    if (found === null || status === 'checking') {
      return (
        <section className={screenStyles.card}>
          <p className={screenStyles.line} role="status">
            {t.loading}
          </p>
        </section>
      );
    }
    const { organisation, until } = found;
    switch (found.state) {
      case 'organisation-account':
        return (
          <section className={screenStyles.card}>
            <p className={screenStyles.line} data-testid="place-message">
              {t.organisationAccount}
            </p>
          </section>
        );
      case 'full':
        return (
          <section className={screenStyles.card}>
            <p className={screenStyles.line} data-testid="place-message">
              {t.full(organisation)}
            </p>
            {status === 'signed-in' ? null : <p className={screenStyles.line}>{t.fullTrial}</p>}
            {without}
          </section>
        );
      case 'mine':
        return (
          <>
            <section className={screenStyles.card}>
              <p
                ref={message}
                tabIndex={-1}
                className={signInStyles.strong}
                data-testid="place-message"
              >
                {t.mine(organisation)}
              </p>
              {until === null ? null : (
                <p className={screenStyles.line}>
                  {found.ends ? t.mineEnds(dayWords(until)) : t.mineUntil(dayWords(until))}
                </p>
              )}
              {found.pays === null ? null : <p className={screenStyles.line}>{t.minePays}</p>}
              <div className={screenStyles.actions}>
                {openPlan}
                {found.pays === null ? null : (
                  <Link
                    className={`${formStyles.outlined} ${signInStyles.linkButton}`}
                    href="/app/subscription/"
                  >
                    {t.openSubscription}
                  </Link>
                )}
              </div>
            </section>
            <WhatTheySee look={found} />
          </>
        );
      default: {
        const signedIn = status === 'signed-in';
        const another = found.state === 'another' ? (found.another ?? '') : null;
        const has = signedIn ? already(found) : null;
        return (
          <>
            <section className={screenStyles.card}>
              <p className={signInStyles.strong} data-testid="place-message">
                {t.paidFor(organisation)}
              </p>
              <p className={screenStyles.line}>
                {until === null
                  ? t.freeNoDate
                  : found.ends
                    ? t.freeEnds(dayWords(until))
                    : t.free(dayWords(until))}
              </p>
              <p className={screenStyles.line}>{t.what}</p>
            </section>
            <WhatTheySee look={found} />
            <section className={screenStyles.card} data-testid="place-ask">
              {another === null ? null : (
                <p className={screenStyles.line} data-testid="place-another">
                  {t.another(another)}
                </p>
              )}
              {has === null ? null : (
                <p className={formStyles.note} data-testid="place-already">
                  {has}
                </p>
              )}
              {signedIn ? null : (
                <>
                  <p className={screenStyles.line}>{t.signInLine}</p>
                  <p className={screenStyles.line}>{t.ownEmail}</p>
                </>
              )}
              <div className={screenStyles.actions}>
                {signedIn ? (
                  <>
                    <button
                      type="button"
                      className={formStyles.main}
                      aria-disabled={busy}
                      onClick={() => void use(another !== null)}
                    >
                      {another === null ? t.use : t.swap(another)}
                    </button>
                    <a
                      className={`${formStyles.quiet} ${signInStyles.linkButton}`}
                      href="/app/"
                      onClick={() => forgetPlaceCode()}
                    >
                      {t.notNow}
                    </a>
                  </>
                ) : (
                  <Link
                    className={`${formStyles.main} ${signInStyles.linkButton}`}
                    href="/sign-in/?to=sign-up&from=place"
                  >
                    {t.signIn}
                  </Link>
                )}
              </div>
              <p className={styles.busy} role="status">
                {busy ? t.using : ''}
              </p>
              <Problem text={problem} />
            </section>
          </>
        );
      }
    }
  }

  return (
    <OrganisationFrame heading={t.heading} purpose={t.purpose}>
      {body()}
    </OrganisationFrame>
  );
}
