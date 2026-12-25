'use client';

// When a payment to a card or a loan ends (step 5b-5, D862, D864): "4
// payments, last on Fri 26 Mar. Then Car loan is paid off." Shown in place
// of "When it ends", and said again as the amount or the dates change. For
// a card or a loan with no rate saved, a line after it says no interest is
// counted, and where to add its rate (D869).

import styles from './Form.module.css';

export function DebtEndLine({
  words,
  noRate = null,
}: {
  readonly words: string | null;
  readonly noRate?: string | null;
}) {
  // One box, with the line about interest under the end's words (as D869).
  return (
    <div
      aria-live="polite"
      className={words === null ? undefined : `${styles.note} ${styles.noteLines}`}
    >
      {words === null ? null : <p data-testid="debt-end">{words}</p>}
      {words === null || noRate === null ? null : <p data-testid="debt-no-rate">{noRate}</p>}
    </div>
  );
}
