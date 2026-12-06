'use client';

// "It's payday", first on Home on a payday (step 5b-2): (a) what came in,
// filled in with the planned amount to change, saved with one tap; (b) what's
// due before the next payday, each marked paid with one tap; (c) what's left
// to spend until then. Every figure is the engine's (workOutPayday); saving
// what came in marks the pay as arrived and, when it's different or was an
// estimate, saves the real amount for just this payday, as one change with
// one Undo (D185). Marking a payment paid is the same tick as its sheet's.
// Ticks after a balance check are counted from their own day (D33), and the
// next Update balance takes them in (D138), so nothing is counted twice.

import type { EditCommand } from '@prepenny/engine';
import { useId, useState } from 'react';
import { amountForTyping, parseAmount } from '../lib/amount.ts';
import { formatDay } from '../lib/dates.ts';
import type { HomeView, PaydayView } from '../lib/home.ts';
import { timeNow } from '../lib/ids.ts';
import { formatMoney } from '../lib/money.ts';
import { refusalMessage } from '../lib/refusals.ts';
import type { RowView } from '../lib/rows.ts';
import { strings } from '../strings/en-GB.ts';
import { describedBy, Field, MoneyInput, Problem } from './Fields.tsx';
import formStyles from './Form.module.css';
import styles from './PaydayCard.module.css';
import { usePlanActions } from './PlanProvider.tsx';
import { useLimit } from './useLimit.ts';

const t = strings.home.payday;

function PayIn({ payday }: { readonly payday: PaydayView }) {
  const id = useId();
  const { makeChanges } = usePlanActions();
  // Once the trial has ended, only ticks still save (step 5b, D762).
  const limited = useLimit() !== null;
  const only = payday.pay.length === 1 ? payday.pay[0] : undefined;
  const [changing, setChanging] = useState(false);
  const [text, setText] = useState(only === undefined ? '' : amountForTyping(only.amount));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    const commands: EditCommand[] = [];
    if (only !== undefined && !limited) {
      const amount = parseAmount(text);
      if (amount === null) {
        setError(t.amountError);
        document.getElementById(`${id}-amount`)?.focus();
        return;
      }
      // The real amount for just this payday, no longer an estimate (D185).
      if (amount !== only.amount || only.isEstimate) {
        commands.push({
          kind: 'just-this-one',
          seriesId: only.seriesId,
          originalDate: only.originalDate,
          edits: { amount, isEstimate: false },
        });
      }
    }
    for (const one of payday.pay) {
      if (one.ticked) continue;
      commands.push({
        kind: 'tick',
        seriesId: one.seriesId,
        originalDate: one.originalDate,
        tickedAt: timeNow(),
      });
    }
    if (commands.length === 0) {
      setChanging(false);
      return;
    }
    setError(null);
    setBusy(true);
    const name = only?.name ?? strings.setup.pay.firstName;
    const typed = parseAmount(text);
    const outcome = await makeChanges(
      commands,
      only !== undefined && typed !== null && !limited
        ? { full: t.savedCameIn(name, formatMoney(typed)), short: t.savedShort }
        : strings.undo.markedArrived(name),
    );
    setBusy(false);
    if (outcome.ok) setChanging(false);
    else setError(refusalMessage(outcome.code));
  }

  if (payday.payTicked && !changing) {
    return (
      <div className={styles.came} data-testid="payday-came-in">
        <p className={`${styles.cameLine} num`}>{t.cameInToday(formatMoney(payday.cameIn))}</p>
        {only === undefined || limited ? null : (
          <button
            type="button"
            className={`${formStyles.quiet} ${styles.change}`}
            aria-label={t.changeCameIn}
            onClick={() => {
              setText(amountForTyping(only.amount));
              setChanging(true);
            }}
          >
            {t.change}
          </button>
        )}
      </div>
    );
  }

  const planned = formatMoney(payday.cameIn);
  const estimate = payday.pay.some((one) => one.isEstimate);
  const hint = estimate ? t.plannedAbout(planned) : t.planned(planned);
  return (
    <div className={styles.payIn}>
      {only !== undefined && !limited ? (
        <Field id={`${id}-amount`} label={t.cameIn} hint={hint} error={error ?? undefined}>
          <MoneyInput
            id={`${id}-amount`}
            value={text}
            onChange={(value) => {
              setText(value);
              setError(null);
            }}
            invalid={error !== null}
            describedBy={describedBy(`${id}-amount`, error ?? undefined, [`${id}-amount-hint`])}
          />
        </Field>
      ) : (
        <p className={`${styles.cameLine} num`}>{t.comingInToday(planned)}</p>
      )}
      <button
        type="button"
        className={formStyles.outlined}
        aria-disabled={busy}
        onClick={save}
        data-testid="payday-save"
      >
        {only !== undefined && !limited ? t.save : t.itCameIn}
      </button>
      {error !== null && (only === undefined || limited) ? <Problem text={error} /> : null}
    </div>
  );
}

function DueRow({ row, today }: { readonly row: RowView; readonly today: string }) {
  const { makeChange } = usePlanActions();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const setAside = row.editing === 'set-aside' ? ({ setAside: true } as const) : {};
  const canTick =
    row.editing === 'payment' || row.editing === 'bill' || row.editing === 'set-aside';
  async function tick() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const outcome = await makeChange(
      {
        kind: 'tick',
        seriesId: row.seriesId,
        originalDate: row.originalDate,
        ...setAside,
        tickedAt: timeNow(),
      },
      strings.undo.markedPaid(row.name),
    );
    setBusy(false);
    if (!outcome.ok) setProblem(refusalMessage(outcome.code));
  }
  return (
    <li className={styles.due} data-testid="payday-due">
      <p className={styles.dueName}>{row.name}</p>
      <p className={`${styles.dueAmount} num`}>{formatMoney(-row.change)}</p>
      <p className={styles.dueWhen}>{formatDay(row.paymentDate, today)}</p>
      <div className={styles.dueAction}>
        {row.ticked ? (
          <p className={styles.paid}>{t.paid}</p>
        ) : canTick ? (
          <button
            type="button"
            className={`${formStyles.outlined} ${styles.markPaid}`}
            aria-label={t.markPaidFor(row.name)}
            aria-disabled={busy}
            onClick={tick}
          >
            {t.markPaid}
          </button>
        ) : null}
      </div>
      {problem === null ? null : (
        <div className={styles.dueProblem}>
          <Problem text={problem} />
        </div>
      )}
    </li>
  );
}

export function PaydayCard({ home }: { readonly home: HomeView }) {
  const payday = home.payday;
  const headingId = useId();
  if (payday === null) return null;
  const day = (date: string) => formatDay(date, home.today);
  const until = payday.runsTo === 'payday' ? day(payday.until) : day(payday.lastDay);
  const left = home.leftToSpend;
  const warning = formatMoney(home.account.warningLevel, { wholePounds: true });
  let leftLine: string | null = null;
  if (left?.line?.kind === 'under-even-spending-nothing') {
    leftLine = t.underEvenSpendingNothing(warning, day(left.line.date));
  } else if (left?.line?.kind === 'spend-no-more-than') {
    leftLine = strings.home.spendNoMoreThan(formatMoney(left.line.amount), warning, until);
  } else if (left?.basis === 'after-due') {
    leftLine = t.afterDue(warning);
  }
  return (
    <section className={styles.card} aria-labelledby={headingId} data-testid="payday">
      <h2 id={headingId} className={styles.heading}>
        {t.heading}
      </h2>
      <p className={styles.intro}>{t.intro(until)}</p>

      <PayIn payday={payday} />

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 className={styles.subheading}>{t.dueBefore(until)}</h3>
          <p className={`${styles.total} num`}>{formatMoney(payday.dueTotal)}</p>
        </div>
        {payday.due.length === 0 ? (
          <p className={styles.none}>{t.nothingDue(until)}</p>
        ) : (
          <ul className={styles.dueList}>
            {payday.due.map((row) => (
              <DueRow key={row.key} row={row} today={home.today} />
            ))}
          </ul>
        )}
      </div>

      {left === null ? null : (
        <div className={styles.section} data-testid="payday-left">
          <p className={styles.leftLabel}>
            {payday.runsTo === 'payday'
              ? strings.home.leftToSpendUntil(until)
              : strings.home.leftToSpendTo(until)}
          </p>
          {/* The same test id as the balance card's figure: on payday this is Home's Left to spend. */}
          <p className={`${styles.leftFigure} num`} data-testid="left-to-spend">
            {formatMoney(left.amount)}
          </p>
          {leftLine === null ? null : <p className={styles.leftLine}>{leftLine}</p>}
        </div>
      )}
    </section>
  );
}
