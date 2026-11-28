'use client';

// Update balance (brief 4.2, D33, D46, D87, the Update balance sketch in
// ARCHITECTURE.md 4.6, D197), in three steps:
//
// 1. Choose the account and type what the bank shows now.
// 2. What the plan expected by the end of today, and what the bank shows.
//    The difference waits for the last step (D688), except on a phone whose
//    clock was fast, where the last step can't compare (item 105).
// 3. Tick anything from today or earlier that has gone out or come in:
//    all of it, oldest first, with "Tick all".
//
// Done saves the new balance with everything ticked in its steps as one
// change, so one Undo takes all of it back (D87). Then it shows the new
// lowest point ahead.
//
// Step 4n (Ideas 2, question 19, D681 to D686): once saved, it says what the
// bank shows against what PrePenny expected since the balance before, "Your
// bank shows £40.00 less than PrePenny expected since Sun 25 Oct.", and when
// it's less, asks "Take £40.00 off your spending money?" with neither answer
// chosen (D265). "Yes, take it off" shows each week's result before saving,
// "This week: £14.00 instead of £54.00.", and Done saves it as one change
// with Undo. "No, leave it as it is" changes nothing. Someone who can't
// change the spending money, such as "Can view only" in a shared plan,
// sees the words but no offer.

import type { EditCommand, Pence, TickInUpdate } from '@prepenny/engine';
import { useEffect, useId, useRef, useState } from 'react';
import { myRole, useSharedPlanRead } from '../data/shared-plan.ts';
import type { BalanceAccount } from '../lib/actions-view.ts';
import { parseSignedAmount } from '../lib/amount.ts';
import {
  type BankShowsView,
  cannotChange,
  lastStepCompares,
  type SpendingOfferView,
  type WeekName,
  weekName,
} from '../lib/bank-shows.ts';
import { formatDay, formatTime } from '../lib/dates.ts';
import { newId, timeNow } from '../lib/ids.ts';
import { formatMoney } from '../lib/money.ts';
import { refusalMessage } from '../lib/refusals.ts';
import type { RowView } from '../lib/rows.ts';
import { tickingWhy, type WhyWords } from '../lib/why.ts';
import { strings } from '../strings/en-GB.ts';
import { workOutBankShowsInBackground } from '../worker/client.ts';
import { ChoiceList } from './ChoiceList.tsx';
import { CheckOption, describedBy, Field, MoneyInput, Problem } from './Fields.tsx';
import styles from './Form.module.css';
import { usePlanActions } from './PlanProvider.tsx';
import { Sheet } from './Sheet.tsx';
import { StatusPill } from './StatusPill.tsx';
import { type ShownActions, useActionsView } from './useActionsView.ts';
import { useOpenCount } from './useOpenCount.ts';
import { WhyButton, WhySheet } from './Why.tsx';

const t = strings.updateBalance;

export function UpdateBalanceSheet({
  open,
  onClose,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const opened = useOpenCount(open);
  const shown = useActionsView(open);
  return (
    <Sheet open={open} title={t.title} intro={t.intro} onClose={onClose}>
      {opened === 0 ? null : <UpdateBalanceForm key={opened} shown={shown} onClose={onClose} />}
    </Sheet>
  );
}

type Step = 'type' | 'compare' | 'tick' | 'done';

/** "Sun 25 Oct, Spending money until payday, −£30.00", for each tick box. */
function TickRow({
  row,
  today,
  checked,
  onChange,
}: {
  readonly row: RowView;
  readonly today: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <li>
      <label className={styles.tickRow}>
        <input
          type="checkbox"
          checked={checked}
          aria-label={t.tickLabel(
            formatDay(row.date, today),
            row.name,
            formatMoney(row.change, { sign: 'always' }),
          )}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className={styles.tickWords} aria-hidden="true">
          <span className={styles.tickDate}>{formatDay(row.date, today)}</span>
          <span className={styles.tickLine}>
            <span>{row.name}</span>
            <span className={`${styles.tickAmount} ${row.change > 0 ? styles.in : ''} num`}>
              {formatMoney(row.change, { sign: 'always' })}
            </span>
          </span>
        </span>
      </label>
    </li>
  );
}

function UpdateBalanceForm({
  shown,
  onClose,
}: {
  readonly shown: ShownActions;
  readonly onClose: () => void;
}) {
  const { makeChange, loaded } = usePlanActions();
  const sharing = useSharedPlanRead(
    loaded !== null && !loaded.plan.isExample ? loaded.plan.id : null,
    loaded?.version ?? 0,
  );
  const id = useId();
  const [step, setStep] = useState<Step>('type');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [amountText, setAmountText] = useState('');
  const [overdrawn, setOverdrawn] = useState(false);
  // Whether step 2 says the difference itself: only when the last step
  // won't (D688). Settled when step 2 opens.
  const [step2Difference, setStep2Difference] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<{
    accountId: string;
    updateId: string;
    balance: Pence;
    checkedAt: string;
    ticked: number;
    version: number;
  } | null>(null);
  // What the bank shows against what PrePenny expected (step 4n), once the
  // plan has been worked out again with the update: null while working.
  const [bank, setBank] = useState<{
    readonly updateId: string;
    readonly view: BankShowsView | null;
  } | null>(null);
  // The rows to tick, as they were when step 3 opened, so the list doesn't
  // change under the person's thumb.
  const [toTick, setToTick] = useState<readonly RowView[]>([]);
  // Why ticking matters, in a sheet over this one (step 4h, D596).
  const [why, setWhy] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);

  // Each step's heading takes focus, so a screen reader starts at the top of it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: it runs when the step changes
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  // Worked out once for each saved update, from the records with it, once
  // it's known what this person can change (D686).
  useEffect(() => {
    if (saved === null || loaded === null || loaded.version < saved.version) return;
    if (!sharing.read || bank?.updateId === saved.updateId) return;
    let live = true;
    const shared = sharing.shared;
    const leaveOut = cannotChange(
      loaded.records,
      shared === null
        ? null
        : {
            viewOnly: myRole(shared) === 'viewer',
            sharedAccounts: shared.sharedAccounts,
            lockedTo: shared.lockedTo,
          },
    );
    workOutBankShowsInBackground(loaded.records, loaded.today, saved.updateId, leaveOut).then(
      (found) => {
        if (live) setBank({ updateId: saved.updateId, view: found });
      },
      () => {
        if (live) setBank({ updateId: saved.updateId, view: null });
      },
    );
    return () => {
      live = false;
    };
  }, [saved, loaded, sharing.read, sharing.shared, bank]);

  const view = shown.view;
  if (view === null) {
    return shown.failed ? <Problem text={strings.errors.plan} /> : <p>{strings.sheet.working}</p>;
  }
  const today = view.today;
  const day = (date: string) => formatDay(date, today);
  const account: BalanceAccount | undefined =
    view.accounts.find((one) => one.id === (accountId ?? view.homeAccountId)) ?? view.accounts[0];
  if (account === undefined) return <Problem text={strings.errors.plan} />;

  const typed = parseSignedAmount(amountText);
  const balance = typed === null ? null : overdrawn && typed > 0 ? -typed : typed;

  function next() {
    if (balance === null) {
      setError(t.amountError);
      amountRef.current?.focus();
      return;
    }
    setError(undefined);
    setStep2Difference(account !== undefined && !lastStepCompares(account.checkedAt, timeNow()));
    setStep('compare');
  }

  async function done() {
    if (busy || balance === null || account === undefined) return;
    setBusy(true);
    setProblem(null);
    const checkedAt = timeNow();
    const updateId = newId();
    const ticks: TickInUpdate[] = toTick
      .filter((row) => ticked.has(row.key))
      .map((row) => ({
        seriesId: row.seriesId,
        originalDate: row.originalDate,
        tickedAt: checkedAt,
        ...(row.editing === 'set-aside' ? { setAside: true as const } : {}),
      }));
    const command: EditCommand = {
      kind: 'update-balance',
      update: {
        id: updateId,
        accountId: account.id,
        balance,
        checkedOn: today,
        checkedAt,
      },
      ticks,
    };
    const outcome = await makeChange(command, {
      full:
        ticks.length === 0
          ? strings.undo.balanceUpdated(account.name)
          : strings.undo.balanceUpdatedTicked(account.name, ticks.length),
      short: strings.undo.short.balanceUpdated,
    });
    setBusy(false);
    if (!outcome.ok) {
      setProblem(refusalMessage(outcome.code));
      return;
    }
    setSaved({
      accountId: account.id,
      updateId,
      balance,
      checkedAt,
      ticked: ticks.length,
      version: outcome.version,
    });
    setStep('done');
  }

  const stepLabel = (number: number) => (
    <p className={styles.step}>{strings.sheet.stepOf(number, 3)}</p>
  );

  if (step === 'type') {
    return (
      <form
        className={styles.form}
        noValidate
        aria-labelledby={`${id}-heading`}
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        {stepLabel(1)}
        <h3 id={`${id}-heading`} ref={heading} tabIndex={-1} className={styles.subheading}>
          {account.name}
        </h3>
        {view.accounts.length > 1 ? (
          <ChoiceList<string>
            legend={t.whichAccount}
            name={`${id}-account`}
            value={account.id}
            options={view.accounts.map((one) => ({ value: one.id, label: one.name }))}
            onChange={setAccountId}
          />
        ) : null}
        <Field id={`${id}-amount`} label={t.typeWhatBankShows} error={error}>
          <MoneyInput
            id={`${id}-amount`}
            inputRef={amountRef}
            value={amountText}
            onChange={setAmountText}
            invalid={error !== undefined}
            describedBy={describedBy(`${id}-amount`, error)}
          />
        </Field>
        <CheckOption checked={overdrawn} onChange={setOverdrawn}>
          {t.overdrawn}
        </CheckOption>
        <button type="submit" className={styles.main}>
          {strings.sheet.next}
        </button>
      </form>
    );
  }

  if (step === 'compare' && balance !== null) {
    const difference = balance - account.expected;
    return (
      <div className={styles.form}>
        {stepLabel(2)}
        <h3 ref={heading} tabIndex={-1} className={styles.subheading}>
          {account.name}
        </h3>
        <div className={styles.stack} data-testid="balance-compare">
          <p className={`${styles.lede} num`}>{t.expected(formatMoney(account.expected))}</p>
          <p className={`${styles.lede} num`}>{t.bankShows(formatMoney(balance))}</p>
          {step2Difference ? (
            <p className={`${styles.lede} num`}>
              <strong>
                {difference === 0
                  ? t.match
                  : difference < 0
                    ? t.less(formatMoney(-difference))
                    : t.more(formatMoney(difference))}
              </strong>
            </p>
          ) : null}
        </div>
        <button
          type="button"
          className={styles.main}
          onClick={() => {
            setToTick(account.toTick);
            setStep('tick');
          }}
        >
          {strings.sheet.next}
        </button>
        <button type="button" className={styles.quiet} onClick={() => setStep('type')}>
          {strings.sheet.back}
        </button>
      </div>
    );
  }

  if (step === 'tick') {
    const allTicked = toTick.length > 0 && toTick.every((row) => ticked.has(row.key));
    return (
      <div className={styles.form}>
        {stepLabel(3)}
        <h3 ref={heading} tabIndex={-1} className={styles.subheading}>
          {toTick.length === 0 ? t.nothingToTick : t.tickHeading}
        </h3>
        {toTick.length === 0 ? null : (
          <>
            <p className={styles.hint}>{t.tickIntro}</p>
            {balance === null ? null : (
              <TickingWhy
                open={why}
                onOpen={() => setWhy(true)}
                onClose={() => setWhy(false)}
                words={tickingWhy(balance, account.name, toTick)}
              />
            )}
            <ul className={styles.tickList} data-testid="to-tick">
              {toTick.map((row) => (
                <TickRow
                  key={row.key}
                  row={row}
                  today={today}
                  checked={ticked.has(row.key)}
                  onChange={(checked) => {
                    const next = new Set(ticked);
                    if (checked) next.add(row.key);
                    else next.delete(row.key);
                    setTicked(next);
                  }}
                />
              ))}
            </ul>
            <button
              type="button"
              className={styles.outlined}
              onClick={() =>
                setTicked(allTicked ? new Set() : new Set(toTick.map((row) => row.key)))
              }
            >
              {allTicked ? t.untickAll : t.tickAll}
            </button>
          </>
        )}
        <button type="button" className={styles.main} aria-disabled={busy} onClick={done}>
          {strings.sheet.done}
        </button>
        <Problem text={problem} />
        <button type="button" className={styles.quiet} onClick={() => setStep('compare')}>
          {strings.sheet.back}
        </button>
      </div>
    );
  }

  // Done: the new balance and the lowest point ahead, once the plan has been
  // worked out again with the change, then what the bank shows against what
  // PrePenny expected, and the offer when it's less (step 4n).
  const after =
    saved !== null && shown.version !== null && shown.version >= saved.version
      ? view.accounts.find((one) => one.id === saved.accountId)
      : undefined;
  const lowest = after?.lowest;
  const bankWorkedOut = saved !== null && bank?.updateId === saved.updateId;
  const bankShows = bankWorkedOut ? bank.view : null;
  return (
    <div className={styles.form}>
      <h3 ref={heading} tabIndex={-1} className={styles.subheading}>
        {t.updated}
      </h3>
      {saved === null ? null : (
        <>
          <p className={`${styles.lede} num`}>
            {t.updatedAt(formatMoney(saved.balance), day(today), formatTime(saved.checkedAt))}
          </p>
          {saved.ticked === 0 ? null : <p className={styles.hint}>{t.ticked(saved.ticked)}</p>}
        </>
      )}
      {/* Busy until it's worked out, which can be nothing to say: an
          account's first balance, or one that isn't its latest (D683). */}
      <div aria-live="polite" aria-busy={!bankWorkedOut} data-testid="bank-shows-area">
        {bankShows === null ? null : (
          <p className={`${styles.lede} num`} data-testid="bank-shows">
            <strong>{bankShowsWords(bankShows, today)}</strong>
          </p>
        )}
      </div>
      <section className={styles.panel} data-testid="balance-lowest" aria-live="polite">
        <div className={styles.panelHead}>
          <h4 className={styles.panelLabel}>{t.lowestPointAhead}</h4>
          {lowest === undefined || lowest.status === 'ok' ? null : (
            <StatusPill status={lowest.status} />
          )}
        </div>
        <p className="num">
          {lowest === undefined
            ? strings.sheet.working
            : lowest.after === null
              ? t.lowestOn(formatMoney(lowest.balance), day(lowest.date))
              : t.lowestOnAfter(formatMoney(lowest.balance), day(lowest.date), lowest.after)}
        </p>
      </section>
      {bankShows?.offer === null || bankShows?.offer === undefined ? (
        <button type="button" className={styles.main} onClick={onClose}>
          {strings.sheet.done}
        </button>
      ) : (
        <TakeOff offer={bankShows.offer} today={today} onDone={onClose} />
      )}
    </div>
  );
}

/** "Your bank shows £40.00 less than PrePenny expected since Sun 25 Oct." (D683). */
function bankShowsWords(bank: BankShowsView, today: string): string {
  const since =
    bank.since.checkedOn === today
      ? t.sinceToday(formatTime(bank.since.checkedAt))
      : formatDay(bank.since.checkedOn, today);
  if (bank.difference < 0) return t.bankLess(formatMoney(-bank.difference), since);
  if (bank.difference > 0) return t.bankMore(formatMoney(bank.difference), since);
  return t.bankSame(since);
}

/** "This week", "Next week", "Week from Fri 20 Nov" (D684). */
function weekWords(name: WeekName, today: string): string {
  switch (name.kind) {
    case 'this-week':
      return t.thisWeek;
    case 'next-week':
      return t.nextWeek;
    case 'this-month':
      return t.thisMonth;
    case 'next-month':
      return t.nextMonth;
    case 'week-from':
      return t.weekFrom(formatDay(name.start, today));
    case 'month-from':
      return t.monthFrom(formatDay(name.start, today));
    case 'until':
      return t.untilDay(formatDay(name.end, today));
    case 'from-to':
      return t.fromTo(formatDay(name.start, today), formatDay(name.end, today));
  }
}

/**
 * "Take £40.00 off your spending money?" (D684, D685), with neither answer
 * chosen (D265). Yes shows each week's result before Done saves it as one
 * change with Undo; No changes nothing.
 */
function TakeOff({
  offer,
  today,
  onDone,
}: {
  readonly offer: SpendingOfferView;
  readonly today: string;
  readonly onDone: () => void;
}) {
  const { makeChange } = usePlanActions();
  const name = useId();
  const [answer, setAnswer] = useState<'yes' | 'no' | ''>('');
  const [unanswered, setUnanswered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const amount = formatMoney(offer.amount);

  async function done() {
    if (busy) return;
    if (answer === '') {
      setUnanswered(true);
      document
        .getElementById(`${name}-question`)
        ?.querySelector<HTMLInputElement>('input')
        ?.focus();
      return;
    }
    if (answer === 'no') {
      onDone();
      return;
    }
    setBusy(true);
    setProblem(null);
    const outcome = await makeChange(offer.command, {
      full: strings.undo.tookOff(amount),
      short: strings.undo.short.tookOff,
    });
    setBusy(false);
    if (outcome.ok) onDone();
    else setProblem(refusalMessage(outcome.code));
  }

  return (
    <>
      {offer.amount < offer.wanted ? <p className={styles.hint}>{t.takeOffOnly(amount)}</p> : null}
      <div id={`${name}-question`}>
        <ChoiceList<'yes' | 'no' | ''>
          legend={t.takeOff(amount)}
          name={name}
          value={answer}
          options={[
            { value: 'yes', label: t.takeOffYes },
            { value: 'no', label: t.takeOffNo },
          ]}
          onChange={(next) => {
            setAnswer(next);
            setUnanswered(false);
          }}
          describedBy={unanswered ? `${name}-unanswered` : undefined}
          invalid={unanswered}
        />
        {unanswered ? (
          // Read with the radio that takes focus, on every tap (D265).
          <p id={`${name}-unanswered`} className={styles.error}>
            {strings.sheet.chooseYesOrNo}
          </p>
        ) : null}
      </div>
      <div aria-live="polite">
        {answer === 'yes' ? (
          <ul className={styles.takeOffWeeks} data-testid="take-off-weeks">
            {offer.weeks.map((week) => (
              <li key={week.start} className={`${styles.takeOffWeek} num`}>
                {t.weekInstead(
                  weekWords(weekName(offer.unit, week), today),
                  formatMoney(week.after),
                  formatMoney(week.before),
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <button type="button" className={styles.main} aria-disabled={busy} onClick={done}>
        {strings.sheet.done}
      </button>
      <Problem text={problem} />
    </>
  );
}

/** The "?" under the ticking step's line, and its sheet over this one (step 4h, D596). */
function TickingWhy({
  open,
  onOpen,
  onClose,
  words,
}: {
  readonly open: boolean;
  readonly onOpen: () => void;
  readonly onClose: () => void;
  readonly words: WhyWords;
}) {
  return (
    <div className={styles.why}>
      <WhyButton title={words.title} testId="ticking-why" onOpen={onOpen} />
      <WhySheet open={open} {...words} overAForm onClose={onClose} />
    </div>
  );
}
