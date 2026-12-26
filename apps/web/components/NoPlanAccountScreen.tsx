'use client';

// An account that never has a plan, signed in on PrePenny's app. The app
// shows only this, on every page, with no setup and no plan, and a way to
// sign out:
//
// - Support's own (step 4j, D640): "This is PrePenny support's account. Open
//   the support dashboard instead." There's no link to the dashboard: its
//   address is never shown in the app (D641).
// - An organisation's sign-in (step 5d, D877): it's for looking after
//   places, with a link to the page where that's done. That page, Help and
//   Contact us still open, as they never touch a plan.
//
// Each time it opens, the database is asked again, so a phone whose account
// isn't one of these any more goes back to the app as usual.

import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import {
  type NoPlanAccount,
  setNoPlanAccountHere,
  useNoPlanAccountHere,
} from '../data/no-plan-account.ts';
import { anyClient, checkSignIn, signOutNoPlanAccount, useAccount } from '../lib/account.ts';
import { PLACES_PAGE } from '../lib/organisation-client.ts';
import { strings } from '../strings/en-GB.ts';
import formStyles from './Form.module.css';
import own from './NoPlanAccountScreen.module.css';
import styles from './Screens.module.css';
import signInStyles from './SignInScreen.module.css';

const t = strings.supportAccount;

function NoPlanAccountScreen({ which }: { readonly which: NoPlanAccount }) {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const words = which === 'support' ? t : strings.organisationAccount;

  useEffect(() => {
    void checkSignIn();
  }, []);

  useEffect(() => {
    if (account.status !== 'signed-in') return;
    void (async () => {
      try {
        const { data, error } = await (await anyClient()).rpc('support_status');
        const answer = data as { status?: unknown; organisation?: unknown } | null;
        if (error === null && answer?.status === 'no') {
          setNoPlanAccountHere(answer.organisation === true ? 'organisation' : null);
        }
      } catch {
        // No answer: it stays as it is, and is asked again next time.
      }
    })();
  }, [account.status]);

  return (
    <main className={own.alone} data-testid={`${which}-account`}>
      <header className={styles.header}>
        <h1 className={styles.heading}>{words.heading}</h1>
        <p className={styles.purpose}>{words.line}</p>
      </header>
      <p className={styles.line} role="status">
        {busy ? t.signingOut : ''}
      </p>
      <div className={styles.actions}>
        {which === 'organisation' ? (
          // A plain link, so the page loads afresh, outside the app.
          <a className={`${formStyles.main} ${signInStyles.linkButton}`} href={PLACES_PAGE}>
            {strings.organisationAccount.open}
          </a>
        ) : null}
        <button
          type="button"
          className={formStyles.outlined}
          aria-disabled={busy}
          onClick={() => {
            if (busy) return;
            setBusy(true);
            void signOutNoPlanAccount().then(() => window.location.replace('/'));
          }}
        >
          {t.signOut}
        </button>
      </div>
    </main>
  );
}

/** Pages an organisation can still open, as none of them is about a plan. */
const FOR_ORGANISATIONS = ['/organisations', '/help', '/contact'];

/** Every page of the app, unless this phone is signed in to an account that never has a plan. */
export function NoPlanAccountGate({ children }: { readonly children: ReactNode }) {
  const which = useNoPlanAccountHere();
  const path = usePathname();
  if (which === null) return children;
  if (
    which === 'organisation' &&
    FOR_ORGANISATIONS.some((page) => path === page || path.startsWith(`${page}/`))
  ) {
    return children;
  }
  return <NoPlanAccountScreen which={which} />;
}
