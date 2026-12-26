'use client';

// The parts of subscriptions shared by More's card and the Subscription
// screen (steps 5b and 5c, brief 4.17, D760 to D772, D818): the line saying
// where someone is, cancelling with its second tap (a founder is told they
// lose the founders' price), and changing the day of the month.

import { useEffect, useId, useState } from 'react';
import { FIRST_DAY, LAST_DAY } from '../../../supabase/functions/billing/rules.ts';
import { hasPartner, partnerOf, useSharedPlan } from '../data/shared-plan.ts';
import { lookAgainNow } from '../data/sync.ts';
import {
  askBilling,
  type Billing,
  type DayChangeAnswer,
  daysLeft,
  dayWords,
  type Kind,
  type Limit,
  type Problem,
  phoneTrialEndsAt,
  priceWords,
  problemWords,
} from '../lib/billing.ts';
import { formatMoney } from '../lib/money.ts';
import { strings } from '../strings/en-GB.ts';
import { Field } from './Fields.tsx';
import styles from './Form.module.css';
import { usePlanActions } from './PlanProvider.tsx';
import { Sheet } from './Sheet.tsx';

const t = strings.billing;

/** The partner in the plan, for "Tom's Couple subscription covers you". */
export function usePartnerName(): string | null {
  const { loaded } = usePlanActions();
  const planId = loaded !== null && !loaded.plan.isExample ? loaded.plan.id : null;
  const shared = useSharedPlan(planId, loaded?.version ?? 0);
  return hasPartner(shared) ? (partnerOf(shared)?.name ?? strings.together.YourPartner) : null;
}

/** A partner's name in the middle of a sentence: "your partner" while they haven't given one. */
export const partnerInside = (name: string) =>
  name === strings.together.YourPartner ? strings.together.yourPartner : name;

export const kindName = (kind: Kind | null) => t.kinds[kind ?? 'solo'];

/** The one line on More's card. */
export function moreLine(
  billing: Billing | null,
  limit: Limit | null,
  partner: string | null,
  now: number,
): string | null {
  if (limit?.why === 'phone-trial-ended') return t.more.trialEnded;
  if (billing === null) {
    const ends = phoneTrialEndsAt();
    return ends === null ? null : t.more.phoneTrialDays(daysLeft(ends, now));
  }
  if (limit !== null) {
    if (limit.why === 'place-ended') return t.more.placeEnded;
    return limit.why === 'ended' ? t.more.ended : t.more.trialEnded;
  }
  const own = billing.own;
  switch (billing.access) {
    case 'own':
      if (own === null) return null;
      if (own.status === 'past_due') return t.more.paymentFailed;
      if (own.endsAt !== null) return t.more.ends(kindName(own.kind), dayWords(own.endsAt));
      return own.pence === null || own.every === null
        ? kindName(own.kind)
        : t.more.own(kindName(own.kind), formatMoney(own.pence), own.every);
    case 'partner':
      return t.more.partner(partner ?? strings.together.YourPartner);
    case 'place': {
      const { place } = billing;
      if (place === null) return null;
      return place.ends && place.until !== null
        ? t.more.placeEnds(dayWords(place.until))
        : t.more.place(place.organisation);
    }
    case 'grace':
      return billing.endsAt === null ? null : t.more.covered(dayWords(billing.endsAt));
    case 'trial':
      return billing.endsAt === null ? null : t.more.trialDays(daysLeft(billing.endsAt, now));
    default:
      return t.more.trialEnded;
  }
}

/** Cancelling: the second of the two taps (brief 4.17, brief 8.7 test 8). */
export function CancelSheet({
  open,
  billing,
  onClose,
}: {
  readonly open: boolean;
  readonly billing: Billing;
  readonly onClose: (said: string | null) => void;
}) {
  const own = billing.own;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  useEffect(() => {
    if (open) setProblem(null);
  }, [open]);
  if (own === null) return null;
  const kind = kindName(own.kind);
  const until = own.periodEnd ?? own.trialEnd;
  const date = until === null ? '' : dayWords(until);
  // After a payment that didn't go through, it stops now (D765).
  const now = own.status === 'past_due';
  // A founder loses the founders' price for good (D819): said with Solo's price.
  const solo =
    own.kind === 'founders'
      ? (billing.prices.find((one) => one.kind === 'solo' && one.every === own.every) ?? null)
      : null;
  return (
    <Sheet
      open={open}
      title={t.cancel.title}
      intro={now ? t.cancel.introNow(kind) : t.cancel.intro(kind, date)}
      closeLabel={strings.sheet.goBack}
      onClose={() => onClose(null)}
    >
      <div className={styles.form} data-testid="cancel-sheet">
        {solo === null ? null : (
          <p className={styles.note} data-testid="cancel-founders">
            {t.cancel.founders(priceWords(solo))}
          </p>
        )}
        <p className={styles.note}>{t.cancel.nothingDeleted}</p>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.main}
            aria-disabled={busy}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              setProblem(null);
              const done = await askBilling<{ done: boolean }>({ ask: 'cancel' });
              if (done.ok) await lookAgainNow();
              setBusy(false);
              if (done.ok) onClose(now ? t.cancelledNow(kind) : t.cancelled(kind, date));
              else setProblem(done.problem);
            }}
          >
            {t.cancel.yes}
          </button>
          <button type="button" className={styles.quiet} onClick={() => onClose(null)}>
            {t.cancel.no}
          </button>
          {problem === null ? null : (
            <p className={styles.error} role="alert">
              {problemWords(problem)}
            </p>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** The days a person can choose, 1 to 28 (D764). */
export const PAY_DAYS = Array.from({ length: LAST_DAY - FIRST_DAY + 1 }, (_, i) => FIRST_DAY + i);

/** "Which day of the month?": a list to choose from, with PrePenny's own arrow (D715). */
export function DayChoice({
  value,
  onChange,
  hint,
}: {
  readonly value: number;
  readonly onChange: (day: number) => void;
  readonly hint?: string;
}) {
  const id = useId();
  return (
    <Field id={id} label={t.sheet.day} hint={hint}>
      <span className={styles.selectBox}>
        <select
          id={id}
          className={styles.select}
          value={value}
          aria-describedby={hint === undefined ? undefined : `${id}-hint`}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {PAY_DAYS.map((day) => (
            <option key={day} value={day}>
              {t.sheet.dayOption(t.nth(day))}
            </option>
          ))}
        </select>
      </span>
    </Field>
  );
}

/** Changing the day of the month (D764), with what it changes said before saving. */
export function DaySheet({
  open,
  billing,
  onClose,
}: {
  readonly open: boolean;
  readonly billing: Billing;
  readonly onClose: (said: string | null) => void;
}) {
  const own = billing.own;
  const [day, setDay] = useState(own?.chargeDay ?? FIRST_DAY);
  const [preview, setPreview] = useState<
    | { readonly kind: 'working' }
    | { readonly kind: 'ready'; readonly change: DayChangeAnswer }
    | { readonly kind: 'problem'; readonly problem: Problem }
    | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    if (open) {
      setDay(own?.chargeDay ?? FIRST_DAY);
      setProblem(null);
    }
  }, [open, own?.chargeDay]);

  // What the new day would do, from the billing function itself, so the words
  // say exactly what saving does.
  useEffect(() => {
    if (!open || own === null) return;
    if (day === own.chargeDay) {
      setPreview(null);
      return;
    }
    let current = true;
    setPreview({ kind: 'working' });
    void askBilling<{ change: DayChangeAnswer }>({ ask: 'day', day, preview: true }).then(
      (done) => {
        if (!current) return;
        setPreview(
          done.ok
            ? { kind: 'ready', change: done.value.change }
            : { kind: 'problem', problem: done.problem },
        );
      },
    );
    return () => {
      current = false;
    };
  }, [open, day, own]);

  if (own === null || own.pence === null) return null;
  const price = formatMoney(own.pence);
  const nth = t.nth(day);
  const lines: string[] = [];
  if (day === own.chargeDay) {
    lines.push(t.day.same(nth));
  } else if (preview?.kind === 'working') {
    lines.push(t.day.working);
  } else if (preview?.kind === 'problem') {
    lines.push(problemWords(preview.problem));
  } else if (preview?.kind === 'ready') {
    const { change } = preview;
    // Still in the free days before the first payment, not a day changed already.
    const first = own.status === 'trialing' && own.extraPence === 0;
    lines.push(
      first
        ? t.day.movesFirst(dayWords(change.from), dayWords(change.to))
        : t.day.moves(dayWords(change.from), dayWords(change.to)),
    );
    // What an earlier change of day added is still to pay, on the same payment.
    const extra = own.extraPence + change.extraPence;
    if (own.extraPence > 0) {
      lines.push(t.day.extraAll(formatMoney(own.pence + extra), price, formatMoney(extra)));
    } else if (change.extraPence > 0) {
      lines.push(
        t.day.extra(formatMoney(own.pence + extra), price, formatMoney(extra), change.days),
      );
    }
    lines.push(own.every === 'year' ? t.day.afterThatYear(price) : t.day.afterThat(price, nth));
  }
  const ready = preview?.kind === 'ready';
  return (
    <Sheet open={open} title={t.day.title} intro={t.day.intro} onClose={() => onClose(null)}>
      <div className={styles.form} data-testid="day-sheet">
        <DayChoice value={day} onChange={setDay} />
        <div
          aria-live="polite"
          data-testid="day-preview"
          className={lines.length === 0 ? undefined : `${styles.note} ${styles.noteLines}`}
        >
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.main}
            aria-disabled={busy || !ready}
            onClick={async () => {
              if (busy || !ready) return;
              setBusy(true);
              setProblem(null);
              const done = await askBilling<{ done: boolean }>({ ask: 'day', day });
              if (done.ok) await lookAgainNow();
              setBusy(false);
              if (done.ok) onClose(t.day.saved(nth));
              else setProblem(done.problem);
            }}
          >
            {t.day.save}
          </button>
          {problem === null ? null : (
            <p className={styles.error} role="alert">
              {problemWords(problem)}
            </p>
          )}
        </div>
      </div>
    </Sheet>
  );
}
