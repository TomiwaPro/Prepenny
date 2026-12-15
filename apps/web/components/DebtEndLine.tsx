'use client';

// When a payment to a card or a loan ends (step 5b-5, D862, D864): "4
// payments, last on Fri 26 Mar. Then Car loan is paid off." Shown in place
// of "When it ends", and said again as the amount or the dates change.

import styles from './Form.module.css';

export function DebtEndLine({ words }: { readonly words: string | null }) {
  return (
    <div aria-live="polite" data-testid="debt-end">
      {words === null ? null : <p className={styles.note}>{words}</p>}
    </div>
  );
}
