'use client';

// A sheet that asks once before something happens on PrePenny's server
// (step 5d): what it does in plain sentences, the button that does it, and
// one that keeps things as they are. A problem is said under the buttons and
// nothing has changed. For a change to the plan on this phone, it's
// ConfirmSheet.tsx, which can be undone.

import { type ReactNode, useEffect, useState } from 'react';
import { strings } from '../strings/en-GB.ts';
import { Problem } from './Fields.tsx';
import styles from './Form.module.css';
import { Sheet } from './Sheet.tsx';

export function AskSheet({
  open,
  title,
  intro,
  note = null,
  yes,
  no,
  testId,
  children,
  onYes,
  onClose,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly intro: string;
  /** One more line, in a box of its own. */
  readonly note?: string | null;
  readonly yes: string;
  readonly no: string;
  readonly testId: string;
  /** A box to type in, above the buttons. */
  readonly children?: ReactNode;
  /** Does it. The problem in words, "" for one said beside a box, or null once it's done. */
  readonly onYes: () => Promise<string | null>;
  /** Closed: `done` once it has happened. */
  readonly onClose: (done: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    if (open) setProblem(null);
  }, [open]);
  return (
    <Sheet
      open={open}
      title={title}
      intro={intro}
      closeLabel={strings.sheet.goBack}
      onClose={() => onClose(false)}
    >
      <div className={styles.form} data-testid={testId}>
        {note === null ? null : <p className={styles.note}>{note}</p>}
        {children}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.main}
            aria-disabled={busy}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              setProblem(null);
              const wrong = await onYes();
              setBusy(false);
              if (wrong === null) onClose(true);
              else setProblem(wrong === '' ? null : wrong);
            }}
          >
            {yes}
          </button>
          <button type="button" className={styles.quiet} onClick={() => onClose(false)}>
            {no}
          </button>
          <Problem text={problem} />
        </div>
      </div>
    </Sheet>
  );
}
