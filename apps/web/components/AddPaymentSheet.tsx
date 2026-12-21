'use client';

// Add a payment (brief 4.3 and 4.4, D86, D150, D160, D199): money going
// out, coming in, or moving between accounts; its name and amount; the
// "Next payment" date, today or later; how often; when it ends, with a
// different last amount; the weekend and bank holiday rule; its type (D79);
// a debt or savings goal it's linked to; whether it's an estimate; and a
// note. It's saved at once as one change, the plan updates, and the undo
// bar can take it back. Linked to a card with a limit, or a loan or
// something else, it ends by itself when the debt is paid off, so it says
// when in place of asking "When it ends" (step 5b-5, D862, D864).

import {
  type Direction,
  type HolidayRule,
  PAYMENT_TYPES,
  type PaymentType,
} from '@prepenny/engine';
import { type RefObject, useId, useMemo, useRef, useState } from 'react';
import { myName, useSharedPlan } from '../data/shared-plan.ts';
import {
  debtEndsByItself,
  draftSeries,
  endWords,
  noRateWords,
  previewEnd,
} from '../lib/debt-end.ts';
import { englandAndWales, holidaysOf } from '../lib/holidays.ts';
import { newId, timeNow } from '../lib/ids.ts';
import {
  blankPayment,
  buildPayment,
  FIELD_ORDER,
  type PaymentErrors,
  type PaymentField,
  type PaymentForm,
  typeFor,
  type WhenForm,
} from '../lib/new-payment.ts';
import { addPaymentCommand } from '../lib/private-transfer.ts';
import { refusalMessage } from '../lib/refusals.ts';
import { strings } from '../strings/en-GB.ts';
import { ChoiceList } from './ChoiceList.tsx';
import { DebtEndLine } from './DebtEndLine.tsx';
import { CheckOption, describedBy, Field, MoneyInput, Problem } from './Fields.tsx';
import styles from './Form.module.css';
import { usePlanActions } from './PlanProvider.tsx';
import { Sheet } from './Sheet.tsx';
import { type ShownActions, useActionsView } from './useActionsView.ts';
import { useOpenCount } from './useOpenCount.ts';
import {
  focusField,
  monthlyOnFor,
  paymentMistakes,
  useWhenRefs,
  WhenFields,
} from './WhenFields.tsx';

const t = strings.addPayment;

const mistakes = paymentMistakes;

/** A payment that ends by itself is saved with no end of its own (D862). */
const NO_END = { ends: 'never', differentLast: false } as const;

/** How the form starts when it's opened from a debt or a savings goal (step 2f): linked to it. */
export type PaymentPreset = Partial<
  Pick<PaymentForm, 'direction' | 'name' | 'accountId' | 'toAccountId' | 'type' | 'link'>
>;

export function AddPaymentSheet({
  open,
  onClose,
  preset,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly preset?: PaymentPreset;
}) {
  const opened = useOpenCount(open);
  const shown = useActionsView(open);
  return (
    <Sheet open={open} title={t.title} intro={t.intro} onClose={onClose}>
      {opened === 0 ? null : (
        <AddPaymentForm key={opened} shown={shown} onDone={onClose} preset={preset ?? {}} />
      )}
    </Sheet>
  );
}

function AddPaymentForm({
  shown,
  onDone,
  preset,
}: {
  readonly shown: ShownActions;
  readonly onDone: () => void;
  readonly preset: PaymentPreset;
}) {
  const view = shown.view;
  if (view === null) {
    return shown.failed ? <Problem text={strings.errors.plan} /> : <p>{strings.sheet.working}</p>;
  }
  return <PaymentFields view={view} onDone={onDone} preset={preset} />;
}

function PaymentFields({
  view,
  onDone,
  preset,
}: {
  readonly view: NonNullable<ShownActions['view']>;
  readonly onDone: () => void;
  readonly preset: PaymentPreset;
}) {
  const { makeChange, loaded } = usePlanActions();
  const shared = useSharedPlan(
    loaded !== null && !loaded.plan.isExample ? loaded.plan.id : null,
    loaded?.version ?? 0,
  );
  const id = useId();
  const today = view.today;
  const first = view.accounts.find((one) => one.id === view.homeAccountId) ?? view.accounts[0];
  const other = view.accounts.find((one) => one.id !== first?.id) ?? first;
  const [form, setForm] = useState<PaymentForm>(() => ({
    ...blankPayment(today, first?.id ?? '', other?.id ?? ''),
    ...preset,
  }));
  const [errors, setErrors] = useState<PaymentErrors>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const holidays = useMemo(
    () => (loaded === null ? englandAndWales() : holidaysOf(loaded.records)),
    [loaded],
  );
  // Each box, or for a group of choices the group, so focus can go to the first mistake.
  const when = useWhenRefs();
  const inputs = {
    name: useRef<HTMLInputElement>(null),
    amount: useRef<HTMLInputElement>(null),
  };
  const groups = {
    toAccount: useRef<HTMLDivElement>(null),
  };
  const refs: Record<PaymentField, RefObject<HTMLElement | null>> = {
    ...when,
    ...inputs,
    ...groups,
  };

  const set = <K extends keyof PaymentForm>(key: K, value: PaymentForm[K]) =>
    setForm((now) => ({ ...now, [key]: value }));
  const setWhen = <K extends keyof WhenForm>(key: K, value: WhenForm[K]) =>
    setForm((now) => ({ ...now, [key]: value }));
  const error = (field: PaymentField) => {
    const mistake = errors[field];
    return mistake === undefined ? undefined : mistakes[mistake];
  };
  const monthlyOn = monthlyOnFor(form, holidays);
  const canMove = view.accounts.length > 1;

  // A payment can be linked to a debt only when it's going out (D98), and to
  // a savings goal when it moves money into or out of the goal's account (D114).
  const goals = view.goals.filter(
    (goal) =>
      goal.accountId === form.accountId ||
      (form.direction === 'transfer' && goal.accountId === form.toAccountId),
  );
  const debts = form.direction === 'out' ? view.debts : [];
  const links = [
    { value: '', label: t.nothing },
    ...debts.map((debt) => ({ value: `debt:${debt.id}`, label: t.debt(debt.name) })),
    ...goals.map((goal) => ({ value: `goal:${goal.id}`, label: t.goal(goal.name) })),
  ];
  const link = links.some((one) => one.value === form.link) ? form.link : '';
  // Linked to a card with a limit, or a loan or something else, it ends by
  // itself when the debt is paid off (D862): no "When it ends" to ask.
  const records = loaded?.records ?? null;
  const debtId = link.startsWith('debt:') ? link.slice('debt:'.length) : null;
  const endsItself = debtId !== null && records !== null && debtEndsByItself(records, debtId);
  const endLine = useMemo(() => {
    if (!endsItself || records === null || debtId === null) return null;
    const debt = (records.debts ?? []).find((one) => one.id === debtId);
    const built = buildPayment(
      { ...form, name: form.name.trim() === '' ? '-' : form.name, monthlyOn, link, ...NO_END },
      today,
      holidays,
    );
    if (!built.ok || debt === undefined) return null;
    const series = draftSeries({ ...built.series, id: 'new-payment' }, timeNow());
    return {
      words: endWords(previewEnd(records, holidays, today, { series }), debt, today),
      // No rate box here: its rate is added in the Debts tab (D869).
      noRate: noRateWords(debt, 'debts-tab'),
    };
  }, [endsItself, records, debtId, form, monthlyOn, link, today, holidays]);

  function focusFirst(found: PaymentErrors) {
    const field = FIELD_ORDER.find((one) => found[one] !== undefined);
    if (field === undefined) return;
    focusField(refs[field].current, found, form);
  }

  async function save() {
    if (busy) return;
    setProblem(null);
    const built = buildPayment(
      { ...form, monthlyOn, link, ...(endsItself ? NO_END : {}) },
      today,
      holidays,
    );
    if (!built.ok) {
      setErrors(built.errors);
      focusFirst(built.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    // Money between a private account and a shared one is two linked halves (D16, step 3f).
    const command = addPaymentCommand(
      { ...built.series, id: newId() },
      timeNow(),
      shared === null ? null : { sharedAccounts: shared.sharedAccounts, myName: myName(shared) },
      newId(),
      (goalId) => view.goals.find((goal) => goal.id === goalId)?.accountId,
    );
    const outcome = await makeChange(command, strings.undo.added(built.series.name));
    setBusy(false);
    if (outcome.ok) {
      onDone();
      return;
    }
    // A refusal about one box is explained beside it; anything else under Save.
    const field: Partial<Record<string, [PaymentField, PaymentErrors[PaymentField]]>> = {
      'payment-before-today': ['date', 'beforeToday'],
      'same-account': ['toAccount', 'sameAccount'],
      'needs-name': ['name', 'nameError'],
    };
    const found = field[outcome.code];
    if (found === undefined) {
      setProblem(refusalMessage(outcome.code));
      return;
    }
    const next = { [found[0]]: found[1] } as PaymentErrors;
    setErrors(next);
    focusFirst(next);
  }

  const accountOptions = view.accounts.map((one) => ({ value: one.id, label: one.name }));
  const directions: { value: Direction; label: string }[] = [
    { value: 'out', label: t.out },
    { value: 'in', label: t.in },
    ...(canMove ? [{ value: 'transfer' as const, label: t.transfer }] : []),
  ];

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
      <ChoiceList<Direction>
        legend={t.kind}
        name={`${id}-direction`}
        value={form.direction}
        options={directions}
        onChange={(direction) =>
          setForm((now) => ({ ...now, direction, type: typeFor(direction) }))
        }
      />

      <Field id={`${id}-name`} label={t.name} error={error('name')}>
        <input
          ref={inputs.name}
          id={`${id}-name`}
          className={styles.input}
          type="text"
          autoComplete="off"
          value={form.name}
          aria-invalid={errors.name !== undefined}
          aria-describedby={describedBy(`${id}-name`, error('name'))}
          onChange={(event) => set('name', event.target.value)}
        />
      </Field>

      <Field id={`${id}-amount`} label={t.amount} error={error('amount')}>
        <MoneyInput
          id={`${id}-amount`}
          inputRef={inputs.amount}
          value={form.amount}
          onChange={(value) => set('amount', value)}
          invalid={errors.amount !== undefined}
          describedBy={describedBy(`${id}-amount`, error('amount'))}
        />
      </Field>

      {canMove ? (
        <ChoiceList<string>
          legend={form.direction === 'in' ? t.into : t.from}
          name={`${id}-account`}
          value={form.accountId}
          options={accountOptions}
          onChange={(value) => set('accountId', value)}
        />
      ) : null}
      {form.direction === 'transfer' ? (
        <div className={styles.field} ref={groups.toAccount}>
          <ChoiceList<string>
            legend={t.to}
            name={`${id}-to`}
            value={form.toAccountId}
            options={accountOptions}
            onChange={(value) => set('toAccountId', value)}
            describedBy={errors.toAccount === undefined ? undefined : `${id}-to-error`}
            invalid={errors.toAccount !== undefined}
          />
          {errors.toAccount === undefined ? null : (
            <p id={`${id}-to-error`} className={styles.error}>
              {error('toAccount')}
            </p>
          )}
        </div>
      ) : null}

      <WhenFields
        id={id}
        form={form}
        set={setWhen}
        errors={errors}
        refs={when}
        today={today}
        holidays={holidays}
        showEnds={!endsItself}
      />

      {form.howOften === 'monthly' && monthlyOn === 'last-working-day' ? null : (
        <ChoiceList<HolidayRule>
          legend={t.weekend}
          name={`${id}-weekend`}
          value={form.holidayRule}
          options={[
            { value: 'keep', label: t.keep },
            { value: 'working-day-before', label: t.before },
            { value: 'working-day-after', label: t.afterDay },
          ]}
          onChange={(value) => set('holidayRule', value)}
        />
      )}

      <Field id={`${id}-type`} label={t.type}>
        <span className={styles.selectBox}>
          <select
            id={`${id}-type`}
            className={styles.select}
            value={form.type}
            onChange={(event) => set('type', event.target.value as PaymentType)}
          >
            {PAYMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {strings.types[type]}
              </option>
            ))}
          </select>
        </span>
      </Field>

      {links.length > 1 ? (
        <Field id={`${id}-link`} label={t.linked}>
          <span className={styles.selectBox}>
            <select
              id={`${id}-link`}
              className={styles.select}
              value={link}
              onChange={(event) => set('link', event.target.value)}
            >
              {links.map((one) => (
                <option key={one.value} value={one.value}>
                  {one.label}
                </option>
              ))}
            </select>
          </span>
        </Field>
      ) : null}
      {endsItself ? (
        <DebtEndLine words={endLine?.words ?? null} noRate={endLine?.noRate ?? null} />
      ) : null}

      <CheckOption checked={form.isEstimate} onChange={(value) => set('isEstimate', value)}>
        {t.isEstimate}
      </CheckOption>

      <Field id={`${id}-note`} label={t.note}>
        <input
          id={`${id}-note`}
          className={styles.input}
          type="text"
          autoComplete="off"
          value={form.note}
          onChange={(event) => set('note', event.target.value)}
        />
      </Field>

      <button type="submit" className={styles.main} aria-disabled={busy}>
        {t.save}
      </button>
      <Problem text={problem} />
    </form>
  );
}
