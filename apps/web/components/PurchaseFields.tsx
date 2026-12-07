'use client';

// A pay-later purchase's boxes (step 5b-3, D843 to D849), the same in
// setup's Debts step, the Debts tab's Add a debt and Change its payments:
// which company, each payment, how often, the next and last payment's
// dates, and a different last amount only when it's ticked. Under them,
// once they're filled in, what PrePenny works out: how many payments, what's
// left and the day it's paid off, read out as it changes.

import type { PayLaterEvery } from '@prepenny/engine';
import { PAY_LATER_EVERY, payLaterLatest } from '@prepenny/engine';
import { formatDay } from '../lib/dates.ts';
import { formatMoney } from '../lib/money.ts';
import {
  COMPANIES,
  type CompanyChoice,
  type PurchaseErrors,
  type PurchaseField,
  type PurchaseForm,
  purchaseMistakeWords,
  purchasePreview,
} from '../lib/purchase-form.ts';
import { strings } from '../strings/en-GB.ts';
import { ChoiceList } from './ChoiceList.tsx';
import { CheckOption, DateField, describedBy, Field, MoneyInput } from './Fields.tsx';
import styles from './Form.module.css';

const t = strings.purchase;

const COMPANY_CHOICES: readonly CompanyChoice[] = [...COMPANIES, 'another'];

export function PurchaseFields({
  base,
  form,
  set,
  errors,
  today,
}: {
  /** The start of every box's id: each is `${base}-${field}`. */
  readonly base: string;
  readonly form: PurchaseForm;
  readonly set: (change: Partial<PurchaseForm>) => void;
  readonly errors: PurchaseErrors;
  readonly today: string;
}) {
  const error = (field: PurchaseField) => purchaseMistakeWords(errors[field], today);
  const id = (field: PurchaseField) => `${base}-${field}`;
  const plan = purchasePreview(form, today);
  const worksOut =
    plan === null || plan.paidOffOn === null
      ? ''
      : t.worksOut(plan.count, formatMoney(plan.left), formatDay(plan.paidOffOn, today));

  const choices = <T extends string>(
    field: 'company' | 'every',
    legend: string,
    value: T | null,
    options: readonly { readonly value: T; readonly label: string }[],
    onChange: (value: T) => void,
  ) => (
    <div id={id(field)}>
      <ChoiceList<T>
        legend={legend}
        name={id(field)}
        value={value}
        options={options}
        onChange={onChange}
        describedBy={error(field) === undefined ? undefined : `${id(field)}-error`}
        invalid={error(field) !== undefined}
      />
      {error(field) === undefined ? null : (
        <p id={`${id(field)}-error`} className={styles.error}>
          {error(field)}
        </p>
      )}
    </div>
  );

  const money = (field: 'amount' | 'lastAmount', label: string) => (
    <Field id={id(field)} label={label} error={error(field)}>
      <MoneyInput
        id={id(field)}
        value={form[field]}
        onChange={(value) => set({ [field]: value })}
        invalid={error(field) !== undefined}
        describedBy={describedBy(id(field), error(field))}
      />
    </Field>
  );

  return (
    <>
      {choices<CompanyChoice>(
        'company',
        t.company,
        form.company,
        COMPANY_CHOICES.map((value) => ({ value, label: t.companies[value] })),
        (company) => set({ company }),
      )}
      {form.company === 'another' ? (
        <Field id={id('otherCompany')} label={t.otherCompany} error={error('otherCompany')}>
          <input
            id={id('otherCompany')}
            className={styles.input}
            type="text"
            autoComplete="off"
            value={form.otherCompany}
            aria-invalid={error('otherCompany') !== undefined}
            aria-describedby={describedBy(id('otherCompany'), error('otherCompany'))}
            onChange={(event) => set({ otherCompany: event.target.value })}
          />
        </Field>
      ) : null}
      {money('amount', t.amount)}
      {choices<PayLaterEvery>(
        'every',
        t.every,
        form.every,
        PAY_LATER_EVERY.map((value) => ({ value, label: t.everyWords[value] })),
        (every) => set({ every }),
      )}
      <DateField
        id={id('next')}
        label={t.next}
        value={form.next}
        today={today}
        min={today}
        onChange={(next) => set({ next })}
        error={error('next')}
      />
      <DateField
        id={id('last')}
        label={t.last}
        value={form.last}
        today={today}
        min={today}
        max={payLaterLatest(today)}
        onChange={(last) => set({ last })}
        error={error('last')}
        extraHint={{ id: `${id('last')}-hint`, text: t.lastHint }}
      />
      <CheckOption
        checked={form.differentLast}
        onChange={(differentLast) => set({ differentLast })}
      >
        {t.differentLast}
      </CheckOption>
      {form.differentLast ? money('lastAmount', t.lastAmount) : null}
      {/* Always here, so its words are read out as they come. */}
      <p className={styles.hint} role="status" data-testid="purchase-works-out">
        {worksOut}
      </p>
    </>
  );
}
