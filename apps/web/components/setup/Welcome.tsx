'use client';

// The welcome (brief 4.1, Part 6, step 2e): the name, the tagline, one
// sentence on what PrePenny does, how long setting it up takes (D356), then
// "Make my plan" and "Look at an example plan". Someone part-way through setup carries on from it; someone with a
// plan goes to it. Then "Already have an account? Sign in", or who's signed
// in with "Sign out" (step 3b, D353). On an iPhone in Safari, "Make my plan"
// first suggests adding PrePenny to the Home Screen (step 4d, D549).

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAccount } from '../../lib/account.ts';
import { HELP_ROUTES } from '../../lib/help-routes.ts';
import { suggestOnWelcome, useHomeScreen } from '../../lib/install.ts';
import { isPreview } from '../../lib/preview.ts';
import { choosePreviewExample, type PreviewExample } from '../../lib/preview-example.ts';
import { strings } from '../../strings/en-GB.ts';
import formStyles from '../Form.module.css';
import { SignedInLine } from '../SignedInLine.tsx';
import { SupportFooter } from '../SomethingWrong.tsx';
import { InstallBeforeSetup } from './InstallBeforeSetup.tsx';
import styles from './Setup.module.css';
import { useSetup } from './SetupProvider.tsx';

/** The examples only a pull request's preview offers (steps 5b-2, 5b-3). */
const PREVIEW_EXAMPLES: readonly {
  readonly example: PreviewExample;
  readonly testId: string;
  readonly words: string;
}[] = [
  { example: 'payday', testId: 'payday-example', words: strings.welcome.lookAtPayday },
  { example: 'pay-later', testId: 'pay-later-example', words: strings.welcome.lookAtPayLater },
];

export function Welcome({ inSetup }: { readonly inSetup: boolean }) {
  const { state, start, show } = useSetup();
  const router = useRouter();
  const account = useAccount();
  const home = useHomeScreen();
  const [before, setBefore] = useState(false);
  const [signedOut, setSignedOut] = useState<string | null>(null);
  useEffect(() => {
    // Just signed out from More (step 3b), a sign-in that ended by itself
    // (step 3c), or the account deleted, or the phone emptied (step 3h): say
    // so once, then tidy the address.
    const search = new URLSearchParams(window.location.search);
    const words = search.has('signed-out')
      ? strings.account.signedOut
      : search.has('sign-in-ended')
        ? strings.account.signInEnded
        : search.has('account-deleted')
          ? strings.yourData.deleted
          : search.has('account-deleted-elsewhere')
            ? strings.yourData.deletedElsewhere
            : search.has('removed')
              ? strings.yourData.removed
              : null;
    if (words !== null) {
      setSignedOut(words);
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);
  const ready = state.status === 'ready';
  const progress = ready ? state.progress : null;
  const own = ready ? state.plan : null;
  const done = progress?.step === 'done';
  // Before setup on an iPhone in Safari, for someone not signed in (D549, D554).
  const suggest =
    own === null &&
    suggestOnWelcome(home, false, account.status === 'signed-in' || account.status === 'checking');
  const make =
    own === null
      ? strings.welcome.makeMyPlan
      : done
        ? strings.welcome.goToMyPlan
        : strings.welcome.carryOn;
  const makeMyPlan = async () => {
    await start();
    if (!inSetup) router.push('/setup/');
  };
  return (
    <main className={`${styles.page} ${styles.welcome}`}>
      <p className={styles.signedOut} role="status">
        {signedOut}
      </p>
      <h1 className={styles.name}>{strings.app.name}</h1>
      <p className={styles.tagline}>{strings.app.tagline}</p>
      <p className={styles.description}>{strings.app.description}</p>
      {/* How long setup takes (D356), shown to everyone, so nothing moves as the page loads. */}
      <p className={styles.once}>{strings.welcome.once}</p>
      <button
        type="button"
        className={formStyles.main}
        aria-disabled={!ready}
        aria-haspopup={suggest ? 'dialog' : undefined}
        onClick={async () => {
          if (!ready) return;
          if (done) {
            await show('own');
            router.push('/app/');
            return;
          }
          // Before setup starts, on an iPhone in Safari: the Home Screen first (D546, D549).
          if (suggest) {
            setBefore(true);
            return;
          }
          await makeMyPlan();
        }}
      >
        {make}
      </button>
      <button
        type="button"
        className={formStyles.outlined}
        aria-disabled={!ready}
        onClick={async () => {
          if (!ready) return;
          // Looking at the example never touches the person's own plan.
          choosePreviewExample(null);
          await show('example');
          router.push('/app/');
        }}
      >
        {strings.welcome.lookAtExample}
      </button>
      {/* Only in a pull request's preview: the payday and pay-later examples (steps 5b-2, 5b-3). */}
      {isPreview()
        ? PREVIEW_EXAMPLES.map(({ example, testId, words }) => (
            <button
              key={example}
              type="button"
              className={formStyles.outlined}
              aria-disabled={!ready}
              data-testid={testId}
              onClick={async () => {
                if (!ready) return;
                choosePreviewExample(example);
                await show('example');
                router.push('/app/');
              }}
            >
              {words}
            </button>
          ))
        : null}
      {account.status === 'signed-out' ? (
        // A plain link, so nothing is fetched ahead of a tap.
        <a className={`${formStyles.quiet} ${styles.signInLink}`} href="/sign-in/">
          {strings.account.haveAccount} {strings.account.signIn}
        </a>
      ) : null}
      {/* Who's signed in, with "Sign out", since the welcome can't reach More (D353). */}
      <SignedInLine />
      {/* On the website's first page only: for an employer or housing association (step 5d, D875). */}
      {inSetup ? null : (
        <a className={`${formStyles.quiet} ${styles.signInLink}`} href="/organisations/">
          {strings.organisations.link}
        </a>
      )}
      <SupportFooter helpHref={HELP_ROUTES.site.index} screen="welcome" />
      <InstallBeforeSetup
        open={before}
        onClose={() => setBefore(false)}
        onMakeHere={async () => {
          setBefore(false);
          await makeMyPlan();
        }}
      />
    </main>
  );
}
