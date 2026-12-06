'use client';

// In place of a screen that needs a subscription once the trial has ended,
// such as What if and Import a backup (step 5b, brief 4.17, D762): what it
// needs, the price in weeks too, and that nothing has been deleted.

import Link from 'next/link';
import { fromPrice, offeredPrices, priceWords, useBilling } from '../lib/billing.ts';
import { strings } from '../strings/en-GB.ts';
import formStyles from './Form.module.css';
import styles from './Screens.module.css';
import type { useLimit } from './useLimit.ts';

const t = strings.billing;

export function NeedsSubscription({
  words,
  limit,
  inCard = false,
}: {
  readonly words: string;
  readonly limit: NonNullable<ReturnType<typeof useLimit>>;
  /** Inside a card of its own, as the invite on Share with my partner. */
  readonly inCard?: boolean;
}) {
  const billing = useBilling();
  const from = fromPrice(offeredPrices(billing));
  const price = from === null ? null : priceWords(from);
  const content = (
    <>
      <p className={styles.line}>{words}</p>
      <p className={styles.line}>
        {limit.signedIn
          ? price === null
            ? t.ask.noPrice
            : t.ask.from(price)
          : price === null
            ? t.ask.signUp
            : t.ask.signUpFrom(price)}
      </p>
      <p className={styles.second}>{t.stillWorks}</p>
      <div className={styles.actions}>
        <Link
          className={formStyles.main}
          href={limit.signedIn ? '/app/subscription/' : '/sign-in/'}
        >
          {limit.signedIn ? t.ask.see : t.signIn}
        </Link>
      </div>
    </>
  );
  return inCard ? (
    <div data-testid="needs-subscription">{content}</div>
  ) : (
    <section className={styles.card} data-testid="needs-subscription">
      {content}
    </section>
  );
}
