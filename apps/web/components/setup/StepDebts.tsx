'use client';

// Screen 4, debts (brief 4.1 and 4.6, D798): a short step, easy to skip.
// It asks first "Do you owe on any cards or loans?". No moves on in one tap.
// Yes asks, for each debt, only its name, which of three kinds it is, by
// how it's paid back (D811, D856), what's owed now, and what's paid each
// month and when, with "Add another debt". A card with a limit is saved as
// a credit card, and a loan or something else as a loan, in pounds, paid on
// the same day each month, so a card's features work from day one; its
// interest, a limit, its company and the rest are added in the Debts tab,
// whenever they're wanted. Its payment ends by itself when it's paid off,
// and the step says when, under the boxes (step 5b-5, D862, D864).
//
// Pay later is one purchase (step 5b-3, D843 to D849): its company, each
// payment, how often, the next and last payment's dates, and a different
// last amount only if needed. PrePenny counts the payments and adds them
// up, so nobody types what they owe.

import type { EditCommand } from '@prepenny/engine';
import { useId, useState } from 'react';
import { formatDay } from '../../lib/dates.ts';
import { newDebtEndWords, newDebtOf, noRateWords } from '../../lib/debt-end.ts';
import { engineKindOf, KIND_CHOICES, type KindChoice, kindOptions } from '../../lib/debt-kinds.ts';
import { newId, timeInOrder, timeNow } from '../../lib/ids.ts';
import { formatIn, formatMoney } from '../../lib/money.ts';
import {
  BLANK_PURCHASE,
  buildPurchase,
  lastPaymentOf,
  PURCHASE_FIELDS,
  type PurchaseErrors,
  type PurchaseForm,
  purchaseTyped,
  readPurchase,
} from '../../lib/purchase-form.ts';
import { seriesWords } from '../../lib/schedule-words.ts';
import { blankDebt, buildDebt, type DebtErrors, type DebtForm } from '../../lib/setup-forms.ts';
import { strings } from '../../strings/en-GB.ts';
import { ChoiceList } from '../ChoiceList.tsx';
import { DebtEndLine } from '../DebtEndLine.tsx';
import { DateField, describedBy, Field, MoneyInput } from '../Fields.tsx';
import formStyles from '../Form.module.css';
import { focusLater } from '../focusLater.ts';
import { PurchaseFields } from '../PurchaseFields.tsx';
import { paymentMistakes } from '../WhenFields.tsx';
import { focusFirst } from './focus.ts';
import styles from './Setup.module.css';
import { AddedList, focusAddAnother, SetupCard, StepFrame } from './StepFrame.tsx';
import { useStep } from './useStep.ts';

const t = strings.setup.debts;

/**
 * Only what this step asks: a name, its kind, what's owed now, and each
 * month's payment and its day, or for pay later, the purchase's payments.
 */
interface ShortDebt {
  readonly name: string;
  /** Nothing chosen at the start (D265). */
  readonly kind: KindChoice | null;
  readonly owed: string;
  readonly amount: string;
  readonly date: string;
  /** Pay later (step 5b-3): what's asked in place of the three boxes. */
  readonly purchase: PurchaseForm;
}

/** A mistake on this step: the engine's, no kind chosen, or one in a purchase's boxes. */
type ShortErrors = DebtErrors & {
  readonly purchase?: PurchaseErrors;
};

interface Draft {
  readonly key: string;
  readonly form: ShortDebt;
}

const BLANK: ShortDebt = {
  name: '',
  kind: null,
  owed: '',
  amount: '',
  date: '',
  purchase: BLANK_PURCHASE,
};

/** The boxes in the order they show, for focusing the first mistake. */
const FIELDS = ['name', 'kind', 'owed', 'amount', 'date'] as const;

const typed = (form: ShortDebt) =>
  form.name.trim() !== '' ||
  form.kind !== null ||
  (form.kind === 'pay-later'
    ? purchaseTyped(form.purchase)
    : form.owed.trim() !== '' || form.amount.trim() !== '' || form.date.trim() !== '');

/** A purchase's commands, or its mistakes, with its name's (D843). */
function buildShortPurchase(
  form: ShortDebt,
  today: string,
  accountId: string,
  debtId: string,
):
  | { readonly ok: true; readonly commands: EditCommand[] }
  | { readonly ok: false; readonly errors: ShortErrors } {
  const name = form.name.trim();
  const read = readPurchase(form.purchase, today);
  if (name === '' || !read.ok) {
    return {
      ok: false,
      errors: {
        ...(name === '' ? { name: 'nameError' as const } : {}),
        ...(read.ok ? {} : { purchase: read.errors }),
      },
    };
  }
  return {
    ok: true,
    commands: buildPurchase(name, read, today, accountId, {
      debtId,
      seriesId: newId(),
      madeAt: timeInOrder(),
    }),
  };
}

/** The whole debt form as the engine's commands want it: its kind, in pounds, paid monthly (D798, D811, D856). */
function debtFormOf(form: ShortDebt, kind: KindChoice, accountId: string): DebtForm {
  return {
    ...blankDebt(accountId),
    kind: engineKindOf(kind),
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
    const built: { key: string; debtId: string; commands: EditCommand[] }[] = [];
    for (const draft of drafts) {
      if (!typed(draft.form)) continue;
      const debtId = newId();
      if (draft.form.kind === 'pay-later') {
        const purchase = buildShortPurchase(draft.form, step.today, firstAccount, debtId);
        if (purchase.ok) built.push({ key: draft.key, debtId, commands: purchase.commands });
        else found[draft.key] = purchase.errors;
        continue;
      }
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
        built.push({ key: draft.key, debtId, commands: result.commands });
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
          return [
            ...FIELDS.filter((field) => mistakes[field] !== undefined).map(
              (field) => `${formId(draft.key)}-${field}`,
            ),
            ...PURCHASE_FIELDS.filter((field) => mistakes.purchase?.[field] !== undefined).map(
              (field) => `${formId(draft.key)}-purchase-${field}`,
            ),
          ];
        }),
      );
      return;
    }
    step.setBusy(true);
    for (const one of built) {
      const outcome = await step.save({
        commands: one.commands,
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

  /**
   * "4 payments, last on Fri 26 Mar. Then Car loan is paid off." (D864), once
   * the boxes allow it, and as setup asks no rate, that no interest is
   * counted, and where to add it (D869).
   */
  const endLine = (
    form: ShortDebt,
  ): { readonly words: string | null; readonly noRate: string | null } | null => {
    if (form.kind === null || form.kind === 'pay-later') return null;
    const built = buildDebt(
      debtFormOf(
        { ...form, name: form.name.trim() === '' ? '-' : form.name },
        form.kind,
        firstAccount,
      ),
      step.today,
      step.holidays,
      { debtId: 'new-debt', seriesId: 'new-payment' },
      timeNow(),
    );
    if (!built.ok) return null;
    const debt = newDebtOf(built.commands);
    return {
      words: newDebtEndWords(
        step.records,
        step.holidays,
        step.today,
        built.commands,
        timeNow(),
        form.name,
      ),
      noRate: debt === null ? null : noRateWords(debt, 'debts-tab'),
    };
  };

  const mistake = (
    mistakes: ShortErrors,
    field: (typeof FIELDS)[number],
    kind: KindChoice | null,
  ) => {
    const found = mistakes[field];
    if (found === undefined) return undefined;
    if (field === 'name')
      return kind === 'pay-later' ? strings.purchase.nameError : t.shortNameError;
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
          const paidOff =
            debt.company === undefined
              ? null
              : lastPaymentOf(step.records, step.holidays, debt.id, step.today);
          return [
            {
              id: item.id,
              name: debt.name,
              line:
                debt.company !== undefined && paidOff !== null
                  ? strings.purchase.added(
                      debt.company,
                      formatMoney(debt.balance),
                      formatDay(paidOff, step.today),
                    )
                  : payment === undefined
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
        const error = (field: (typeof FIELDS)[number]) => mistake(mistakes, field, form.kind);
        const purchase = form.kind === 'pay-later';
        return (
          <SetupCard key={draft.key} heading={t.heading} testId="debt-form">
            <Field
              id={`${base}-name`}
              label={t.name}
              hint={purchase ? strings.purchase.nameHint : t.nameHint}
              error={error('name')}
            >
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
              <ChoiceList<KindChoice>
                legend={t.kind}
                name={`${base}-kind`}
                value={form.kind}
                options={kindOptions(KIND_CHOICES)}
                onChange={(kind) => setForm(draft.key, { kind })}
                hintsUnder
                describedBy={error('kind') === undefined ? undefined : `${base}-kind-error`}
                invalid={error('kind') !== undefined}
              />
              {error('kind') === undefined ? null : (
                <p id={`${base}-kind-error`} className={formStyles.error}>
                  {error('kind')}
                </p>
              )}
            </div>
            {purchase ? (
              <PurchaseFields
                base={`${base}-purchase`}
                form={form.purchase}
                set={(change) => setForm(draft.key, { purchase: { ...form.purchase, ...change } })}
                errors={mistakes.purchase ?? {}}
                today={step.today}
              />
            ) : (
              <>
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
                {form.kind === null ? null : <EndLine line={endLine(form)} />}
              </>
            )}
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

/** The end's words for a debt in setup, and the line after them (D864, D869). */
function EndLine({
  line,
}: {
  readonly line: { readonly words: string | null; readonly noRate: string | null } | null;
}) {
  return <DebtEndLine words={line?.words ?? null} noRate={line?.noRate ?? null} />;
}
