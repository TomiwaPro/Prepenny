'use client';

// On Home, once the free trial, a subscription or a place through an
// organisation has ended (steps 5b and 5d, brief 4.17, ARCHITECTURE.md 4.5): what still works and how to carry on
// planning, calm, in the sunk colour like the other notes under the lowest
// point, so it never pushes the lowest point down (D442). Never on Sam's
// example. Nothing has been deleted, and the person can still update their
// balance and tick payments.

import Link from 'next/link';
import { useId } from 'react';
import { useBilling } from '../lib/billing.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './Install.module.css';
import { useLimit } from './useLimit.ts';

const t = strings.billing.home;

export function SubscribeNote() {
  const limit = useLimit();
  const place = useBilling()?.place ?? null;
  const titleId = useId();
  if (limit === null) return null;
  return (
    <section className={styles.suggestion} aria-labelledby={titleId} data-testid="subscribe-note">
      <h2 id={titleId} className={styles.title}>
        {limit.why === 'place-ended' && place !== null
          ? t.placeEnded(place.organisation)
          : limit.why === 'ended'
            ? t.subscriptionEnded
            : t.ended}
      </h2>
      <p className={styles.line}>{t.line}</p>
      <div className={styles.buttons}>
        <Link href={limit.signedIn ? '/app/subscription/' : '/sign-in/'}>
          {limit.signedIn ? t.see : strings.billing.signIn}
        </Link>
      </div>
    </section>
  );
}
