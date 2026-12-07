'use client';

// "Subscription" on More (step 5b, brief 4.17, D765): one row that opens the
// Subscription screen, with a line saying where the person is (the free
// trial's days left, their plan and price, or when it ends), and, for someone
// whose subscription carries on, "Cancel my subscription": the first of the
// two taps that cancel it (brief 4.17 "cancel in two taps inside the app").

import Link from 'next/link';
import { useState } from 'react';
import { useBilling } from '../lib/billing.ts';
import { strings } from '../strings/en-GB.ts';
import formStyles from './Form.module.css';
import { usePlanActions } from './PlanProvider.tsx';
import styles from './Screens.module.css';
import { CancelSheet, moreLine, usePartnerName } from './SubscriptionParts.tsx';
import { useLimit, useNow } from './useLimit.ts';

const t = strings.billing.more;

export function SubscriptionCard() {
  const billing = useBilling();
  const limit = useLimit();
  const partner = usePartnerName();
  const now = useNow();
  const { loaded } = usePlanActions();
  const [cancelling, setCancelling] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  // Sam's example has no subscription of its own to show.
  if (loaded?.plan.isExample) return null;
  const line = now === null ? null : moreLine(billing, limit, partner, now);
  const own = billing?.access === 'own' ? billing.own : null;
  const canCancel = own !== null && own.endsAt === null && limit === null;
  return (
    <nav
      className={styles.card}
      aria-labelledby="subscription-heading"
      data-testid="subscription-card"
    >
      <h2 id="subscription-heading" className={styles.cardTitle}>
        {t.heading}
      </h2>
      <ul className={styles.list}>
        <li>
          <Link className={styles.rowLink} href="/app/subscription/">
            <span className={styles.rowBody}>
              <span className={styles.rowName}>{t.link}</span>
              {line === null ? null : (
                <span className={styles.second} data-testid="subscription-line">
                  {line}
                </span>
              )}
            </span>
            <span className={styles.arrow} aria-hidden="true" />
          </Link>
        </li>
        <li>
          <Link className={styles.rowLink} href="/app/refer/" data-testid="refer-row">
            <span className={styles.rowBody}>
              <span className={styles.rowName}>{t.refer}</span>
              <span className={styles.second}>{t.referLine}</span>
            </span>
            <span className={styles.arrow} aria-hidden="true" />
          </Link>
        </li>
      </ul>
      {said === null ? null : (
        <p className={styles.line} role="status">
          {said}
        </p>
      )}
      {canCancel && billing !== null ? (
        <>
          <div className={styles.actions}>
            <button
              type="button"
              className={formStyles.outlined}
              onClick={() => {
                setSaid(null);
                setCancelling(true);
              }}
            >
              {t.cancel}
            </button>
          </div>
          <CancelSheet
            open={cancelling}
            billing={billing}
            onClose={(words) => {
              setCancelling(false);
              if (words !== null) setSaid(words);
            }}
          />
        </>
      ) : null}
    </nav>
  );
}
