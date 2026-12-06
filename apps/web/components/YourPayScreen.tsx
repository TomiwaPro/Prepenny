'use client';

// Your pay, under More (step 5b-2): what it's for in one plain sentence
// (D213), each income with its next payday, then everything setup no longer
// asks, for anyone who wants their plan more exact: a pay pattern, overtime
// and missed shifts, putting part of each pay aside, another income, and
// which is the main pay. Each is one change with one Undo, from the next
// payday on, so plans made before keep every detail they have.

import type { EditCommand, Payment } from '@prepenny/engine';
import Link from 'next/link';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { amountForTyping, parseAmount } from '../lib/amount.ts';
import { formatDay } from '../lib/dates.ts';
import { holidaysOf } from '../lib/holidays.ts';
import { newId, timeInOrder } from '../lib/ids.ts';
import { formatMoney } from '../lib/money.ts';
import { refusalMessage } from '../lib/refusals.ts';
import { seriesWords } from '../lib/schedule-words.ts';
import {
  blankIncome,
  blankPayDetails,
  buildIncome,
  buildPayDetails,
  type IncomeErrors,
  type IncomeForm,
  MOST_IN_PATTERN,
  type PayDetailsErrors,
  type PayDetailsForm,
  payFrequencyOf,
} from '../lib/setup-forms.ts';
import { type IncomeView, incomesOf } from '../lib/your-pay.ts';
import { strings } from '../strings/en-GB.ts';
import { ChoiceList } from './ChoiceList.tsx';
import { describedBy, Field, MoneyInput, PercentInput, Problem } from './Fields.tsx';
import formStyles from './Form.module.css';
import { usePlanActions } from './PlanProvider.tsx';
import { asSeries, IncomeFields, PayDetails } from './pay/PayFields.tsx';
import { ScreenHeader } from './ScreenParts.tsx';
import styles from './Screens.module.css';
import { Sheet } from './Sheet.tsx';
import { useOpenCount } from './useOpenCount.ts';
import { useWhenRefs } from './WhenFields.tsx';

const t = strings.yourPay;
const p = strings.setup.pay;

type Open = 'pattern' | 'overtime' | 'set-aside' | 'add' | 'main' | null;

/** The form's buttons and any problem, as every sheet ends. */
function SaveRow({
  label,
  busy,
  problem,
}: {
  readonly label: string;
  readonly busy: boolean;
  readonly problem: string | null;
}) {
  return (
    <>
      <button type="submit" className={formStyles.main} aria-disabled={busy}>
        {label}
      </button>
      <Problem text={problem} />
    </>
  );
}

/** Saves commands as one change, then closes the sheet. */
function useSave(onDone: () => void) {
  const { makeChanges } = usePlanActions();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function save(commands: readonly EditCommand[], words: string) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const outcome = await makeChanges(commands, words);
    setBusy(false);
    if (outcome.ok) onDone();
    else setProblem(refusalMessage(outcome.code));
  }
  return { busy, problem, save };
}

function PatternForm({
  income,
  today,
  onDone,
}: {
  readonly income: IncomeView;
  readonly today: string;
  readonly onDone: () => void;
}) {
  const id = useId();
  const { busy, problem, save } = useSave(onDone);
  const start = income.hasPattern ? (income.series.amountCycle?.length ?? 2) : 2;
  const [amounts, setAmounts] = useState<string[]>(() =>
    income.paydays
      .slice(0, start)
      .map((one, at) => (income.hasPattern || at === 0 ? amountForTyping(one.amount) : '')),
  );
  const [error, setError] = useState(false);
  const first = income.paydays[0] as Payment;
  return (
    <form
      className={formStyles.form}
      noValidate
      aria-label={t.patternTitle}
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = amounts.map(parseAmount);
        if (parsed.some((one) => one === null)) {
          setError(true);
          return;
        }
        setError(false);
        void save(
          [
            {
              kind: 'this-and-later',
              seriesId: first.seriesId,
              originalDate: first.originalDate,
              edits: { amountCycle: parsed as number[] },
              newSeriesId: newId(),
            },
          ],
          t.patternSaved(income.name),
        );
      }}
    >
      <fieldset
        className={`${formStyles.stack} ${formStyles.plain}`}
        aria-describedby={describedBy(`${id}-amounts`, error ? p.patternError : undefined, [
          `${id}-amounts-hint`,
        ])}
      >
        <legend className={formStyles.label}>{p.amount}</legend>
        <p id={`${id}-amounts-hint`} className={formStyles.hint}>
          {t.patternHint}
        </p>
        {amounts.map((amount, index) => {
          const day = income.paydays[index];
          return (
            <Field
              // biome-ignore lint/suspicious/noArrayIndexKey: each box is one step of the pattern, so its place is what it is
              key={`amount-${index}`}
              id={`${id}-amount-${index}`}
              label={
                day === undefined
                  ? p.patternAmount(index + 1)
                  : p.patternAmountOn(index + 1, formatDay(day.date, today))
              }
            >
              <MoneyInput
                id={`${id}-amount-${index}`}
                value={amount}
                onChange={(value) =>
                  setAmounts((now) => now.map((one, at) => (at === index ? value : one)))
                }
                invalid={error && parseAmount(amount) === null}
              />
            </Field>
          );
        })}
        {amounts.length < MOST_IN_PATTERN ? (
          <button
            type="button"
            className={formStyles.outlined}
            onClick={() => setAmounts((now) => [...now, ''])}
          >
            {p.addPayday}
          </button>
        ) : null}
        {amounts.length > 2 ? (
          <button
            type="button"
            className={formStyles.outlined}
            onClick={() => setAmounts((now) => now.slice(0, -1))}
          >
            {p.removePayday}
          </button>
        ) : null}
        {error ? (
          <p id={`${id}-amounts-error`} className={formStyles.error}>
            {p.patternError}
          </p>
        ) : null}
      </fieldset>
      <SaveRow label={t.patternSave} busy={busy} problem={problem} />
    </form>
  );
}

function OvertimeForm({
  income,
  today,
  onDone,
}: {
  readonly income: IncomeView;
  readonly today: string;
  readonly onDone: () => void;
}) {
  const id = useId();
  const { busy, problem, save } = useSave(onDone);
  const steps = income.series.amountCycle?.length ?? 1;
  const [form, setForm] = useState<PayDetailsForm>(() => blankPayDetails(income.series.id, steps));
  const [errors, setErrors] = useState<PayDetailsErrors>({});
  const first = income.paydays[0] as Payment;
  return (
    <form
      className={formStyles.form}
      noValidate
      aria-label={t.overtimeTitle}
      onSubmit={(event) => {
        event.preventDefault();
        const profileId = newId();
        const result = buildPayDetails(
          form,
          { series: income.series, payday: first.originalDate },
          { profileId, weekIds: Array.from({ length: steps }, () => newId()) },
          { week: p.weekName, basic: p.basicLine, extras: p.extrasLine },
        );
        if (!result.ok) {
          setErrors(result.errors);
          return;
        }
        setErrors({});
        void save(result.commands, t.overtimeSaved);
      }}
    >
      <PayDetails
        id={id}
        form={form}
        set={(change) => setForm((now) => ({ ...now, ...change }))}
        errors={errors}
        incomes={[]}
        payday={first.date}
        paydays={income.paydays.slice(0, steps).map((one) => one.date)}
        today={today}
      />
      <SaveRow label={t.overtimeSave} busy={busy} problem={problem} />
    </form>
  );
}

function SetAsideForm({
  income,
  accounts,
  onDone,
}: {
  readonly income: IncomeView;
  readonly accounts: readonly { readonly value: string; readonly label: string }[];
  readonly onDone: () => void;
}) {
  const id = useId();
  const { busy, problem, save } = useSave(onDone);
  const others = accounts.filter((one) => one.value !== income.series.accountId);
  const [percent, setPercent] = useState('');
  const [to, setTo] = useState(others[0]?.value ?? '');
  const [error, setError] = useState(false);
  const first = income.paydays[0] as Payment;
  const command = (setAside: { percent: string; accountId: string } | null): EditCommand => ({
    kind: 'this-and-later',
    seriesId: first.seriesId,
    originalDate: first.originalDate,
    edits: { setAside },
    newSeriesId: newId(),
  });
  if (income.setAside !== null) {
    const name = accounts.find((one) => one.value === income.setAside?.accountId)?.label ?? '';
    return (
      <form
        className={formStyles.form}
        noValidate
        aria-label={t.setAsideTitle}
        onSubmit={(event) => {
          event.preventDefault();
          void save([command(null)], t.setAsideStopped(income.name));
        }}
      >
        <p className={formStyles.lede}>{t.setAsideNow(income.setAside.percent, name)}</p>
        <SaveRow label={t.setAsideStop} busy={busy} problem={problem} />
      </form>
    );
  }
  return (
    <form
      className={formStyles.form}
      noValidate
      aria-label={t.setAsideTitle}
      onSubmit={(event) => {
        event.preventDefault();
        const value = Number(percent.trim());
        if (!Number.isFinite(value) || value <= 0 || value > 100) {
          setError(true);
          return;
        }
        setError(false);
        void save(
          [command({ percent: percent.trim(), accountId: to })],
          t.setAsideSaved(income.name),
        );
      }}
    >
      <Field
        id={`${id}-percent`}
        label={p.percent}
        error={error ? p.percentError : undefined}
        hint={p.percentHint}
      >
        <PercentInput
          id={`${id}-percent`}
          value={percent}
          invalid={error}
          describedBy={describedBy(`${id}-percent`, error ? p.percentError : undefined, [
            `${id}-percent-hint`,
          ])}
          onChange={setPercent}
        />
      </Field>
      <ChoiceList<string>
        legend={p.setAsideTo}
        name={`${id}-to`}
        value={to}
        options={others}
        onChange={setTo}
      />
      <SaveRow label={t.setAsideSave} busy={busy} problem={problem} />
    </form>
  );
}

function AddIncomeForm({
  accounts,
  hasMain,
  today,
  onDone,
}: {
  readonly accounts: readonly { readonly value: string; readonly label: string }[];
  readonly hasMain: boolean;
  readonly today: string;
  readonly onDone: () => void;
}) {
  const id = useId();
  const { loaded } = usePlanActions();
  const { busy, problem, save } = useSave(onDone);
  const refs = useWhenRefs();
  const first = accounts[0]?.value ?? '';
  const second = accounts[1]?.value ?? first;
  const [draft, setDraft] = useState<{ key: string; form: IncomeForm }>(() => ({
    key: newId(),
    form: blankIncome(first, second),
  }));
  const [errors, setErrors] = useState<IncomeErrors>({});
  if (loaded === null) return null;
  const holidays = holidaysOf(loaded.records);
  const canSetAside = accounts.length > 1;
  return (
    <form
      className={formStyles.form}
      noValidate
      aria-label={t.addTitle}
      onSubmit={(event) => {
        event.preventDefault();
        const result = buildIncome(draft.form, today, holidays, canSetAside);
        if (!result.ok) {
          setErrors(result.errors);
          return;
        }
        setErrors({});
        const series = asSeries(draft.key, result.series);
        const { familyId: _family, familyCreatedAt: _made, ...fields } = series;
        const commands: EditCommand[] = [
          { kind: 'add-payment', series: fields, madeAt: timeInOrder() },
        ];
        // The first income is the main pay (D14).
        if (!hasMain) commands.push({ kind: 'choose-main-pay', familyId: series.id });
        void save(commands, t.added(series.name));
      }}
    >
      <IncomeFields
        id={id}
        draft={draft}
        heading={null}
        errors={errors}
        setForm={(change) => setDraft((now) => ({ ...now, form: { ...now.form, ...change } }))}
        onRemove={null}
        fieldId={(field) => `${id}-${draft.key}-${field}`}
        today={today}
        holidays={holidays}
        accounts={accounts}
        canSetAside={canSetAside}
        refs={refs}
      />
      <SaveRow label={t.addSave} busy={busy} problem={problem} />
    </form>
  );
}

function MainPayForm({
  incomes,
  onDone,
}: {
  readonly incomes: readonly IncomeView[];
  readonly onDone: () => void;
}) {
  const id = useId();
  const { busy, problem, save } = useSave(onDone);
  const [chosen, setChosen] = useState(
    incomes.find((one) => one.isMain)?.familyId ?? incomes[0]?.familyId ?? '',
  );
  return (
    <form
      className={formStyles.form}
      noValidate
      aria-label={p.mainPay}
      onSubmit={(event) => {
        event.preventDefault();
        const name = incomes.find((one) => one.familyId === chosen)?.name ?? '';
        void save([{ kind: 'choose-main-pay', familyId: chosen }], t.mainSaved(name));
      }}
    >
      <ChoiceList<string>
        legend={p.mainPay}
        name={`${id}-main`}
        value={chosen}
        options={incomes.map((one) => ({ value: one.familyId, label: one.name }))}
        onChange={setChosen}
        describedBy={`${id}-main-hint`}
      />
      <p id={`${id}-main-hint`} className={formStyles.hint}>
        {p.mainPayHint}
      </p>
      <SaveRow label={t.mainSave} busy={busy} problem={problem} />
    </form>
  );
}

/** One thing that makes the plan more exact: a whole row that opens its sheet. */
function Extra({
  label,
  line,
  onOpen,
}: {
  readonly label: string;
  readonly line: string;
  readonly onOpen: (() => void) | null;
}) {
  const body = (
    <span className={styles.rowBody}>
      <span className={styles.rowName}>{label}</span>
      <span className={styles.second}>{line}</span>
    </span>
  );
  return (
    <li>
      {onOpen === null ? (
        <div className={styles.rowLink}>{body}</div>
      ) : (
        <button
          type="button"
          className={`${styles.rowLink} ${styles.rowButton}`}
          aria-haspopup="dialog"
          onClick={onOpen}
        >
          {body}
          <span className={styles.arrow} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

export function YourPayScreen() {
  const { loaded } = usePlanActions();
  const [open, setOpen] = useState<Open>(null);
  const opened = useOpenCount(open !== null);
  const today = loaded === null ? null : loaded.today;
  const incomes = useMemo(
    () => (loaded === null || today === null ? [] : incomesOf(loaded.records, today)),
    [loaded, today],
  );
  const close = () => setOpen(null);
  if (loaded === null || today === null) {
    return (
      <>
        <ScreenHeader
          heading={t.heading}
          purpose={t.purpose}
          back={{ label: t.back, href: '/app/more/' }}
        />
        <p className={styles.card}>{t.loading}</p>
      </>
    );
  }
  const records = loaded.records;
  const accounts = records.accounts
    .filter((one) => one.closed !== true)
    .map((one) => ({ value: one.id, label: one.name ?? '' }));
  const main = incomes.find((one) => one.isMain) ?? incomes[0] ?? null;
  const canPattern =
    main !== null &&
    (main.series.schedule.kind === 'weekly' || main.series.schedule.kind === 'monthly');
  const profile =
    main?.series.payProfileId === undefined
      ? undefined
      : records.payProfiles?.find((one) => one.id === main.series.payProfileId);
  const canOvertime =
    main !== null && main.series.type === 'pay' && payFrequencyOf(main.series.schedule) !== null;

  let sheet: { title: string; intro: string; body: ReactNode } | null = null;
  if (open === 'pattern' && main !== null) {
    sheet = {
      title: t.patternTitle,
      intro: t.patternIntro(formatDay(main.paydays[0]?.date ?? today, today)),
      body: <PatternForm key={opened} income={main} today={today} onDone={close} />,
    };
  } else if (open === 'overtime' && main !== null) {
    sheet = {
      title: t.overtimeTitle,
      intro: t.overtimeIntro,
      body: <OvertimeForm key={opened} income={main} today={today} onDone={close} />,
    };
  } else if (open === 'set-aside' && main !== null) {
    sheet = {
      title: t.setAsideTitle,
      intro: t.setAsideIntro(formatDay(main.paydays[0]?.date ?? today, today)),
      body: <SetAsideForm key={opened} income={main} accounts={accounts} onDone={close} />,
    };
  } else if (open === 'add') {
    sheet = {
      title: t.addTitle,
      intro: t.addIntro,
      body: (
        <AddIncomeForm
          key={opened}
          accounts={accounts}
          hasMain={records.settings?.mainPayFamilyId != null}
          today={today}
          onDone={close}
        />
      ),
    };
  } else if (open === 'main') {
    sheet = {
      title: p.mainPay,
      intro: t.mainIntro,
      body: <MainPayForm key={opened} incomes={incomes} onDone={close} />,
    };
  }

  return (
    <>
      <ScreenHeader
        heading={t.heading}
        purpose={t.purpose}
        back={{ label: t.back, href: '/app/more/' }}
      />
      {incomes.length === 0 ? (
        <p className={styles.card}>{t.none}</p>
      ) : (
        incomes.map((income) => (
          <section
            key={income.familyId}
            className={styles.card}
            aria-labelledby={`income-${income.familyId}`}
            data-testid="income"
          >
            <div className={styles.cardHead}>
              <h2 id={`income-${income.familyId}`} className={styles.cardTitle}>
                {income.name}
              </h2>
              {income.isMain && incomes.length > 1 ? (
                <span className={styles.second}>{p.mainPayLabel}</span>
              ) : null}
            </div>
            <p className={`${styles.line} num`}>
              {(income.isEstimate ? t.about : t.exactly)(
                formatMoney(income.amount),
                seriesWords(income.series, today),
              )}
            </p>
            {income.hasPattern ? <p className={styles.second}>{t.hasPattern}</p> : null}
          </section>
        ))
      )}
      <nav className={styles.card} aria-labelledby="more-exact">
        <h2 id="more-exact" className={styles.cardTitle}>
          {t.moreExact}
        </h2>
        <ul className={styles.list}>
          {canPattern ? (
            <Extra
              label={p.pattern}
              line={main?.hasPattern ? t.patternLineSet : t.patternLine}
              onOpen={() => setOpen('pattern')}
            />
          ) : null}
          {canOvertime ? (
            profile === undefined ? (
              <Extra
                label={t.overtimeTitle}
                line={t.overtimeLine}
                onOpen={() => setOpen('overtime')}
              />
            ) : (
              <li>
                <Link className={styles.rowLink} href="/app/job/">
                  <span className={styles.rowBody}>
                    <span className={styles.rowName}>{t.overtimeTitle}</span>
                    <span className={styles.second}>{t.overtimeInJob}</span>
                  </span>
                  <span className={styles.arrow} aria-hidden="true" />
                </Link>
              </li>
            )
          ) : null}
          {main !== null ? (
            <Extra
              label={p.setAside}
              line={
                accounts.length < 2
                  ? t.setAsideNeedsAccount
                  : main.setAside === null
                    ? t.setAsideLine
                    : t.setAsideNow(
                        main.setAside.percent,
                        accounts.find((one) => one.value === main.setAside?.accountId)?.label ?? '',
                      )
              }
              onOpen={accounts.length < 2 ? null : () => setOpen('set-aside')}
            />
          ) : null}
          <Extra label={p.addAnother} line={t.addLine} onOpen={() => setOpen('add')} />
          {incomes.length > 1 ? (
            <Extra
              label={p.mainPay}
              line={t.mainLine(main?.name ?? '')}
              onOpen={() => setOpen('main')}
            />
          ) : null}
        </ul>
      </nav>
      <Sheet
        open={sheet !== null}
        title={sheet?.title ?? ''}
        intro={sheet?.intro ?? null}
        onClose={close}
      >
        {sheet?.body ?? null}
      </Sheet>
    </>
  );
}
