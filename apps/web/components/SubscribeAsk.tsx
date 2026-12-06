'use client';

// Asked to subscribe (step 5b, brief 4.17, brief 8.7 test 7, D762): when the
// trial has ended and someone tries to add or change a payment, share their
// plan, use What if or import a backup. Calm: what's needed, the price in
// weeks too, and that nothing has been deleted and what still works. Opens
// over any screen, with "See how to subscribe" and "Not now".

import Link from 'next/link';
import {
  type AskReason,
  billingNow,
  fromPrice,
  offeredPrices,
  priceWords,
  stopAsking,
  useAsking,
  useBilling,
} from '../lib/billing.ts';
import { strings } from '../strings/en-GB.ts';
import styles from './Form.module.css';
import { Sheet } from './Sheet.tsx';
import { useLimit } from './useLimit.ts';

const t = strings.billing;

export function SubscribeAsk() {
  const asking = useAsking();
  return asking === null ? null : <Ask reason={asking} />;
}

function Ask({ reason }: { readonly reason: AskReason }) {
  const limit = useLimit();
  const billing = useBilling() ?? billingNow();
  const from = fromPrice(offeredPrices(billing));
  const price = from === null ? null : priceWords(from);
  const signedOut = limit?.signedIn === false;
  const intro =
    limit?.why === 'phone-trial-ended'
      ? t.phoneTrialEnded
      : limit?.why === 'ended'
        ? t.subscriptionEnded
        : t.trialEndedNoDate;
  return (
    <Sheet open title={t.ask.titles[reason]} intro={intro} onClose={stopAsking}>
      <div className={styles.form} data-testid="subscribe-ask">
        <p className={styles.lede}>
          {signedOut
            ? price === null
              ? t.ask.signUp
              : t.ask.signUpFrom(price)
            : price === null
              ? t.ask.noPrice
              : t.ask.from(price)}
        </p>
        <p className={styles.note}>{t.stillWorks}</p>
        <div className={styles.actions}>
          <Link
            className={styles.main}
            href={signedOut ? '/sign-in/' : '/app/subscription/?subscribe=1'}
            onClick={stopAsking}
          >
            {signedOut ? t.signIn : t.ask.see}
          </Link>
          <button type="button" className={styles.outlined} onClick={stopAsking}>
            {t.ask.notNow}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
