'use client';

// Refer a friend, under More (step 5c, brief 4.17, D822, D823): the person's
// link, to copy or share, how it works, how many friends are waiting for their
// first payment and how many free months friends have given this year. For
// someone who hasn't subscribed before, and hasn't come with a friend's code
// already, there's also a box for a friend's code, for when the link wasn't
// opened on this phone. Everything that stops it being gamed is on the server.

import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useId, useState } from 'react';
import { lookAgainNow } from '../data/sync.ts';
import { useAccount } from '../lib/account.ts';
import { useBilling } from '../lib/billing.ts';
import {
  cleanCode,
  forgetFriendCode,
  friendLink,
  looksLikeCode,
  myFriendCode,
  type ReferProblem,
  saveFriendCode,
} from '../lib/referral.ts';
import { strings } from '../strings/en-GB.ts';
import { describedBy, Field } from './Fields.tsx';
import formStyles from './Form.module.css';
import { ScreenHeader } from './ScreenParts.tsx';
import styles from './Screens.module.css';

const t = strings.refer;

type Loaded =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly problem: ReferProblem }
  | { readonly kind: 'ready'; readonly code: string };

export function ReferScreen() {
  const account = useAccount();
  const signedIn = account.status === 'signed-in';
  return (
    <>
      <ScreenHeader
        heading={t.heading}
        purpose={t.purpose}
        back={{ label: t.back, href: '/app/more/' }}
      />
      {account.status === 'checking' ? null : signedIn ? (
        <SignedIn />
      ) : (
        <section className={styles.card} data-testid="refer-sign-in">
          <p className={styles.line}>{t.signIn}</p>
          <div className={styles.actions}>
            <Link className={formStyles.main} href="/sign-in/">
              {t.signInLink}
            </Link>
          </div>
        </section>
      )}
    </>
  );
}

function SignedIn() {
  const id = useId();
  const billing = useBilling();
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });
  const [said, setSaid] = useState('');

  const load = useCallback(async () => {
    setLoaded({ kind: 'loading' });
    const done = await myFriendCode();
    setLoaded(
      done.ok ? { kind: 'ready', code: done.value } : { kind: 'failed', problem: done.problem },
    );
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const months = billing?.freeMonths ?? null;
  const link = loaded.kind === 'ready' ? friendLink(loaded.code) : null;

  return (
    <>
      <section className={styles.card} aria-labelledby={`${id}-yours`} data-testid="refer-link">
        <h2 id={`${id}-yours`} className={styles.cardTitle}>
          {t.yours}
        </h2>
        {loaded.kind === 'loading' ? <p className={styles.line}>{t.loading}</p> : null}
        {loaded.kind === 'failed' ? (
          <>
            <p className={formStyles.error} role="alert">
              {t.problems[loaded.problem === 'offline' ? 'offline' : 'other']}
            </p>
            <div className={styles.actions}>
              <button type="button" className={formStyles.outlined} onClick={() => void load()}>
                {t.tryAgain}
              </button>
            </div>
          </>
        ) : null}
        {link !== null && loaded.kind === 'ready' ? (
          <div className={formStyles.actions}>
            <Field id={`${id}-link`} label={t.code(loaded.code)}>
              <input
                id={`${id}-link`}
                className={formStyles.input}
                readOnly
                value={link}
                data-testid="refer-link-text"
                onFocus={(event) => event.currentTarget.select()}
              />
            </Field>
            <button
              type="button"
              className={formStyles.main}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setSaid(t.copied);
                } catch {
                  setSaid(t.copyFailed);
                  document.getElementById(`${id}-link`)?.focus();
                }
              }}
            >
              {t.copy}
            </button>
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
              <button
                type="button"
                className={formStyles.outlined}
                onClick={() =>
                  void navigator.share({ text: t.shareText, url: link }).catch(() => {})
                }
              >
                {t.share}
              </button>
            ) : null}
          </div>
        ) : null}
        <p className={styles.line} role="status" data-testid="refer-said">
          {said}
        </p>
        {months === null ? null : (
          <>
            {months.friendsWaiting > 0 ? (
              <p className={styles.line} data-testid="refer-waiting">
                {t.friendsWaiting(months.friendsWaiting)}
              </p>
            ) : null}
            <p className={styles.line} data-testid="refer-used">
              {t.used(months.friendUsed, months.friendInAll)}
            </p>
          </>
        )}
      </section>

      <section className={styles.card} aria-labelledby={`${id}-how`}>
        <h2 id={`${id}-how`} className={styles.cardTitle}>
          {t.how}
        </h2>
        {t.howLines.map((line) => (
          <p key={line} className={styles.line}>
            {line}
          </p>
        ))}
      </section>

      {months !== null && months.fromAFriend !== null ? (
        <section className={styles.card} aria-labelledby={`${id}-friend`} data-testid="refer-from">
          <h2 id={`${id}-friend`} className={styles.cardTitle}>
            {t.friendHeading}
          </h2>
          <p className={styles.line}>{t.fromAFriend[months.fromAFriend]}</p>
        </section>
      ) : billing !== null && !billing.hadOne ? (
        <FriendCode />
      ) : null}
    </>
  );
}

/** A friend's code typed in, for when their link wasn't opened on this phone. */
function FriendCode() {
  const id = useId();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const code = cleanCode(typed);
    setSaid('');
    if (!looksLikeCode(code)) {
      setError(code === '' ? t.problems.empty : t.problems['friend-code-unknown']);
      document.getElementById(`${id}-code`)?.focus();
      return;
    }
    setError(undefined);
    setBusy(true);
    const done = await saveFriendCode(code);
    setBusy(false);
    if (!done.ok) {
      setError(t.problems[done.problem]);
      document.getElementById(`${id}-code`)?.focus();
      return;
    }
    // A code from a link, if there was one, is no longer needed.
    forgetFriendCode();
    setSaid(t.friendSaved);
    await lookAgainNow();
  }

  return (
    <section className={styles.card} aria-labelledby={`${id}-heading`} data-testid="refer-friend">
      <h2 id={`${id}-heading`} className={styles.cardTitle}>
        {t.friendHeading}
      </h2>
      <form className={formStyles.actions} onSubmit={send} noValidate>
        <Field id={`${id}-code`} label={t.friendLabel} hint={t.friendHint} error={error}>
          <input
            id={`${id}-code`}
            className={formStyles.input}
            value={typed}
            maxLength={20}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={error !== undefined}
            aria-describedby={describedBy(`${id}-code`, error, [`${id}-code-hint`])}
            onChange={(event) => setTyped(event.target.value)}
          />
        </Field>
        <button type="submit" className={formStyles.main} disabled={busy}>
          {t.friendUse}
        </button>
      </form>
      <p className={styles.line} role="status" data-testid="refer-friend-said">
        {said}
      </p>
    </section>
  );
}
