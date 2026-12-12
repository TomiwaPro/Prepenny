'use client';

// The whole of a pay form (brief 4.1 and 4.3, D5, D14, D64, D86, D131,
// D142): every pay choice, "My pay changes in a pattern" with up to 8
// amounts, the weekend and bank holiday rule, which account, the estimate,
// money set aside. Setup asked all of it until step 5b-2; now setup asks
// three questions and these are under More, Your pay, for anyone who wants
// them. Pay is what came in, so there are no details for overtime or missed
// shifts (step 5b-4, D855).

import type { BankHolidayLookup, HolidayRule, Series } from '@prepenny/engine';
import { formatDay } from '../../lib/dates.ts';
import { type MonthlyOn, monthlyChoices } from '../../lib/new-payment.ts';
import {
  firstPaydays,
  type IncomeErrors,
  type IncomeForm,
  MOST_IN_PATTERN,
  nextLastWorkingDay,
  PAY_OFTEN,
  type PayOften,
  payScheduleOf,
} from '../../lib/setup-forms.ts';
import { strings } from '../../strings/en-GB.ts';
import { ChoiceList } from '../ChoiceList.tsx';
import {
  CheckOption,
  DateField,
  describedBy,
  Field,
  MoneyInput,
  PercentInput,
} from '../Fields.tsx';
import formStyles from '../Form.module.css';
import styles from '../setup/Setup.module.css';
import { SetupCard } from '../setup/StepFrame.tsx';
import { ChosenDates, isDate, monthlyLabel, type useWhenRefs } from '../WhenFields.tsx';

const t = strings.setup.pay;

/** One income being typed in. */
export interface Draft {
  /** Also the id the income is saved with. */
  readonly key: string;
  readonly form: IncomeForm;
}

/** A whole series from a built income, to work out its paydays. */
export function asSeries(
  key: string,
  series: Omit<Series, 'id' | 'familyId' | 'familyCreatedAt'>,
): Series {
  return { ...series, id: key, familyId: key, familyCreatedAt: '1970-01-01T00:00:00Z' };
}

export function IncomeFields({
  id,
  draft,
  heading,
  errors,
  setForm,
  onRemove,
  fieldId,
  today,
  holidays,
  accounts,
  canSetAside,
  refs,
}: {
  readonly id: string;
  readonly draft: Draft;
  readonly heading: string | null;
  readonly errors: IncomeErrors;
  readonly setForm: (change: Partial<IncomeForm>) => void;
  readonly onRemove: (() => void) | null;
  readonly fieldId: (field: string) => string;
  readonly today: string;
  readonly holidays: BankHolidayLookup;
  readonly accounts: readonly { value: string; label: string }[];
  readonly canSetAside: boolean;
  readonly refs: ReturnType<typeof useWhenRefs>;
}) {
  const form = draft.form;
  const error = (field: keyof IncomeErrors) => {
    const mistake = errors[field];
    if (mistake === undefined) return undefined;
    if (mistake === 'beforeToday') return strings.setup.beforeToday;
    if (mistake === 'dateError') return strings.setup.dateError;
    if (mistake === 'datesError') return strings.addPayment.datesError;
    if (mistake === 'amountError') return strings.setup.amountError;
    if (mistake === 'sameAccount') return strings.setup.sameAccount;
    if (mistake === 'notLastWorkingDay') {
      return t.notLastWorkingDay(formatDay(nextLastWorkingDay(today, holidays), today));
    }
    return t[mistake];
  };
  const validDate = isDate(form.date);
  const irregular = form.often === 'irregular';
  const monthlyOptions: MonthlyOn[] = validDate
    ? monthlyChoices(form.date, holidays).filter((one) => one !== 'last-working-day')
    : [];
  const monthlyOn = monthlyOptions.includes(form.monthlyOn) ? form.monthlyOn : 'day';
  // The pattern's boxes say which payday each is, once the next payday is chosen.
  const patternDays =
    validDate && form.pattern
      ? firstPaydays(
          asSeries('preview', {
            accountId: form.accountId,
            name: form.name,
            direction: 'in',
            amount: 0,
            start: form.date,
            schedule: payScheduleOf(form, form.date, holidays),
            end: { kind: 'never' },
            holidayRule: form.holidayRule,
            type: form.kind,
            isEstimate: false,
          }),
          today,
          holidays,
          form.amounts.length,
        )
      : [];
  const whenForm = {
    date: form.date,
    howOften: 'dates' as const,
    weeks: '1',
    months: '1',
    monthlyOn: 'day' as const,
    leaveOut: false,
    leftOut: [],
    laterDates: form.laterDates,
    ends: 'never' as const,
    count: '',
    endDate: '',
    differentLast: false,
    lastAmount: '',
  };

  return (
    <SetupCard heading={heading} testId="income-form">
      <Field id={fieldId('name')} label={t.name} error={error('name')}>
        <input
          id={fieldId('name')}
          className={formStyles.input}
          type="text"
          autoComplete="off"
          value={form.name}
          aria-invalid={error('name') !== undefined}
          aria-describedby={describedBy(fieldId('name'), error('name'))}
          onChange={(event) => setForm({ name: event.target.value })}
        />
      </Field>

      <ChoiceList<IncomeForm['kind']>
        legend={t.kind}
        name={`${id}-${draft.key}-kind`}
        value={form.kind}
        options={(['pay', 'benefits', 'other'] as const).map((value) => ({
          value,
          label: t.kinds[value],
        }))}
        onChange={(kind) => setForm({ kind })}
      />

      <ChoiceList<PayOften>
        legend={t.often}
        name={`${id}-${draft.key}-often`}
        value={form.often}
        options={PAY_OFTEN.map((value) => ({ value, label: t.oftens[value] }))}
        onChange={(often) => setForm({ often })}
      />

      <DateField
        id={fieldId('date')}
        label={form.kind === 'pay' ? t.nextPayday : t.nextPayment}
        value={form.date}
        today={today}
        min={today}
        onChange={(date) => setForm({ date })}
        error={error('date')}
        extraHint={irregular ? { id: `${fieldId('date')}-irregular`, text: t.irregularHint } : null}
      />

      {form.often === 'monthly' && monthlyOptions.length > 1 ? (
        <ChoiceList<MonthlyOn>
          legend={strings.addPayment.onWhichDay}
          name={`${id}-${draft.key}-on`}
          value={monthlyOn}
          options={monthlyOptions.map((value) => ({
            value,
            label: monthlyLabel(value, form.date),
          }))}
          onChange={(monthlyOn) => setForm({ monthlyOn })}
        />
      ) : null}

      {form.often === 'dates' ? (
        <div>
          <ChosenDates
            id={`${id}-${draft.key}`}
            form={whenForm}
            set={(key, value) => {
              if (key === 'laterDates') setForm({ laterDates: value as readonly string[] });
            }}
            error={error('dates')}
            refs={refs}
            today={today}
          />
        </div>
      ) : null}

      {irregular ? null : (
        <CheckOption
          checked={form.pattern}
          onChange={(pattern) =>
            setForm({
              pattern,
              // The amount typed so far becomes the first payday's.
              amounts:
                pattern && form.amount.trim() !== '' && form.amounts.every((one) => one === '')
                  ? [form.amount, ...form.amounts.slice(1)]
                  : form.amounts,
            })
          }
        >
          {t.pattern}
        </CheckOption>
      )}

      {form.pattern && !irregular ? (
        <fieldset
          id={fieldId('amounts')}
          className={`${formStyles.stack} ${formStyles.plain}`}
          aria-describedby={describedBy(fieldId('amounts'), error('amounts'), [
            `${fieldId('amounts')}-hint`,
          ])}
        >
          <legend className={formStyles.label}>{t.amount}</legend>
          <p id={`${fieldId('amounts')}-hint`} className={formStyles.hint}>
            {t.patternHint}
          </p>
          <div className={styles.pairs}>
            {form.amounts.map((amount, index) => {
              const day = patternDays[index];
              const label =
                day === undefined
                  ? t.patternAmount(index + 1)
                  : t.patternAmountOn(index + 1, formatDay(day.date, today));
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: each box is one step of the pattern, so its place is what it is
                <Field key={`amount-${index + 1}`} id={fieldId(`amount-${index}`)} label={label}>
                  <MoneyInput
                    id={fieldId(`amount-${index}`)}
                    value={amount}
                    onChange={(value) =>
                      setForm({
                        amounts: form.amounts.map((one, at) => (at === index ? value : one)),
                      })
                    }
                    invalid={error('amounts') !== undefined && amount.trim() === ''}
                  />
                </Field>
              );
            })}
          </div>
          <div className={styles.row}>
            {form.amounts.length < MOST_IN_PATTERN ? (
              <button
                type="button"
                className={formStyles.outlined}
                onClick={() => setForm({ amounts: [...form.amounts, ''] })}
              >
                {t.addPayday}
              </button>
            ) : null}
            {form.amounts.length > 2 ? (
              <button
                type="button"
                className={formStyles.outlined}
                onClick={() => setForm({ amounts: form.amounts.slice(0, -1) })}
              >
                {t.removePayday}
              </button>
            ) : null}
          </div>
          {error('amounts') === undefined ? null : (
            <p id={`${fieldId('amounts')}-error`} className={formStyles.error}>
              {error('amounts')}
            </p>
          )}
        </fieldset>
      ) : (
        <Field
          id={fieldId('amount')}
          label={irregular ? t.amountWeekly : t.amount}
          error={error('amount')}
        >
          <MoneyInput
            id={fieldId('amount')}
            value={form.amount}
            onChange={(amount) => setForm({ amount })}
            invalid={error('amount') !== undefined}
            describedBy={describedBy(fieldId('amount'), error('amount'))}
          />
        </Field>
      )}

      {form.often === 'last-working-day' ? null : (
        <ChoiceList<HolidayRule>
          legend={strings.addPayment.weekend}
          name={`${id}-${draft.key}-weekend`}
          value={form.holidayRule}
          options={[
            { value: 'keep', label: strings.addPayment.keep },
            { value: 'working-day-before', label: strings.addPayment.before },
            { value: 'working-day-after', label: strings.addPayment.afterDay },
          ]}
          onChange={(holidayRule) => setForm({ holidayRule })}
        />
      )}

      {accounts.length > 1 ? (
        <ChoiceList<string>
          legend={t.into}
          name={`${id}-${draft.key}-into`}
          value={form.accountId}
          options={accounts}
          onChange={(accountId) => setForm({ accountId })}
        />
      ) : null}

      {irregular ? null : (
        <CheckOption checked={form.isEstimate} onChange={(isEstimate) => setForm({ isEstimate })}>
          {t.isEstimate}
        </CheckOption>
      )}

      {canSetAside ? (
        <>
          <CheckOption checked={form.setAside} onChange={(setAside) => setForm({ setAside })}>
            {t.setAside}
          </CheckOption>
          {form.setAside ? (
            <>
              <Field
                id={fieldId('percent')}
                label={t.percent}
                error={error('percent')}
                hint={t.percentHint}
              >
                <PercentInput
                  id={fieldId('percent')}
                  value={form.percent}
                  invalid={error('percent') !== undefined}
                  describedBy={describedBy(fieldId('percent'), error('percent'), [
                    `${fieldId('percent')}-hint`,
                  ])}
                  onChange={(percent) => setForm({ percent })}
                />
              </Field>
              <div id={fieldId('setAsideTo')}>
                <ChoiceList<string>
                  legend={t.setAsideTo}
                  name={`${id}-${draft.key}-set-aside-to`}
                  value={form.setAsideTo}
                  options={accounts}
                  onChange={(setAsideTo) => setForm({ setAsideTo })}
                  describedBy={
                    error('setAsideTo') === undefined ? undefined : `${fieldId('setAsideTo')}-error`
                  }
                  invalid={error('setAsideTo') !== undefined}
                />
                {error('setAsideTo') === undefined ? null : (
                  <p id={`${fieldId('setAsideTo')}-error`} className={formStyles.error}>
                    {error('setAsideTo')}
                  </p>
                )}
              </div>
            </>
          ) : null}
        </>
      ) : null}

      {onRemove === null ? null : (
        <button type="button" className={formStyles.quiet} onClick={onRemove}>
          {t.removeForm}
        </button>
      )}
    </SetupCard>
  );
}
