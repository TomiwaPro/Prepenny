'use client';

// The boxes for a debt (brief 4.6, D98, D101, D106), shared by setup's step 5
// and the Debts screen's add and change sheets, so both ask the same way:
// its name and kind, a currency and rate for money owed to a person, what's
// owed now and what it started at, and for a credit card its interest rate,
// "0% until", statement day and minimum payment. On the Debts screen's
// sheets only, a credit card or pay-later card can have a limit (step 4m,
// D669): setup stays as short as it was (D356). A pay-later debt can say its
// company (step 5b-3, D847). Adding one, "Pay-later purchase" asks only
// the purchase's boxes, which the sheet shows under these (D843).

import { DEBT_KINDS, type DebtKind, isCard } from '@prepenny/engine';
import { COMPANIES, type CompanyChoice } from '../lib/purchase-form.ts';
import {
  DEBT_CURRENCIES,
  type DebtCurrency,
  type DebtErrors,
  type DebtForm,
} from '../lib/setup-forms.ts';
import { strings } from '../strings/en-GB.ts';
import { ChoiceList } from './ChoiceList.tsx';
import { DateField, describedBy, Field, MoneyInput, PercentInput } from './Fields.tsx';
import styles from './Form.module.css';

const t = strings.setup.debts;
const sheet = strings.debtSheet;

/** The words for a mistake in one of the debt's boxes. */
export function debtMistakeWords(
  field: keyof DebtErrors,
  mistake: DebtErrors[keyof DebtErrors],
): string | undefined {
  if (mistake === undefined) return undefined;
  if (field === 'name') return t.nameError;
  if (field === 'otherCompany') {
    return mistake === 'otherCompanyLong'
      ? strings.purchase.otherCompanyLong
      : strings.purchase.otherCompanyError;
  }
  if (field === 'rate') return t.rateError;
  if (field === 'limit') return sheet.limitError;
  switch (mistake) {
    case 'statementDayNeeded':
      return sheet.statementDayNeeded;
    case 'zeroUntilError':
      return strings.form.dateError;
    case 'minimumError':
      return sheet.minimumError;
    case 'percentError':
      return sheet.percentError;
    default:
      return mistake in t ? (t as unknown as Record<string, string>)[mistake] : undefined;
  }
}

/** The boxes in the order they show, so focus can go to the first mistake. */
export const DEBT_FIELD_ORDER = [
  'name',
  'otherCompany',
  'rate',
  'owed',
  'started',
  'limit',
  'interest',
  'zeroUntil',
  'statementDay',
  'minimumAmount',
  'minimumPercent',
  'minimumAtLeast',
] as const;

type Minimum = DebtForm['minimum'];

/** Adding a debt, pay later is a purchase or a card (step 5b-3, D843): two choices of one kind. */
type AddKind = DebtKind | 'pay-later-purchase';

const COMPANY_CHOICES: readonly CompanyChoice[] = [...COMPANIES, 'another'];

export function DebtFields({
  base,
  form,
  set,
  errors,
  today,
  showOwed,
  currencyFixed = false,
  showLimit = false,
  purchase,
}: {
  /** The start of every box's id. */
  readonly base: string;
  readonly form: DebtForm;
  readonly set: (change: Partial<DebtForm>) => void;
  readonly errors: DebtErrors;
  readonly today: string;
  /** "What you owe now": only when it's added. After that it changes with Update from statement. */
  readonly showOwed: boolean;
  /**
   * Changing a debt: its currency stays as it is, because what's owed is
   * kept in that currency, and another one would change how much is owed
   * (D246).
   */
  readonly currencyFixed?: boolean;
  /** A card's limit (step 4m): on the Debts screen's sheets, never in setup (D356). */
  readonly showLimit?: boolean;
  /**
   * Adding a debt (step 5b-3): pay later is offered as a purchase, whose
   * boxes the sheet shows under the name and kind, or as a card or other
   * plan, with these boxes. Left out, pay later is one kind, as changing it.
   */
  readonly purchase?: { readonly chosen: boolean; readonly choose: (purchase: boolean) => void };
}) {
  const error = (field: keyof DebtErrors) => debtMistakeWords(field, errors[field]);
  const buying = purchase?.chosen === true && form.kind === 'pay-later';
  const chooseKind = (kind: DebtKind) =>
    set({
      kind,
      // Only money owed to a person is offered in another currency.
      ...(kind === 'owed-to-a-person' || currencyFixed ? {} : { currency: 'GBP' as const }),
    });
  const nameError =
    buying && errors.name !== undefined ? strings.purchase.nameError : error('name');

  return (
    <>
      <Field
        id={`${base}-name`}
        label={t.name}
        error={nameError}
        hint={buying ? strings.purchase.nameHint : null}
      >
        <input
          id={`${base}-name`}
          className={styles.input}
          type="text"
          autoComplete="off"
          value={form.name}
          aria-invalid={nameError !== undefined}
          aria-describedby={describedBy(`${base}-name`, nameError, [
            buying ? `${base}-name-hint` : null,
          ])}
          onChange={(event) => set({ name: event.target.value })}
        />
      </Field>
      {purchase === undefined ? (
        <ChoiceList<DebtKind>
          legend={t.kind}
          name={`${base}-kind`}
          value={form.kind}
          options={DEBT_KINDS.map((value) => ({ value, label: t.kinds[value] }))}
          onChange={chooseKind}
        />
      ) : (
        <ChoiceList<AddKind>
          legend={t.kind}
          name={`${base}-kind`}
          value={buying ? 'pay-later-purchase' : form.kind}
          options={[
            { value: 'pay-later-purchase', label: sheet.purchaseKind },
            ...DEBT_KINDS.map((value) => ({
              value,
              label: value === 'pay-later' ? sheet.payLaterCardKind : t.kinds[value],
            })),
          ]}
          onChange={(kind) => {
            purchase.choose(kind === 'pay-later-purchase');
            chooseKind(kind === 'pay-later-purchase' ? 'pay-later' : kind);
          }}
        />
      )}
      {buying ? null : (
        <DebtDetails
          base={base}
          form={form}
          set={set}
          errors={errors}
          today={today}
          showOwed={showOwed}
          currencyFixed={currencyFixed}
          showLimit={showLimit}
        />
      )}
    </>
  );
}

/** Everything after the name and kind, for any debt that isn't a purchase being added. */
function DebtDetails({
  base,
  form,
  set,
  errors,
  today,
  showOwed,
  currencyFixed,
  showLimit,
}: {
  readonly base: string;
  readonly form: DebtForm;
  readonly set: (change: Partial<DebtForm>) => void;
  readonly errors: DebtErrors;
  readonly today: string;
  readonly showOwed: boolean;
  readonly currencyFixed: boolean;
  readonly showLimit: boolean;
}) {
  const error = (field: keyof DebtErrors) => debtMistakeWords(field, errors[field]);
  const sign = (t.signs as Readonly<Record<DebtCurrency, string>>)[form.currency];
  const text = (
    field: 'rate' | 'statementDay',
    label: string,
    hint: string | null,
    inputMode: 'decimal' | 'numeric',
  ) => (
    <Field id={`${base}-${field}`} label={label} error={error(field)} hint={hint}>
      <input
        id={`${base}-${field}`}
        className={`${styles.input} num`}
        type="text"
        inputMode={inputMode}
        autoComplete="off"
        value={form[field]}
        aria-invalid={error(field) !== undefined}
        aria-describedby={describedBy(`${base}-${field}`, error(field), [
          hint === null ? null : `${base}-${field}-hint`,
        ])}
        onChange={(event) => set({ [field]: event.target.value })}
      />
    </Field>
  );
  // A percentage, with "%" inside its box (step 4o, D714).
  const percent = (field: 'interest' | 'minimumPercent', label: string, hint: string | null) => (
    <Field id={`${base}-${field}`} label={label} error={error(field)} hint={hint}>
      <PercentInput
        id={`${base}-${field}`}
        value={form[field]}
        onChange={(value) => set({ [field]: value })}
        invalid={error(field) !== undefined}
        describedBy={describedBy(`${base}-${field}`, error(field), [
          hint === null ? null : `${base}-${field}-hint`,
        ])}
      />
    </Field>
  );
  const money = (
    field: 'owed' | 'started' | 'minimumAmount' | 'minimumAtLeast' | 'limit',
    label: string,
    hint: string | null,
  ) => (
    <Field id={`${base}-${field}`} label={label} error={error(field)} hint={hint}>
      <MoneyInput
        id={`${base}-${field}`}
        symbol={sign}
        value={form[field]}
        onChange={(value) => set({ [field]: value })}
        invalid={error(field) !== undefined}
        describedBy={describedBy(`${base}-${field}`, error(field), [
          hint === null ? null : `${base}-${field}-hint`,
        ])}
      />
    </Field>
  );

  return (
    <>
      {form.kind === 'pay-later' ? (
        <>
          <ChoiceList<CompanyChoice>
            legend={strings.purchase.companyIfAny}
            name={`${base}-company`}
            value={form.company}
            options={COMPANY_CHOICES.map((value) => ({
              value,
              label: strings.purchase.companies[value],
            }))}
            onChange={(company) => set({ company })}
          />
          {form.company === 'another' ? (
            <Field
              id={`${base}-otherCompany`}
              label={strings.purchase.otherCompany}
              error={error('otherCompany')}
            >
              <input
                id={`${base}-otherCompany`}
                className={styles.input}
                type="text"
                autoComplete="off"
                value={form.otherCompany}
                aria-invalid={error('otherCompany') !== undefined}
                aria-describedby={describedBy(`${base}-otherCompany`, error('otherCompany'))}
                onChange={(event) => set({ otherCompany: event.target.value })}
              />
            </Field>
          ) : null}
        </>
      ) : null}
      {currencyFixed ? (
        form.currency === 'GBP' ? null : (
          <p className={styles.hint}>
            {sheet.currencyFixed(strings.debt.currencyNames[form.currency])}
          </p>
        )
      ) : form.kind === 'owed-to-a-person' ? (
        <ChoiceList<DebtCurrency>
          legend={t.currency}
          name={`${base}-currency`}
          value={form.currency}
          options={DEBT_CURRENCIES.map((value) => ({ value, label: t.currencies[value] }))}
          onChange={(currency) => set({ currency })}
        />
      ) : null}
      {form.currency === 'GBP' ? null : text('rate', t.rate(form.currency), t.rateHint, 'decimal')}
      {showOwed ? money('owed', t.owed, null) : null}
      {money('started', t.started, t.startedHint)}
      {showLimit && isCard(form.kind) ? money('limit', sheet.limit, sheet.limitHint) : null}
      {form.kind === 'credit-card' ? (
        <>
          {percent('interest', t.interest, t.interestHint)}
          <DateField
            id={`${base}-zeroUntil`}
            label={sheet.zeroUntil}
            value={form.zeroUntil}
            today={today}
            onChange={(zeroUntil) => set({ zeroUntil })}
            error={error('zeroUntil')}
            extraHint={{ id: `${base}-zeroUntil-hint`, text: sheet.zeroUntilHint }}
          />
          {text('statementDay', t.statementDay, t.statementDayHint, 'numeric')}
          <ChoiceList<Minimum>
            legend={sheet.minimum}
            name={`${base}-minimum`}
            value={form.minimum}
            options={[
              { value: 'none', label: sheet.minimumNone },
              { value: 'typed', label: sheet.minimumTyped },
              { value: 'rule', label: sheet.minimumRule },
            ]}
            onChange={(minimum) => set({ minimum })}
          />
          {form.minimum === 'typed' ? money('minimumAmount', sheet.minimumAmount, null) : null}
          {form.minimum === 'rule' ? (
            <>
              {percent('minimumPercent', sheet.minimumPercent, sheet.minimumPercentHint)}
              {money('minimumAtLeast', sheet.minimumAtLeast, null)}
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}
