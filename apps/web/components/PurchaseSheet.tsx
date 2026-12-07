'use client';

// Change its payments (step 5b-3, D848): a pay-later debt's payments, typed
// as a purchase's, from the pay-later app. It starts from what's planned
// when that's one purchase's payments, and PrePenny adds them up: what's
// owed becomes every payment still to come. Nothing paid is lost: the debt
// keeps its ticked payments and what it started at, so what's been paid so
// far stays. Any of its payments from today or earlier that aren't ticked
// are listed to tick, as in Update from statement; any left are taken off.
// One change, one Undo. This is how a pay-later debt made before step 5b-3
// changes into the new form.

import { useId, useMemo, useState } from 'react';
import { formatDay } from '../lib/dates.ts';
import type { DebtView } from '../lib/debts-view.ts';
import { holidaysOf } from '../lib/holidays.ts';
import { newId, timeNow } from '../lib/ids.ts';
import { formatMoney } from '../lib/money.ts';
import { editInputOf } from '../lib/plan-input.ts';
import {
  buildPurchaseChange,
  PURCHASE_FIELDS,
  type PurchaseErrors,
  type PurchaseForm,
  paymentsAheadOf,
  purchaseFormOf,
  readPurchase,
} from '../lib/purchase-form.ts';
import { refusalMessage } from '../lib/refusals.ts';
import { strings } from '../strings/en-GB.ts';
import { Problem } from './Fields.tsx';
import styles from './Form.module.css';
import { usePlanActions } from './PlanProvider.tsx';
import { PurchaseFields } from './PurchaseFields.tsx';
import { Sheet } from './Sheet.tsx';
import { focusFirst } from './setup/focus.ts';
import { useOpenCount } from './useOpenCount.ts';

const t = strings.purchaseSheet;

export function PurchaseSheet({
  open,
  debt,
  today,
  onClose,
}: {
  readonly open: boolean;
  readonly debt: DebtView;
  readonly today: string;
  readonly onClose: () => void;
}) {
  const opened = useOpenCount(open);
  const ready = usePlanActions().loaded !== null;
  return (
    <Sheet open={open} title={t.title} intro={t.intro} onClose={onClose}>
      {opened === 0 || !ready ? null : (
        <PurchaseSheetForm key={opened} debt={debt} today={today} onDone={onClose} />
      )}
    </Sheet>
  );
}

function PurchaseSheetForm({
  debt,
  today,
  onDone,
}: {
  readonly debt: DebtView;
  readonly today: string;
  readonly onDone: () => void;
}) {
  const { loaded, makeChanges } = usePlanActions();
  const id = useId();
  const records = loaded?.records ?? null;
  const series = records?.series ?? [];
  // To its very last payment: the screen's rows stop sooner (D845).
  const upcoming = useMemo(
    () => (records === null ? [] : paymentsAheadOf(records, holidaysOf(records), debt.id, today)),
    [records, debt.id, today],
  );
  const [form, setForm] = useState<PurchaseForm>(() => purchaseFormOf(debt.debt, upcoming, series));
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<PurchaseErrors>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const base = `${id}-purchase`;
  const keyOf = (one: { seriesId: string; originalDate: string }) =>
    `${one.seriesId} ${one.originalDate}`;

  async function save() {
    if (busy || records === null) return;
    setProblem(null);
    const read = readPurchase(form, today);
    if (!read.ok) {
      setErrors(read.errors);
      focusFirst(
        PURCHASE_FIELDS.filter((field) => read.errors[field] !== undefined).map(
          (field) => `${base}-${field}`,
        ),
      );
      return;
    }
    setErrors({});
    // The account its payments leave: the one they leave now, or the first.
    const linked = series.find((one) => one.id === upcoming[0]?.seriesId);
    const accountId =
      linked?.accountId ?? records.accounts.find((one) => one.closed !== true)?.id ?? '';
    const ticks = debt.toTick
      .filter((one) => ticked.has(keyOf(one)))
      .map((one) => ({ seriesId: one.seriesId, originalDate: one.originalDate }));
    let commands: ReturnType<typeof buildPurchaseChange>;
    try {
      commands = buildPurchaseChange(
        editInputOf(records, today),
        debt.debt,
        read,
        accountId,
        ticks,
        { seriesId: newId(), madeAt: timeNow() },
      );
    } catch {
      setProblem(strings.refusals.other);
      return;
    }
    setBusy(true);
    const outcome = await makeChanges(commands, {
      full: t.changed(debt.name),
      short: strings.undo.short.changed(debt.name),
    });
    setBusy(false);
    if (outcome.ok) onDone();
    else setProblem(refusalMessage(outcome.code));
  }

  if (records === null) return <p>{strings.sheet.working}</p>;
  return (
    <form
      className={styles.form}
      noValidate
      aria-label={t.title}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <h3 className={styles.subheading}>{debt.name}</h3>
      <PurchaseFields
        base={base}
        form={form}
        set={(change) => setForm((now) => ({ ...now, ...change }))}
        errors={errors}
        today={today}
      />
      {debt.toTick.length === 0 ? null : (
        <fieldset className={styles.plain}>
          <legend className={styles.legend}>{strings.statement.tickHeading}</legend>
          <p className={styles.hint}>{t.tickIntro}</p>
          <ul className={styles.tickList}>
            {debt.toTick.map((one) => {
              const key = keyOf(one);
              const day = formatDay(one.date, today);
              const amount = formatMoney(one.amount);
              return (
                <li key={key}>
                  <label className={styles.tickRow}>
                    <input
                      type="checkbox"
                      checked={ticked.has(key)}
                      aria-label={strings.statement.tickLabel(day, one.name, amount)}
                      onChange={(event) =>
                        setTicked((now) => {
                          const next = new Set(now);
                          if (event.target.checked) next.add(key);
                          else next.delete(key);
                          return next;
                        })
                      }
                    />
                    <span className={styles.tickWords}>
                      <span className={styles.tickDate}>{day}</span>
                      <span className={styles.tickLine}>
                        <span>{one.name}</span>
                        <span className={`${styles.tickAmount} num`}>{amount}</span>
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
      <button type="submit" className={styles.main} aria-disabled={busy}>
        {t.save}
      </button>
      <Problem text={problem} />
    </form>
  );
}
