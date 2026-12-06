'use client';

// Screen 2, your pay (brief 4.1 and 4.3, D14, step 5b-2): three questions
// only. How often you're paid, your next payday, and about how much usually
// comes in: "Every Friday, about £520". Pay that changes is planned with
// that usual amount, as an estimate. It's the main pay, paid into the
// account from screen 1, a working day early when payday is on a weekend
// or bank holiday. When that early day has already gone, the plan starts
// with the next payday, and the line under Next payday says so (D840).
// Everything else (a pattern, overtime, the tax code, money set aside, more
// incomes) is under More, Your pay, whenever it's wanted.

import type { Series } from '@prepenny/engine';
import { useEffect, useId, useState } from 'react';
import { formatDay } from '../../lib/dates.ts';
import { newId, timeInOrder } from '../../lib/ids.ts';
import { formatMoney, rateWords } from '../../lib/money.ts';
import { type MonthlyOn, monthlyChoices } from '../../lib/new-payment.ts';
import { incomeFromDraft, takePayDraft } from '../../lib/pay-draft.ts';
import { seriesWords } from '../../lib/schedule-words.ts';
import {
  blankIncome,
  buildIncome,
  fromNextPayday,
  type IncomeErrors,
  type IncomeForm,
  nextLastWorkingDay,
  type PayOften,
  payPassedOver,
} from '../../lib/setup-forms.ts';
import { strings } from '../../strings/en-GB.ts';
import { ChoiceList } from '../ChoiceList.tsx';
import { DateField, describedBy, Field, MoneyInput } from '../Fields.tsx';
import formStyles from '../Form.module.css';
import { asSeries } from '../pay/PayFields.tsx';
import { isDate, monthlyLabel } from '../WhenFields.tsx';
import { focusFirst } from './focus.ts';
import { AddedList, SetupCard, StepFrame } from './StepFrame.tsx';
import { useStep } from './useStep.ts';

const t = strings.setup.pay;

/**
 * How often, as setup asks it (step 5b-2). Pay on chosen dates, such as a
 * student loan, is added under More, Your pay.
 */
export const SETUP_PAY_OFTEN: readonly PayOften[] = [
  'weekly',
  'two-weekly',
  'four-weekly',
  'monthly',
  'last-working-day',
  'irregular',
];

/** A new pay as setup starts it: weekly, an estimate, a working day early on a weekend. */
function blankPay(accountId: string): IncomeForm {
  return { ...blankIncome(accountId, accountId, t.firstName), isEstimate: true };
}

export function StepPay() {
  const step = useStep(2);
  const id = useId();
  const savedIncomes = step.items('income');
  const savedDetails = step.items('pay-details');
  const accountId = step.accounts[0]?.id ?? '';
  const [form, setFormState] = useState<IncomeForm>(() => blankPay(accountId));
  const [errors, setErrors] = useState<IncomeErrors>({});
  // "Start a free plan with this pay" on the public calculator (step 2g): its
  // pay fills in the form, once.
  const [fromCalculator, setFromCalculator] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once, when the step first opens
  useEffect(() => {
    // Read once, and forgotten even when there's already an income to keep it out of.
    const draft = takePayDraft();
    if (savedIncomes.length > 0 || draft === null) return;
    const filled = incomeFromDraft(draft, step.today);
    setFormState((now) => ({
      ...now,
      ...filled,
      // Pay on chosen dates isn't asked here: it's planned weekly until changed.
      often: SETUP_PAY_OFTEN.includes(filled.often ?? now.often)
        ? (filled.often ?? now.often)
        : now.often,
    }));
    setFromCalculator(true);
  }, []);
  const setForm = (change: Partial<IncomeForm>) => setFormState((now) => ({ ...now, ...change }));
  const fieldId = (field: string) => `${id}-${field}`;

  const savedSeries = savedIncomes.flatMap((item) => {
    const found = step.records.series.find((one) => one.id === item.id);
    return found === undefined ? [] : [found];
  });
  const asking = savedSeries.length === 0;

  async function next() {
    step.setProblem(null);
    let built: Series | null = null;
    if (asking) {
      const result = buildIncome(form, step.today, step.holidays, false);
      if (!result.ok) {
        setErrors(result.errors);
        focusFirst(
          (['date', 'amount'] as const)
            .filter((field) => result.errors[field] !== undefined)
            .map(fieldId),
        );
        return;
      }
      setErrors({});
      // A payday paid early on a day that has gone: the plan starts with the next one (D840).
      built = asSeries(newId(), fromNextPayday(result.series, step.today, step.holidays));
    }

    step.setBusy(true);
    const fail = () => {
      step.setBusy(false);
      step.setProblem(strings.setup.problem);
    };
    if (built !== null) {
      const { id: seriesId, familyId: _family, familyCreatedAt: _made, ...fields } = built;
      const saved = await step.save({
        commands: [
          { kind: 'add-payment', series: { ...fields, id: seriesId }, madeAt: timeInOrder() },
        ],
        item: { kind: 'income', id: seriesId },
      });
      if (!saved.ok) return fail();
      // The only pay is the main pay (D14).
      const chosen = await step.save({
        commands: [{ kind: 'choose-main-pay', familyId: seriesId }],
      });
      if (!chosen.ok) return fail();
    }
    const outcome = await step.save({ commands: [], step: 3 });
    step.setBusy(false);
    if (!outcome.ok) step.setProblem(strings.setup.problem);
  }

  const error = (field: keyof IncomeErrors) => {
    const mistake = errors[field];
    if (mistake === undefined) return undefined;
    if (mistake === 'beforeToday') return strings.setup.beforeToday;
    if (mistake === 'dateError') return strings.setup.dateError;
    if (mistake === 'amountError') return t.aboutError;
    if (mistake === 'notLastWorkingDay') {
      return t.notLastWorkingDay(
        formatDay(nextLastWorkingDay(step.today, step.holidays), step.today),
      );
    }
    return t[mistake as 'nameError'];
  };
  const validDate = isDate(form.date);
  const irregular = form.often === 'irregular';
  const monthlyOptions: MonthlyOn[] = validDate
    ? monthlyChoices(form.date, step.holidays).filter((one) => one !== 'last-working-day')
    : [];
  const monthlyOn = monthlyOptions.includes(form.monthlyOn) ? form.monthlyOn : 'day';
  const mainPayFamily = step.records.settings?.mainPayFamilyId ?? null;
  const passedOver = asking ? payPassedOver(form, step.today, step.holidays) : null;

  return (
    <StepFrame
      step={2}
      title={t.title}
      intro={t.intro}
      onSkip={() => step.go(3)}
      onNext={next}
      onBack={() => step.go(1)}
      busy={step.busy}
      problem={step.problem}
    >
      {fromCalculator ? (
        <p className={formStyles.note} data-testid="from-calculator">
          {t.fromCalculator}
        </p>
      ) : null}
      <AddedList
        items={[
          ...savedSeries.map((series) => ({
            id: series.id,
            name: series.name,
            line: t.card(formatMoney(series.amount), seriesWords(series, step.today)),
            label:
              series.familyId === mainPayFamily && savedSeries.length > 1 ? t.mainPayLabel : null,
            onRemove: async () => {
              const removed = await step.removeItem(series.id);
              // Removing the main pay leaves no main pay until another is chosen (D14).
              if (removed && series.familyId === mainPayFamily) {
                await step.save({ commands: [{ kind: 'choose-main-pay', familyId: null }] });
              }
            },
            problem: step.removeProblem(series.id),
          })),
          // Saved by setup before step 5b-2, and still removable here.
          ...savedDetails.flatMap((item) => {
            const profile = step.records.payProfiles?.find((one) => one.id === item.id);
            if (profile === undefined) return [];
            return [
              {
                id: item.id,
                name: t.details,
                line: t.detailsCard(profile.name ?? '', rateWords(profile.overtimeRate ?? '')),
                onRemove: () => step.removeItem(item.id),
                problem: step.removeProblem(item.id),
              },
            ];
          }),
        ]}
      />

      {asking ? (
        <SetupCard heading={null} testId="income-form">
          <ChoiceList<PayOften>
            legend={t.often}
            name={`${id}-often`}
            value={form.often}
            options={SETUP_PAY_OFTEN.map((value) => ({ value, label: t.oftens[value] }))}
            onChange={(often) => setForm({ often })}
          />
          <DateField
            id={fieldId('date')}
            label={t.nextPayday}
            value={form.date}
            today={step.today}
            min={step.today}
            onChange={(date) => setForm({ date })}
            error={error('date')}
            extraHint={
              irregular ? { id: `${fieldId('date')}-irregular`, text: t.irregularHint } : null
            }
            note={
              passedOver === null
                ? null
                : {
                    id: `${fieldId('date')}-next`,
                    text: t.paidEarly(
                      formatDay(passedOver.gone.date, step.today),
                      formatDay(passedOver.first.date, step.today),
                    ),
                  }
            }
          />
          {form.often === 'monthly' && monthlyOptions.length > 1 ? (
            <ChoiceList<MonthlyOn>
              legend={strings.addPayment.onWhichDay}
              name={`${id}-on`}
              value={monthlyOn}
              options={monthlyOptions.map((value) => ({
                value,
                label: monthlyLabel(value, form.date),
              }))}
              onChange={(chosen) => setForm({ monthlyOn: chosen })}
            />
          ) : null}
          <Field
            id={fieldId('amount')}
            label={irregular ? t.amountWeekly : t.about}
            error={error('amount')}
            hint={irregular ? undefined : t.aboutHint}
          >
            <MoneyInput
              id={fieldId('amount')}
              value={form.amount}
              onChange={(amount) => setForm({ amount })}
              invalid={error('amount') !== undefined}
              describedBy={describedBy(
                fieldId('amount'),
                error('amount'),
                irregular ? [] : [`${fieldId('amount')}-hint`],
              )}
            />
          </Field>
        </SetupCard>
      ) : null}
      <p className={formStyles.hint}>{t.moreLater}</p>
    </StepFrame>
  );
}
