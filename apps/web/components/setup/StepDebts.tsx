'use client';

// Screen 4, debts (brief 4.1 and 4.6, D798): a short step, easy to skip.
// It asks first "Do you owe on any cards or loans?". No moves on in one tap.
// Yes asks, for each debt, only its name, what kind it is (D811), what's
// owed now, and what's paid each month and when, with "Add another debt".
// Each is saved as that kind, in pounds, paid on the same day each month, so
// a card's features work from day one; its interest, a limit and the rest
// are added in the Debts tab, whenever they're wanted.

import { useId, useState } from 'react';
import { newId, timeInOrder } from '../../lib/ids.ts';
import { formatIn, formatMoney } from '../../lib/money.ts';
import { seriesWords } from '../../lib/schedule-words.ts';
import { blankDebt, buildDebt, type DebtErrors, type DebtForm } from '../../lib/setup-forms.ts';
import { strings } from '../../strings/en-GB.ts';
import { ChoiceList } from '../ChoiceList.tsx';
import { DateField, describedBy, Field, MoneyInput } from '../Fields.tsx';
import formStyles from '../Form.module.css';
import { focusLater } from '../focusLater.ts';
import { paymentMistakes } from '../WhenFields.tsx';
import { focusFirst } from './focus.ts';
import styles from './Setup.module.css';
import { AddedList, focusAddAnother, SetupCard, StepFrame } from './StepFrame.tsx';
import { useStep } from './useStep.ts';

const t = strings.setup.debts;

/** The three kinds setup offers (D811): "Loan or something else" is a loan. */
const KINDS = ['credit-card', 'pay-later', 'loan'] as const;
type ShortKind = (typeof KINDS)[number];

/** Only what this step asks: a name, its kind, what's owed now, and each month's payment and its day. */
interface ShortDebt {
  readonly name: string;
  /** Nothing chosen at the start (D265). */
  readonly kind: ShortKind | null;
  readonly owed: string;
  readonly amount: string;
  readonly date: string;
}

/** A mistake on this step: the engine's, or no kind chosen. */
type ShortErrors = DebtErrors & { readonly kind?: 'kindError' };

interface Draft {
  readonly key: string;
  readonly form: ShortDebt;
}

const BLANK: ShortDebt = { name: '', kind: null, owed: '', amount: '', date: '' };

/** The boxes in the order they show, for focusing the first mistake. */
const FIELDS = ['name', 'kind', 'owed', 'amount', 'date'] as const;

const typed = (form: ShortDebt) =>
  form.name.trim() !== '' ||
  form.kind !== null ||
  form.owed.trim() !== '' ||
  form.amount.trim() !== '' ||
  form.date.trim() !== '';

/** The whole debt form as the engine's commands want it: its kind, in pounds, paid monthly (D798, D811). */
function debtFormOf(form: ShortDebt, kind: ShortKind, accountId: string): DebtForm {
  return {
    ...blankDebt(accountId),
    kind,
    name: form.name,
    owed: form.owed,
    amount: form.amount,
    date: form.date,
    howOften: 'monthly',
    months: '1',
    monthlyOn: 'day',
  };
}

export function StepDebts() {
  const step = useStep(4);
  const id = useId();
  const saved = step.items('debt');
  const firstAccount = step.accounts[0]?.id ?? '';
  const [drafts, setDrafts] = useState<readonly Draft[]>([]);
  const [errors, setErrors] = useState<Readonly<Record<string, ShortErrors>>>({});
  const setForm = (key: string, change: Partial<ShortDebt>) =>
    setDrafts((now) =>
      now.map((draft) =>
        draft.key === key ? { ...draft, form: { ...draft.form, ...change } } : draft,
      ),
    );
  const formId = (key: string) => `${id}-${key}`;
  // Until there's a debt or a form for one, the question is all there is.
  const asking = saved.length === 0 && drafts.length === 0;

  function addDraft() {
    const key = newId();
    setDrafts((now) => [...now, { key, form: BLANK }]);
    focusLater(() => document.getElementById(`${formId(key)}-name`));
  }

  async function none() {
    if (step.busy) return;
    step.setProblem(null);
    step.setBusy(true);
    const outcome = await step.save({ commands: [], answers: { noDebts: true }, step: 6 });
    step.setBusy(false);
    if (!outcome.ok) step.setProblem(strings.setup.problem);
  }

  async function next() {
    step.setProblem(null);
    const found: Record<string, ShortErrors> = {};
    const built: { key: string; debtId: string; commands: ReturnType<typeof buildDebt> }[] = [];
    for (const draft of drafts) {
      if (!typed(draft.form)) continue;
      const debtId = newId();
      // Every box is checked, a kind or not, so all its mistakes show at once.
      const result = buildDebt(
        debtFormOf(draft.form, draft.form.kind ?? 'loan', firstAccount),
        step.today,
        step.holidays,
        { debtId, seriesId: newId() },
        timeInOrder(),
      );
      const kindError = draft.form.kind === null ? ({ kind: 'kindError' } as const) : {};
      if (result.ok && draft.form.kind !== null) {
        built.push({ key: draft.key, debtId, commands: result });
      } else {
        found[draft.key] = { ...(result.ok ? {} : result.errors), ...kindError };
      }
    }
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirst(
        drafts.flatMap((draft) => {
          const mistakes = found[draft.key];
          if (mistakes === undefined) return [];
          return FIELDS.filter((field) => mistakes[field] !== undefined).map(
            (field) => `${formId(draft.key)}-${field}`,
          );
        }),
      );
      return;
    }
    step.setBusy(true);
    for (const one of built) {
      if (!one.commands.ok) continue;
      const outcome = await step.save({
        commands: one.commands.commands,
        item: { kind: 'debt', id: one.debtId },
      });
      if (!outcome.ok) {
        step.setBusy(false);
        step.setProblem(strings.setup.problem);
        return;
      }
      setDrafts((now) => now.filter((draft) => draft.key !== one.key));
    }
    const outcome = await step.save({ commands: [], step: 6 });
    step.setBusy(false);
    if (!outcome.ok) step.setProblem(strings.setup.problem);
  }

  const mistake = (mistakes: ShortErrors, field: (typeof FIELDS)[number]) => {
    const found = mistakes[field];
    if (found === undefined) return undefined;
    if (field === 'name') return t.shortNameError;
    if (field === 'kind') return t.kindError;
    if (field === 'owed') return t.owedError;
    if (field === 'amount') return t.perMonthError;
    if (found === 'beforeToday') return strings.setup.beforeToday;
    return paymentMistakes.dateError;
  };

  return (
    <StepFrame
      step={4}
      title={t.title}
      intro={t.intro}
      onSkip={() => step.go(6)}
      onNext={next}
      onBack={() => step.go(3)}
      showNext={!asking}
      busy={step.busy}
      problem={step.problem}
    >
      <AddedList
        items={saved.flatMap((item) => {
          const debt = step.records.debts?.find((one) => one.id === item.id);
          if (debt === undefined) return [];
          const payment = step.records.series.find((one) => one.debtId === debt.id);
          const owed = t.cardOwed(formatIn(debt.balance, debt.currency));
          return [
            {
              id: item.id,
              name: debt.name,
              line:
                payment === undefined
                  ? owed
                  : `${owed}. ${t.cardPayment(formatMoney(payment.amount), seriesWords(payment, step.today))}`,
              onRemove: () => step.removeItem(item.id),
              problem: step.removeProblem(item.id),
            },
          ];
        })}
      />

      {asking ? (
        <SetupCard heading={null} testId="debts-question">
          <fieldset className={`${formStyles.stack} ${formStyles.plain}`}>
            <legend className={styles.cardHeading}>{t.question}</legend>
            <div className={styles.row}>
              <button type="button" className={formStyles.outlined} onClick={addDraft}>
                {t.yes}
              </button>
              <button
                type="button"
                className={formStyles.outlined}
                aria-disabled={step.busy}
                onClick={none}
              >
                {t.no}
              </button>
            </div>
          </fieldset>
        </SetupCard>
      ) : null}

      {drafts.map((draft) => {
        const form = draft.form;
        const mistakes = errors[draft.key] ?? {};
        const base = formId(draft.key);
        const error = (field: (typeof FIELDS)[number]) => mistake(mistakes, field);
        return (
          <SetupCard key={draft.key} heading={t.heading} testId="debt-form">
            <Field id={`${base}-name`} label={t.name} hint={t.nameHint} error={error('name')}>
              <input
                id={`${base}-name`}
                className={formStyles.input}
                type="text"
                autoComplete="off"
                value={form.name}
                aria-invalid={error('name') !== undefined}
                aria-describedby={describedBy(`${base}-name`, error('name'), [`${base}-name-hint`])}
                onChange={(event) => setForm(draft.key, { name: event.target.value })}
              />
            </Field>
            <div id={`${base}-kind`}>
              <ChoiceList<ShortKind>
                legend={t.shortKind}
                name={`${base}-kind`}
                value={form.kind}
                options={KINDS.map((value) => ({ value, label: t.shortKinds[value] }))}
                onChange={(kind) => setForm(draft.key, { kind })}
                describedBy={error('kind') === undefined ? undefined : `${base}-kind-error`}
                invalid={error('kind') !== undefined}
              />
              {error('kind') === undefined ? null : (
                <p id={`${base}-kind-error`} className={formStyles.error}>
                  {error('kind')}
                </p>
              )}
            </div>
            <Field id={`${base}-owed`} label={t.owed} error={error('owed')}>
              <MoneyInput
                id={`${base}-owed`}
                value={form.owed}
                onChange={(owed) => setForm(draft.key, { owed })}
                invalid={error('owed') !== undefined}
                describedBy={describedBy(`${base}-owed`, error('owed'))}
              />
            </Field>
            <Field id={`${base}-amount`} label={t.perMonth} error={error('amount')}>
              <MoneyInput
                id={`${base}-amount`}
                value={form.amount}
                onChange={(amount) => setForm(draft.key, { amount })}
                invalid={error('amount') !== undefined}
                describedBy={describedBy(`${base}-amount`, error('amount'))}
              />
            </Field>
            <DateField
              id={`${base}-date`}
              label={strings.setup.pay.nextPayment}
              value={form.date}
              today={step.today}
              min={step.today}
              onChange={(date) => setForm(draft.key, { date })}
              error={error('date')}
            />
            <button
              type="button"
              className={formStyles.quiet}
              onClick={() => {
                setDrafts((now) => now.filter((one) => one.key !== draft.key));
                focusAddAnother();
              }}
            >
              {t.removeForm}
            </button>
          </SetupCard>
        );
      })}

      {asking ? null : (
        <button data-add-another type="button" className={formStyles.outlined} onClick={addDraft}>
          {t.addAnother}
        </button>
      )}
      <p className={formStyles.hint}>{t.moreLater}</p>
    </StepFrame>
  );
}
